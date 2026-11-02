#!/usr/bin/env node
/** nfd-tamper.mjs — NoFraud tamper + identity tests:
 *   tamper: rewrite the plaintext JSON POST to /ant_squire mid-flight
 *           (webdriver flag, UA, screen dims, fonts, canvas hash) -> server verdict
 *   mint:   pre-seed forged __mmapiwsid (cookie + localStorage) -> does the
 *           server echo it (spoof accepted) or reissue?
 *   reject: pre-seed garbage __mmapiwsid -> reissued? */
import { chromium } from 'playwright';
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';

const MODE = process.argv[2] || 'tamper';
const OUT = `/tmp/opencode/nofraud/${MODE}`;
mkdirSync(OUT, { recursive: true });
const STOLEN_ID = '01a19ccd-ff64-799e-84f2-e9ea8bae4a98:78103c4c0912b12b91df779d66be177ff572eb1d';
const GARBAGE_ID = 'deadbeef-0000-0000-0000-000000000000:deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

const srv = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(`<!doctype html><html><head><title>nf probe</title></head><body>
<script>
nofraud_user_id = "76913";
window.__mmapiws = { apiHost: "d-ipv4.mmapiws.com" };
${MODE === 'mint' ? `document.cookie = "__mmapiwsid=${STOLEN_ID};path=/;Secure;SameSite=None"; localStorage.setItem('__mmapiwsid', '${STOLEN_ID}');` : ''}
${MODE === 'reject' ? `document.cookie = "__mmapiwsid=${GARBAGE_ID};path=/;Secure;SameSite=None"; localStorage.setItem('__mmapiwsid', '${GARBAGE_ID}');` : ''}
var s = document.createElement('script');
s.src = 'https://services.nofraud.com/js/device.js';
document.head.appendChild(s);
</script>
</body></html>`);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const b = await chromium.launch({ headless: true, args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

let tampered = 0;
const sent = [];
await page.route('**/ant_squire', async (route) => {
  const req = route.request();
  if (req.method() === 'POST') {
    const orig = req.postData() || '';
    let body = orig;
    if (MODE === 'tamper') {
      try {
        const d = JSON.parse(orig);
        d.navigator.webdriver = true;
        d.navigator.userAgent = 'FakeUA/9.9 (Tampered; Wire)';
        d.screen.width = 640; d.screen.height = 480;
        d.fonts.css = ['NotARealFont-1', 'NotARealFont-2'];
        d.canvas['2dHash'] = 123456789;
        d.canvas.webgl.hash = 987654321;
        body = JSON.stringify(d);
        tampered++;
      } catch (_) {}
    }
    sent.push({ orig: orig.length, tampered: body !== orig });
    await route.continue({ postData: body });
  } else await route.continue();
});

const respLog = [];
page.on('response', async (res) => {
  if (res.url().includes('ant_squire')) {
    let t = ''; try { t = (await res.text()).slice(0, 200); } catch (_) {}
    respLog.push({ status: res.status(), body: t });
  }
});

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(20000);

const state = await page.evaluate(() => ({
  cookie: (document.cookie.match(/__mmapiwsid=([^;]+)/) || [])[1] || '(none)',
  localStorage: localStorage.getItem('__mmapiwsid') || '(none)',
})).catch(e => ({ err: String(e).slice(0, 150) }));

const out = { mode: MODE, tampered, sent, respLog, state };
writeFileSync(`${OUT}/result.json`, JSON.stringify(out, null, 2));

console.log(`=== NOFRAUD ${MODE.toUpperCase()} (account 76913) ===`);
console.log(`tampered POSTs: ${tampered}`);
for (const s of sent) console.log(`  /ant_squire POST ${s.orig}B -> tampered=${s.tampered}`);
console.log('\nserver responses:');
for (const r of respLog) console.log(`  ${r.status}  body=${r.body}`);
console.log('\nstate after:');
console.log(JSON.stringify(state, null, 2));
srv.close(); await b.close();
