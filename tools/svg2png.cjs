const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2000, height: 1500 } }); await p.goto('file://' + require('path').resolve(process.argv[2])); await p.screenshot({ path: process.argv[3] }); await b.close(); })();
