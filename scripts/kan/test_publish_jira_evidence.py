"""Offline contract tests for transferring reviewed PNG evidence to Jira.

Run with PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s scripts/kan.
All archive/image fixtures and HTTP responses remain in memory.
"""

from __future__ import annotations

import io
import copy
import hashlib
import os
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
from pathlib import Path
import struct
import sys
import unittest
from unittest.mock import patch
import warnings
import zipfile
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parent))
import publish_jira_evidence as publisher


def png_chunk(kind: bytes, payload: bytes) -> bytes:
    crc = zlib.crc32(kind + payload) & 0xFFFFFFFF
    return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", crc)


def png_bytes(*, width: int = 1, height: int = 1, raw: bytes | None = None) -> bytes:
    """Produce a real RGBA PNG, independently of the production validator."""
    if raw is None:
        raw = (b"\x00" + b"\x23\x54\x87\xff" * width) * height
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(raw))
        + png_chunk(b"IEND", b"")
    )


def archive_bytes(entries: list[tuple[str | zipfile.ZipInfo, bytes]]) -> bytes:
    buffer = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, data in entries:
                archive.writestr(name, data)
    return buffer.getvalue()


def screenshot_entries() -> list[tuple[str, bytes]]:
    return [(name, png_bytes()) for name in sorted(publisher.ALLOWED_PNG_NAMES)]


HEAD_SHA = "a" * 40
RUN_ID = 99
PR_NUMBER = 17
WORKFLOW_ID = 22
ARTIFACT_ID = 42


def review_run() -> dict:
    return {
        "id": RUN_ID, "workflow_id": WORKFLOW_ID,
        "path": publisher.EXPECTED_WORKFLOW, "event": "pull_request",
        "status": "completed", "conclusion": "failure", "head_sha": HEAD_SHA,
        "repository": {"full_name": publisher.REPOSITORY},
        "head_repository": {"full_name": publisher.REPOSITORY},
        "pull_requests": [{"number": PR_NUMBER}],
    }


def pull_request() -> dict:
    return {
        "number": PR_NUMBER, "title": "KAN-3 - Add a render trace",
        "head": {"sha": HEAD_SHA, "repo": {"full_name": publisher.REPOSITORY}},
        "base": {"repo": {"full_name": publisher.REPOSITORY}},
    }


def artifact() -> dict:
    return {
        "id": ARTIFACT_ID, "name": f"lab-review-pr-{PR_NUMBER}-{HEAD_SHA}",
        "expired": False, "expires_at": "2099-01-01T00:00:00Z", "size_in_bytes": 512,
        "workflow_run": {"id": RUN_ID, "head_sha": HEAD_SHA},
    }


def evidence() -> dict:
    name = sorted(publisher.ALLOWED_PNG_NAMES)[0]
    data = png_bytes()
    return {
        "manifest": {
            "jira_key": "KAN-3", "pr_number": PR_NUMBER, "head_sha": HEAD_SHA,
            "files": [{"source_name": name, "filename": publisher.attachment_filename(PR_NUMBER, HEAD_SHA, name),
                       "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}],
        },
        "files": {name: data},
    }


def attachment(item: dict, *, size: int | None = None) -> dict:
    return {"id": "12345", "filename": item["filename"],
            "size": item["size"] if size is None else size, "mimeType": "image/png"}


class ScriptedClient:
    """A strict in-memory HTTP double: unexpected calls fail instead of reaching a network."""

    def __init__(self, json_steps=(), request_steps=()):
        self.json_steps = list(json_steps)
        self.request_steps = list(request_steps)
        self.calls = []

    def json(self, url, method="GET", headers=None, data=None):
        self.calls.append((method, url, headers or {}, data))
        if not self.json_steps:
            raise AssertionError(f"Unexpected JSON request: {method} {url}")
        expected_method, expected_url, value = self.json_steps.pop(0)
        if (method, url) != (expected_method, expected_url):
            raise AssertionError(f"Unexpected JSON route: {method} {url}")
        if isinstance(value, Exception):
            raise value
        return copy.deepcopy(value)

    def request(self, url, method="GET", headers=None, data=None, **kwargs):
        self.calls.append((method, url, headers or {}, data))
        if not self.request_steps:
            raise AssertionError(f"Unexpected binary request: {method} {url}")
        expected_url, response = self.request_steps.pop(0)
        if url != expected_url:
            raise AssertionError(f"Unexpected binary route: {url}")
        return response


def preparation_client(*, run=None, pr=None, archive=None, artifact_info=None) -> ScriptedClient:
    run = review_run() if run is None else run
    pr = pull_request() if pr is None else pr
    archive = archive_bytes(screenshot_entries()) if archive is None else archive
    artifact_info = artifact() if artifact_info is None else artifact_info
    base = publisher.GITHUB_API + "/repos/" + publisher.REPOSITORY
    signed_url = "https://review-artifacts.blob.core.windows.net/evidence/archive.zip?sig=test-only"
    return ScriptedClient(
        json_steps=[
            ("GET", f"{base}/actions/runs/{RUN_ID}", run),
            ("GET", f"{base}/actions/workflows/{WORKFLOW_ID}", {"path": publisher.EXPECTED_WORKFLOW}),
            ("GET", f"{base}/pulls/{PR_NUMBER}", pr),
            ("GET", f"{base}/actions/runs/{RUN_ID}/artifacts?per_page=100&page=1", {"artifacts": [artifact_info]}),
        ],
        request_steps=[
            (f"{base}/actions/artifacts/{ARTIFACT_ID}/zip", publisher.Response(302, {"location": signed_url}, b"")),
            (signed_url, publisher.Response(200, {}, archive)),
        ],
    )


class PngValidationTests(unittest.TestCase):
    def test_accepts_a_real_rgba_png(self):
        publisher.validate_png(png_bytes(width=2, height=3))

    def test_rejects_a_non_png_with_png_filename(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(b"<html>not an image</html>")

    def test_rejects_corrupt_chunk_crc(self):
        damaged = bytearray(png_bytes())
        damaged[29] ^= 1  # IHDR CRC, leaving every image byte untouched.
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(bytes(damaged))

    def test_rejects_invalid_deflate_even_when_chunk_crc_is_valid(self):
        data = png_bytes()
        ihdr_end = 8 + 12 + 13
        malformed = data[:ihdr_end] + png_chunk(b"IDAT", b"bad-zlib") + png_chunk(b"IEND", b"")
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(malformed)

    def test_rejects_truncated_png(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(png_bytes()[:-5])

    def test_rejects_a_missing_image_end(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(png_bytes()[:-12])

    def test_rejects_zero_width(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(png_bytes(width=0))

    def test_rejects_scanline_bytes_that_do_not_match_dimensions(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(png_bytes(width=2, height=2, raw=b"\x00\x23\x54\x87\xff"))

    def test_rejects_extra_data_after_image_end(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_png(png_bytes() + b"hidden trailing payload")


class ScreenshotArchiveTests(unittest.TestCase):
    def test_extracts_only_valid_expected_screenshots(self):
        entries = screenshot_entries()
        self.assertEqual(publisher.read_screenshots(archive_bytes(entries)), dict(entries))

    def test_rejects_non_zip_payload(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.read_screenshots(b"an artifact download error")

    def test_rejects_zip_over_download_cap(self):
        data = archive_bytes(screenshot_entries())
        with patch.object(publisher, "MAX_ZIP_BYTES", len(data) - 1):
            with self.assertRaises(publisher.PublisherError):
                publisher.read_screenshots(data)

    def test_rejects_individual_png_over_cap(self):
        entries = screenshot_entries()
        with patch.object(publisher, "MAX_PNG_BYTES", len(entries[0][1]) - 1):
            with self.assertRaises(publisher.PublisherError):
                publisher.read_screenshots(archive_bytes(entries))

    def test_rejects_total_uncompressed_screenshots_over_cap(self):
        entries = screenshot_entries()
        with patch.object(publisher, "MAX_TOTAL_PNG_BYTES", sum(len(data) for _, data in entries) - 1):
            with self.assertRaises(publisher.PublisherError):
                publisher.read_screenshots(archive_bytes(entries))

    def test_rejects_zip_path_traversal(self):
        name = sorted(publisher.ALLOWED_PNG_NAMES)[0]
        for unsafe_name in ("../" + name, "/" + name, "..\\" + name):
            with self.subTest(name=unsafe_name):
                entries = screenshot_entries() + [(unsafe_name, png_bytes())]
                with self.assertRaises(publisher.PublisherError):
                    publisher.read_screenshots(archive_bytes(entries))

    def test_rejects_duplicate_screenshot_entries(self):
        entries = screenshot_entries()
        entries.append(entries[0])
        with self.assertRaises(publisher.PublisherError):
            publisher.read_screenshots(archive_bytes(entries))

    def test_rejects_a_symlink_disguised_as_screenshot(self):
        entries = screenshot_entries()
        symlink = zipfile.ZipInfo(entries[0][0])
        symlink.create_system = 3
        symlink.external_attr = (0o120777 << 16)
        entries[0] = (symlink, b"/etc/passwd")
        with self.assertRaises(publisher.PublisherError):
            publisher.read_screenshots(archive_bytes(entries))

    def test_rejects_corrupt_png_inside_valid_zip(self):
        entries = screenshot_entries()
        entries[0] = (entries[0][0], b"not a PNG")
        with self.assertRaises(publisher.PublisherError):
            publisher.read_screenshots(archive_bytes(entries))


class AttachmentIdentityTests(unittest.TestCase):
    def test_same_pr_commit_and_view_have_stable_filename(self):
        name = sorted(publisher.ALLOWED_PNG_NAMES)[0]
        self.assertEqual(
            publisher.attachment_filename(17, "a" * 40, name),
            publisher.attachment_filename(17, "a" * 40, name),
        )

    def test_new_pr_or_commit_cannot_reuse_old_attachment_identity(self):
        name = sorted(publisher.ALLOWED_PNG_NAMES)[0]
        filenames = {
            publisher.attachment_filename(17, "a" * 40, name),
            publisher.attachment_filename(18, "a" * 40, name),
            publisher.attachment_filename(17, "b" * 40, name),
        }
        self.assertEqual(len(filenames), 3)


class ReviewMappingTests(unittest.TestCase):
    def test_completed_failed_review_is_valid_evidence(self):
        publisher.validate_review_run(review_run())

    def test_rejects_run_from_another_workflow(self):
        run = review_run()
        run["path"] = ".github/workflows/untrusted.yml"
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_review_run(run)

    def test_rejects_unfinished_or_non_pr_run(self):
        for change in ({"status": "in_progress"}, {"event": "workflow_dispatch"}):
            with self.subTest(change=change):
                with self.assertRaises(publisher.PublisherError):
                    publisher.validate_review_run({**review_run(), **change})

    def test_rejects_cancelled_review_without_final_browser_result(self):
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_review_run({**review_run(), "conclusion": "cancelled"})

    def test_rejects_run_from_a_fork(self):
        run = review_run()
        run["head_repository"] = {"full_name": "untrusted/portfolio"}
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_review_run(run)

    def test_jira_key_comes_from_canonical_pr_title(self):
        self.assertEqual(publisher.validate_pull_request(review_run(), pull_request()), "KAN-3")

    def test_rejects_noncanonical_or_embedded_jira_key(self):
        for title in ("Add KAN-3 trace", "kan-3 trace", "KAN-03 trace", "KAN-3other"):
            with self.subTest(title=title):
                with self.assertRaises(publisher.PublisherError):
                    publisher.validate_pull_request(review_run(), {**pull_request(), "title": title})

    def test_rejects_review_for_an_older_pr_commit(self):
        pr = pull_request()
        pr["head"]["sha"] = "b" * 40
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_pull_request(review_run(), pr)

    def test_rejects_artifact_for_another_pr_or_sha(self):
        for name in (f"lab-review-pr-18-{HEAD_SHA}", f"lab-review-pr-17-{'b' * 40}"):
            with self.subTest(name=name):
                with self.assertRaises(publisher.PublisherError):
                    publisher.validate_artifact({**artifact(), "name": name}, PR_NUMBER, HEAD_SHA)

    def test_rejects_expired_artifact_even_if_expired_flag_lags(self):
        now = datetime(2030, 1, 1, tzinfo=timezone.utc)
        with self.assertRaises(publisher.PublisherError):
            publisher.validate_artifact({**artifact(), "expires_at": "2029-12-31T23:59:59Z"}, PR_NUMBER, HEAD_SHA, now=now)

    def test_prepare_binds_review_pr_artifact_and_png_contents(self):
        client = preparation_client()
        prepared = publisher.prepare_evidence(RUN_ID, "test-only-github-token", client=client)
        self.assertEqual(prepared["manifest"]["jira_key"], "KAN-3")
        self.assertEqual(prepared["manifest"]["head_sha"], HEAD_SHA)
        self.assertEqual(prepared["files"], dict(screenshot_entries()))
        self.assertFalse(client.json_steps)
        self.assertFalse(client.request_steps)
        self.assertIn("Authorization", client.calls[-2][2])
        self.assertNotIn("Authorization", client.calls[-1][2])

    def test_rejects_unexpected_pr_number_returned_by_github(self):
        client = preparation_client(pr={**pull_request(), "number": 18})
        with self.assertRaises(publisher.PublisherError):
            publisher.prepare_evidence(RUN_ID, None, client=client)
        self.assertFalse(any("/zip" in url for _, url, _, _ in client.calls))

    def test_rejects_artifact_attached_to_different_run(self):
        wrong = artifact()
        wrong["workflow_run"]["id"] = 100
        client = preparation_client(artifact_info=wrong)
        with self.assertRaises(publisher.PublisherError):
            publisher.prepare_evidence(RUN_ID, None, client=client)
        self.assertFalse(any("/zip" in url for _, url, _, _ in client.calls))

    def test_rejects_archive_that_does_not_match_github_digest(self):
        client = preparation_client(artifact_info={**artifact(), "digest": "sha256:" + "0" * 64})
        with self.assertRaises(publisher.PublisherError):
            publisher.prepare_evidence(RUN_ID, None, client=client)


class AutomaticPublicationTests(unittest.TestCase):
    def assert_hard_error(self, callback):
        with self.assertRaises(publisher.PublisherError) as caught:
            callback()
        self.assertNotIsInstance(caught.exception, publisher.PublisherSkip)

    def test_automatic_non_kan_review_skips_before_artifact_lookup(self):
        client = preparation_client(pr={**pull_request(), "title": "Update unrelated documentation"})
        with self.assertRaises(publisher.PublisherSkip):
            publisher.prepare_evidence(RUN_ID, None, client=client, automatic=True)
        self.assertFalse(any("/artifacts" in url for _, url, _, _ in client.calls))

    def test_automatic_draft_review_skips_before_artifact_lookup(self):
        client = preparation_client(pr={**pull_request(), "draft": True})
        with self.assertRaises(publisher.PublisherSkip):
            publisher.prepare_evidence(RUN_ID, None, client=client, automatic=True)
        self.assertFalse(any("/artifacts" in url for _, url, _, _ in client.calls))

    def test_automatic_superseded_review_skips(self):
        pr = pull_request()
        pr["head"]["sha"] = "b" * 40
        client = preparation_client(pr=pr)
        with self.assertRaises(publisher.PublisherSkip):
            publisher.prepare_evidence(RUN_ID, None, client=client, automatic=True)
        self.assertFalse(any("/artifacts" in url for _, url, _, _ in client.calls))

    def test_manual_draft_and_non_kan_targets_remain_clear_failures(self):
        for change in ({"draft": True}, {"title": "Update unrelated documentation"}):
            with self.subTest(change=change):
                client = preparation_client(pr={**pull_request(), **change})
                self.assert_hard_error(lambda: publisher.prepare_evidence(RUN_ID, None, client=client))

    def test_automatic_mode_does_not_hide_wrong_workflow_path(self):
        run = {**review_run(), "path": ".github/workflows/unrelated.yml"}
        client = preparation_client(run=run)
        self.assert_hard_error(lambda: publisher.prepare_evidence(RUN_ID, None, client=client, automatic=True))

    def test_automatic_mode_does_not_hide_fork_source_as_draft_skip(self):
        pr = {**pull_request(), "draft": True}
        pr["head"]["repo"] = {"full_name": "untrusted/portfolio"}
        client = preparation_client(pr=pr)
        self.assert_hard_error(lambda: publisher.prepare_evidence(RUN_ID, None, client=client, automatic=True))

    def test_eligible_automatic_review_still_prepares_all_screenshots(self):
        prepared = publisher.prepare_evidence(RUN_ID, None, client=preparation_client(), automatic=True)
        self.assertEqual(prepared["files"], dict(screenshot_entries()))

    def test_automatic_cli_skip_exits_success_without_publishing(self):
        environment = {"REVIEW_RUN_ID": str(RUN_ID), "JIRA_EMAIL": "test@example.invalid", "JIRA_API_TOKEN": "test-only-token"}
        output = io.StringIO()
        with patch.dict(os.environ, environment, clear=True), patch("sys.stdout", output):
            with patch.object(publisher, "prepare_evidence", side_effect=publisher.PublisherSkip("Draft review")) as prepare:
                with patch.object(publisher, "publish_evidence") as publish:
                    self.assertEqual(publisher.main(["--automatic"]), 0)
        prepare.assert_called_once_with(RUN_ID, None, automatic=True)
        publish.assert_not_called()
        self.assertIn('"skipped": "Draft review"', output.getvalue())

    def test_manual_cli_invalid_target_exits_failure(self):
        environment = {"REVIEW_RUN_ID": str(RUN_ID), "JIRA_EMAIL": "test@example.invalid", "JIRA_API_TOKEN": "test-only-token"}
        errors = io.StringIO()
        with patch.dict(os.environ, environment, clear=True), patch("sys.stderr", errors):
            with patch.object(publisher, "prepare_evidence", side_effect=publisher.PublisherError("Wrong workflow path")):
                self.assertEqual(publisher.main([]), 1)
        self.assertIn("Wrong workflow path", errors.getvalue())


class JiraTransferTests(unittest.TestCase):
    ISSUE_URL = publisher.DEFAULT_JIRA_BASE_URL + "/rest/api/3/issue/KAN-3"

    def publish(self, prepared, client):
        return publisher.publish_evidence(prepared, "test@example.invalid", "test-only-jira-token", client=client)

    def test_successful_transfer_preserves_png_bytes_and_multipart_metadata(self):
        prepared = evidence()
        item = prepared["manifest"]["files"][0]
        client = ScriptedClient([
            ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}}),
            ("POST", self.ISSUE_URL + "/attachments", [attachment(item)]),
        ])
        result = self.publish(prepared, client)
        self.assertEqual(result, {"jira_key": "KAN-3", "uploaded": [item["filename"]], "skipped": []})
        _, _, headers, body = client.calls[1]
        message = BytesParser(policy=policy.default).parsebytes(
            ("Content-Type: " + headers["Content-Type"] + "\r\nMIME-Version: 1.0\r\n\r\n").encode("ascii") + body)
        parts = list(message.iter_parts())
        self.assertEqual(len(parts), 1)
        self.assertEqual(parts[0].get_param("name", header="content-disposition"), "file")
        self.assertEqual(parts[0].get_filename(), item["filename"])
        self.assertEqual(parts[0].get_content_type(), "image/png")
        self.assertEqual(parts[0].get_payload(decode=True), prepared["files"][item["source_name"]])
        self.assertEqual(headers["X-Atlassian-Token"], "no-check")

    def test_existing_attachment_is_skipped_without_a_post(self):
        prepared = evidence()
        item = prepared["manifest"]["files"][0]
        client = ScriptedClient([("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": [attachment(item)]}})])
        self.assertEqual(self.publish(prepared, client)["skipped"], [item["filename"]])
        self.assertEqual([method for method, _, _, _ in client.calls], ["GET"])

    def test_ambiguous_post_failure_is_reconciled_without_repeating_upload(self):
        prepared = evidence()
        item = prepared["manifest"]["files"][0]
        for status in (None, 408, 429, 503):
            with self.subTest(status=status):
                client = ScriptedClient([
                    ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}}),
                    ("POST", self.ISSUE_URL + "/attachments", publisher.HttpFailure("simulated ambiguous response", status)),
                    ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": [attachment(item)]}}),
                ])
                self.assertEqual(self.publish(prepared, client)["uploaded"], [item["filename"]])
                self.assertEqual([method for method, _, _, _ in client.calls], ["GET", "POST", "GET"])

    def test_unconfirmed_upload_fails_without_repeated_post(self):
        client = ScriptedClient([
            ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}}),
            ("POST", self.ISSUE_URL + "/attachments", publisher.HttpFailure("simulated network loss")),
            ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}}),
        ])
        with self.assertRaises(publisher.PublisherError):
            self.publish(evidence(), client)
        self.assertEqual([method for method, _, _, _ in client.calls], ["GET", "POST", "GET"])

    def test_permission_failure_is_not_retried_or_reported_as_success(self):
        client = ScriptedClient([
            ("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}}),
            ("POST", self.ISSUE_URL + "/attachments", publisher.HttpFailure("simulated forbidden", 403)),
        ])
        with self.assertRaises(publisher.HttpFailure):
            self.publish(evidence(), client)
        self.assertEqual([method for method, _, _, _ in client.calls], ["GET", "POST"])

    def test_conflicting_existing_filename_is_not_overwritten(self):
        prepared = evidence()
        item = prepared["manifest"]["files"][0]
        client = ScriptedClient([("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": [attachment(item, size=1)]}})])
        with self.assertRaises(publisher.PublisherError):
            self.publish(prepared, client)
        self.assertEqual([method for method, _, _, _ in client.calls], ["GET"])

    def test_changed_image_cannot_be_published_under_old_manifest(self):
        prepared = evidence()
        name = prepared["manifest"]["files"][0]["source_name"]
        prepared["files"][name] = png_bytes(width=2)
        client = ScriptedClient([("GET", self.ISSUE_URL + "?fields=attachment", {"fields": {"attachment": []}})])
        with self.assertRaises(publisher.PublisherError):
            self.publish(prepared, client)
        self.assertEqual([method for method, _, _, _ in client.calls], ["GET"])

    def test_rejects_untrusted_jira_destination_before_sending_credentials(self):
        for url in ("http://giorgi1997arabuli.atlassian.net", "https://giorgi1997arabuli.atlassian.net.attacker.invalid", "https://api.atlassian.com/ex/jira/wrong-site"):
            with self.subTest(url=url):
                client = ScriptedClient()
                with self.assertRaises(publisher.PublisherError):
                    publisher.publish_evidence(evidence(), "test@example.invalid", "test-only-token", base_url=url, client=client)
                self.assertEqual(client.calls, [])


if __name__ == "__main__":
    unittest.main()
