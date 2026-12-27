/** What was tried and how, for every label on the page: the only table of it. A row becomes true only after that part was done on a real KP3+
 *  THROUGH THIS PAGE. The demo unit and the emulator don't count. */
export const TRIED = {
  build: { part: "Making the firmware from KORG's file", unit: false, how: "M3 has not been on a KP3+. The earlier M1, made the same way, was sent and read back on one, 26 Dec 2026: all 256 KB the same" },
  find: { part: "Finding a KP3+ in update mode, on Windows with Zadig's driver", unit: true, how: "On one KP3+, which had 1.02, 26 Dec 2026" },
  findMac: { part: "The same on a Mac", unit: false, how: "On the demo unit, whose update mode answers as the KP3+'s own code did in an emulator" },
  older: { part: "From an older version to 1.04, with KORG's updater", unit: false, how: "Written from KORG's instructions and Windows' own" },
  raise: { part: "From 1.02 to 1.04, sent by this page", unit: true, how: "On one KP3+, 26 Dec 2026, on Windows: the test block was refused (Err6), the update went through, and the unit shows 1.04" },
  send: { part: "Putting our add-on on", unit: false, how: "Not with M3. The earlier M1 went on one KP3+ with KORG's 1.04, on Windows, 26 Dec 2026" },
  back: { part: "Sending KORG's 1.04 to a unit that has 1.04 already: going back, and the practice run", unit: true, how: "From our earlier add-on, M1, back to KORG's own, on one KP3+, on Windows, 26 Dec 2026" },
  addon: { part: "The add-on at work", unit: false, how: "M3 in an emulator only. The earlier M1 answered, and read one KP3+'s whole firmware, over USB, 26 Dec 2026. Not tried yet: over MIDI leads, and long use" },
  give: { part: "Sending new effects to the unit", unit: false, how: "In an emulator. The ten effects themselves have each been played on one KP3+, 27 Dec 2026, but were put there by another program" },
  card: { part: "New effects from the SD card", unit: false, how: "In an emulator only" },
  check: { part: "Asking the unit which firmware it has", unit: true, how: "On one KP3+ with KORG's 1.04, over its USB lead, 26 Dec 2026" },
  compare: { part: "Comparing the unit's firmware with the file", unit: true, how: "All 256 KB of one KP3+ with the earlier add-on, M1, 26 Dec 2026" },
  recover: { part: "Bringing back a KP3+ that doesn't start any more", unit: false, how: "On the demo unit. The steps are those of going back, but our unit has always started" },
} as const;
export type Part = keyof typeof TRIED;
