const { chromium } = require('C:/Users/loisf/AppData/Local/Temp/claude/21579edba631aea7/3feb4513-339e-4382-8aa4-47c0478d70da/scratchpad/pw/node_modules/playwright');
const path = require('path');
const url = 'file:///' + path.resolve(__dirname, 'scene.html').replace(/\\/g, '/');
(async () => {
  const browser = await chromium.launch();
  // Still image
  const p = await browser.newPage({ viewport: { width: 1280, height: 769 }, deviceScaleFactor: 1 });
  await p.goto(url + '?still=1');
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.resolve(__dirname, 'order-bot-screenshot.png') });
  await p.close();
  // Recording
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 769 }, recordVideo: { dir: path.resolve(__dirname, 'raw'), size: { width: 1280, height: 769 } } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction('window.__done === true', null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  console.log('recorded seconds ~', ((Date.now() - t0) / 1000).toFixed(1));
  await ctx.close();
  await browser.close();
})();
