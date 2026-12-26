"""Goes through the built page in headless Chrome: the demo unit there and back with a failure on the way, by clicking, at 1180 and 390 px, and through the
single file from a disk. Fails on anything wrong in the console and on sideways scroll. No device can be reached: every page gets a made-up
`navigator.usb` and `requestMIDIAccess` before its own code runs.

    npm run build && uv run --no-project --with playwright python tests/browser.py
    KP3_ZIP=/path/to/KP3PlusUpdater_0104.zip ...     also makes the real firmware in the browser and "sends" it to a made-up USB device
"""
import functools
import hashlib
import http.server
import json
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
ZIP = os.environ.get('KP3_ZIP')
bad = 0

# a USB device that says yes to everything a loader is asked, and keeps the blocks
FAKE = """
window.usbSent = []; window.usbAsked = 0;
(() => {
  const head = [0xf0, 0x42, 0x23, 0, 1, 0x1a], q = [];
  const say = (...b) => { const m = new Uint8Array(16); m.set([...head, ...b, 0xf7]); q.push(m) };
  const d = { vendorId: 0x0944, productId: 0x1001, configuration: null, open: async () => {}, close: async () => {}, selectConfiguration: async () => {}, claimInterface: async () => {},
    transferOut: async (e, m) => { const b = new Uint8Array(m); window.usbSent.push(b);
      if (b.length === 2) say(5, 0); else if (b.length !== 1024) { if (b[6] === 0) say(1, 0, 8, 0, 1); if (b[6] === 2) say(3, 1, 4); if (b[6] === 4) say(5, 0) }
      return { status: 'ok', bytesWritten: b.length } },
    transferIn: async () => { const m = q.shift(); return m ? { status: 'ok', data: new DataView(m.buffer) } : new Promise(() => {}) } };
  Object.defineProperty(navigator, 'usb', { configurable: true, value: { requestDevice: async () => { window.usbAsked++; return d } } });
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => ({ inputs: new Map(), outputs: new Map(), addEventListener() {}, removeEventListener() {} }) });
})();
"""


def check(ok, what):
    global bad
    print(('ok   ' if ok else 'FAIL ') + what)
    bad += not ok


def look(page, name):
    wide = page.evaluate('document.documentElement.scrollWidth - innerWidth')
    check(wide <= 0, f'{name}: no sideways scroll ({wide})')
    page.screenshot(path=str(SHOTS / f'{name}.png'), full_page=True)


def text(page, sel):
    return page.locator(sel).inner_text()


def to_send(page, first=False):
    if first:
        page.click('#next')
        check(page.locator('#next').is_disabled(), 'Next is shut until the box is ticked')
        page.check('#saved')
        page.click('#next')
        page.check('#shows-older')
        page.click('#korgs > summary')
        for way, word in (('windows', 'Device Manager'), ('mac', 'dmg')):
            page.click(f'#older-{way}')
            check(word in text(page, '#older') and 'must not be interrupted' in text(page, '#older'), f'an older unit: what to do on {way}')
        page.click('#older-windows')
        check('Code 39' in text(page, '#older'), 'and that Windows 11 may block the driver')
        check(page.evaluate("[...document.querySelectorAll('#older img.shot')].map((i) => i.naturalWidth)") == [530, 426], 'the pictures of taking the driver off are there')
        look(page, f'{TAG}-older')
        check(page.locator('#next').is_disabled(), 'Next is shut for an older unit')
        page.check('#shows-known')
        page.click('#next')
        page.click('#demo-bad')
        page.wait_for_selector('#file-state .bad')
        page.click('#demo-file')
        page.wait_for_selector('#file-state .good')
    else:
        page.click('#next')
        page.click('#next')
        page.click('#next')
    page.click('#next')


def journey(page, tag):
    global TAG
    TAG = tag
    look(page, f'{tag}-start')
    page.click('#demo')
    page.wait_for_selector('#demo-box')
    look(page, f'{tag}-choose')
    to_send(page, True)
    page.click('#find')
    page.wait_for_selector('#found.bad')
    marks = sorted(e.get_attribute('data-mark') for e in page.query_selector_all('svg.unit [data-mark]'))
    check(marks == ['C', 'D', 'dc', 'power', 'sampling', 'usb'], 'the drawings mark the three buttons, and the three places on the back')
    page.click('#p-ipl')
    page.select_option('#trouble', 'older')
    page.click('#find')
    page.wait_for_selector('#older')
    check('1.02' in text(page, '#found') and page.locator('#next').is_disabled(), 'a unit that says 1.02 is not sent anything')
    page.select_option('#trouble', 'none')
    page.click('#find')
    page.wait_for_selector('#found.good')
    look(page, f'{tag}-mode')
    page.click('#next')
    page.select_option('#trouble', 'breaks')
    page.click('#send')
    page.wait_for_selector('#again', timeout=20000)
    check("won't start normally" in text(page, '#send-state'), 'a break half-way says what it left behind')
    look(page, f'{tag}-broken')
    check('Pull the power adapter' in text(page, '#send-state'), 'and that the way on is the power adapter')
    page.click('#again')
    page.click('#p-off')
    page.wait_for_selector('#p-deaf')
    page.click('#p-pull')
    page.click('#p-ipl')
    for way, want in (('practice', 'without kpand0ra'), ('install', 'kpand0ra M1 answers')):
        if way == 'install':
            page.click('#now-install')
            page.click('#next')
            page.click('#next')
            page.click('#next')
            page.click('#next')
            page.click('#p-ipl')
        page.click('#find')
        page.wait_for_selector('#found.good')
        page.click('#next')
        check(('with kpand0ra' in text(page, '#what')) == (way == 'install'), f'{way}: the page names what it will send')
        page.click('#send')
        page.wait_for_selector('#send-state .good', timeout=30000)
        look(page, f'{tag}-{way}-sent')
        page.click('#next')
        page.click('#p-on')
        page.click('#ask')
        page.wait_for_selector('#answer .good')
        check(want in text(page, '#answer'), f'{way}: {want}')
    page.click('#compare')
    page.wait_for_selector('#compared .good', timeout=30000)
    look(page, f'{tag}-checked')
    page.click('#tab-Log')
    check('Firmware blocks, sent and confirmed' in text(page, '#view'), 'the log has the blocks as one line')
    look(page, f'{tag}-log')
    page.click('#tab-Help')
    look(page, f'{tag}-help')
    check(page.evaluate('window.usbAsked') == 0, 'the demo never asked for a real device')
    page.click('#tab-Firmware')
    page.click('#p-pull')
    page.click('.steps ol li:first-child button')
    page.check('#way-raise')
    look(page, f'{tag}-raise-choose')
    page.click('#next')
    page.click('#next')
    page.click('#next')
    page.click('#p-ipl')
    page.click('#find')
    page.wait_for_selector('#found.good')
    check('1.02' in text(page, '#found') and page.locator('#next').is_disabled(), 'from 1.02: found, and shut until the test block is refused')
    page.click('#try')
    page.wait_for_selector('#trial-state .good')
    look(page, f'{tag}-raise-tested')
    page.click('#p-pull')
    page.click('#next')
    page.click('#p-ipl')
    page.click('#find')
    page.wait_for_selector('#found.good')
    page.click('#next')
    check('must not fail' in text(page, '#step') and '1.02' in text(page, '#step'), 'from 1.02: the warning stands where it is sent')
    page.select_option('#trouble', 'last')
    page.click('#send')
    page.wait_for_selector('#keep-on', timeout=30000)
    check(page.locator('#again').count() == 0 and page.locator('#troubles').count() == 0 and page.locator('#back').is_disabled() and "Leave the unit's power on" in text(page, '#keep-on'), 'a break in the last block says to leave the power on, and nothing beside it says otherwise')
    look(page, f'{tag}-raise-last')
    page.click('#held-else')
    check('3F80' in text(page, '#ended'), 'and what to do when it did not end well')
    page.click('#leave-demo')
    page.wait_for_selector('#stock')


def real(page):
    """The owner's own way, with KORG's real zip and the made-up device."""
    page.click('#stock')
    page.check('#way-install')
    page.click('#next')
    page.check('#saved')
    page.click('#next')
    page.check('#shows-known')
    page.click('#next')
    page.set_input_files('#pick', ZIP)
    page.wait_for_selector('#file-state .good')
    page.click('#next')
    page.click('#find')
    page.wait_for_selector('#found.good')
    page.click('#next')
    page.click('#send')
    page.wait_for_selector('#send-state .good', timeout=60000)
    sent = page.evaluate("window.usbSent.filter((b) => b.length === 1024).map((b) => [...b])")
    want = json.loads((ROOT / 'src/patch-1.04-M1.json').read_text())['result']
    check(hashlib.sha256(bytes(x for b in sent for x in b)).hexdigest() == want, 'what went out over USB is exactly our file')
    page.click('#next')
    page.click('#midi')
    page.wait_for_selector('#port-input')
    page.reload()
    page.click('#stock')
    page.check('#way-back')
    page.click('#next')
    page.check('#saved')
    page.click('#next')
    page.check('#shows-known')
    page.click('#next')
    page.wait_for_selector('#file-state .good')
    check(page.locator('#next').is_enabled(), "KORG's file is still there after a reload")
    page.click('#forget')
    check(page.locator('#next').is_disabled() and page.evaluate("Object.keys(localStorage).filter((k) => k.includes('korg')).length") == 0, 'and gone when told to forget it')


def main():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / 'dist'))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome')
        for tag, url, w in (('site', f'http://localhost:{srv.server_port}/', 1180), ('phone', f'http://localhost:{srv.server_port}/', 390), ('file', (ROOT / 'dist/kpand0ra.html').as_uri(), 1180)):
            page = b.new_page(viewport={'width': w, 'height': 768})
            wrong = []
            page.on('console', lambda m: m.type in ('error', 'warning') and wrong.append(m.text))
            page.on('pageerror', lambda e: wrong.append(str(e)))
            page.add_init_script(FAKE)
            page.goto(url)
            journey(page, tag)
            if ZIP:
                real(page)
            check(not wrong, f'{tag}: nothing wrong in the console {wrong[:3]}')
            page.close()
        b.close()
    raise SystemExit(1 if bad else 0)


main()
