/** Sending a firmware to a KP3+ in update mode. One rule: a wrong or missing answer ends it. Nothing is sent twice and nothing is skipped;
 *  the way on is always to take the unit's power away, enter update mode again and start from the first block. Its Power button won't do:
 *  from the first question on, update mode ignores it until the update has ended (the unit's code, 0xDBE). The caller closes the wire. */
import { sha256 } from "./bytes.js";
import { areYouThere, blockEnd, blockHeader, BLOCK, BLOCKS, FIRST_WRITTEN, IMAGE, KNOWN, parse, start, versionText, whichVersion, type Answer } from "./loader.js";
import { WireError, type Wire } from "./wire.js";

export const ASK_MS = 3_000;
/** A block can take an erase of 64 KB with many tries: about 12 s at worst, worked out from the unit's code. */
export const BLOCK_MS = 30_000;
/** KORG's own updater waits this long after every answer. */
const PAUSE_MS = 20;
export const RESTART = "Pull the power adapter out of the KP3+ (its Power button may do nothing in update mode), wait a few seconds, plug it in, and enter update mode again.";
const AGAIN = `${RESTART} Then look for it again.`;

export type Found = { is: "ready"; version: string } | { is: "no"; why: string; /** it is older than what the page knows */ older?: boolean };
/** Asks who is there and which version it has. Only 1.04 is taken: the first 8 KB of another version, its update mode, may differ, and the unit
 *  would then rewrite its own way back. */
export async function identify(w: Wire): Promise<Found> {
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
    if (v.version[0] !== KNOWN[0] || v.version[1] !== KNOWN[1])
{
      const older = v.version[0] < KNOWN[0] || (v.version[0] === KNOWN[0] && v.version[1] < KNOWN[1]);
      return { is: "no", older, why: `This KP3+ has firmware ${versionText(v.version)}, and this page only knows ${versionText(KNOWN)}. No firmware was sent to it. ${older ? "What to do is below." : "Don't go on: the page would have to learn that version first."}` };
    }
    return { is: "ready", version: versionText(v.version) };
  } catch (e) {
    if (e instanceof WireError) return { is: "no", why: `${e.message} ${AGAIN}` };
    throw e;
  }
}

/** `written`: whether the unit may have begun to erase in THIS attempt. An earlier one is the model's to remember (`Model.hurt`). */
export type Outcome = { is: "done" } | { is: "failed"; confirmed: number; written: boolean; stopped: boolean; why: string };
export interface FlashOptions {
  /** SHA-256 of the images that may be sent. */
  allowed: readonly string[];
  progress?(confirmed: number): void;
  signal?: AbortSignal;
  /** ms after every answer; the demo and the tests need none */
  pause?: number;
}
export async function flash(w: Wire, given: Uint8Array, { allowed, progress, signal, pause = PAUSE_MS }: FlashOptions): Promise<Outcome> {
  const image = new Uint8Array(given); // a copy: what is checked is what is sent
  let sent = 0, confirmed = 0;
  const failed = (why: string, stopped = false): Outcome => ({ is: "failed", confirmed, written: sent > FIRST_WRITTEN, stopped, why });
  if (image.length !== IMAGE || !allowed.includes(await sha256(image))) return failed("The page's file isn't one it knows. Nothing was sent.");
  const found = await identify(w); // again, now: the unit may have been changed since it was found
  if (found.is === "no") return failed(found.why);
  const refusal = (a: Uint8Array | null): string | null => {
    if (!a) return "The unit stopped answering.";
    const p = parse(a);
    return p.is === "ok" ? null : p.is === "error" ? `The unit refused: ${p.why}.` : "The unit answered something unexpected.";
  };
  const rest = () => (pause ? new Promise((ok) => setTimeout(ok, pause)) : null);
  try {
    if (signal?.aborted) return failed("Stopped before anything was sent.", true);
    await w.send(start());
    const no = refusal(await w.receive(ASK_MS));
    if (no) return failed(no);
    await rest();
    for (let n = 0; n < BLOCKS; n++) {
      if (signal?.aborted) return failed("Stopped.", true);
      const data = image.subarray(n * BLOCK, (n + 1) * BLOCK);
      sent = n + 1;
      await w.send(blockHeader(n));
      await w.send(data);
      await w.send(blockEnd(data));
      const why = refusal(await w.receive(BLOCK_MS));
      if (why) return failed(why);
      confirmed++; // not inside the call: with nobody watching it wouldn't be counted
      progress?.(confirmed);
      await rest();
    }
    return { is: "done" };
  } catch (e) {
    if (e instanceof WireError) return failed(e.message);
    throw e;
  }
}
