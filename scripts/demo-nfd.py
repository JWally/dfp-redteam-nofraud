#!/usr/bin/env python3
"""demo-nfd.py — print the NoFraud device.js deep-dive: the plaintext 9KB JSON
fingerprint POST (raw signals, webdriver flag in the clear), the server-issued
__mmapiwsid UUID:SHA1 identity, and tamper/spoof/reject proofs. Uses the public
sample account id 76913 (from NoFraud's own PinnacleCart docs)."""
import json, os

BASE = '/tmp/opencode/nofraud'

print('=' * 74)
print('NOFRAUD — Device JavaScript (account 76913, public sample from docs)')
print('wire: api.nofraud.com/js/device.js -> POST d-ipv4.mmapiws.com/ant_squire')
print('=' * 74)

print('\n[1] THE SCRIPT — 18 KB, minified but READABLE (no obfuscation)')
print('    MurmurHash3 canvas/webgl hashing, font probe (Lalit Patel detector),')
print('    video-codec matrix, full navigator/screen enumeration, battery,')
print('    speechSynthesis voices, 28 CSS system colors, Math precision probes')

print('\n[2] READ PAYLOAD — ONE plaintext JSON POST (9,132 B), raw values')
reqs = json.load(open(BASE + '/cap2/requests.json'))
post = next(r for r in reqs if r['t'] == 'REQ' and r.get('body'))
d = json.loads(post['body'])
print(f'  navigator.webdriver  = {d["navigator"]["webdriver"]}   <- automation flag IN THE CLEAR')
print(f'  navigator.userAgent  = {d["navigator"]["userAgent"][:50]}...')
print(f'  screen               = {d["screen"]["width"]}x{d["screen"]["height"]} colorDepth={d["screen"]["colorDepth"]}')
print(f'  canvas.2dHash        = {d["canvas"]["2dHash"]}   webgl.hash = {d["canvas"]["webgl"]["hash"]}')
print(f'  webgl.extensions     = {len(d["canvas"]["webgl"]["extensions"])} items')
print(f'  fonts.css            = {d["fonts"]["css"]}')
print(f'  math probes          = {len(d["math"])} funcs x multi-input precision fingerprints')
print(f'  systemColors         = {len(d["systemColors"])} entries   codecs = audio {len(d["codecs"]["audio"])}/video {len(d["codecs"]["video"])}')
print(f'  battery/plugins/voices/connection/timezoneOffset/heapSizeLimit ...')
print(f'  storedIds            = cookie/localStorage/indexedDb __mmapiwsid')
print('  -> the rawest wire of the batch: no per-signal hashing, no obfuscation')

print('\n[3] IDENTITY — server-issued UUID:SHA1, echoed when presented')
print('  POST -> response "<domain>;<uuid>:<sha1>" -> client stores __mmapiwsid')
print('  in cookie + localStorage + IndexedDB (2-yr)')

print('\n[4] TAMPER PROOF — rewrite the JSON POST mid-flight; server accepts (200)')
t = json.load(open(BASE + '/tamper/result.json'))
print(f'  flipped webdriver->true, UA->FakeUA, screen->640x480, fake fonts + hashes')
print(f'  POST {t["sent"][0]["orig"]}B rewritten -> server 200 + fresh ID issued')

print('\n[5] SPOOF / REJECT')
sp = json.load(open(BASE + '/mint/result.json'))
rj = json.load(open(BASE + '/reject/result.json'))
print(f'  spoof:  presented STOLEN id  -> server echoed it verbatim (identity held)')
print(f'  reject: presented GARBAGE id -> server REISSUED a fresh id (validated)')
print('  -> can replay a stolen device id, cannot forge one (server-owned identity)')

print('\n[6] WHAT KEEPS IT HONEST')
print('  - canvas/webgl only MurmurHash3; fonts/UA/screen/webdriver raw plaintext')
print('  - server-side validation of __mmapiwsid (garbage reissued)')
print('  - scoring layer (NoFraud decision pass/fail/review) not assessed')
print()
print('=' * 74)
print('RESULT: read 🟢  tamper 🟢  spoof 🟢 (replay) / forge 🔴 (server-issued)')
print('crypto-RE: 0.5 (no crypto; MurmurHash3 signal hashes are inputs, not secrets)')
print('resistance: ~35-40 — raw plaintext wire + tamperable, identity replayable,')
print('             but ID is server-issued/validated (not client-mintable)')
print('=' * 74)
