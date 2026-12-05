# NoFraud Device JavaScript

NoFraud's device sensor is an 18 KB *minified-but-not-obfuscated* script that ships a single 9,132-byte **plaintext JSON** fingerprint — `navigator.webdriver` included, in the clear — to `d-ipv4.mmapiws.com/ant_squire`. The sharpest surprise: identity is **server-issued and replayable but not forgeable** — present a stolen `__mmapiwsid` and the server echoes it verbatim; present garbage and it quietly reissues a fresh one. The whole payload is also fully tamperable mid-flight and still returns 200.

---

## At a Glance

| | |
|---|---|
| **Read** | 🟢 Full plaintext JSON decode; 18 KB script readable, no obfuscation |
| **Tamper** | 🟢 JSON rewritten mid-flight (webdriver/UA/screen/fonts/hashes) → accepted (200) |
| **Mint** | 🟢 Replay stolen `__mmapiwsid` (server echoes it) · 🔴 Forge fresh id (garbage → reissued) |
| **Verdict** | ⚪ Not assessed — pass/fail/review decisioning requires merchant API keys |
| **Proof model** | Order/customer triage via merchant API; light JS sensor for session context |
| **Reviewed grade** | — (no numeric grade recorded; internal resistance estimate ~35–40) |
| **Scope** | Public sample account `76913` from NoFraud's own PinnacleCart docs; no customer/prod traffic |
| **Atlas** | [dfp-redteam-index](https://github.com/JWally/dfp-redteam-index) · [Ecommerce Fraud & Risk dossier](https://github.com/JWally/dfp-redteam-index/blob/main/dossiers/03-ecommerce-fraud-and-risk.md) · [Integration & API shapes](https://github.com/JWally/dfp-redteam-index/blob/main/guides/INTEGRATION_AND_API_SHAPES.md) · [Quirks & novelties](https://github.com/JWally/dfp-redteam-index/blob/main/guides/QUIRKS_AND_NOVELTIES.md) · [Proof models & crypto](https://github.com/JWally/dfp-redteam-index/blob/main/guides/PROOF_MODELS_AND_CRYPTO.md) |

---

## How It Works & Integrates

The merchant page sets `nofraud_user_id = "<5-digit account id>"` and injects:

```html
<script src="//api.nofraud.com/js/device.js"></script>
```

`api.nofraud.com/js/device.js` **302s** to `services.nofraud.com/js/device.js` (18,418 bytes, minified, **not** obfuscated). The script is self-contained: it reads its config from `window.__mmapiws` (defaults: apiHost `d-ipv6.mmapiws.com`, endpoint `/ant_squire`) and kicks off once `document.body` is available.

The wire is one request: a raw JSON `POST` (`credentials: include`) to `https://d-ipv<4|6>.mmapiws.com/ant_squire`. The endpoint host is configurable via `window.__mmapiws.apiHost`; the default is the IPv6 host, the captured run hit the IPv4 host.

**Server API shape.** The response is a plain-text triplet, `;`-separated:

```
;01a19ccd-ff64-799e-84f2-e9ea8bae4a98:78103c4c0912b12b91df779d66be177ff572eb1d
```

i.e. `<domain>;<uuid>:<sha1>`. The client stores it as `__mmapiwsid` — a 2-year `Secure; SameSite=None` cookie, plus localStorage, plus an IndexedDB store (`__mmapiwsDb`/`StoredId`). The SHA-1 is a server-side checksum over the id. What the backend **withholds** is the entire decision layer: the sensor beacon returns an identity, not a verdict. The pass/fail/review decision is order-based and lives behind the merchant API, which we did not exercise.

---

## How We Took It Apart

The chokepoint is the `ant_squire` POST itself — there is no cipher boundary to cross, no VM to lift, no signature to forge. We drove the real `device.js` in a controlled browser, captured the request via CDP, and read the body straight off the wire.

- **Capture** (`scripts/nfd-capture.mjs` / `nfd-capture2.mjs`) — drive the real script, capture the `ant_squire` POST and the identity response.
- **Tamper** (`scripts/nfd-tamper.mjs`) — intercept the POST via CDP and rewrite the JSON body mid-flight:

  ```
  navigator.webdriver = true        navigator.userAgent = FakeUA/9.9 (Tampered; Wire)
  screen = 640x480                  fonts.css = [NotARealFont-1, NotARealFont-2]
  canvas.2dHash = 123456789         canvas.webgl.hash = 987654321
  ```

  Server responded **200** and completed the flow (fresh id issued) — the collector accepts a tampered fingerprint.
- **Spoof / Reject** — pre-seed `__mmapiwsid` with either a stolen `<uuid>:<sha1>` or a garbage-but-well-formed pair and observe the response.

What stayed opaque: the MurmurHash3 canvas/WebGL hashes were not inverted (not needed — the wire values are readable either way), and the server-side scoring/decisioning was not assessed.

---

## Signals, Tells & Live Behavior

The full 9,132-byte body (`artifacts/ant_squire-payload-plaintext.json`) is the rawest of the batch — no per-signal hashing, no obfuscation:

| section | content |
|---|---|
| `navigator` | full enumeration (79 props incl. `webdriver`, `deviceMemory`, `hardwareConcurrency`, `connection`, `gamepads`, `keyboard.layoutMap`, `mediaDevices`) |
| `screen` | full enumeration (width/height/colorDepth/pixelDepth/… + `enumerationOrder`) |
| `canvas` | `2dHash` (MurmurHash3 of 2D canvas `toDataURL`) + `webgl.{extensions[35], hash}` |
| `fonts.css` | Lalit-Patel-style installed-font probe results |
| `math` | 17 Math functions × multiple inputs (precision fingerprints) |
| `codecs` | audio/video canPlayType matrix (11 entries) |
| `systemColors` | 28 CSS system colors (probed in an offscreen iframe) |
| `speechSynthesis` | voices (top 20); `battery` (charging/level); `plugins` (full); `touchInput` |
| misc | `deviceTime`, `documentUrl`, `timezoneOffset`, `hasGPC`, `heapSizeLimit`, `applePay`, `rects` |
| `storedIds` | `__mmapiwsid` read from cookie + localStorage + IndexedDB |

The automation flag ships **in the clear** (`navigator.webdriver: false`). Only the canvas/WebGL hashes are MurmurHash3; everything else is raw.

**Identity behavior (the interesting part):**

- **Spoof (replay)** — pre-seed `__mmapiwsid` with a stolen `<uuid>:<sha1>` from an earlier run → the server response **echoes the same value verbatim** and it persists (`artifacts/spoof-result.json`). Device identity impersonation works.
- **Reject** — pre-seed a garbage but well-formed `<uuid>:<sha1>` → the server **reissues a fresh id** (`artifacts/reject-result.json`). The id is server-validated; you cannot forge one.

---

## Quirks & Novelties

- **`navigator.webdriver` in the clear.** No hashing, no encoding — the automation flag rides the wire as a literal boolean. The single most damning tell is also the easiest to read.
- **Server-issued identity with a SHA-1 checksum.** The `<uuid>:<sha1>` pair is validated server-side, so replay works but forgery doesn't. A clean split: *impersonation yes, minting no.*
- **Triple-persisted id.** `__mmapiwsid` lives in a cookie, localStorage, *and* IndexedDB (`__mmapiwsDb`/`StoredId`) — three places to read, three places to seed.
- **Configurable collector host.** `window.__mmapiws.apiHost` lets the endpoint be redirected; the default is the IPv6 host, the capture hit IPv4.
- **Offscreen-iframe color probe.** `systemColors` reads 28 CSS system colors inside an offscreen iframe — a cheap, iframe-isolated environment tell.
- **`enumerationOrder` on `screen`.** The script records the *order* properties were enumerated, not just their values — a subtle property-order fingerprint.
- **`keyboard.layoutMap` and `gamepads`.** Full navigator enumeration reaches into keyboard layout and connected gamepads, well beyond the usual UA/screen/timezone trio.
- **Minified, not obfuscated.** 18 KB of readable, beautifiable code — the whole sensor is auditable in an afternoon.

---

## Strengths, Weaknesses & Builder Takeaway

**Copy:**
- The lightweight-order-triage pattern for SMB flows — minimal latency, minimal sensor footprint, decision driven by order + customer data server-to-server.
- Server-issued, checksum-validated identity: replay-resistant against forgery even though the payload is plaintext.

**Avoid:**
- Treating a minimal sensor as a device-integrity control — the payload is fully tamperable and `webdriver` ships in the clear.
- Relying on client-asserted session context with no observed server recomputation.
- Assuming an opaque decision is a strong one — the decision logic is simply not visible from the sensor.

**Assessment (from the break writeup):** Crypto-RE **0.5** — no encryption, no signature on the wire; the only non-reversible values are MurmurHash3 canvas/WebGL hashes (hashes of inputs, not secrets). Resistance **~35–40** — the rawest, most readable wire of the batch; fully tamperable; identity replayable (spoof) but not forgeable (server-issued + SHA-1 validated). The moat is server-side id validation plus NoFraud's pass/fail/review decisioning, which was not assessed.

---

## Demo, Artifacts & Files

### Recorded demo

<img src="assets/demo-nofraud.gif" width="720" alt="NoFraud device.js deep-dive demo" />

<video src="assets/demo-nofraud.mp4" width="720" controls></video>

### Artifacts (hyperlinked)

- [`artifacts/device.js.18KB.minified`](artifacts/device.js.18KB.minified) — the shipped script
- [`artifacts/device.beautified.js`](artifacts/device.beautified.js) — beautified for reading
- [`artifacts/ant_squire-payload-plaintext.json`](artifacts/ant_squire-payload-plaintext.json) — the full 9,132 B fingerprint POST
- [`artifacts/capture-requests.json`](artifacts/capture-requests.json) — script GET + POST + ID response
- [`artifacts/tamper-result.json`](artifacts/tamper-result.json) — rewritten JSON + 200
- [`artifacts/spoof-result.json`](artifacts/spoof-result.json) — stolen id echoed verbatim
- [`artifacts/reject-result.json`](artifacts/reject-result.json) — garbage id reissued

### Scripts (`scripts/`)

- `nfd-capture.mjs` / `nfd-capture2.mjs` — drive the real device.js; capture the ant_squire POST + identity response
- `nfd-tamper.mjs` — rewrite the JSON mid-flight (tamper) or pre-seed stolen/garbage `__mmapiwsid` (spoof/reject)
- `demo-nfd.py` — print the full analysis (used for the recorded demo)

### Writeups in this repo

- [`NOFRAUD_BREAK_2026_11_02.md`](NOFRAUD_BREAK_2026_11_02.md) — full client-break writeup (delivery, wire, identity, tamper, assessment)
- [`LIVE_DEPLOYMENTS_2026_11_02.md`](LIVE_DEPLOYMENTS_2026_11_02.md) — real merchant deployments found via public urlscan.io search + page fetches

---

## Live deployments (2026-11-02)

Real merchant deployments found via public urlscan.io search + page fetches — see [`LIVE_DEPLOYMENTS_2026_11_02.md`](LIVE_DEPLOYMENTS_2026_11_02.md).

**NoFraud → Wyllo** — `services.nofraud.com` showed **~4,900 scans in 30 days** (largest footprint of the three vendors surveyed). NoFraud has rebranded to **Wyllo**: its Shopify integration is the app block `shopify://apps/wyllo-formerly-nofraud/blocks/nf_device/<uuid>`, and the device script loads as:

```html
<script async src="https://services.nofraud.com/js/device.js?shop=<store>.myshopify.com"></script>
```

with a web-pixel config `{ "shopUrl": "<store>.myshopify.com", "apiUrl": "https://services.nofraud.com", "eventPayloadVersion": "v1", "runtimeContext": "STRICT" }`. The Shopify integration identifies the merchant by the **`shop` parameter**, not the numeric `nofraud_user_id` (that form is the legacy custom-integration path).

Live deployments observed: `lovefromjanet.com`, `zeitbike.com`, `medshop.com`, `roygbiv.world`, `richclassdecor.com`, `yourpawadventures.com`, `iosgods.com`.

---

## Honest caveats

- Used the **public sample account id `76913`** from NoFraud's docs; no customer/prod traffic.
- MurmurHash3 canvas/webgl hashes were not inverted (not needed — the wire values are readable either way).
- Server-side scoring/decisioning (pass/fail/review) was not assessed (needs merchant API keys).
- Scope note: public sample account id only; findings stated honestly, never overstated.
