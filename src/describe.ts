/** The words in the log. Firmware blocks are one counting line and their contents are never kept. */
import type { Meaning } from "../kit/src/core/log.js";
import type { Direction } from "../kit/src/core/port.js";
import { same } from "./bytes.js";
import { BLOCK, HEAD, parse, versionText } from "./loader.js";
import { COMMIT, FORGET, NAMES, STORE } from "./effects.js";
import { IDENTITY, isIdentity, parseButton, parseRefusal, parseReply, SERVICE, unpack7 } from "./monitor.js";

const BLOCKS_GROUP = "Firmware blocks, sent and confirmed", READ_GROUP = "Reading the firmware back", STORE_GROUP = "Effects, sent and confirmed";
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
      if (same(m.subarray(0, 6), SERVICE)) {
        const b = unpack7(m.subarray(6, -1));
        if (b[0] === STORE) return { text: "a piece of an effect", group: STORE_GROUP, hidden: 16 };
        if (b[0] === COMMIT) return { text: `use it in place of ${b[8]} ${NAMES[b[8] ?? 0] ?? ""}` };
        if (b[0] === FORGET) return { text: "forget all effects" };
        if (b[0] !== 1) return { text: "have you got kpand0ra?" };
        return b[3] === 0xff ? { text: "which effects have you got?" } : { text: "read some of the firmware", group: READ_GROUP };
      }
      if (m.length === 9 && m[5] === 0x1a && m[6] === 0x1c) return { text: `what is on PROGRAM MEMORY ${(m[7] ?? 0) + 1}?` };
      return { text: "unknown" };
    }
    if (same(m.subarray(0, 6), HEAD)) {
      const a = parse(m);
      if (a.is === "ok") return inBlock ? { text: "written", group: BLOCKS_GROUP } : { text: "go ahead" };
      return { text: a.is === "here" ? "yes, a KP3+ in update mode" : a.is === "version" ? versionText(a.version) : a.is === "error" ? `refused: ${a.why}` : "unknown" };
    }
    if (isIdentity(m)) return { text: "a KP3+" };
    const no = parseRefusal(m), held = parseButton(m), r = parseReply(m);
    if (no) return { text: no.code === 4 ? "refused: busy" : `refused (${no.code})` };
    if (held) return { text: `PROGRAM MEMORY ${held.n + 1}: ${held.button.program} ${NAMES[held.button.program] ?? ""}`, hidden: 16 };
    if (r?.op === STORE) return { text: "stored", group: STORE_GROUP };
    if (r && (r.op === COMMIT || r.op === FORGET || r.at >= 0x40000)) return { text: r.data.some((x) => x) ? `effects at ${[...r.data].filter((x) => x).map((x) => x - 1).join(", ")}` : "no effects" };
    if (r) return r.op === 1 ? { text: "a piece of the firmware", group: READ_GROUP, hidden: 16 } : { text: `yes: ${String.fromCharCode(...r.data)}` };
    return { text: "unknown" };
  };
}
