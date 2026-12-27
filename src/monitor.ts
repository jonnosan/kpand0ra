/** What our add-on answers over MIDI, once the unit runs normally. The page can ask who is there, read the firmware, and give the unit effects. The
 *  add-on's other commands, which change any memory and run code, can't be made here. */
import { same } from "./bytes.js";
import { COMMIT, FORGET, message, orders, PLACES, STORE, type Button, type Order, type Placed } from "./effects.js";
import { Inbox, type Port } from "jtx-panel-kit/core/port";

export const SERVICE = [0xf0, 0x42, 0x21, 0x72, 0x7f, 0x4c] as const;
export const IDENTITY = Uint8Array.of(0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7);
/** What the add-on calls itself: this page's, and the ones before it. */
export const NAME = "KP3+M4", EARLIER: readonly string[] = ["KP3+M1", "KP3+M2", "KP3+M3"];
/** Where it keeps which program each of the eight places is for (program + 1, or 0). */
export const TABLE = 0xffe8b6;
export const PEEK_MOST = 192;

/** Seven bytes into eight: first one with their top bits, bit 0 for the first. */
export function pack7(d: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < d.length; i += 7) {
    let top = 0;
    const low: number[] = [];
    for (let j = i; j < Math.min(d.length, i + 7); j++) {
      top |= ((d[j] ?? 0) >> 7) << (j - i);
      low.push((d[j] ?? 0) & 0x7f);
    }
    out.push(top, ...low);
  }
  return out;
}
export function unpack7(p: ArrayLike<number>): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 8) for (let j = 1; j < 8 && i + j < p.length; j++) out.push((p[i + j] ?? 0) | ((((p[i] ?? 0) >> (j - 1)) & 1) << 7));
  return Uint8Array.from(out);
}
/** CRC-16/CCITT, start FFFF. */
export function crc16(d: ArrayLike<number>): number {
  let c = 0xffff;
  for (let i = 0; i < d.length; i++) {
    c ^= (d[i] ?? 0) << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}
function request(op: 0 | 1, seq: number, at: number, n: number): Uint8Array {
  const b = [op, seq & 0x7f, (at >>> 24) & 0xff, (at >>> 16) & 0xff, (at >>> 8) & 0xff, at & 0xff, n >> 8, n & 0xff], c = crc16(b);
  return Uint8Array.from([...SERVICE, ...pack7([...b, c >> 8, c & 0xff]), 0xf7]);
}
export const ping = (seq: number) => request(0, seq, 0, 0);
export function peek(seq: number, at: number, n: number): Uint8Array {
  if (at < 0 || n < 1 || n > PEEK_MOST || at + n > 0x40000) throw new Error("The page only reads the unit's firmware");
  return request(1, seq, at, n);
}
const peekTable = (seq: number) => request(1, seq, TABLE, PLACES);
/** KORG's own request for what a PROGRAM MEMORY button holds; it only reads. The answer is 812 bytes long. */
export const askButton = (channel: number, n: number) => Uint8Array.of(0xf0, 0x42, 0x30 | (channel & 15), 0, 1, 0x1a, 0x1c, n & 7, 0xf7);
export function parseButton(m: Uint8Array): { n: number; button: Button } | null {
  if (m.length !== 812 || m[0] !== 0xf0 || m[1] !== 0x42 || ((m[2] ?? 0) & 0xf0) !== 0x30 || m[3] !== 0 || m[4] !== 1 || m[5] !== 0x1a || m[6] !== 0x4c || m[811] !== 0xf7) return null;
  const d = unpack7(m.subarray(8, 24)), program = d[0] ?? 255, depth = d[6] ?? 255;
  return program < 150 && depth < 128 ? { n: m[7] ?? 0, button: { program, depth } } : null;
}
/** The number in a refusal: 4 = busy, 5 = something went wrong inside. Null when it is none. */
export function parseRefusal(m: Uint8Array): { seq: number; code: number } | null {
  return m.length === 17 && same(m.subarray(0, 6), SERVICE) && m[6] === 0x7f ? { seq: m[7] ?? 0, code: m[13] ?? 0 } : null;
}
export interface Reply { op: number; seq: number; at: number; data: Uint8Array }
export function parseReply(m: Uint8Array): Reply | null {
  if (m.length < 17 || !same(m.subarray(0, 6), SERVICE) || m[m.length - 1] !== 0xf7) return null;
  const num = (from: number, len: number) => Array.from({ length: len }, (_, i) => (m[from + i] ?? 0) * 2 ** (7 * i)).reduce((a, b) => a + b, 0);
  const data = unpack7(m.subarray(16, -1));
  if (m[6] === undefined || ![0, 1, STORE, COMMIT, FORGET].includes(m[6] - 0x40)) return null; // a refusal: parseRefusal
  return data.length === num(13, 3) ? { op: m[6] - 0x40, seq: m[7] ?? 0, at: num(8, 5), data } : null;
}
/** Another KP3+ answer: "I am KORG's 1A 01". */
export const isIdentity = (m: Uint8Array) => m.length >= 10 && m[0] === 0xf0 && m[1] === 0x7e && m[3] === 6 && m[4] === 2 && m[5] === 0x42 && m[6] === 0x1a && m[7] === 1;

export type Heard = { is: "ours" } | { is: "earlier"; name: string } | { is: "other" } | { is: "original" } | { is: "silent" };
export class Unit {
  private readonly inbox: Inbox;
  private seq = Math.floor(Math.random() * 0x80);
  constructor(private readonly port: Port, private readonly ms = 1_000) {
    this.inbox = new Inbox(port);
  }
  private async ask<T>(m: Uint8Array, take: (m: Uint8Array) => T | null, signal?: AbortSignal): Promise<T | null> {
    this.inbox.drain();
    this.port.send(m);
    const until = performance.now() + this.ms;
    for (;;) {
      const got = await this.inbox.recv(until - performance.now(), signal);
      if (!got) return null;
      const t = take(got);
      if (t !== null) return t;
    }
  }
  /** Reading does no harm, so a question that went unanswered is asked again. */
  private async retry<T>(tries: number, make: (seq: number) => Uint8Array, take: (m: Uint8Array, seq: number) => T | null, signal?: AbortSignal): Promise<T | null> {
    for (let i = 0; i < tries; i++) {
      const seq = (this.seq = (this.seq + 1) & 0x7f), t = await this.ask(make(seq), (m) => take(m, seq), signal);
      if (t !== null) return t;
    }
    return null;
  }
  async who(): Promise<Heard> {
    const id = await this.retry(3, () => IDENTITY, (m) => (isIdentity(m) ? true : null));
    const ours = await this.retry(3, ping, (m, seq) => {
      const r = parseReply(m);
      if (!r || r.op !== 0 || r.seq !== seq) return null;
      const name = String.fromCharCode(...r.data);
      return name === NAME ? { is: "ours" as const } : EARLIER.includes(name) ? { is: "earlier" as const, name: name.slice(4) } : { is: "other" as const };
    });
    return ours ?? { is: id ? "original" : "silent" };
  }
  /** What the eight PROGRAM MEMORY buttons hold, or null when it doesn't say. */
  async buttons(): Promise<Button[] | null> {
    const channel = await this.retry(2, () => IDENTITY, (m) => (isIdentity(m) ? (m[2] ?? 0) & 15 : null)), out: Button[] = [];
    if (channel === null) return null;
    for (let i = 0; i < 8; i++) {
      const b = await this.retry(2, () => askButton(channel, i), (m) => {
        const p = parseButton(m);
        return p && p.n === i ? p.button : null;
      });
      if (!b) return null;
      out.push(b);
    }
    // KORG's firmware takes nothing of ours for 0.6 s after a dump
    await new Promise((ok) => setTimeout(ok, Math.min(700, this.ms)));
    return out;
  }
  /** The programs that effects are played in place of now, by place; -1 for an empty one. Null: no answer. */
  table(): Promise<number[] | null> {
    return this.retry(3, peekTable, (m, seq) => {
      const r = parseReply(m);
      return r && r.op === 1 && r.seq === seq && r.at === TABLE && r.data.length === PLACES ? Array.from(r.data, (x) => x - 1) : null;
    });
  }
  /** One order for the unit. Each may be given twice: the second time does the same again. */
  private async order(o: Order): Promise<Uint8Array> {
    for (let silent = 0, busy = 0, bad = 0; ; ) {
      const seq = (this.seq = (this.seq + 1) & 0x7f);
      const got = await this.ask<Reply | number>(message(o, seq), (m) => {
        const no = parseRefusal(m), r = parseReply(m);
        return no && no.seq === seq ? no.code : r && r.op === o.op && r.seq === seq ? r : null;
      });
      if (got === null) {
        if (++silent >= 3) throw new Error("The unit stopped answering.");
      } else if (typeof got !== "number") return got.data;
      else if (got === 4) {
        if (++busy >= 6) throw new Error("The unit is busy: leave WRITE, the sampling pages and the SD card menu, and try again.");
        await new Promise((ok) => setTimeout(ok, Math.min(400, this.ms)));
      } else if (got !== 5 || ++bad >= 3) throw new Error(`The unit refused it (${got}).`);
    }
  }
  /** These effects, in place of all it had. It ends with the unit's own list, which must be what was asked for. */
  async give(all: readonly Placed[], progress: (done: number, of: number) => void): Promise<void> {
    const todo = all.flatMap((e, i) => orders(e, i)), want = Array.from({ length: PLACES }, (_, i) => (all[i] ? all[i].program + 1 : 0));
    await this.forget();
    let last = new Uint8Array();
    for (const [i, o] of todo.entries()) {
      last = new Uint8Array(await this.order(o));
      progress(i + 1, todo.length);
    }
    if (!same(last, want)) throw new Error("The unit doesn't list the effects as they were sent.");
  }
  /** KORG's effects everywhere again. */
  async forget(): Promise<void> {
    const t = await this.order({ op: FORGET, at: 0, data: new Uint8Array() });
    if (t.length !== PLACES || t.some((x) => x)) throw new Error("The unit didn't let go of the effects.");
  }
  /** The whole firmware on the unit against `image`: null when they are the same, or what is wrong. */
  async compare(image: Uint8Array, progress: (done: number) => void, signal?: AbortSignal): Promise<string | null> {
    for (let at = 0; at < image.length; ) {
      const n = Math.min(PEEK_MOST, image.length - at);
      const got = await this.retry(4, (seq) => peek(seq, at, n), (m, seq) => {
        const r = parseReply(m);
        return r && r.op === 1 && r.seq === seq && r.at === at && r.data.length === n ? r.data : null;
      }, signal);
      if (!got) return `The unit stopped answering after ${Math.floor(at / 1024)} KB. Leave its panel alone while it is read, and try again.`;
      if (!same(got, image.subarray(at, at + n))) return `They differ, near ${Math.floor(at / 1024)} KB of 256. Put the firmware on again from the start.`;
      progress((at += n));
    }
    return null;
  }
  close() {
    this.inbox.close();
  }
}
