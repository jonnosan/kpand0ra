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


def until(page, js):
    for _ in range(100):
        if page.evaluate(js):
            return
        page.wait_for_timeout(100)
    raise SystemExit(f'FAIL waited in vain for {js}')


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
    for way, want in (('practice', 'without kpand0ra'), ('install', 'kpand0ra M4 answers')):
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
    page.click('.steps > li:first-child .head')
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


def effects(page, tag):
    """The Effects tab on the demo unit: hear, choose, 00.syx, send, back, and the card at switch-on."""
    page.click('#demo-fx')
    page.wait_for_selector('#fx-says .good')
    check(page.locator('.fx').count() == 10 and page.locator('.fx input:checked').count() == 8, 'effects: ten, eight of them ticked')
    look(page, f'{tag}-effects')
    page.click('.fx[data-id=sink] .play')
    until(page, "document.querySelector('audio').currentTime > 0.2")
    check(page.locator('.play[aria-pressed=true]').count() == 1, 'effects: one is heard')
    page.click('.fx[data-id=sink] .play')
    check(page.evaluate("document.querySelector('audio').paused"), 'effects: and stopped')
    with page.expect_download() as got:
        page.click('#fx-save')
    want = json.loads((ROOT / 'tests/vectors/card.json').read_text())
    check(got.value.suggested_filename == '00.syx' and hashlib.sha256(Path(got.value.path()).read_bytes()).hexdigest() == want['sha256'], 'effects: 00.syx is byte for byte our Python tool\'s')
    page.click('#fx-give')
    page.wait_for_selector('#fx-state .good')
    check('145 Vocoder' in text(page, '#fx-has'), 'effects: the unit has them')
    check('dArk' in text(page, '.fx[data-id=dark_echo]'), 'effects: each says what the display will show')
    page.check('.fx[data-id=tide] input')
    check('untick 1' in text(page, '#fx-clash') and page.locator('#fx-save').is_disabled() and page.locator('#fx-give').is_disabled(), 'effects: nine are too many')
    page.uncheck('.fx[data-id=dust] input')
    page.select_option('.fx[data-id=tide] select', 'p0')
    check('0 MorphFilt' in text(page, '#fx-clash'), 'effects: nor two in one place')
    page.select_option('.fx[data-id=tide] select', 'p129')
    page.click('#fx-back')
    until(page, "document.querySelector('#fx-state').innerText.includes('effects are back')")
    page.click('#fx-card')
    until(page, "document.querySelector('#fx-has')?.innerText.includes('129 HouseBeat')")
    look(page, f'{tag}-effects-card')
    page.set_input_files('#fx-pick', {'name': 'bad.syx', 'mimeType': 'application/octet-stream', 'buffer': b'\xf0\x01\xf7'})
    page.wait_for_selector('.notice')
    check('Nothing was taken' in text(page, '.notice'), 'effects: a wrong file is refused')
    page.click('#leave-demo')
    page.wait_for_selector('#stock')
    page.click('#tab-Effects')
    check(page.locator('#fx-give').is_disabled() and page.locator('#fx-save').is_enabled(), 'effects: with no unit only the file can be made')
    page.click('#tab-Start')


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
    want = json.loads((ROOT / 'src/patch-1.04-M4.json').read_text())['result']
    check(hashlib.sha256(bytes(x for b in sent for x in b)).hexdigest() == want, 'what went out over USB is exactly our file')
    page.click('#next')
    page.click('#midi')
    page.wait_for_selector('#port-input')
    page.reload()
    page.wait_for_selector('#tab-Firmware[aria-selected=true]')
    page.click('#tab-Start')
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


def broken(b, url):
    """A real send cut off by closing the tab: the next visit knows it; while it runs, another tab sends nothing."""
    ctx = b.new_context(viewport={'width': 1180, 'height': 768})
    ctx.add_init_script(FAKE.replace("if (b.length === 2) say(5, 0)", "if (b.length === 2 && window.usbSent.filter((x) => x.length === 1024).length < 21) say(5, 0)"))

    def to(page):
        page.goto(url)
        page.click('#stock')
        page.check('#way-back')
        page.click('#next')
        page.check('#saved')
        page.click('#next')
        page.check('#shows-known')
        page.click('#next')
        if page.locator('#file-state .good').count() == 0:
            page.set_input_files('#pick', ZIP)
        page.wait_for_selector('#file-state .good')
        page.click('#next')
        page.click('#find')
        page.wait_for_selector('#found.good')
        page.click('#next')
        page.click('#send')
    one = ctx.new_page()
    to(one)
    until(one, "document.querySelector('#send-state').innerText.includes('Block 20 of')")
    two = ctx.new_page()
    two.goto(url)
    two.wait_for_selector('#other-tab')
    check('power on' in text(two, '#other-tab') and two.locator('#hurt').count() == 0, 'a second tab says to leave the power on, not that something broke')
    two.click('#tab-Firmware')
    check(two.locator('#wait').count() == 1 and two.locator('.steps').count() == 0 and two.locator('#troubles').count() == 0, 'and leads nowhere')
    look(two, 'site-other-tab')
    check(two.evaluate("window.usbSent.length") == 0, 'and sends nothing')
    one.close(run_before_unload=False)
    two.wait_for_selector('#hurt')
    check("won't start normally" in text(two, '#hurt') and two.locator('#other-tab').count() == 0, 'the first tab closed half-way: now it is broken, and the second says so by itself')
    two.reload()
    two.wait_for_selector('#hurt')
    check(two.get_attribute('#tab-Firmware', 'aria-selected') == 'true', 'after a reload it still says so, on the tab the address names')
    look(two, 'site-hurt')
    # a retry, with a tab open that knew of the broken attempt already
    three = ctx.new_page()
    to(three)
    until(three, "document.querySelector('#send-state').innerText.includes('Block 20 of')")
    two.wait_for_selector('#other-tab')
    check(two.locator('#hurt').count() == 0, 'a retry is told to the tab that called it broken')
    three.close(run_before_unload=False)
    two.wait_for_selector('#hurt')
    # the page that sent the last block of a raise is gone
    two.evaluate("localStorage.setItem('kpand0ra:half-written', 'last')")
    two.reload()
    two.wait_for_selector('#keep-on')
    check("Leave the unit's power on" in text(two, '#keep-on') and two.locator('#hurt').count() == 0 and two.locator('#troubles').count() == 0, 'after a reload in the last block the page still says to leave the power on')
    look(two, 'site-held')
    two.click('#held-else')
    two.wait_for_selector('#ended')
    two.click('#tab-Start')
    two.wait_for_selector('#hurt')
    two.click('#mend')
    check(two.locator('#way-recover').is_checked(), 'and leads to bringing it back')
    two.click('#tab-Start')
    two.click('#mended')
    until(two, "!document.querySelector('#hurt')")
    check(two.locator('#hurt').count() == 0 and two.evaluate("localStorage.getItem('kpand0ra:half-written')") is None, 'gone once its owner says that it starts')
    two.click('#tab-Help')
    two.click('#tab-Log')
    two.go_back()
    two.wait_for_selector('#tab-Help[aria-selected=true]')
    check(True, 'Back goes to the tab before')
    ctx.close()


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
            effects(page, tag)
            if ZIP:
                real(page)
            check(not wrong, f'{tag}: nothing wrong in the console {wrong[:3]}')
            page.close()
        if ZIP:
            broken(b, f'http://localhost:{srv.server_port}/')
        b.close()
    raise SystemExit(1 if bad else 0)


main()
