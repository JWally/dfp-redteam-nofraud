# NoFraud Device JavaScript

NoFraud's device sensor is an 18 KB *minified-but-not-obfuscated* script that ships a single 9,132-byte **plaintext JSON** fingerprint — `navigator.webdriver` included, in the clear — to `d-ipv4.mmapiws.com/ant_squire`. The sharpest surprise: identity is **server-issued and replayable but not forgeable** — present a stolen `__mmapiwsid` and the server echoes it verbatim; present garbage and it quietly reissues a fresh one. The whole payload is also fully tamperable mid-flight and still returns 200. And underneath the plaintext sits a **~40-entry capability fingerprint** (USB/HID/Serial/XR/MIDI/EME/WebGPU/Privacy-Sandbox/MDM) plus a **hardcoded ~100-name emulator/toolbar blocklist** — a far sharper anti-detect surface than the "79 props" headline suggests.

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

`api.nofraud.com/js/device.js` **302s** to `services.nofraud.com/js/device.js` (18,418 bytes, minified, **not** obfuscated). The script is self-contained: it reads its config from `window.__mmapiws` (defaults: apiHost `d-ipv6.mmapiws.com`, endpoint `/ant_squire`) and kicks off once `document.body` is available. No WASM, no PoW, no anti-debug, no VM, no anti-hook, no bundled third-party defenses — MurmurHash3 is the only crypto in the file.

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

What stayed opaque: the MurmurHash3 canvas/WebGL hashes were not inverted (not needed — the wire values are readable either way), and the server-side scoring/decisioning was not assessed. A second, extra-deep static pass over the beautified bundle (`artifacts/device.beautified.js`) and the captured payload (`artifacts/ant_squire-payload-plaintext.json`) filled in the *shape* of the sensor — the capability surface, the blocklist, the iframe traps — without needing to invert a single hash.

---

## Signals, Tells & Live Behavior

The full 9,132-byte body (`artifacts/ant_squire-payload-plaintext.json`) is the rawest of the batch — no per-signal hashing, no obfuscation:

| section | content |
|---|---|
| `navigator` | full enumeration (79 props incl. `webdriver`, `deviceMemory`, `hardwareConcurrency`, `connection`, `gamepads`, `keyboard.layoutMap`, `mediaDevices`) **plus a ~40-entry `enumerationOrder` capability map** (see below) |
| `screen` | full enumeration (width/height/colorDepth/pixelDepth/… + `enumerationOrder`) |
| `canvas` | `2dHash` (MurmurHash3 of 2D canvas `toDataURL`) + `webgl.{extensions[35], hash}` — extension list **includes `WEBGL_debug_renderer_info` + `WEBGL_debug_shaders`** |
| `fonts.css` | Lalit-Patel-style installed-font probe results |
| `math` | 17 Math functions × multiple inputs (precision fingerprints; `±Infinity` normalized to strings) |
| `codecs` | audio/video canPlayType matrix (11 entries) |
| `systemColors` | 28 CSS system colors (probed in a `srcdoc` offscreen iframe) |
| `speechSynthesis` | voices (top 20 — **empty in the capture**, a headless tell); `battery` (charging/level); `plugins` (checked against a hardcoded blocklist); `touchInput` (triple-check) |
| misc | `deviceTime`, `documentUrl`, `timezoneOffset`, `hasGPC`, `heapSizeLimit` (Chrome-only `performance.memory`), `applePay`, `rects` (iframe geometry) |
| `storedIds` | `__mmapiwsid` read from cookie + localStorage + IndexedDB |

The automation flag ships **in the clear** (`navigator.webdriver: false`). Only the canvas/WebGL hashes are MurmurHash3; everything else is raw.

**The capability surface (the richest tell).** `navigator.enumerationOrder` isn't a property dump — it walks the modern privacy/anti-fraud API set: `usb`, `hid`, `serial`, `xr`, `requestMIDIAccess`, `requestMediaKeySystemAccess`, `gpu`, `devicePosture`, `storageBuckets`, `runAdAuction`, `canLoadAdAuctionFencedFrame`, `createAuctionNonce`, `clearOriginJoinedAdInterestGroups`, `protectedAudience`, `credentials`, `keyboard`, `managed`, `serviceWorker`, `virtualKeyboard`, `wakeLock`, `userAgentData`, `locks`, `storage`, `login`, `ink`, `mediaCapabilities`, `permissions`, `mediaSession`, `presentation`, `adAuctionComponents`, `getBattery`, `getUserMedia`, `requestMediaKeySystemAccess`, `setAppBadge`/`clearAppBadge`, `webkitGetUserMedia`, and more. That's a **presence/absence fingerprint of ~40 exotic APIs** — USB/HID/Serial/XR/MIDI/EME/WebGPU/Privacy-Sandbox/MDM — a far sharper headless/VM/emulator signal than UA or screen. `devicePosture` is a managed-device/MDM tell; `windowControlsOverlay` is a PWA/installed-app tell; `javaEnabled` is a legacy tell that's near-always `false` on modern browsers (a `true` is a screaming anomaly); `sendBeacon` and `vibrate` fingerprint transport and haptic capability.

**The blocklist (the biggest missed signal).** `plugins` is *not* a live enumeration — the script ships a hardcoded ~100-name toolbar/emulator blocklist (`BlueStacks Install Detector`, `BitCometAgent`, `Babylon ToolBar`, `Citrix ICA Client`, `Alipay Security Control 3`, `Alawar NPAPI utils`, `AdobeExManCCDetect`, `Bitdefender QuickScan`, `Battlelog Game Launcher`, …) and checks the live plugin list against it. In the capture `plugins` was `[]` (headless Chromium), so the blocklist fired as a *negative* signal — absence of known-bad plugins — rather than a positive hit.

**The iframe traps.** `systemColors` and `rects` both run inside an offscreen iframe built with `e.srcdoc="<!doctype html><html><head></head><body></body></html>"` — a fresh, script-less document. The script reads it via `e.contentDocument || e.contentWindow?.document`, so a hooked `contentWindow` getter is silently bypassed through the `contentDocument` fallback. `rects` is `getBoundingClientRect` geometry fingerprinting inside that iframe (`get rect for rect-${i}`), not just element presence.

**The spoof-resistant probes.** `touchInput` is a triple-check — `navigator.maxTouchPoints>0 || "ontouchstart" in window || matchMedia("(-webkit-touch-enabled),(-moz-touch-enabled),(-o-touch-enabled),(-ms-touch-enabled)")` — a vendor-prefixed fallback chain that's hard to spoof cleanly. `heapSizeLimit` reads `performance.memory.jsHeapSizeLimit` (Chrome-only; absent → `0`, a headless/Firefox tell). `math` stringifies `±Infinity`, catching V8-vs-JSC-vs-SpiderMonkey engine differences. And `WEBGL_debug_renderer_info` in the extension list means the backend can unmask the real GPU vendor/renderer string — defeating a spoofed `webgl.hash` alone. `requestMediaKeySystemAccess` (EME/DRM) + `mediaCapabilities` + `enumerateDevices` (`["audiooutput"]`) add a DRM/audio-device fingerprint.

**Identity behavior (the interesting part):**

- **Spoof (replay)** — pre-seed `__mmapiwsid` with a stolen `<uuid>:<sha1>` from an earlier run → the server response **echoes the same value verbatim** and it persists (`artifacts/spoof-result.json`). Device identity impersonation works.
- **Reject** — pre-seed a garbage but well-formed `<uuid>:<sha1>` → the server **reissues a fresh id** (`artifacts/reject-result.json`). The id is server-validated; you cannot forge one.

---

## Quirks & Novelties

- **`navigator.webdriver` in the clear.** No hashing, no encoding — the automation flag rides the wire as a literal boolean. The single most damning tell is also the easiest to read.
- **A ~40-entry capability fingerprint, not a property dump.** `enumerationOrder` maps USB/HID/Serial/XR/MIDI/EME/WebGPU/Privacy-Sandbox/Device-Posture presence — the sharpest headless/VM/emulator tell in the file, and the one the "79 props" headline hides.
- **A hardcoded ~100-name emulator/toolbar blocklist.** `BlueStacks Install Detector`, `BitCometAgent`, `Babylon ToolBar`, `Citrix ICA Client`, `Alipay Security Control 3`, `Alawar NPAPI utils`, `AdobeExManCCDetect` — a named anti-detect detector, not a generic plugin dump.
- **`srcdoc` iframe with a `contentWindow`/`contentDocument` fallback.** The color and geometry probes run in a fresh script-less document, and a hooked `contentWindow` getter is silently bypassed via the `contentDocument` fallback — a cross-realm trap.
- **`rects` is geometry fingerprinting.** `getBoundingClientRect` measurements inside that iframe (`get rect for rect-${i}`), not just element presence.
- **`touchInput` is a triple-check.** `maxTouchPoints` + `ontouchstart` + vendor-prefixed `matchMedia` — a spoof-resistant touch tell.
- **`heapSizeLimit` is Chrome-only.** `performance.memory.jsHeapSizeLimit`, absent → `0` — a headless/Firefox tell.
- **`math` normalizes `±Infinity` to strings.** An engine-precision fingerprint that catches V8 vs JSC vs SpiderMonkey.
- **`WEBGL_debug_renderer_info` in the extension list.** The backend can unmask the real GPU vendor/renderer, defeating a spoofed `webgl.hash` alone.
- **DRM/EME + audio-device probes.** `requestMediaKeySystemAccess`, `mediaCapabilities`, and `enumerateDevices` (`["audiooutput"]`) — a real-vs-emulated tell.
- **MDM/PWA/legacy/transport/haptic tells.** `devicePosture`, `windowControlsOverlay`, `javaEnabled`, `sendBeacon`, `vibrate` all enumerated.
- **Empty `speechSynthesis.voices` and empty `plugins` in the capture.** Both are headless tells the payload quietly records.
- **Server-issued identity with a SHA-1 checksum.** The `<uuid>:<sha1>` pair is validated server-side, so replay works but forgery doesn't. A clean split: *impersonation yes, minting no.*
- **Triple-persisted id.** `__mmapiwsid` lives in a cookie, localStorage, *and* IndexedDB (`__mmapiwsDb`/`StoredId`) — three places to read, three places to seed.
- **Configurable collector host.** `window.__mmapiws.apiHost` lets the endpoint be redirected; the default is the IPv6 host, the capture hit IPv4.
- **`enumerationOrder` on `screen`.** The script records the *order* properties were enumerated, not just their values — a subtle property-order fingerprint.
- **`keyboard.layoutMap` and `gamepads`.** Full navigator enumeration reaches into keyboard layout and connected gamepads, well beyond the usual UA/screen/timezone trio.
- **Minified, not obfuscated.** 18 KB of readable, beautifiable code — the whole sensor is auditable in an afternoon. MurmurHash3 is the only crypto; no WASM, no PoW, no anti-debug, no VM, no anti-hook.

---

## Strengths, Weaknesses & Builder Takeaway

**Copy:**
- The lightweight-order-triage pattern for SMB flows — minimal latency, minimal sensor footprint, decision driven by order + customer data server-to-server.
- Server-issued, checksum-validated identity: replay-resistant against forgery even though the payload is plaintext.
- A genuinely rich capability surface hiding under a plaintext wire — the ~40-entry API-presence map and the ~100-name emulator blocklist are cheap, high-signal anti-detect tells worth borrowing.

**Avoid:**
- Treating a minimal sensor as a device-integrity control — the payload is fully tamperable and `webdriver` ships in the clear.
- Relying on client-asserted session context with no observed server recomputation.
- Assuming an opaque decision is a strong one — the decision logic is simply not visible from the sensor.
- Trusting a spoofed `webgl.hash` alone — `WEBGL_debug_renderer_info` lets the backend unmask the real GPU.

**Assessment (from the break writeup):** Crypto-RE **0.5** — no encryption, no signature on the wire; the only non-reversible values are MurmurHash3 canvas/WebGL hashes (hashes of inputs, not secrets). Resistance **~35–40** — the rawest, most readable wire of the batch; fully tamperable; identity replayable (spoof) but not forgeable (server-issued + SHA-1 validated). The moat is server-side id validation plus NoFraud's pass/fail/review decisioning, which was not assessed.

---

---

## Deep Static Bundle Teardown — Exotic `enumerationOrder` & ~100-Name Plugin Blocklist

### 1. Headline Discovery

The unpacked bundle is a two-headed fingerprinting stack: a **Sift Science**-style device-intel module (the `sift_hits` half) that ships a full `detectIncognito` MIT fork plus a canvas/audio/WebGL entropy suite, and a **NoFraud**-flavored probe layer (the `nofraud_hits` half) that enumerates `window.screen` in insertion order, hashes WebGL extensions, and walks a 100+ entry NPAPI plugin blocklist. There is **zero Accertify JSON payload** in this artifact (`accertify_json_keys_count: 0`) — the Accertify leg is either server-side or lives in a sibling chunk not present here. What we *do* have is the raw client-side collection surface, and it's dense.

### 2. Exact Unpacked Mechanics

**Sift-side device fingerprint (`sift_hits`)**

| Symbol | Mechanism |
|---|---|
| `detectIncognito` (MIT, Joe12387) | Verbatim vendored fork; `isPrivate_` flag emitted as `inc` |
| `OfflineAudioContext` / `webkitOfflineAudioContext` | `new n(1, 5e3, 44100)`, triangle osc @ `1e4` Hz → `DynamicsCompressor` (`threshold=-50, knee=40, ratio=12, attack=0, release=.25`) → hash |
| `WEBGL_debug_renderer_info` | `UNMASKED_VENDOR_WEBGL` + `UNMASKED_RENDERER_WEBGL` → `videoCard` |
| Canvas probe | `fillText("Cwm fjordbank glyphs vext quiz, 😃")` at `11pt`/`18pt Arial`, `globalCompositeOperation="multiply"` |
| `pluginsHash_` / `mimeTypesHash_` | Hashed plugin + MIME enumeration |
| `tamperedLanguage_`, `tamperedResolution_`, `tamperedOS_`, `tamperedBrowser_` | Explicit tamper-detection booleans |
| `webdriver_`, `adBlock_`, `notificationPermission_`, `openDB_` | Automation / adblock / permission / IndexedDB probes |
| Wire keys | `uu, t, u, rf, ua, nm, mh, np, ph, sh, sw, cd, p, to, d, ce, dt, tp, ol, pr, ps, vd, hc, je, ss, ls, in, db, cp, tl, tr, ts, tb, ab, cf, pri, sri:"0", pf, inc, bn, ow, oh, wd, npe` |

**NoFraud-side probe layer (`nofraud_hits`)**

- **Hidden iframe rect probe** — `document.createElement("iframe")`, `style.visibility="hidden"`, appended to `document.body`, reads `contentDocument`/`contentWindow.document` on `onload`; throws `"Failed to create iframe document"` on failure.
- **Font detection** — `span` with `innerText="mmmmmmmmmmlli"`, `fontSize="72px"`, `visibility="hidden"`; measures `offsetHeight`/`offsetWidth` per candidate family.
- **Screen enumeration** — `for (let n in window.screen)` capturing `enumerationOrder`, explicitly skipping `webkitPersistentStorage`, `protectedAudience`, `deprecatedRunAdAuctionEnforcesKAnonymity`.
- **WebGL hash** — `getContext("webgl") || getContext("experimental-webgl")`, `getSupportedExtensions()`, `X(e,t)` hash gated by `g.disableWebglHash`.
- **Speech synthesis** — `speechSynthesis.getVoices()` (async).
- **Battery** — `navigator.getBattery()` → `{charging, chargingTime, dischargingTime}`.
- **Plugin blocklist `I[]`** — 100+ NPAPI names: `"AdblockPlugin"`, `"Alipay Security Control 3"`, `"AliSSOLogin plugin"`, `"Babylon ToolBar"`, `"BitCometAgent"`, `"BlueStacks Install Detector"`, `"Citrix ICA Client"`, `"Citrix online plug-in"`, `"Citrix Receiver Plug-in"`, `"AVG SiteSafety plugin"`, `"Bitdefender QuickScan"`, `"DivX Plus Web Player"`, `"doubleTwist Web Plugin"`, etc.
- **Aggregate payload** — `{css, hasGPC, heapSizeLimit, math, navigator, plugins, screen, speechSynthesis, systemColors, timezoneOffset, touchInput, rects, battery}`.

### 3. Killer Quirks & Novelties

- **`enumerationOrder` as a fingerprint.** Enumerating `window.screen` keys and *recording the order* is a cheap engine-version oracle — property insertion order differs across Chromium/WebKit/Gecko builds. They even filter out the Privacy Sandbox keys (`protectedAudience`, `deprecatedRunAdAuctionEnforcesKAnonymity`) so the signal stays stable across Chrome versions.
- **`sri:"0"` hardcoded.** Subresource-integrity is stubbed to a literal string — a dead field left in the wire schema. Free tell for anyone diffing versions.
- **`tampered*` booleans are first-class wire fields.** They don't just *detect* spoofing — they ship `tl/tr/ts/tb` as named flags so the risk engine can weight them independently of the raw values.
- **Audio fingerprint is the classic `DynamicsCompressor` recipe**, byte-for-byte the same constants (`-50/40/12/0/.25`) as the well-known `fingerprintjs2` audio probe. Liftable, but also trivially spoofable by patching `OfflineAudioContext.prototype.startRendering`.
- **`disableWebglHash` kill-switch** — a global `g` config object gates the WebGL hash, suggesting a server-driven feature flag or A/B toggle.
- **Hidden-iframe `rects` probe** — the `C()` function measures element rects inside a `visibility:hidden` iframe, a classic layout-fingerprint vector (subpixel rounding differs per GPU/driver).
- **`hasGPC`** — Global Privacy Control is *read and shipped*, not honored. It's a signal, not a consent gate.

### 4. Builder Takeaway (Copy vs. Avoid)

**Copy:**
- The **`enumerationOrder` trick** on `window.screen` (and `navigator`) — cheap, high-entropy, engine-version-sensitive. Filter Privacy Sandbox keys to keep it stable.
- **Named tamper flags** (`tl/tr/ts/tb`) alongside raw values — lets your risk model weight spoofing independently.
- **`disableWebglHash`-style server-gated kill switches** for any expensive probe.
- The **`DynamicsCompressor` audio recipe** — battle-tested, ~30 lines.

**Avoid:**
- **Vendoring `detectIncognito` verbatim with the MIT header intact** — it's a free signature for anyone grepping your bundle. Roll your own or minify the attribution into a license file.
- **The 100+ NPAPI plugin blocklist** — NPAPI is dead in every modern browser; this is pure payload bloat and a fingerprint of *your* stack, not the user's.
- **Hardcoded `sri:"0"`** — either implement SRI or drop the field; a stub string is a version beacon.
- **Shipping `hasGPC` without honoring it** — legal exposure in CA/CO, and it tells privacy researchers exactly what you're doing.
- **`navigator.getBattery()`** — deprecated in Firefox, removed in Safari; the probe will silently no-op and skew your payload shape across engines.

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
- **Deep static RE companion (2026-12-05):** [`DEEP_STATIC_RE_2026_12_05.md`](DEEP_STATIC_RE_2026_12_05.md)
