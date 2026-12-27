/** Sending a firmware to a KP3+ in update mode. One rule: a wrong or missing answer ends it. Nothing is sent twice and nothing is skipped;
 *  the way on is always to take the unit's power away, enter update mode again and start from the first block. Its Power button won't do:
 *  from the first question on, update mode ignores it until the update has ended (the unit's code, 0xDBE). The caller closes the wire. */
import { type BlockPlan, type Outcome as Sent, sendBlocks } from "jtx-panel-kit/install/send";
import { areYouThere, blockEnd, blockHeader, BLOCK, BLOCKS, FIRST_WRITTEN, IMAGE, KNOWN, OLDER, parse, start, versionText, whichVersion, wrongEnd, type Answer } from "./loader.js";
import { WireError, type Wire } from "./wire.js";

export const ASK_MS = 3_000;
/** A block can take an erase of 64 KB with many tries: about 12 s at worst, worked out from the unit's code. */
export const BLOCK_MS = 30_000;
/** The last block from another version: two more erases and 8 KB written, about 70 s at the very worst. */
export const LAST_MS = 120_000;
/** KORG's own updater waits this long after every answer. */
const PAUSE_MS = 20;
export const RESTART = "Pull the power adapter out of the KP3+ (its Power button may do nothing in update mode), wait a few seconds, plug it in, and enter update mode again.";
const AGAIN = `${RESTART} Then look for it again.`;

export type Found = { is: "ready"; version: string } | { is: "no"; why: string; /** it is older than what the page knows */ older?: boolean };
/** Asks who is there and which version it has. Only 1.04 is taken: the first 8 KB of another version, its update mode, differs, and the unit
 *  then rewrites its own way back (0xCBC). `raise` is for just that, asked for by the owner: it takes 1.02, and nothing else. */
export async function identify(w: Wire, raise = false): Promise<Found> {
  const ask = async (m: Uint8Array): Promise<Answer | null> => {
    await w.send(m);
    const a = await w.receive(ASK_MS);
    return a && parse(a);
  };
  try {
    const here = await ask(areYouThere());
    if (here?.is !== "here") return { is: "no", why: `${here ? "It answered something else than expected, perhaps left over from a broken update." : "It doesn't answer."} ${AGAIN}` };
    const v = await ask(whichVersion());
    if (v?.is !== "version") return { is: "no", why: `It didn't say which version it has. ${AGAIN}` };
    const want = raise ? OLDER : KNOWN, has = versionText(v.version);
    if (raise && v.version[0] === KNOWN[0] && v.version[1] === KNOWN[1]) return { is: "no", why: `This KP3+ has firmware ${has} already. Go back to Choose, and take the practice run. Nothing was changed.` };
    if (raise && (v.version[0] !== want[0] || v.version[1] !== want[1])) return { is: "no", why: `This KP3+ has firmware ${has}. The page can only do this from ${versionText(OLDER)}: use KORG's own updater. No firmware was sent to it.` };
    if (v.version[0] !== want[0] || v.version[1] !== want[1]) {
      const older = v.version[0] < KNOWN[0] || (v.version[0] === KNOWN[0] && v.version[1] < KNOWN[1]);
      return { is: "no", older, why: `This KP3+ has firmware ${versionText(v.version)}, and this needs ${versionText(KNOWN)}. Nothing was sent to it just now. ${older ? "What to do is below." : "Don't go on: the page would have to learn that version first."}` };
    }
    return { is: "ready", version: versionText(v.version) };
  } catch (e) {
    if (e instanceof WireError) return { is: "no", why: `${e.message} ${AGAIN}` };
    throw e;
  }
}

/** The kit's, and `ended`: its owner has said that this did not end well. */
export type Outcome = Extract<Sent, { is: "done" }> | (Extract<Sent, { is: "failed" }> & { ended?: boolean });
/** One block with a wrong sum, which the unit must refuse. It shows that this unit takes our messages and checks what arrives, and changes
 *  nothing: the block is refused before it is used. The unit then wants its power taken away. */
export async function trial(w: Wire, image: Uint8Array): Promise<{ is: "passed" } | { is: "no"; why: string }> {
  const no = (why: string) => ({ is: "no" as const, why });
  const found = await identify(w, true);
  if (found.is === "no") return no(found.why);
  try {
    await w.send(start());
    const a = await w.receive(ASK_MS), p = a && parse(a);
    if (p?.is !== "ok") return no(`The unit didn't take the start of an update${p?.is === "error" ? `: ${p.why}` : ""}. Nothing was changed. Pull the power adapter out, then start the unit as usual, and don't go on.`);
    const data = image.slice(0, BLOCK);
    await w.send(blockHeader(0));
    await w.send(data);
    await w.send(wrongEnd(data));
    const b = await w.receive(BLOCK_MS), q = b && parse(b);
    if (q?.is === "error" && q.code === 6) return { is: "passed" };
    return no(`The unit should have refused the test block as damaged, but ${!b ? "didn't answer" : q?.is === "ok" ? "took it" : "answered something else"}. Pull the power adapter out, then start the unit as usual, and don't go on.`);
  } catch (e) {
    if (e instanceof WireError) return no(e.message);
    throw e;
  }
}
export interface FlashOptions {
  /** SHA-256 of the images that may be sent. */
  allowed: readonly string[];
  progress?(confirmed: number, of: number): void;
  signal?: AbortSignal;
  /** ms after every answer; the demo and the tests need none */
  pause?: number;
  /** from 1.02: at the end the unit also rewrites its update mode */
  raise?: boolean;
}
/** The KP3+'s way of taking a firmware, for the kit's sender. */
export const plan = ({ allowed, pause = PAUSE_MS, raise = false }: Pick<FlashOptions, "allowed" | "pause" | "raise">): BlockPlan => ({
  allowed, start: start(), startMs: ASK_MS, blocks: BLOCKS, pauseMs: pause, firstWritten: FIRST_WRITTEN,
  // asked again, now: the unit may have been changed since it was found
  ready: async (w) => {
    const found = await identify(w, raise);
    return found.is === "no" ? found.why : null;
  },
  block: (image, n) => {
    const data = image.subarray(n * BLOCK, (n + 1) * BLOCK);
    return [blockHeader(n), data, blockEnd(data)];
  },
  blockMs: (n) => (raise && n === BLOCKS - 1 ? LAST_MS : BLOCK_MS),
  refusal: (a) => {
    const p = parse(a);
    return p.is === "ok" ? null : p.is === "error" ? `The unit refused: ${p.why}.` : "The unit answered something unexpected.";
  },
  silent: "The unit stopped answering.",
  ...(raise ? { keepOnFrom: BLOCKS - 1 } : {}),
});
export async function flash(w: Wire, image: Uint8Array, { progress, signal, ...how }: FlashOptions): Promise<Outcome> {
  if (image.length !== IMAGE) return { is: "failed", confirmed: 0, written: false, stopped: false, why: "The page's file isn't one it knows. Nothing was sent." };
  return sendBlocks(w, image, plan(how), { signal, ...(progress ? { progress } : {}) });
}
