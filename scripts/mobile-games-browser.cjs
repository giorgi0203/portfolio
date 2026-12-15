const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const policy =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const fixtures = [];
async function serve(name) {
  const root = path.resolve('dist/apps/' + name),
    mime = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.xml': 'application/xml',
      '.txt': 'text/plain',
    };
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://localhost'),
        file = path.resolve(
          root,
          '.' +
            (u.pathname === '/'
              ? '/index.html'
              : decodeURIComponent(u.pathname)),
        );
      if (!file.startsWith(root + path.sep)) throw Error();
      const body = await fs.readFile(file);
      res.writeHead(200, {
        'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
        'Content-Security-Policy': policy,
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fixtures.push(server);
  return 'http://127.0.0.1:' + server.address().port;
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox'],
  });
  try {
    for (const [name, env, title] of [
      ['khinkali-stack', 'STACK_URL', 'Khinkali Stack'],
      ['one-more-stop', 'MINIBUS_URL', 'One More Stop'],
    ]) {
      const base = process.env[env] || (await serve(name));
      const context = await browser.newContext({
          viewport: { width: 1440, height: 1000 },
          reducedMotion: 'reduce',
        }),
        page = await context.newPage(),
        errors = [],
        failed = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('response', (r) => {
        if (r.status() >= 400) failed.push(r.url());
      });
      await page.clock.install();
      await page.goto(base);
      await page
        .getByRole('button', { name: /Let’s stack|Start your shift/ })
        .waitFor();
      await page.screenshot({
        path: '/tmp/' + name + '-desktop.png',
        fullPage: true,
      });
      assert.match(await page.title(), new RegExp(title));
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      const expectedHost = name === 'khinkali-stack' ? 'stack' : 'minibus';
      assert.equal(
        await page.locator('link[rel=canonical]').getAttribute('href'),
        'https://' + expectedHost + '.giorgi.app/',
      );
      await page.locator('#start').click();
      await page.locator('#game').focus();
      if (name === 'khinkali-stack') {
        await page.keyboard.press('Space');
        await page.clock.runFor(1000);
        assert.equal(await page.locator('#score').textContent(), '1');
        await page.screenshot({
          path: '/tmp/' + name + '-playing.png',
          fullPage: true,
        });
        await page.getByRole('button', { name: 'Pause', exact: true }).click();
        const score = await page.locator('#score').textContent();
        await page.clock.runFor(5000);
        assert.equal(await page.locator('#score').textContent(), score);
        assert.equal(
          await page.locator('#overlay-title').textContent(),
          'Let it simmer.',
        );
        await page.getByRole('button', { name: 'Keep stacking →' }).click();
        await page.locator('#action').click();
        await page.clock.runFor(1000);
        await page.getByRole('button', { name: 'One more plate →' }).waitFor();
        assert.equal(await page.locator('#best').textContent(), '1');
        await page.reload();
        assert.equal(await page.locator('#best').textContent(), '1');
      } else {
        await page.keyboard.down('Space');
        await page.clock.runFor(2600);
        await page.keyboard.up('Space');
        await page.clock.runFor(2600);
        assert.equal(await page.locator('#score').textContent(), '2');
        await page.screenshot({
          path: '/tmp/' + name + '-playing.png',
          fullPage: true,
        });
        await page.keyboard.press('KeyP');
        await page.clock.runFor(4000);
        assert.equal(
          await page.locator('#overlay-title').textContent(),
          'A quick pit stop.',
        );
        await page.keyboard.press('KeyP');
        await page.locator('#game').focus();
        await page.keyboard.down('Space');
        await page.clock.runFor(18000);
        await page.keyboard.up('Space');
        await page.getByRole('button', { name: 'One more shift →' }).waitFor();
        assert.match(
          await page.locator('#overlay-copy').textContent(),
          /Three stops/,
        );
        assert.equal(await page.locator('#best').textContent(), '2');
        await page.locator('#start').click();
        assert.equal(await page.locator('#score').textContent(), '0');
        // A pointer cancellation or lost capture must release the accelerator.
        await page
          .locator('#action')
          .dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch' });
        await page
          .locator('#action')
          .dispatchEvent('pointercancel', {
            pointerId: 1,
            pointerType: 'touch',
          });
        assert.ok(
          !(await page.locator('#action').getAttribute('class')).includes(
            'pressed',
          ),
        );
      }
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 320, height: 568 },
        { width: 844, height: 390 },
      ]) {
        await page.setViewportSize(viewport);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        assert.ok(
          await page
            .locator('#action')
            .evaluate((e) => e.getBoundingClientRect().height >= 44),
        );
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: '/tmp/' + name + '-mobile.png',
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Sound', exact: true }).click();
      assert.equal(
        await page.locator('#sound').getAttribute('aria-pressed'),
        'true',
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
      await context.close();
      // Storage failures must not prevent a phone in private mode from playing.
      const privateContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      await privateContext.addInitScript(() => {
        Storage.prototype.getItem = () => {
          throw Error('blocked');
        };
        Storage.prototype.setItem = () => {
          throw Error('blocked');
        };
      });
      const touch = await privateContext.newPage();
      await touch.goto(base);
      await touch.locator('#start').tap();
      await touch.locator('#action').tap();
      assert.equal(await touch.locator('#overlay').isVisible(), false);
      await privateContext.close();
      console.log(
        'PASS ' +
          title +
          ': real play, scoring, failure/retry, pause/resume, saved best, private storage, touch, sound, responsive layouts, CSP and no browser/resource errors',
      );
    }
  } finally {
    await browser.close();
    for (const s of fixtures) s.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
