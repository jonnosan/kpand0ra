/** What was tried and how, for every label on the page: the only table of it. A row becomes true only after that part was done on a real KP3+
 *  THROUGH THIS PAGE. The demo unit and the emulator don't count. */
export const TRIED = {
  build: { part: "Making the firmware from KORG's file", unit: true, how: "M4 was made by this page, sent to one KP3+ and read back, 27 Dec 2026: all 256 KB the same" },
  find: { part: "Finding a KP3+ in update mode, on Windows with Zadig's driver", unit: true, how: "On one KP3+, which had 1.02, 26 Dec 2026" },
  findMac: { part: "The same on a Mac", unit: true, how: "On one KP3+ with KORG's 1.04, in Chrome, through a USB hub and with no driver, 27 Dec 2026" },
  older: { part: "From an older version to 1.04, with KORG's updater", unit: false, how: "Written from KORG's instructions and Windows' own" },
  raise: { part: "From 1.02 to 1.04, sent by this page", unit: true, how: "On one KP3+, 26 Dec 2026, on Windows: the test block was refused (Err6), the update went through, and the unit shows 1.04" },
  send: { part: "Putting our add-on on", unit: true, how: "M4 went on one KP3+ that had M3, on Windows, and on the same one from KORG's 1.04, on a Mac, 27 Dec 2026" },
  back: { part: "Sending KORG's 1.04 to a unit that has 1.04 already: going back, and the practice run", unit: true, how: "From our earlier add-on, M1, back to KORG's own, on one KP3+, on Windows, 26 Dec 2026" },
  addon: { part: "The add-on at work", unit: true, how: "M4 answered, and read one KP3+'s whole firmware, over USB, 27 Dec 2026. Over MIDI leads this page asked it, gave it effects and took them back. Not tried yet: long use" },
  give: { part: "Sending new effects to the unit", unit: true, how: "This page put the first eight effects on one KP3+ with M4, over USB, 27 Dec 2026; the display had all eight names. Seven were heard to work. The eighth, Ensemble, was too faint; the stronger one that is here now ran on it the same day" },
  card: { part: "New effects from the SD card", unit: true, how: "One KP3+ with M4 loaded all eight from 00.syx at switch-on, names and full FX DEPTH too, 27 Dec 2026. Without the card, and with MUTE held, they stayed away" },
  check: { part: "Asking the unit which firmware it has", unit: true, how: "On one KP3+ with KORG's 1.04, over its USB lead, 26 Dec 2026" },
  compare: { part: "Comparing the unit's firmware with the file", unit: true, how: "All 256 KB of one KP3+ with the earlier add-on, M1, 26 Dec 2026" },
  recover: { part: "Bringing back a KP3+ that doesn't start any more", unit: true, how: "One KP3+ had its power pulled on purpose at block 101 of 256, 27 Dec 2026, on Windows. It stayed dark, but still showed IPL, and these steps brought it back" },
} as const;
export type Part = keyof typeof TRIED;
