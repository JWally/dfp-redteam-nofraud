#!/usr/bin/env node
/** nfd-capture.mjs — drive NoFraud's REAL device.js (api.nofraud.com/js/device.js)
 *  with the sample public account id 76913 (from NoFraud's own PinnacleCart docs).
 *  Capture the POST to d-ipv6.mmapiws.com/ant_squire (plaintext JSON fingerprint)
 *  and the ID-setting response. */
import { chromium } from 'playwright';
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = '/tmp/opencode/nofraud/cap';
mkdirSync(OUT, { recursive: true });

const srv = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(`<!doctype html><html><head><title>nofraud probe</title></head><body>
<script type="text/javascript">
nofraud_user_id = "76913";
(function() {
  var loadDeviceJs = function() {
    var element = document.createElement('script');
    element.src = ('https:' == document.location.protocol ? 'https:' : 'http:')
      + '//api.nofraud.com/js/device.js';
    document.body.appendChild(element);
  };
  if (window.addEventListener) window.addEventListener('load', loadDeviceJs, false);
  else window.attachEvent('onload', loadDeviceJs);
})();
</script>
</body></html>`);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const b = await chromium.launch({ headless: true, args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

const reqs = [];
page.on('request', (req) => {
  const u = req.url();
  if (!/mmapiws|nofraud/.test(u)) return;
  reqs.push({ t: 'REQ', m: req.method(), u, body: req.postData() || null });
});
page.on('response', async (res) => {
  const u = res.url();
  if (!/mmapiws|nofraud/.test(u)) return;
  let text = '';
  try { text = (await res.text()).slice(0, 400); } catch (_) {}
  reqs.push({ t: 'RES', status: res.status(), type: res.headers()['content-type'] || '', u, body: text,
              setCookie: res.headers()['set-cookie'] || null });
});

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(12000);

const state = await page.evaluate(() => ({
  cookies: document.cookie.slice(0, 300),
  localStorage: Object.fromEntries(Object.entries(localStorage)),
})).catch(e => ({ err: String(e).slice(0, 150) }));

writeFileSync(`${OUT}/requests.json`, JSON.stringify(reqs, null, 2));
writeFileSync(`${OUT}/state.json`, JSON.stringify(state, null, 2));

console.log('=== NOFRAUD DEVICE.JS CAPTURE (account 76913) ===');
for (const r of reqs) {
  if (r.t === 'RES') console.log(`RES ${r.status} [${r.type}] ${r.u}  body=${r.body ? r.body.slice(0, 80) : ''} set-cookie=${r.setCookie || '-'}`);
  else console.log(`${r.m} ${r.u}${r.body ? ' body=' + r.body.length + 'B' : ''}`);
}
console.log('\nstate:', JSON.stringify(state, null, 2).slice(0, 500));
srv.close(); await b.close();
