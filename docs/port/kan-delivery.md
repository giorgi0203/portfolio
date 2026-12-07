# KAN delivery

[Open KAN Delivery in Port](https://app.port.io/org_wW5l4Ouh44RDGdOF/kan_delivery). The tracker refreshes every ten minutes and can be run manually. It matches portfolio issues titled `KAN-<number>` to PR closing references or the key in the title or branch. The Copilot activity column comes from GitHub's start and finish events. Open the session or PR timeline for detailed logs. The CI and Playwright columns refer to the PR head commit.

## Review evidence

Mark a Learning Lab PR ready for review to run the build, unit tests and browser suite. For the Check or Change lesson the artifact contains `01-default.png` and `02-onpush.png`. GitHub retains the artifact for 14 days. The Port reporting workflow links the run on Jira and advances an eligible ticket to In Review after the review succeeds.

### Jira screenshot attachments

The implementation has two parts: [the screenshot publishing workflow](../../.github/workflows/kan-jira-screenshots.yml) runs the trusted default-branch [publisher](../../scripts/kan/publish_jira_evidence.py), which validates the review artifact and uploads its PNGs to the Jira ticket. Port continues to handle review comments and Jira status transitions.

The publisher starts after **Learning Lab review evidence** completes with `success` or `failure`. Failed reviews can provide partial screenshots. Other conclusions, including `action_required`, `skipped` and `cancelled`, are skipped. A manual **Publish Learning Lab screenshots to Jira** run accepts the original review's numeric `run_id` and applies the same checks.

The source must be a completed `pull_request` run of `.github/workflows/kan-review.yml` in `giorgi0203/portfolio`, with one associated same-repository PR. The PR's current head must still match the reviewed SHA, and its title must start with a canonical uppercase `KAN-<number>` key. The publisher accepts exactly one unexpired artifact named `lab-review-pr-<PR>-<SHA>`. It validates the archive and PNG contents and allows only `learning-lab.png`, `01-default.png` and `02-onpush.png`. Limits are 32 MiB for the archive, 8 MiB per PNG and 20 MiB for all PNGs. PR code and artifact contents are treated as data; the publishing job checks out only the default branch.

### Configuration and rollout

1. Create the GitHub environment **jira-review-evidence** and restrict its deployment branches to the repository's default branch. Add `JIRA_EMAIL` and `JIRA_API_TOKEN` as environment secrets. Use a dedicated Jira API token whose account can read target KAN issues and their attachments and has **Browse Projects** and **Create Attachments** permissions. Keep the existing Port secrets in Port.
2. The default Jira base URL is `https://giorgi1997arabuli.atlassian.net`. For a scoped token, set the repository variable `JIRA_BASE_URL` to `https://api.atlassian.com/ex/jira/72524ed4-9292-454c-a9d0-b9829969fb0c`. Those are the only two accepted destinations. GitHub supplies `GH_TOKEN` automatically with `actions: read`, `contents: read` and `pull-requests: read` permissions.
3. Merge the publisher, its tests and the publishing workflow into the default branch. The `workflow_run` trigger requires the publishing workflow to exist there. Run a qualifying review or manually select an existing review run, then check the publishing run's uploaded/skipped filenames and the Jira ticket's Attachments section.

### Retry and backfill

Retry the publishing workflow for the same review `run_id` after correcting configuration or a transient API failure. Per-run concurrency serializes matching runs. Attachments use deterministic names, `kan-review-pr-<PR>-<full SHA>-<source filename>`. The publisher first reads Jira's attachment list, then skips PNGs with an existing match by name, size and PNG MIME type. Conflicting or duplicate metadata fails the run for inspection. A retry can therefore resume after only some screenshots were attached.

An upload POST is never automatically repeated. After a network failure, timeout, HTTP 408/429 or server error, the publisher rereads the attachment list once. A matching attachment confirms success; an unconfirmed result fails with instructions to retry later. This avoids immediately repeating an upload whose response may have been lost.

Backfill uses the same manual `run_id` input and requires an unexpired artifact for the PR's current head. Missing artifacts, expired artifacts and stale reviewed SHAs fail explicitly. For local inspection, set `REVIEW_RUN_ID` and optionally `GH_TOKEN`, then run `python3 scripts/kan/publish_jira_evidence.py --prepare <directory>`. This writes validated PNGs and `manifest.json` without Jira credentials or uploads. The normal command, without `--prepare`, also requires `JIRA_EMAIL` and `JIRA_API_TOKEN` and publishes to Jira.

## DigitalOcean previews

Previews serve the static Angular browser build. They have separate origins and no account or compiler API proxy. Port's **Try this PR** action runs the default branch's `kan-preview.yml`. It supports open, same-repository PRs and removes the preview on close.

The existing droplet needs three one-time settings.

1. Point the wildcard DNS record `*.preview.giorgi.app` at the droplet. Provision and renew a TLS certificate covering that wildcard. The Nginx template expects the certificate name `preview.giorgi.app`.
2. Install `deploy/kan-preview` as root-owned executable `/usr/local/bin/kan-preview`. Make `/var/www/kan-previews` writable by the existing SSH deploy user and readable by Nginx. Install `deploy/nginx/kan-preview.conf` as an additional Nginx site. Validate with `nginx -t` before reloading.
3. Set repository variable `DROPLET_HOST_FINGERPRINT` to the verified SSH host fingerprint and `KAN_PREVIEWS_ENABLED=true`. The workflow reuses the existing droplet SSH secrets. It provides the URL only after HTTPS serves the expected commit marker.

## Production reporting

The deployment workflow verifies an immutable, checksum-pinned bundle. After the deployment and both live browser suites pass, a separate workflow reads the exact source SHA from the successful droplet verification log and records it in GitHub Deployments. It enumerates merged KAN pull requests whose merge commits are contained in that release. Port uses this evidence to move eligible tickets to Done. The reporting workflow runs from the default branch and observes releases from both main and the existing release branch.

## Sentry

Create the **angular-learning-lab** Sentry project and connect it to Port. Append the resource from [sentry-mapping.yaml](sentry-mapping.yaml) to the connector's mapping. Run a resync to ingest existing groups. The Port workflow uses a stable label based on the Sentry issue ID to reuse a Jira ticket. An unresolved error affecting three or more opted-in browsers enters Refine.

Set the public `LEARNING_LAB_SENTRY_DSN` when running `python3 scripts/package-learning-lab.py` for a production release. Packaging embeds the DSN and the source SHA in that release only. Error reporting requires the visitor to enable it in the footer and respects Do Not Track and Global Privacy Control. The identifier is a random opt-in browser ID. Reports contain app bundle stack locations and omit experiment code, request data and shared URL fragments.
