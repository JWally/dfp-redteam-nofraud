# Deep Static Bundle Teardown (2026-12-05)

> Companion static-RE pass over the local production JS/WASM bundles captured in this repository. Back to [README.md](README.md) · [Field Atlas](https://github.com/JWally/dfp-redteam-index/blob/main/guides/DEEP_BUNDLE_TEARDOWNS.md).

# Deep Static RE Teardown — `06_sift_nofraud_accertify`

## 1. Headline Discovery

The unpacked bundle is a two-headed fingerprinting stack: a **Sift Science**-style device-intel module (the `sift_hits` half) that ships a full `detectIncognito` MIT fork plus a canvas/audio/WebGL entropy suite, and a **NoFraud**-flavored probe layer (the `nofraud_hits` half) that enumerates `window.screen` in insertion order, hashes WebGL extensions, and walks a 100+ entry NPAPI plugin blocklist. There is **zero Accertify JSON payload** in this artifact (`accertify_json_keys_count: 0`) — the Accertify leg is either server-side or lives in a sibling chunk not present here. What we *do* have is the raw client-side collection surface, and it's dense.

## 2. Exact Unpacked Mechanics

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

## 3. Killer Quirks & Novelties

- **`enumerationOrder` as a fingerprint.** Enumerating `window.screen` keys and *recording the order* is a cheap engine-version oracle — property insertion order differs across Chromium/WebKit/Gecko builds. They even filter out the Privacy Sandbox keys (`protectedAudience`, `deprecatedRunAdAuctionEnforcesKAnonymity`) so the signal stays stable across Chrome versions.
- **`sri:"0"` hardcoded.** Subresource-integrity is stubbed to a literal string — a dead field left in the wire schema. Free tell for anyone diffing versions.
- **`tampered*` booleans are first-class wire fields.** They don't just *detect* spoofing — they ship `tl/tr/ts/tb` as named flags so the risk engine can weight them independently of the raw values.
- **Audio fingerprint is the classic `DynamicsCompressor` recipe**, byte-for-byte the same constants (`-50/40/12/0/.25`) as the well-known `fingerprintjs2` audio probe. Liftable, but also trivially spoofable by patching `OfflineAudioContext.prototype.startRendering`.
- **`disableWebglHash` kill-switch** — a global `g` config object gates the WebGL hash, suggesting a server-driven feature flag or A/B toggle.
- **Hidden-iframe `rects` probe** — the `C()` function measures element rects inside a `visibility:hidden` iframe, a classic layout-fingerprint vector (subpixel rounding differs per GPU/driver).
- **`hasGPC`** — Global Privacy Control is *read and shipped*, not honored. It's a signal, not a consent gate.

## 4. Builder Takeaway (Copy vs. Avoid)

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
