#!/usr/bin/env python3
"""Publish validated Learning Lab review PNGs to their Jira issue.

Normal mode uses REVIEW_RUN_ID, optional GH_TOKEN, JIRA_EMAIL and JIRA_API_TOKEN.
JIRA_BASE_URL may be the fixed Jira site or its fixed Atlassian scoped gateway.
--prepare DIR only reads GitHub and writes PNGs plus manifest.json (no Jira auth).
--automatic skips valid review runs whose PR is unrelated, draft, or no longer current.
This program belongs on a trusted default-branch runner, never in a PR build.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import re
import stat
import struct
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
import zlib
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


REPOSITORY = "giorgi0203/portfolio"
EXPECTED_WORKFLOW = ".github/workflows/kan-review.yml"
GITHUB_API = "https://api.github.com"
DEFAULT_JIRA_BASE_URL = "https://giorgi1997arabuli.atlassian.net"
JIRA_CLOUD_ID = "72524ed4-9292-454c-a9d0-b9829969fb0c"
ALLOWED_PNG_NAMES = frozenset({"learning-lab.png", "01-default.png", "02-onpush.png"})
MAX_ZIP_BYTES = 32 * 1024 * 1024
MAX_PNG_BYTES = 8 * 1024 * 1024
MAX_TOTAL_PNG_BYTES = 20 * 1024 * 1024
MAX_JSON_BYTES = 2 * 1024 * 1024
MAX_PNG_PIXELS = 25_000_000
MAX_DECODED_BYTES = 128 * 1024 * 1024
SHA_PATTERN = re.compile(r"^[0-9a-f]{40}$")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


class PublisherError(RuntimeError):
    """An actionable error whose text is safe to print without credentials."""


class PublisherSkip(PublisherError):
    """A valid automatic event or review conclusion with no publication to make."""


class HttpFailure(PublisherError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


@dataclass
class Response:
    status: int
    headers: dict[str, str]
    body: bytes


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class HttpClient:
    """Never follows redirects automatically, including Jira upload redirects."""

    def __init__(self):
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, url: str, method: str = "GET", headers: dict | None = None,
                data: bytes | None = None, max_bytes: int = MAX_JSON_BYTES,
                allow_redirect_status: bool = False) -> Response:
        request_headers = {"User-Agent": "portfolio-jira-review-evidence/1.0"}
        request_headers.update(headers or {})
        request = urllib.request.Request(url, data=data, headers=request_headers, method=method)
        try:
            response = self.opener.open(request, timeout=45)
        except urllib.error.HTTPError as exc:
            if allow_redirect_status and exc.code in (301, 302, 303, 307, 308):
                return Response(exc.code, {k.lower(): v for k, v in exc.headers.items()}, b"")
            exc.close()
            raise HttpFailure(f"{method} request to {urllib.parse.urlsplit(url).hostname} failed: HTTP {exc.code}", exc.code) from None
        except (urllib.error.URLError, TimeoutError, OSError):
            raise HttpFailure(f"{method} request to {urllib.parse.urlsplit(url).hostname} failed: network or TLS error") from None
        with response:
            length = response.headers.get("Content-Length")
            if length and length.isdecimal() and int(length) > max_bytes:
                raise PublisherError("Response exceeds its permitted size")
            try:
                body = response.read(max_bytes + 1)
            except (http.client.HTTPException, TimeoutError, OSError):
                raise HttpFailure(f"{method} response from {urllib.parse.urlsplit(url).hostname} was interrupted") from None
            if len(body) > max_bytes:
                raise PublisherError("Response exceeds its permitted size")
            return Response(response.status, {k.lower(): v for k, v in response.headers.items()}, body)

    def json(self, url: str, method: str = "GET", headers: dict | None = None,
             data: bytes | None = None) -> Any:
        response = self.request(url, method=method, headers=headers, data=data)
        try:
            return json.loads(response.body)
        except (ValueError, UnicodeDecodeError):
            raise PublisherError("API response was not valid JSON") from None


def github_headers(token: str | None) -> dict[str, str]:
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        headers["Authorization"] = "Bearer " + token
    return headers


def github_json(client: HttpClient, path: str, token: str | None) -> Any:
    if not path.startswith(f"/repos/{REPOSITORY}/"):
        raise PublisherError("GitHub API request escaped the fixed repository")
    return client.json(GITHUB_API + path, headers=github_headers(token))


def positive_integer(value: Any, label: str) -> int:
    if isinstance(value, bool) or not re.fullmatch(r"[1-9][0-9]*", str(value)):
        raise PublisherError(f"{label} must be a positive integer")
    return int(value)


def validate_review_run(run: dict) -> None:
    if not isinstance(run, dict):
        raise PublisherError("GitHub did not return a workflow run")
    positive_integer(run.get("id"), "Review run ID")
    if str(run.get("path", "")).split("@", 1)[0] != EXPECTED_WORKFLOW:
        raise PublisherError("Run is not the expected Learning Lab review workflow")
    if run.get("event") != "pull_request" or run.get("status") != "completed":
        raise PublisherError("Review run must be a completed pull_request run")
    for field in ("repository", "head_repository"):
        if not isinstance(run.get(field), dict) or run[field].get("full_name") != REPOSITORY:
            raise PublisherError("Review run must originate in the fixed portfolio repository")
    if not SHA_PATTERN.fullmatch(str(run.get("head_sha", ""))):
        raise PublisherError("Review run has no valid source commit SHA")
    if run.get("conclusion") not in ("success", "failure"):
        raise PublisherSkip("Review conclusion is neither success nor failure; no evidence will be published")


def validate_pull_request(run: dict, pr: dict, *, automatic: bool = False) -> str:
    if not isinstance(pr, dict):
        raise PublisherError("GitHub did not return a pull request")
    positive_integer(pr.get("number"), "Pull request number")
    for field in ("head", "base"):
        part = pr.get(field)
        repository = part.get("repo") if isinstance(part, dict) else None
        if not isinstance(repository, dict) or repository.get("full_name") != REPOSITORY:
            raise PublisherError("Pull request source and target must be the portfolio repository")
    def ineligible(message: str) -> None:
        # Automatic workflow_run events include legitimate reviews that have no KAN
        # screenshots. Explicit manual targets must still report a useful error.
        raise (PublisherSkip if automatic else PublisherError)(message)

    if pr["head"].get("sha") != run["head_sha"]:
        ineligible("Pull request has moved beyond this review SHA; select a review of its current head")
    if pr.get("draft") is True:
        ineligible("Pull request is a draft; no Jira screenshot evidence will be published")
    match = re.match(r"^(KAN-[1-9][0-9]*)(?=$|[\s:\-\u2013\u2014])", str(pr.get("title", "")))
    if not match:
        ineligible("Pull request title must start with a canonical uppercase KAN-<number> Jira key")
    return match.group(1)


def parse_timestamp(value: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError()
        return parsed
    except (ValueError, AttributeError, TypeError):
        raise PublisherError("Artifact has no valid expiration timestamp") from None


def validate_artifact(artifact: dict, pr_number: int, head_sha: str,
                      now: datetime | None = None) -> None:
    if not isinstance(artifact, dict):
        raise PublisherError("GitHub did not return valid artifact metadata")
    expected = f"lab-review-pr-{pr_number}-{head_sha}"
    if artifact.get("name") != expected:
        raise PublisherError("Artifact name does not match the verified pull request and SHA")
    positive_integer(artifact.get("id"), "Artifact ID")
    if artifact.get("expired") is not False or parse_timestamp(artifact.get("expires_at")) <= (now or datetime.now(timezone.utc)):
        raise PublisherError("Review artifact has expired")
    size = positive_integer(artifact.get("size_in_bytes"), "Artifact size")
    if size > MAX_ZIP_BYTES:
        raise PublisherError("Review artifact exceeds the archive size limit")
    linked_run = artifact.get("workflow_run") or {}
    if linked_run and linked_run.get("head_sha") != head_sha:
        raise PublisherError("Artifact source SHA differs from the verified review run")


def safe_download_host(url: str) -> bool:
    try:
        parsed = urllib.parse.urlsplit(url)
        host = parsed.hostname or ""
        return (parsed.scheme == "https" and not parsed.username and not parsed.password
                and parsed.port in (None, 443) and not parsed.fragment
                and (host == "github.com" or host == "objects.githubusercontent.com"
                     or host.endswith(".blob.core.windows.net")
                     or host.endswith(".actions.githubusercontent.com")))
    except ValueError:
        return False


def download_archive(client: HttpClient, artifact_id: int, token: str | None) -> bytes:
    url = f"{GITHUB_API}/repos/{REPOSITORY}/actions/artifacts/{artifact_id}/zip"
    headers = github_headers(token)
    for redirect_count in range(5):
        response = client.request(url, headers=headers, max_bytes=MAX_ZIP_BYTES, allow_redirect_status=True)
        if response.status == 200:
            return response.body
        location = response.headers.get("location", "")
        redirected = urllib.parse.urljoin(url, location)
        if response.status not in (301, 302, 303, 307, 308) or not location or not safe_download_host(redirected):
            raise PublisherError("Artifact download returned an unexpected redirect destination")
        url = redirected
        # Signed storage URLs receive no GitHub or Jira Authorization header.
        headers = {}
    raise PublisherError("Artifact download exceeded the redirect limit")


def validate_png(data: bytes) -> None:
    if len(data) > MAX_PNG_BYTES or not data.startswith(PNG_SIGNATURE):
        raise PublisherError("Screenshot is not a permitted PNG")
    offset, ihdr, palette, idat, ended, idat_closed = 8, None, False, [], False, False
    while offset < len(data):
        if offset + 12 > len(data):
            raise PublisherError("PNG contains a truncated chunk")
        length = struct.unpack_from(">I", data, offset)[0]
        kind = data[offset + 4:offset + 8]
        end = offset + 12 + length
        if end > len(data) or not re.fullmatch(rb"[A-Za-z]{4}", kind) or kind[2] & 32:
            raise PublisherError("PNG has an invalid chunk")
        payload = data[offset + 8:offset + 8 + length]
        expected_crc = struct.unpack_from(">I", data, offset + 8 + length)[0]
        if (binascii.crc32(kind + payload) & 0xFFFFFFFF) != expected_crc:
            raise PublisherError("PNG chunk checksum failed")
        if ihdr is None and kind != b"IHDR":
            raise PublisherError("PNG must begin with IHDR")
        if kind == b"IHDR":
            if ihdr is not None or length != 13:
                raise PublisherError("PNG has an invalid IHDR")
            ihdr = struct.unpack(">IIBBBBB", payload)
            width, height, depth, color, compression, filtering, interlace = ihdr
            allowed_depths = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}
            if (not width or not height or width > 8192 or height > 8192
                    or width * height > MAX_PNG_PIXELS
                    or depth not in allowed_depths.get(color, ())
                    or compression != 0 or filtering != 0 or interlace != 0):
                raise PublisherError("PNG dimensions, color format, or interlacing are not permitted")
        elif kind == b"PLTE":
            if palette or idat or not length or length % 3 or length > 768:
                raise PublisherError("PNG palette is invalid")
            palette = True
        elif kind == b"IDAT":
            if idat_closed:
                raise PublisherError("PNG image chunks are not contiguous")
            idat.append(payload)
        elif kind == b"IEND":
            if length or end != len(data) or not idat:
                raise PublisherError("PNG has an invalid ending")
            ended = True
        elif kind in (b"acTL", b"fcTL", b"fdAT") or not (kind[0] & 32):
            raise PublisherError("PNG has unsupported critical or animated image chunks")
        if idat and kind != b"IDAT":
            idat_closed = True
        offset = end
    if not ended or ihdr is None:
        raise PublisherError("PNG is incomplete")
    width, height, depth, color, *_ = ihdr
    if color == 3 and not palette:
        raise PublisherError("Indexed PNG has no palette")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]
    row_bytes = (width * channels * depth + 7) // 8
    decoded_bytes = (row_bytes + 1) * height
    if decoded_bytes > MAX_DECODED_BYTES:
        raise PublisherError("PNG expands beyond the decoded image size limit")
    try:
        decoder = zlib.decompressobj()
        raw = decoder.decompress(b"".join(idat), decoded_bytes + 1)
    except zlib.error:
        raise PublisherError("PNG image data is not valid deflate data") from None
    if (len(raw) != decoded_bytes or not decoder.eof or decoder.unused_data
            or decoder.unconsumed_tail or any(raw[i] > 4 for i in range(0, len(raw), row_bytes + 1))):
        raise PublisherError("PNG image data does not match its declared dimensions")


def read_screenshots(archive_bytes: bytes) -> dict[str, bytes]:
    if not archive_bytes or len(archive_bytes) > MAX_ZIP_BYTES:
        raise PublisherError("Review archive is empty or too large")
    screenshots: dict[str, bytes] = {}
    total = 0
    try:
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
            entries = archive.infolist()
            if len(entries) > len(ALLOWED_PNG_NAMES) + 1:
                raise PublisherError("Review archive contains too many entries")
            for entry in entries:
                name = entry.filename
                if entry.is_dir() and name == "review-evidence/":
                    continue
                if name.startswith("review-evidence/"):
                    name = name[len("review-evidence/"):]
                mode = entry.external_attr >> 16
                if (name not in ALLOWED_PNG_NAMES or name in screenshots or entry.flag_bits & 1
                        or (stat.S_IFMT(mode) not in (0, stat.S_IFREG))
                        or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise PublisherError("Review archive contains an unsafe, duplicate, or unexpected file")
                if not entry.file_size or entry.file_size > MAX_PNG_BYTES:
                    raise PublisherError("Screenshot exceeds its permitted size or is empty")
                total += entry.file_size
                if total > MAX_TOTAL_PNG_BYTES:
                    raise PublisherError("Screenshots exceed the total permitted size")
                with archive.open(entry) as stream:
                    data = stream.read(MAX_PNG_BYTES + 1)
                if len(data) != entry.file_size or len(data) > MAX_PNG_BYTES:
                    raise PublisherError("Screenshot size differs from the archive metadata")
                validate_png(data)
                screenshots[name] = data
    except (zipfile.BadZipFile, RuntimeError, EOFError, zlib.error, NotImplementedError):
        raise PublisherError("Review archive is corrupt or uses an unsupported ZIP format") from None
    if not screenshots:
        raise PublisherError("Review artifact contains no allowed screenshots")
    return screenshots


def attachment_filename(pr_number: int, head_sha: str, name: str) -> str:
    positive_integer(pr_number, "Pull request number")
    if not SHA_PATTERN.fullmatch(head_sha) or name not in ALLOWED_PNG_NAMES:
        raise PublisherError("Cannot name an unverified screenshot")
    return f"kan-review-pr-{pr_number}-{head_sha}-{name}"


def prepare_evidence(run_id: int, token: str | None, client: HttpClient | None = None,
                     *, automatic: bool = False) -> dict:
    client = client or HttpClient()
    run_id = positive_integer(run_id, "REVIEW_RUN_ID")
    run = github_json(client, f"/repos/{REPOSITORY}/actions/runs/{run_id}", token)
    validate_review_run(run)
    if run["id"] != run_id:
        raise PublisherError("GitHub returned a different review run")
    workflow_id = positive_integer(run.get("workflow_id"), "Workflow ID")
    workflow = github_json(client, f"/repos/{REPOSITORY}/actions/workflows/{workflow_id}", token)
    if workflow.get("path") != EXPECTED_WORKFLOW:
        raise PublisherError("Review workflow ID has an unexpected source path")
    associations = run.get("pull_requests") or []
    if not associations:
        associations = github_json(client, f"/repos/{REPOSITORY}/commits/{run['head_sha']}/pulls?per_page=100", token)
    if not isinstance(associations, list):
        raise PublisherError("GitHub returned no valid pull request association")
    if not all(isinstance(item, dict) for item in associations):
        raise PublisherError("GitHub returned malformed pull request associations")
    numbers = {positive_integer(item.get("number"), "Associated pull request number") for item in associations}
    if len(numbers) != 1:
        raise PublisherError("Review run must have exactly one unambiguous associated pull request")
    pr_number = numbers.pop()
    pr = github_json(client, f"/repos/{REPOSITORY}/pulls/{pr_number}", token)
    if not isinstance(pr, dict) or pr.get("number") != pr_number:
        raise PublisherError("GitHub returned a different pull request than the review association")
    jira_key = validate_pull_request(run, pr, automatic=automatic)
    expected_name = f"lab-review-pr-{pr_number}-{run['head_sha']}"
    matching = []
    for page in range(1, 11):
        result = github_json(client, f"/repos/{REPOSITORY}/actions/runs/{run_id}/artifacts?per_page=100&page={page}", token)
        artifacts = result.get("artifacts")
        if not isinstance(artifacts, list):
            raise PublisherError("GitHub returned no artifact list")
        matching.extend(item for item in artifacts if item.get("name") == expected_name)
        if len(artifacts) < 100:
            break
    else:
        raise PublisherError("Review run exceeds the artifact pagination limit")
    if len(matching) != 1:
        raise PublisherError("Expected exactly one PNG review artifact for this PR and source SHA; it may be missing or expired")
    artifact = matching[0]
    validate_artifact(artifact, pr_number, run["head_sha"])
    if (artifact.get("workflow_run") or {}).get("id", run_id) != run_id:
        raise PublisherError("Artifact belongs to a different review run")
    archive = download_archive(client, artifact["id"], token)
    digest = artifact.get("digest")
    if digest and digest != "sha256:" + hashlib.sha256(archive).hexdigest():
        raise PublisherError("Artifact archive checksum differs from GitHub metadata")
    files = read_screenshots(archive)
    manifest = {
        "schema_version": 1, "repository": REPOSITORY, "jira_key": jira_key,
        "review_run_id": run_id, "review_conclusion": run.get("conclusion"),
        "review_url": f"https://github.com/{REPOSITORY}/actions/runs/{run_id}",
        "pr_number": pr_number, "pr_url": f"https://github.com/{REPOSITORY}/pull/{pr_number}",
        "head_sha": run["head_sha"], "artifact_id": artifact["id"],
        "artifact_name": artifact["name"],
        "artifact_url": f"https://github.com/{REPOSITORY}/actions/runs/{run_id}/artifacts/{artifact['id']}",
        "files": [{"source_name": name, "filename": attachment_filename(pr_number, run["head_sha"], name),
                   "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                  for name, data in sorted(files.items())],
    }
    return {"manifest": manifest, "files": files}


def write_prepared(evidence: dict, directory: str | Path) -> None:
    output = Path(directory)
    output.mkdir(parents=True, exist_ok=True)
    for item in evidence["manifest"]["files"]:
        target = output / item["filename"]
        if target.is_symlink():
            raise PublisherError("Prepared screenshot path must not be a symbolic link")
        target.write_bytes(evidence["files"][item["source_name"]])
    manifest_path = output / "manifest.json"
    if manifest_path.is_symlink():
        raise PublisherError("Manifest path must not be a symbolic link")
    manifest_path.write_text(json.dumps(evidence["manifest"], indent=2) + "\n", encoding="utf-8")


def validate_jira_base_url(url: str) -> str:
    try:
        parsed = urllib.parse.urlsplit(url)
        path = parsed.path.rstrip("/")
        allowed = ((parsed.hostname == "giorgi1997arabuli.atlassian.net" and path == "")
                   or (parsed.hostname == "api.atlassian.com" and path == f"/ex/jira/{JIRA_CLOUD_ID}"))
        if (parsed.scheme != "https" or parsed.port not in (None, 443) or parsed.username
                or parsed.password or parsed.query or parsed.fragment or not allowed):
            raise ValueError()
    except (ValueError, TypeError):
        raise PublisherError("JIRA_BASE_URL must be the fixed Jira site or its fixed scoped Atlassian gateway") from None
    return f"https://{parsed.hostname}{path}"


def multipart_body(filename: str, data: bytes) -> tuple[bytes, str]:
    boundary = "portfolio-review-" + uuid.uuid4().hex
    prefix = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
              "Content-Type: image/png\r\n\r\n").encode("ascii")
    return prefix + data + f"\r\n--{boundary}--\r\n".encode("ascii"), f"multipart/form-data; boundary={boundary}"


def jira_attachments(client: HttpClient, url: str, headers: dict) -> list[dict]:
    issue = client.json(url + "?fields=attachment", headers=headers)
    attachments = (issue.get("fields") or {}).get("attachment")
    if not isinstance(attachments, list):
        raise PublisherError("Jira did not return attachment metadata; check issue and attachment permissions")
    return attachments


def existing_attachment(attachments: list[dict], filename: str, size: int) -> dict | None:
    matches = [item for item in attachments if item.get("filename") == filename]
    if not matches:
        return None
    if len(matches) != 1 or matches[0].get("size") != size or matches[0].get("mimeType") != "image/png":
        raise PublisherError("Jira has conflicting attachment metadata for a deterministic screenshot filename")
    return matches[0]


def publish_evidence(evidence: dict, email: str, token: str,
                     base_url: str = DEFAULT_JIRA_BASE_URL,
                     client: HttpClient | None = None) -> dict:
    if not email or not token:
        raise PublisherError("JIRA_EMAIL and JIRA_API_TOKEN are required for publishing")
    client = client or HttpClient()
    base_url = validate_jira_base_url(base_url)
    manifest = evidence["manifest"]
    jira_key = manifest["jira_key"]
    if not re.fullmatch(r"KAN-[1-9][0-9]*", jira_key):
        raise PublisherError("Jira issue key is not canonical")
    credentials = base64.b64encode((email + ":" + token).encode("utf-8")).decode("ascii")
    headers = {"Authorization": "Basic " + credentials, "Accept": "application/json"}
    issue_url = f"{base_url}/rest/api/3/issue/{jira_key}"
    attachments = jira_attachments(client, issue_url, headers)
    result = {"jira_key": jira_key, "uploaded": [], "skipped": []}
    if not manifest["files"]:
        raise PublisherError("No screenshots are prepared for publishing")
    for item in manifest["files"]:
        data = evidence["files"][item["source_name"]]
        expected_name = attachment_filename(manifest["pr_number"], manifest["head_sha"], item["source_name"])
        if (item["filename"] != expected_name or item["size"] != len(data)
                or item["sha256"] != hashlib.sha256(data).hexdigest()):
            raise PublisherError("Prepared screenshot differs from its manifest")
        validate_png(data)
        if existing_attachment(attachments, item["filename"], len(data)):
            result["skipped"].append(item["filename"])
            continue
        body, content_type = multipart_body(item["filename"], data)
        upload_headers = {**headers, "Content-Type": content_type, "X-Atlassian-Token": "no-check"}
        try:
            created = client.json(issue_url + "/attachments", method="POST", headers=upload_headers, data=body)
        except PublisherError as error:
            if (isinstance(error, HttpFailure) and error.status is not None
                    and error.status < 500 and error.status not in (408, 429)):
                raise
            # Never repeat an ambiguous POST. A successful upload may have lost its response.
            attachments = jira_attachments(client, issue_url, headers)
            if not existing_attachment(attachments, item["filename"], len(data)):
                raise PublisherError("Jira upload outcome is unconfirmed and the attachment is not visible; retry the publisher later to reconcile") from None
            result["uploaded"].append(item["filename"])
            continue
        if not isinstance(created, list) or not existing_attachment(created, item["filename"], len(data)):
            raise PublisherError("Jira upload response did not confirm the expected PNG attachment")
        attachments.extend(created)
        result["uploaded"].append(item["filename"])
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", metavar="DIR", help="Only validate GitHub evidence and write PNGs plus manifest.json; no Jira credentials needed")
    parser.add_argument("--automatic", action="store_true", help="Skip unrelated, draft, or superseded PR reviews instead of failing; use for workflow_run events only")
    args = parser.parse_args(argv)
    try:
        run_id = positive_integer(os.environ.get("REVIEW_RUN_ID", ""), "REVIEW_RUN_ID")
        if not args.prepare and (not os.environ.get("JIRA_EMAIL") or not os.environ.get("JIRA_API_TOKEN")):
            raise PublisherError("JIRA_EMAIL and JIRA_API_TOKEN are required for publishing")
        evidence = prepare_evidence(run_id, os.environ.get("GH_TOKEN"), automatic=args.automatic)
        if args.prepare:
            write_prepared(evidence, args.prepare)
            print(json.dumps({"prepared": len(evidence["manifest"]["files"]), "jira_key": evidence["manifest"]["jira_key"], "review_run_id": run_id}))
        else:
            result = publish_evidence(evidence, os.environ["JIRA_EMAIL"], os.environ["JIRA_API_TOKEN"],
                                      os.environ.get("JIRA_BASE_URL", DEFAULT_JIRA_BASE_URL))
            print(json.dumps(result))
        return 0
    except PublisherSkip as skipped:
        print(json.dumps({"skipped": str(skipped)}))
        return 0
    except (PublisherError, OSError) as error:
        message = str(error) if isinstance(error, PublisherError) else "Local evidence files could not be read or written"
        print("Screenshot publisher: " + message, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
