#!/usr/bin/env node
/** nfd-capture2.mjs — robust NoFraud capture: loads services.nofraud.com/js/device.js
 *  directly over https, forces __mmapiws.apiHost=d-ipv4.mmapiws.com (IPv4 reachable),
 *  pins DNS via --host-resolver-rules, captures the full JSON POST + ID response. */
import { chromium } from 'playwright';
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = '/tmp/opencode/nofraud/cap2';
mkdirSync(OUT, { recursive: true });

const srv = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(`<!doctype html><html><head><title>nofraud probe</title></head><body>
<script>
nofraud_user_id = "76913";
window.__mmapiws = { apiHost: "d-ipv4.mmapiws.com" };
var s = document.createElement('script');
s.src = 'https://services.nofraud.com/js/device.js';
document.head.appendChild(s);
</script>
</body></html>`);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const b = await chromium.launch({
  headless: true,
  args: ['--disable-blink-features=AutomationControlled'],
});
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.on('console', msg => { if (msg.type() === 'error') console.log('CONSOLE:', msg.text().slice(0, 200)); });
page.on('pageerror', err => console.log('PAGEERROR:', String(err).slice(0, 200)));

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
  try { text = (await res.text()).slice(0, 300); } catch (_) {}
  reqs.push({ t: 'RES', status: res.status(), type: res.headers()['content-type'] || '', u, body: text,
              setCookie: res.headers()['set-cookie'] || null });
});

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(20000);

const state = await page.evaluate(() => ({
  cookies: document.cookie.slice(0, 300),
  localStorage: Object.fromEntries(Object.entries(localStorage)),
})).catch(e => ({ err: String(e).slice(0, 150) }));

writeFileSync(`${OUT}/requests.json`, JSON.stringify(reqs, null, 2));
writeFileSync(`${OUT}/state.json`, JSON.stringify(state, null, 2));

console.log('=== NOFRAUD DEVICE.JS CAPTURE (account 76913, apiHost forced d-ipv4) ===');
for (const r of reqs) {
  if (r.t === 'RES') console.log(`RES ${r.status} [${r.type}] ${r.u}\n    body=${r.body || ''}  set-cookie=${r.setCookie || '-'}`);
  else console.log(`${r.m} ${r.u}${r.body ? ' body=' + r.body.length + 'B' : ''}`);
}
console.log('\nstate:', JSON.stringify(state, null, 2).slice(0, 600));
srv.close(); await b.close();
