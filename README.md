# dfp-redteam-nofraud — NoFraud Device JavaScript

Authorized red-team on NoFraud's public Device JavaScript (account `76913`, a
public sample account code from NoFraud's own PinnacleCart integration docs).
No customer/prod traffic. Full detail:
[`NOFRAUD_BREAK_2026_11_02.md`](NOFRAUD_BREAK_2026_11_02.md).

---

## What we proved

NoFraud's client is an **18 KB minified (not obfuscated) script** loaded from
`api.nofraud.com/js/device.js` (302 → `services.nofraud.com`). It builds a
**single 9,132-byte plaintext JSON POST** to
`d-ipv4.mmapiws.com/ant_squire` (endpoint configurable via
`window.__mmapiws.apiHost`; default `d-ipv6.mmapiws.com`).

**The payload is the rawest of the whole batch** — no per-signal hashing, no
obfuscation:

- `navigator.webdriver` — **automation flag in the clear**, plus full 79-prop
  navigator enumeration (deviceMemory, hardwareConcurrency, connection…)
- `screen` — full enumeration; `fonts.css` — installed-font probe
- `math` — 17 Math-function precision fingerprints (acos…tanh, multi-input)
- `canvas.2dHash` + `canvas.webgl.hash` (MurmurHash3) + 35 WebGL extensions
- `codecs` — audio/video codec matrix; `systemColors` — 28 CSS colors;
  `speechSynthesis.voices`, `battery`, `plugins`, `timezoneOffset`, `hasGPC`
- `storedIds` — the `__mmapiwsid` (cookie + localStorage + IndexedDB)

**Identity is server-issued**: the POST response is `<domain>;<uuid>:<sha1>`,
which the client stores as `__mmapiwsid` (2-year cookie). Presenting a
**stolen** (uuid:sha1) pair → the server **echoes it verbatim** (device
identity replay works). Presenting a **garbage** pair → the server **reissues**
a fresh id (server-validated). And the whole JSON is **tamperable** — flipping
webdriver/UA/screen/fonts/hashes mid-flight is accepted (200).

## Status

- 🟢 Read payload: full plaintext JSON decode (raw signals, webdriver flag in
  the clear); 18 KB script readable
- 🟢 Tamper with payload: JSON rewritten mid-flight (webdriver/UA/screen/
  fonts/hashes) → **accepted (200)**
- 🟢 Mint token: **replay** a stolen `__mmapiwsid` (server echoes it — identity
  held); 🔴 **forge** a fresh one (garbage → reissued; server-owned identity)
- The moat is the server-side id validation + scoring (pass/fail/review
  decisioning not assessed — requires merchant API keys)

## Recorded demo

<img src="assets/demo-nofraud.gif" width="720" alt="NoFraud device.js deep-dive demo" />

<video src="assets/demo-nofraud.mp4" width="720" controls></video>

## Artifacts (hyperlinked)

- [`artifacts/device.js.18KB.minified`](artifacts/device.js.18KB.minified) — the shipped script
- [`artifacts/device.beautified.js`](artifacts/device.beautified.js) — beautified for reading
- [`artifacts/ant_squire-payload-plaintext.json`](artifacts/ant_squire-payload-plaintext.json) — the full 9,132 B fingerprint POST
- [`artifacts/capture-requests.json`](artifacts/capture-requests.json) — script GET + POST + ID response
- [`artifacts/tamper-result.json`](artifacts/tamper-result.json) — rewritten JSON + 200
- [`artifacts/spoof-result.json`](artifacts/spoof-result.json) — stolen id echoed verbatim
- [`artifacts/reject-result.json`](artifacts/reject-result.json) — garbage id reissued

## Scripts (`scripts/`)

- `nfd-capture.mjs` / `nfd-capture2.mjs` — drive the real device.js; capture
  the ant_squire POST + identity response
- `nfd-tamper.mjs` — rewrite the JSON mid-flight (tamper) or pre-seed
  stolen/garbage `__mmapiwsid` (spoof/reject)
- `demo-nfd.py` — print the full analysis (used for the recorded demo)

## Honest caveats

- Used the **public sample account id `76913`** from NoFraud's docs; no
  customer/prod traffic.
- MurmurHash3 canvas/webgl hashes were not inverted (not needed — the wire
  values are readable either way).
- Server-side scoring/decisioning (pass/fail/review) was not assessed (needs
  merchant API keys).

## Live deployments (2026-11-02)

Real merchant deployments found via public urlscan.io search + page fetches —
see [`LIVE_DEPLOYMENTS_2026_11_02.md`](LIVE_DEPLOYMENTS_2026_11_02.md).
