# Pocket arcade

Two static, mobile-first games. Khinkali Stack runs at https://stack.giorgi.app/ and One More Stop at https://minibus.giorgi.app/. Both use Canvas 2D, vector artwork, system fonts and Vite. There are no runtime dependencies, accounts, ads, tracking requests, or paid services. Optional Web Audio effects start only after opting in. Best scores are local to the browser/device and storage failures do not prevent play.

## Play

Khinkali: tap the canvas/button or press Space to drop one dumpling at a time. The plate moves while the dumpling falls. Land within the top dumpling's support zone and keep the tower's center of mass above the plate. Centered drops count as perfect. Speed increases with height and the camera follows the tower.

Minibus: hold the canvas/button or Space to accelerate, release to brake. Stop within 38 world units of a stop at speed 12 or less for 0.65 seconds to board the waiting passengers. The green curb zone accounts for the bus width. Eight stops, 75 seconds, three missed stops end a shift. The route carries 28 passengers. Braking is gradual, so release before reaching the zone. Pointer cancellation, lost pointer capture and loss of window focus release the accelerator.

P or the Pause button pauses either game. Switching tabs or losing focus pauses automatically; resuming is explicit. Sound defaults off. Restart begins a clean game but retains best score.

## Build and test

From the repository root:

```sh
npx nx build khinkali-stack
npx nx build one-more-stop
npx nx test khinkali-stack
npx nx test one-more-stop
node scripts/mobile-games-browser.cjs
```

The Node tests exercise physics, support/center-of-mass failure, duplicate drops, boarding, misses, shift completion and expiry. The production-bundle Chromium suite drives the real controls with a virtual clock, checks scoring, failure/retry, pause/resume, persistence, blocked storage, touch contexts, sound toggles, 320px/390px/landscape layouts, canonical links, CSP and browser/resource errors. Set CHROME_PATH and PLAYWRIGHT_MODULE if needed. Set STACK_URL and MINIBUS_URL to run the same suite over public HTTPS. Captures are saved under /tmp.

`nx serve khinkali-stack` uses port 4212; `nx serve one-more-stop` uses 4213. Shared shell/styles/platform helpers live in apps/arcade-shared. Pure engine modules can be imported by native Node tests.

## Deployment

Builds run off the production server. `python3 scripts/package-mobile-games.py` produces the static release archive. The mobile-games-deploy workflow downloads a commit-pinned, checksum-verified archive using existing droplet SSH secrets, then runs the scoped installer. It creates two Nginx hosts and a separate renewable TLS certificate. The installer checks the expected server, backs up its two Nginx configurations, switches an atomic release symlink and rolls back configuration/release on failure. It does not change existing app processes or databases.

DNS consists of stack and minibus A records to the existing 138.68.64.163 droplet. Public Chromium play-throughs run after install. Only after those checks pass does the reusable portfolio workflow publish the ten-app gallery, using its separately pinned tested archive. Preserve these pins when updating unrelated apps. Source changes need rebuilt, verified artifacts before updating pins.
