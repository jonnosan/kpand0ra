/** What our add-on answers over MIDI, once the unit runs normally. The page can ask who is there and read memory; the add-on's other
 *  commands, which change memory, run code and store effects, can't be made here. */
import { same } from "./bytes.js";
import { Inbox, type Port } from "../kit/src/core/port.js";

export const SERVICE = [0xf0, 0x42, 0x21, 0x72, 0x7f, 0x4c] as const;
export const IDENTITY = Uint8Array.of(0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7);
/** What the add-on calls itself: this page's, and the first one, of 26 Dec 2026. */
export const NAME = "KP3+M2", EARLIER = "KP3+M1";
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
export interface Reply { op: number; seq: number; at: number; data: Uint8Array }
export function parseReply(m: Uint8Array): Reply | null {
  if (m.length < 17 || !same(m.subarray(0, 6), SERVICE) || m[m.length - 1] !== 0xf7) return null;
  const num = (from: number, len: number) => Array.from({ length: len }, (_, i) => (m[from + i] ?? 0) * 2 ** (7 * i)).reduce((a, b) => a + b, 0);
  const data = unpack7(m.subarray(16, -1));
  if (m[6] !== 0x40 && m[6] !== 0x41) return null; // a refusal is no answer to anything this page asks
  return data.length === num(13, 3) ? { op: m[6] - 0x40, seq: m[7] ?? 0, at: num(8, 5), data } : null;
}
/** Another KP3+ answer: "I am KORG's 1A 01". */
export const isIdentity = (m: Uint8Array) => m.length >= 10 && m[0] === 0xf0 && m[1] === 0x7e && m[3] === 6 && m[4] === 2 && m[5] === 0x42 && m[6] === 0x1a && m[7] === 1;

export type Heard = { is: "ours" } | { is: "earlier" } | { is: "other" } | { is: "original" } | { is: "silent" };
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
      return name === NAME ? "ours" as const : name === EARLIER ? "earlier" as const : "other" as const;
    });
    return { is: ours ?? (id ? "original" : "silent") };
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
