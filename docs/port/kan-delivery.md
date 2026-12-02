# KAN delivery

[Open KAN Delivery in Port](https://app.port.io/org_wW5l4Ouh44RDGdOF/kan_delivery). The tracker refreshes every ten minutes and can be run manually. It matches portfolio issues titled `KAN-<number>` to PR closing references or the key in the title or branch. The Copilot activity column comes from GitHub's start and finish events. Open the session or PR timeline for detailed logs. The CI and Playwright columns refer to the PR head commit.

## Review evidence

Mark a Learning Lab PR ready for review to run the build, unit tests and browser suite. For the Check or Change lesson the artifact contains `01-default.png` and `02-onpush.png`. GitHub retains the artifact for 14 days. The Port reporting workflow links the run on Jira and advances an eligible ticket to In Review after the review succeeds.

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
