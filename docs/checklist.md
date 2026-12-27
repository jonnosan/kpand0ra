# The checklist

What a complete page for a device with our own firmware must have, and how far this one is. "Demo" means gone through on the demo unit in headless Chrome at 1180 and
390 px (`tests/browser.py`). On a KP3+ only finding it in update mode was tried (Windows, 26 Dec 2026; the unit had 1.02).

| ID | Part | State | How it is, and what is missing |
|---|---|---|---|
| W1 | Start screen | demo | one line and three ways in; without WebUSB the demo comes first |
| W2 | Demo unit | demo | its update mode is held to the real one's answers; can break off, refuse, not be found. **Gap:** no sound and no pad: there is no panel yet |
| W3 | Getting the firmware on | demo | is it for me, risks, saving, its version (with the way from an older one to 1.04), KORG's file, update mode, sending, checking. The page can't save the unit's data itself: it says how to on the unit |
| W4 | Going back, and recovery | demo | KORG's own file by the same steps; the first choice is a practice run with it |
| W5 | Every feature of the firmware | demo | new effects: choose, hear, place on the PROGRAM MEMORY buttons, 00.syx, send, take back. Free writing and calling are left out on purpose |
| W6 | The front panel, live | open | after the add-on has worked on a KP3+ |
| W7 | Your data as files | open | KORG documents dumps of settings and program memories; not built |
| W8 | Help, with credits | demo | |
| W9 | Log | demo | USB and MIDI; blocks are one counting line |
| W10 | Connection | demo | update mode by USB, normal use by MIDI |
| W11 | "Untested" labels | demo | from `src/tried.ts` |
| W12 | Offers only what the unit has | demo | sends only to a unit that says 1.04; the way from 1.02 only to one that says 1.02 |
| W13 | The firmware's source | built | `firmware/`, linked on every tab |
| W14 | Report a bug | built | on every tab, in the log and in Help |
