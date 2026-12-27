# kpand0ra

New effects for the KORG KAOSS PAD KP3+: <https://kpand0ra.jamtronix.com>. The page puts a small free add-on on it from the browser, and takes it off again. The add-on
plays up to eight effects of our own, or yours, from the SD card or sent over USB. Everything can be tried first on a demo unit, with no KP3+.

**Tried on one KP3+ so far** (Windows, 26 Dec 2026): this page brought it from 1.02 to KORG's 1.04, put the first add-on (M1) on, and read all 256 KB back, the same as the
file. It has gone back to KORG's 1.04 too. The add-on the page puts on now, M4, went on one on 27 Dec 2026 and took eight new effects from the page over USB, and from its SD card at switch-on. Its power was pulled on purpose part-way through an update: it no longer started, and the page brought it back. At your own risk.

It works with KORG's firmware 1.04. One with 1.02 can first be brought to KORG's 1.04 by the page itself; older ones need
KORG's own updater, and the page says how.

Not made, checked or endorsed by KORG; KORG, KAOSS PAD and KP3+ are theirs. None of their firmware is here: where our changes meet their file, the repo holds a
place, a length and a SHA-256, and the owner brings the file.

- **Make your own effects:** [effects/](effects/), a kit in Python with a simulator; no KP3+ needed to begin
- **Source code of the add-on:** [firmware/](firmware/), with the script that builds the same file as the page
- **Something wrong?** [Report a bug](https://github.com/jonnosan/kpand0ra/issues/new)
- **How to use it:** the page's Firmware and Help tabs. Chrome or Edge on a computer; elsewhere the demo works, and the file for the SD card can be made
- **What the page must do, and what is missing:** [docs/checklist.md](docs/checklist.md)
- **Whose work is in it:** [THIRD-PARTY.md](THIRD-PARTY.md)

## How it works

In update mode (the display shows IPL) the KP3+ is a plain USB device, not MIDI, so the page uses WebUSB. It sends KORG's 256 blocks of 1,024 bytes in the way KORG's
own updater does, and waits for the unit to confirm each. A wrong or missing answer ends it; nothing is repeated or skipped. The first 8 KB, which hold the update mode
itself, are always KORG's own. On a unit with 1.04 they are the same already, and it leaves them alone. **From 1.02 they differ, and the unit rewrites them at the very end: power lost in that
moment may leave it without an update mode.** So that is a way of its own, with a test block first and its own warnings.

**The unit doesn't check the number of a command in this mode**: an unknown one makes it run through whatever lies there. The page can only make the four it needs.

## Working on it

    npm ci
    npm run dev                 # http://localhost:5173
    npm test                    # unit tests
    npm run build               # dist/, and dist/kpand0ra.html: the whole page in one file
    npm run browser             # goes through the built page in Chrome (needs uv); pictures in shots/

| ID | Where | What |
|---|---|---|
| F1 | `src/loader.ts`, `src/wire.ts`, `src/flasher.ts` | the update mode's messages, the USB connection, the sending |
| F2 | `src/firmware.ts`, `src/patch-1.04-M4.json` | our firmware from KORG's file; the data is made by `tools/make_patch.py` |
| F3 | `src/monitor.ts` | asking the add-on over MIDI, and comparing what is on the unit |
| F8 | `src/effects.ts`, `src/effects.json`, `public/clips/` | the effects, where they go, and `00.syx`. The data and the sounds are made from `effects/` by `tools/make_effects.py` |
| F4 | `src/demo.ts` | the demo unit. `tests/vectors/loader.json` is what the KP3+'s own update code answered in an emulator, and the demo is held to it |
| F5 | `src/model.ts`, `src/app.tsx`, `src/views/` | what the page knows and does, and how it is drawn |
| F6 | `src/tried.ts` | the one table of what was tried |
| F7 | `kit/` | a copy of jtx-panel-kit from one commit; changed only there, then `tools/take-kit.sh` |

`KP3_ZIP` (KORG's KP3PlusUpdater_0104.zip) adds the tests that need KORG's file; they are skipped without it.

Licence: [MIT](LICENSE). The licence covers this project's own code and drawings. It gives no rights in the firmware of the KORG KAOSS PAD KP3+, which belongs to KORG and is not in this repository.
