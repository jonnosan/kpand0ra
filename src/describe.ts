/** The words in the log. Firmware blocks are one counting line and their contents are never kept. */
import type { Meaning } from "../kit/src/core/log.js";
import type { Direction } from "../kit/src/core/port.js";
import { same } from "./bytes.js";
import { BLOCK, HEAD, parse, versionText } from "./loader.js";
import { IDENTITY, isIdentity, parseReply, SERVICE } from "./monitor.js";

const BLOCKS_GROUP = "Firmware blocks, sent and confirmed", READ_GROUP = "Reading the firmware back";
export function describer(): (dir: Direction, m: Uint8Array) => Meaning {
  let inBlock = false;
  return (dir, m) => {
    if (dir === "out") {
      if (m.length === BLOCK) return ((inBlock = true), { text: "a block's contents", group: BLOCKS_GROUP, hidden: 0 });
      if (inBlock && m.length === 2) return { text: "a block's sum", group: BLOCKS_GROUP };
      if (same(m.subarray(0, 6), HEAD)) {
        if (m[6] === 6) return { text: `block ${((m[7] ?? 0) << 7) + (m[8] ?? 0) + 1}`, group: BLOCKS_GROUP };
        inBlock = false;
        return { text: m[6] === 0 ? "are you in update mode?" : m[6] === 2 ? "which version have you got?" : m[6] === 4 ? "start an update" : "unknown" };
      }
      if (same(m, IDENTITY)) return { text: "who are you?" };
      if (same(m.subarray(0, 6), SERVICE)) return m[7] === 1 ? { text: "read some of the firmware", group: READ_GROUP } : { text: "have you got kpand0ra?" };
      return { text: "unknown" };
    }
    if (same(m.subarray(0, 6), HEAD)) {
      const a = parse(m);
      if (a.is === "ok") return inBlock ? { text: "written", group: BLOCKS_GROUP } : { text: "go ahead" };
      return { text: a.is === "here" ? "yes, a KP3+ in update mode" : a.is === "version" ? versionText(a.version) : a.is === "error" ? `refused: ${a.why}` : "unknown" };
    }
    if (isIdentity(m)) return { text: "a KP3+" };
    const r = parseReply(m);
    if (r) return r.op === 1 ? { text: "a piece of the firmware", group: READ_GROUP, hidden: 16 } : { text: `yes: ${String.fromCharCode(...r.data)}` };
    return { text: "unknown" };
  };
}
