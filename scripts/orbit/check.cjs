// Optional browser regression check. Pass a running site URL and use Playwright's Chromium.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = process.argv[2] || 'http://localhost:4321';
const shop = 'https://www.keychron.com/?ref=kayber';

async function check(browser, mobile) {
  const page = await browser.newPage({
    viewport: { width: mobile ? 360 : 1280, height: 900 },
    hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  });
  page.setDefaultTimeout(5000);
  await page.goto(origin, {waitUntil: 'domcontentloaded'});
  const orbit = page.locator('.hero #orbit');
  const card = orbit.locator('.views');
  const key = orbit.getByRole('button', { name: 'Kayber' });
  await orbit.scrollIntoViewIfNeeded();
  assert.ok(!await card.isVisible());
  if (mobile) {
    await key.tap();
  } else {
    // Sample the same icon at the front and back of its path.
    const widths = await key.evaluate(el => {
      const sky = el.closest('.sky');
      sky.style.animation = 'none';
      const sizes = [270, 90].map(angle => {
        sky.style.setProperty('--turn', 'calc(' + angle + 'deg - ' + el.style.getPropertyValue('--phase') + ')');
        return el.getBoundingClientRect().width;
      });
      return sizes;
    });
    assert.ok(widths[1] > widths[0] * 1.5);
    await key.hover();
  }
  await card.waitFor();
  assert.equal(await card.locator('.partner a').getAttribute('href'), shop);
  const box = await card.boundingBox();
  const icon = await key.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
  assert.ok(Math.min(Math.abs(icon.y - box.y - box.height), Math.abs(box.y - icon.y - icon.height)) < 14);
  await key.focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowRight');
    const target = await orbit.locator('[aria-expanded=true]').getAttribute('aria-controls');
    await page.keyboard.press('Tab');
    assert.equal(await card.locator('section:has(.action:focus)').getAttribute('id'), target);
    await page.keyboard.press('Shift+Tab');
  }
  await page.keyboard.press('Escape');
  assert.ok(!await card.isVisible());
  await page.goto(new URL('/projects/', origin).href, {waitUntil: 'domcontentloaded'});
  assert.equal(await page.locator('.partner a').getAttribute('href'), shop);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    await check(browser, false);
    await check(browser, true);
    console.log('Orbit checks passed');
  } finally {
    await browser.close();
  }
})();
