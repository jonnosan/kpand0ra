/** What was tried and how, for every label on the page: the only table of it. A row becomes true only after that part was done on a real KP3+
 *  THROUGH THIS PAGE. The demo unit and the emulator don't count. */
export const TRIED = {
  build: { part: "Making the firmware from KORG's file", unit: false, how: "The file it makes is byte for byte the one our build script makes. Never on a KP3+" },
  find: { part: "Finding a KP3+ in update mode, on Windows with Zadig's driver", unit: true, how: "On one KP3+, which had 1.02, 26 Dec 2026" },
  findMac: { part: "The same on a Mac", unit: false, how: "On the demo unit, whose update mode answers as the KP3+'s own code did in an emulator" },
  older: { part: "From an older version to 1.04, with KORG's updater", unit: false, how: "Written from KORG's instructions and Windows' own" },
  raise: { part: "From 1.02 to 1.04, sent by this page", unit: true, how: "On one KP3+, 26 Dec 2026, on Windows: the test block was refused (Err6), the update went through, and the unit shows 1.04" },
  send: { part: "Sending: a practice run, our add-on, going back", unit: false, how: "Every step, with failures, on the demo unit. The KP3+'s own update code took the same messages in an emulator" },
  addon: { part: "The add-on at work", unit: false, how: "Over a thousand messages in an emulator, damaged ones too" },
  check: { part: "Asking the unit which firmware it has", unit: true, how: "On one KP3+ with KORG's 1.04, over its USB lead, 26 Dec 2026" },
  compare: { part: "Comparing the unit's firmware with the file", unit: false, how: "On the demo unit" },
  recover: { part: "When it doesn't start any more", unit: false, how: "On the demo unit" },
} as const;
export type Part = keyof typeof TRIED;
