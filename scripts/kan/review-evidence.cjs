const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { learningLessons } = require(path.resolve('apps/angular-compiler-ui/src/app/lessons.ts'));

async function main() {
  const output = process.env.EVIDENCE_DIR || 'review-evidence';
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(process.env.LAB_URL || 'http://127.0.0.1:3392');
    const lessons = page.getByRole('navigation', { name: 'Learning lessons' });
    await lessons.waitFor();
    const index = learningLessons.findIndex(lesson => lesson.id === 'check-or-change');
    if (index < 0) {
      assert.notEqual(process.env.EXPECT_CHECK_OR_CHANGE, 'true', 'KAN-1 requires the Check or Change? lesson');
      await page.screenshot({ path: path.join(output, 'learning-lab.png') });
      return;
    }
    await lessons.getByRole('button').nth(index).click();
    const experiment = page.frameLocator('iframe[title="Live Angular preview"]').locator('app-demo');
    await experiment.locator('#increment-left').click();
    await experiment.locator('#default-run').getByText('Checked: App, Left, Right', { exact: true }).waitFor();
    await experiment.locator('#default-run').getByText('Updated text: Left counter text', { exact: true }).waitFor();
    const capture = name => experiment.screenshot({ path: path.join(output, name) });
    await capture('01-default.png');
    await experiment.locator('#switch-onpush').click();
    await experiment.locator('#increment-left').click();
    await experiment.locator('#onpush-run').getByText('Checked: App, Left', { exact: true }).waitFor();
    await experiment.locator('#onpush-run').getByText('Updated text: Left counter text', { exact: true }).waitFor();
    assert.equal(await experiment.locator('#count-right').innerText(), '0');
    assert.equal(await experiment.locator('#component-tree .checked').count(), 2);
    await capture('02-onpush.png');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
