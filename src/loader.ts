/** The messages of the KP3+'s own update mode (the display shows "IPL"). They go over plain USB, not MIDI.
 *
 *  THE UNIT DOESN'T CHECK THE COMMAND NUMBER: one it doesn't know sends it running through whatever lies after its table. So the four here,
 *  0, 2, 4 and 6, are the only ones that can be made, and nothing else on this page writes to that connection. */
import { same } from "./bytes.js";

export const HEAD = [0xf0, 0x42, 0x23, 0x00, 0x01, 0x1a] as const;
export const BLOCK = 1024, BLOCKS = 256, IMAGE = BLOCK * BLOCKS;
/** Blocks the unit only keeps in its memory: it compares them with its update mode at the end. From this one on it erases. */
export const FIRST_WRITTEN = 8;
/** The only version we know the inside of, as the unit says it. */
export const KNOWN = [1, 4] as const;
/** The older version this page can bring to 1.04. Its update code isn't in our hands; KORG's one updater talks to every version alike. */
export const OLDER = [1, 2] as const;

const message = (...rest: number[]) => Uint8Array.from([...HEAD, ...rest]);
export const areYouThere = () => message(0, 0xf7);
export const whichVersion = () => message(2, 0, 0xf7);
/** 1,024-byte blocks in 8-bit data. With 0x40 the unit takes any version, also the one it has: KORG's own updater always sends it so. */
export const start = () => message(4, 1, 0, KNOWN[0] | 0x40, KNOWN[1], 0xf7);
export function blockHeader(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n >= BLOCKS) throw new Error(`no block ${n}`);
  return message(6, n >> 7, n & 0x7f);
}
export const blockEnd = (data: Uint8Array) => Uint8Array.of(data.reduce((s, b) => (s + b) & 0xff, 0), 0xf7);

/** The same with a wrong sum: the unit must refuse the block. */
export const wrongEnd = (data: Uint8Array) => Uint8Array.of(((blockEnd(data)[0] ?? 0) + 1) & 0xff, 0xf7);

export type Answer =
  | { is: "here" } | { is: "version"; version: readonly [number, number] } | { is: "ok" }
  | { is: "error"; code: number; why: string } | { is: "other" };
const WHY: Readonly<Record<number, string>> = {
  1: "it isn't meant for this unit", 3: "a message arrived damaged", 4: "it doesn't know this kind of block", 5: "a block came out of turn",
  6: "a block arrived damaged", 9: "it couldn't write its flash memory", 11: "it doesn't take this version",
};
/** The unit always sends 16 bytes: the message, then zeros. */
export function parse(b: Uint8Array): Answer {
  const end = b.indexOf(0xf7);
  if (end < 0 || !same(b.subarray(0, 6), HEAD) || b.subarray(end + 1).some((x) => x !== 0)) return { is: "other" };
  const [kind, x, y] = b.subarray(6, end), n = end - 6;
  if (n === 5 && same(b.subarray(6, end), [1, 0, 8, 0, 1])) return { is: "here" };
  if (kind === 3 && n === 3) return { is: "version", version: [x ?? 0, y ?? 0] };
  if (kind === 5 && n === 2) return x === 0 ? { is: "ok" } : { is: "error", code: x ?? 0, why: WHY[x ?? 0] ?? `error ${x}` };
  return { is: "other" };
}
export const versionText = ([hi, lo]: readonly [number, number]) => `${hi}.${String(lo).padStart(2, "0")}`;
