/** With Vite on port 5200, run node tools/venue-sounds.cjs [port]. Uses the same Playwright setup as picker.cjs. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const open = screen => page.goto('http://127.0.0.1:' + (process.argv[2] || 5200) + '/dev/ui.html?norec&c=beodeul&screen=' + screen);
  await open('circuits');
  const errors = await page.evaluate(async () => {
    const { CIRCUITS } = await import('/src/track/circuits.ts');
    const errors = [], starts = [];
    const rate = 32000, ctx = new OfflineAudioContext(1, rate, rate);
    const rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
    for (const { id } of CIRCUITS) {
      const response = await fetch('/venues/' + id + '.mp3');
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      const x = buffer.getChannelData(0);
      const first = rms(x.subarray(0, rate * 0.18));
      if (Math.abs(buffer.duration - 0.5) > 0.03) errors.push(id + ' must last about half a second');
      if (rms(x.subarray(0, rate * 0.04)) < 0.02 || first < 0.04) errors.push(id + ' starts too late');
      // Only a faint tail should remain after 400 ms, even when a cue rings.
      if (rms(x.subarray(rate * 0.4)) > first * 0.1 || rms(x.subarray(-rate * 0.05)) > 0.002) {
        errors.push(id + ' must decay before the end');
      }
      // A shared drum under different field recordings survived the distinct-file test.
      // Average 4 ms blocks to isolate the low end and compare the first 140 ms across maps.
      const low = Array.from({ length: 35 }, (_, i) => x.slice(128 * i, 128 * (i + 1)).reduce((s, v) => s + v, 0) / 128);
      for (const prev of starts) {
        const similarity = low.reduce((s, v, i) => s + v * prev.low[i], 0) / (low.length * rms(low) * rms(prev.low));
        if (similarity > 0.85) errors.push(id + ' and ' + prev.id + ' share the same onset');
      }
      starts.push({ id, low });
    }
    return errors;
  });
  const sounds = () => page.evaluate(() => window.__log.splice(0).filter(x => /^(snd|venue) /.test(x)));
  await sounds();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await page.mouse.move(10, 10);
  await page.hover('[data-id="spa"]');
  await page.dispatchEvent('[data-id="sarab"]', 'pointerdown', { pointerType: 'touch' });
  const cards = await sounds();
  await page.keyboard.press('Enter');
  const confirm = await sounds();
  await open('gp');
  await page.focus('.opt[aria-label="서킷"]');
  await sounds();
  await page.keyboard.press('ArrowRight');
  const row = await sounds();
  await page.focus('.opt[aria-label="날씨"]');
  await page.keyboard.press('ArrowRight');
  const weather = await sounds();
  await open('circuits&m=practice');
  await sounds();
  await page.evaluate(() => window.ui.nav('right'));
  const pad = await sounds();
  await page.mouse.move(10, 10);
  await page.hover('[data-id="yard"]');
  const yard = await sounds();
  assert.deepEqual({ errors, cards, row, weather, confirm, pad, yard }, {
    errors: [], cards: ['marea', 'hanbit', 'spa', 'sarab'].map(id => 'venue ["' + id + '"]'),
    row: ['venue ["marea"]'], weather: ['snd ["toggle"]'],
    confirm: ['venue [null]', 'snd ["sweep"]'], pad: ['venue ["marea"]'], yard: ['venue ["yard"]', 'snd ["move"]'],
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try { await check(browser); console.log('Venue clips and navigation sounds OK'); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
