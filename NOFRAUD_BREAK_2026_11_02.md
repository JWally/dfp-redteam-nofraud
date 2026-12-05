# NoFraud Device JavaScript — client break (2026-11-02)

Full writeup of the authorized red-team against NoFraud's Device JavaScript
using the **public sample account id `76913`** from NoFraud's own PinnacleCart
integration docs. No customer/prod traffic.

## 1. Delivery

The merchant page sets `nofraud_user_id = "<5-digit account id>"` and injects:

```html
<script src="//api.nofraud.com/js/device.js"></script>
```

`api.nofraud.com/js/device.js` 302s to `services.nofraud.com/js/device.js`
(18,418 bytes, minified, **not** obfuscated). The script is self-contained; it
reads its config from `window.__mmapiws` (defaults: apiHost
`d-ipv6.mmapiws.com`, endpoint `/ant_squire`) and kicks off on
`document.body` availability.

## 2. The wire: one plaintext JSON POST

The script collects a large device snapshot and **POSTs it as raw JSON**
(`method: POST, credentials: include`) to
`https://d-ipv<e>.mmapiws.com/ant_squire`. The full 9,132-byte body
(`artifacts/ant_squire-payload-plaintext.json`) includes:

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

The automation flag ships **in the clear** (`navigator.webdriver: false`).
Only the canvas/WebGL hashes are MurmurHash3; everything else is raw.

## 3. Identity: server-issued, echoed, replayable

The POST response is a plain-text triplet `;`-separated:

```
;01a19ccd-ff64-799e-84f2-e9ea8bae4a98:78103c4c0912b12b91df779d66be177ff572eb1d
```

i.e. `<domain>;<uuid>:<sha1>`. The client stores it as `__mmapiwsid`
(2-year `Secure; SameSite=None` cookie, localStorage, and IndexedDB store
`__mmapiwsDb`/`StoredId`). The SHA-1 is a server-side checksum over the id.

- **Spoof (replay)**: pre-seed `__mmapiwsid` with a stolen
  `<uuid>:<sha1>` from an earlier run → the server response **echoes the same
  value verbatim** and it persists (`artifacts/spoof-result.json`). Device
  identity impersonation works.
- **Reject**: pre-seed a garbage but well-formed `<uuid>:<sha1>` → the server
  **reissues a fresh id** (`artifacts/reject-result.json`). The id is
  server-validated — you cannot forge one.

## 4. Tamper — accepted (200)

Intercepted the POST via CDP and rewrote the JSON body mid-flight
(`scripts/nfd-tamper.mjs`):

```
navigator.webdriver = true        navigator.userAgent = FakeUA/9.9 (Tampered; Wire)
screen = 640x480                  fonts.css = [NotARealFont-1, NotARealFont-2]
canvas.2dHash = 123456789         canvas.webgl.hash = 987654321
```

Server responded **200** and completed the flow (fresh id issued) — the
collector accepts a tampered fingerprint.

## 5. Assessment

- **Crypto-RE: 0.5** — no encryption, no signature on the wire; the only
  non-reversible values are MurmurHash3 canvas/WebGL hashes (hashes of inputs,
  not secrets).
- **Resistance: ~35-40** — the rawest, most readable wire of the batch; fully
  tamperable; identity replayable (spoof) but not forgeable (server-issued +
  SHA-1 validated). The moat is server-side id validation + NoFraud's
  pass/fail/review decisioning (not assessed — requires merchant API keys).

## Scope note

Public sample account id only; no customer/prod traffic; findings stated
honestly, never overstated.

---

> **2026-12-05 Deep Static RE Addendum:** Follow-up full-bundle static unpacking and re-validation findings are documented in [DEEP_STATIC_RE_2026_12_05.md](DEEP_STATIC_RE_2026_12_05.md) and integrated into [README.md](README.md).
