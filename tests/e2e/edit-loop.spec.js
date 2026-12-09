// The edit loop from PROJECT_PRINCIPLES.md, on a synthetic 30 s fixture:
// upload → make clips → play clips → export.
const path = require('path');
const fs = require('fs');
const { test, expect } = require('@playwright/test');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'scenes-30s-vertical.mp4');

// Collect console errors and failed requests; every test asserts none happened.
test.beforeEach(async ({ page }, testInfo) => {
  testInfo.problems = [];
  page.on('console', msg => {
    if (msg.type() === 'error') testInfo.problems.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', err => testInfo.problems.push(`pageerror: ${err.message}`));
  page.on('response', res => {
    if (res.status() >= 400) testInfo.problems.push(`${res.status()} ${res.url()}`);
  });
  page.on('requestfailed', req => {
    // <video> cancels in-flight reads of the local blob whenever it seeks; that is normal.
    if (req.url().startsWith('blob:') && req.failure()?.errorText === 'net::ERR_ABORTED') return;
    testInfo.problems.push(`request failed (${req.failure()?.errorText}): ${req.url()}`);
  });
});

test.afterEach(async ({}, testInfo) => {
  expect(testInfo.problems, 'console errors or failed requests').toEqual([]);
});

const tapOrClick = (locator, isMobile) => (isMobile ? locator.tap() : locator.click());

const uploadFixture = async page => {
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles(FIXTURE);
  await expect(page.getByText('scenes-30s-vertical.mp4').filter({ visible: true })).toBeVisible();
};

const makeClips = async (page, isMobile) => {
  await tapOrClick(page.getByRole('button', { name: 'Create starter clips' }), isMobile);
  await expect(page.getByRole('button', { name: /Play Clips/ })).toBeVisible();
};

const parseClock = text => {
  const [m, s] = text.split(':').map(Number);
  return m * 60 + s;
};

test('landing page offers one clear action and fits the screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /make your reel/i })).toBeVisible();
  await expect(page.getByText('Choose Video', { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);
});

// Known bug: the upload <input> is display:none inside a <label>, so Tab never
// reaches "Choose Video". Remove .fixme once fixed (plan Phase 3, UX lane).
test.fixme('keyboard users can reach and open the video picker', async ({ page }) => {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser', { timeout: 5_000 });
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => /choose video/i.test(document.activeElement?.closest('label, button')?.textContent || ''))) break;
  }
  await page.keyboard.press('Enter');
  await chooser;
});

test('Fast mode makes a multi-clip draft within the video length', async ({ page, isMobile }) => {
  await uploadFixture(page);
  await makeClips(page, isMobile);

  await page.getByRole('button', { name: /^export$/i }).filter({ visible: true }).click();
  const summary = page.getByText(/\d+ clips? • \d+:\d\d total/);
  await expect(summary).toBeVisible();
  const [, count, total] = (await summary.textContent()).match(/(\d+) clips? • (\d+:\d\d) total/);
  expect(Number(count)).toBeGreaterThanOrEqual(2);
  expect(parseClock(total)).toBeGreaterThan(0);
  expect(parseClock(total)).toBeLessThanOrEqual(30);
});

test('Play Clips plays and pauses', async ({ page, isMobile }) => {
  await uploadFixture(page);
  await makeClips(page, isMobile);

  await tapOrClick(page.getByRole('button', { name: /Play Clips/ }), isMobile);
  await expect(page.getByRole('button', { name: /Pause Clips/ })).toBeVisible();

  // Some <video> must actually be advancing.
  const playingTime = () =>
    page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('video')].filter(v => !v.paused).map(v => v.currentTime)));
  const t1 = await playingTime();
  await expect.poll(playingTime, { timeout: 5_000 }).toBeGreaterThan(t1 + 0.5);

  await tapOrClick(page.getByRole('button', { name: /Pause Clips/ }), isMobile);
  await expect(page.getByRole('button', { name: /Play Clips/ })).toBeVisible();
});

test('Fast Original export downloads a video of the edited length', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Export runs the same FFmpeg.wasm code on every viewport; once is enough.');
  await uploadFixture(page);
  await makeClips(page, isMobile);

  await page.getByRole('button', { name: /^export$/i }).filter({ visible: true }).click();
  const summaryText = await page.getByText(/\d+ clips? • \d+:\d\d total/).textContent();
  const editSeconds = parseClock(summaryText.match(/(\d+:\d\d) total/)[1]);

  const download = page.waitForEvent('download', { timeout: 90_000 });
  await page.getByRole('button', { name: /forge reel/i }).click();
  const file = testInfo.outputPath('export.mp4');
  await (await download).saveAs(file);

  // Read the exported duration with the browser's own decoder.
  const base64 = fs.readFileSync(file).toString('base64');
  const exportedSeconds = await page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const video = document.createElement('video');
    video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('exported file is not playable'));
    });
    return video.duration;
  }, base64);

  // Fast Original stream-copies, so cuts snap to keyframes (fixture: 1 per second).
  expect(Math.abs(exportedSeconds - editSeconds)).toBeLessThanOrEqual(1.5);
});
