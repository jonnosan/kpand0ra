/** The demo KP3+: its update mode answers as the unit's own code does (tests/demo-loader.test.ts holds it to what that code answered in an
 *  emulator), and in normal use it answers who it is and, with our add-on on it, our questions. Its firmware is made up: nothing of KORG's. */
import type { Port } from "jtx-panel-kit/core/port";
import { same, sha256, toHex } from "./bytes.js";
import { HEADER, OURS, type Recipe } from "./firmware.js";
import { BLOCK, BLOCKS, HEAD, IMAGE } from "./loader.js";
import { COMMIT, FACTORY, FORGET, openEffects, PLACES, readNames, STORE } from "./effects.js";
import { crc16, IDENTITY, NAME, pack7, SERVICE, TABLE, unpack7 } from "./monitor.js";
import { WireError, type Wire } from "./wire.js";

/** Where the unit's flash can be erased, in bytes. */
const ERASE = [0, 0x1000, 0x2000, 0x3000, 0x4000, 0x5000, 0x6000, 0x7000, 0x8000, 0x10000, 0x20000, 0x30000, IMAGE];
const ASKED = 1, STARTED = 2, IN_BLOCK = 4;

/** The update mode, one USB transfer at a time. */
export class DemoLoader {
  display = "IPL";
  /** what was done to the flash, for the tests */
  readonly did: string[] = [];
  /** after the last block it does nothing more until it is switched off; "lost" is a command number it doesn't know */
  dead: false | "end" | "lost" = false;
  private flags = 0;
  private failed = false;
  /** Its Power button does nothing while any of its marks is set: only a fresh start and the end of an update clear them (0xDBE, 0xD4C). */
  get deafToPower() {
    return this.dead !== "end" && (this.flags !== 0 || this.failed || this.dead === "lost");
  }
  private count = 0;
  private left = 0;
  private sum = 0;
  private readonly data = new Uint8Array(BLOCK);
  private readonly head = new Uint8Array(0x2000);
  private readonly blank: boolean[];
  constructor(readonly flash: Uint8Array) {
    this.blank = ERASE.slice(0, -1).map((a, i) => flash.subarray(a, ERASE[i + 1]).every((x) => x === 0xff));
  }
  transfer(m: Uint8Array): Uint8Array[] {
    const out: Uint8Array[] = [];
    if (this.dead) return out;
    for (let at = 0; at < m.length && !this.dead; ) {
      const n = Math.min(m.length - at, this.left === BLOCK ? BLOCK : 64), a = this.take(m.subarray(at, at + n));
      at += n;
      if (a) out.push(a);
    }
    return out;
  }
  private say(...b: number[]) {
    const m = new Uint8Array(16);
    m.set([...HEAD, ...b, 0xf7]);
    return m;
  }
  private error(code: number) {
    this.failed = true;
    this.display = `Err${code.toString(16).toUpperCase()}`;
    return this.say(5, code);
  }
  private take(m: Uint8Array): Uint8Array | null {
    if (this.flags & IN_BLOCK) return this.inBlock(m);
    for (let i = 0; i < 6; i++) if (m[i] !== HEAD[i]) return this.error(i < 3 ? 3 : 1);
    const [cmd, a, b, c, d, e] = m.subarray(6);
    switch (cmd) {
      case 0:
        if (a !== 0xf7) return this.error(3);
        this.flags |= ASKED;
        return this.say(1, 0, 8, 0, 1);
      case 2:
        return (a ?? 0) >= 1 ? this.error(4) : b !== 0xf7 ? this.error(3) : this.say(3, this.flash[0x204] ?? 0, this.flash[0x205] ?? 0);
      case 4: {
        if (a !== 1) return this.error(3); // 7-bit data: the real one takes it; the page never asks for it, so it isn't here
        if (!(this.flags & ASKED)) return this.error(3);
        if ((b ?? 0) >= 1) return this.error(4);
        const has = ((this.flash[0x204] ?? 0) << 8) | (this.flash[0x205] ?? 0);
        if ((c ?? 0) < 0x40 && has >= (((c ?? 0) << 8) | (d ?? 0))) return this.error(11);
        if (e !== 0xf7) return this.error(3);
        this.count = 0;
        this.flags |= STARTED;
        return this.say(5, 0);
      }
      case 6:
        if (!(this.flags & ASKED) || !(this.flags & STARTED)) return this.error(3);
        if (((((a ?? 0) << 8) | (((b ?? 0) << 1) & 0xff)) >> 1) !== this.count) return this.error(5);
        this.flags |= IN_BLOCK;
        this.left = BLOCK;
        this.sum = 0;
        return null;
      case 1: case 3: case 5:
        return this.error(3);
      default: // the real one runs into whatever lies there
        this.dead = "lost";
        this.display = "";
        return null;
    }
  }
  private inBlock(m: Uint8Array): Uint8Array | null {
    if (this.left > 0) {
      this.data.set(m.subarray(0, this.left), BLOCK - this.left);
      this.sum = m.reduce((s, x) => (s + x) & 0xff, this.sum);
      this.left = Math.max(0, this.left - m.length);
      return null;
    }
    if (m.length !== 2) return this.error(3);
    if (m[0] !== this.sum) return this.error(6);
    if (m[1] !== 0xf7) return this.error(3);
    return this.write();
  }
  private write() {
    const at = this.count * BLOCK;
    if (at < this.head.length) this.head.set(this.data, at);
    else {
      this.display = (at >> 4).toString(16).toUpperCase().padStart(4, "0");
      const k = ERASE.indexOf(at);
      if (k >= 0 && !this.blank[k]) {
        this.flash.fill(0xff, at, ERASE[k + 1]);
        this.did.push(`erase:${k}`);
      }
      if (this.data.some((x) => x !== 0xff)) {
        this.flash.set(this.data, at);
        this.did.push(`write:${at.toString(16)}`);
      }
    }
    this.flags &= ~IN_BLOCK;
    if (++this.count === BLOCKS) {
      // its update mode, rewritten only when it differs, and before the answer
      if (same(this.head, this.flash.subarray(0, this.head.length))) this.did.push("last:same");
      else {
        this.did.push("last:differs", "erase:0", "erase:1", "write:0:8192");
        this.flash.set(this.head);
      }
      this.dead = "end";
      this.display = "End";
    }
    return this.say(5, 0);
  }
}

/** A made-up firmware: as long as KORG's, saying 1.04, with an empty place where our add-on goes. */
export function demoStock(): Uint8Array {
  const f = new Uint8Array(HEADER + IMAGE);
  let x = 104;
  for (let i = 0; i < f.length; i++) f[i] = (x = (x * 1103515245 + 12345) >>> 0) >>> 16;
  f.set([...HEADER_TEXT].map((c) => c.charCodeAt(0)));
  f.set([1, 4], HEADER + 0x204);
  f.fill(0xff, HEADER + 0x3eab0);
  return f;
}
const HEADER_TEXT = "MADE-UP FILE OF THE KPAND0RA DEMO";
let demoMade: Promise<Recipe> | undefined;
/** Our changes, for the made-up file. */
export const demoRecipe = () => (demoMade ??= (async () => {
  const file = demoStock(), stock = file.slice(HEADER), ours = stock.slice();
  const edits = await Promise.all(OURS.edits.map(async (e) => {
    ours.set(Uint8Array.from(e.now.match(/../g) ?? [], (h) => parseInt(h, 16)), e.at);
    const was = e.was;
    return was ? { ...e, was: { ...was, sha256: await sha256(stock.subarray(was.at, was.at + was.length)) } } : e;
  }));
  return { version: OURS.version, file: await sha256(file), stock: await sha256(stock), result: await sha256(ours), edits };
})());

export type Trouble = "none" | "breaks" | "refuses" | "unfound" | "older" | "last";
export type Power = "off" | "normal" | "update";
export class DemoUnit {
  readonly flash = demoStock().slice(HEADER);
  power: Power = "normal";
  trouble: Trouble = "none";
  private loader: DemoLoader | null = null;
  private started = true;
  /** the owner pressed Power and nothing happened */
  ignored = false;
  /** effects in its big memory, and program + 1 for each place in use */
  private readonly bank = new Uint8Array(PLACES * 0x800);
  readonly table = new Uint8Array(PLACES);
  /** what its display says for the effect in each place */
  private readonly shows: string[] = Array.from({ length: PLACES }, () => "");
  /** 00.syx, when its card is in */
  card: Uint8Array | null = null;
  /** @param pause ms for a block, so that it can be watched */
  constructor(private readonly recipe: Recipe, private readonly changed: () => void = () => undefined, private readonly pause = 6) {}

  /** Which 1.0x it starts out with. */
  has(x: number) {
    if (this.loader) return; // not under its feet
    this.flash[0x205] = x;
  }
  /** Our add-on is on it already, for the Effects tab. */
  carries() {
    for (const e of this.recipe.edits) this.flash.set(Uint8Array.from(e.now.match(/../g) ?? [], (h) => parseInt(h, 16)), e.at);
    this.changed();
  }
  private get ours() {
    return this.recipe.edits.every((e) => toHex(this.flash.subarray(e.at, e.at + e.now.length / 2)) === e.now);
  }
  get display(): string {
    return this.power === "off" ? "" : this.power === "update" ? (this.loader?.display ?? "") : this.started ? this.shows[this.table.indexOf(1)] || "Mod.9" : ""; // program 0
  }
  /** The Power button. Off always works, except in update mode once it has been spoken to. */
  async press(p: Power) {
    if (this.loader?.deafToPower) {
      this.ignored = true;
      return this.changed();
    }
    await this.switchTo(p);
  }
  /** By the power adapter, which always works. */
  async switchTo(p: Power) {
    this.power = p;
    this.ignored = false;
    this.loader = p === "update" ? new DemoLoader(this.flash) : null;
    this.table.fill(0);
    if (p === "normal" && this.card && this.ours) openEffects(this.card, "card").forEach((e, i) => { this.table[i] = e.program + 1; this.shows[i] = e.effect.shows ?? ""; });
    if (p === "normal") this.started = [this.recipe.stock, this.recipe.result].includes(await sha256(this.as104()));
    this.changed();
  }
  private as104() {
    const f = this.flash.slice();
    if (f[0x205] === 2) f[0x205] = 4;
    return f;
  }
  /** Its USB in update mode, or null when the computer finds nothing. */
  wire(): Wire | null {
    if (this.power !== "update" || this.trouble === "unfound" || !this.loader) return null;
    const loader = this.loader, answers: Uint8Array[] = [];
    let block = -1;
    return {
      send: async (b) => {
        if (this.loader !== loader) throw new WireError("The USB connection broke off.");
        if (b.length === 9 && b[6] === 6) block++;
        if (b.length === BLOCK && this.pause) await new Promise((ok) => setTimeout(ok, this.pause));
        if (this.trouble === "breaks" && block === 120) {
          this.trouble = "none";
          throw new WireError("The USB connection broke off.");
        }
        if (this.trouble === "refuses" && block === 30 && b.length === 2) {
          this.trouble = "none";
          b = Uint8Array.of(((b[0] ?? 0) + 1) & 0xff, 0xf7);
        }
        if (this.trouble === "last" && block === BLOCKS - 1 && b.length === 2) {
          this.trouble = "none";
          loader.transfer(b);
          throw new WireError("The USB connection broke off.");
        }
        const said = loader.transfer(b);
        if (this.trouble === "older") for (const a of said) if (a[6] === 3) a[8] = 2; // it says 1.02
        answers.push(...said);
        this.changed();
      },
      receive: async () => answers.shift() ?? null,
      close: async () => undefined,
    };
  }
  /** Its MIDI, in normal use. */
  port(): Port {
    const ears = new Set<(m: Uint8Array) => void>();
    return {
      name: "Demo unit",
      send: (m) => {
        const a = this.answer(m);
        if (a) queueMicrotask(() => ears.forEach((e) => e(a)));
      },
      listen: (fn) => (ears.add(fn), () => void ears.delete(fn)),
      close: () => ears.clear(),
    };
  }
  /** Ops 4 to 6 as the add-on does them: the answer's bytes, or a refusal's number, or null for another op. */
  private effect(op: number, at: number, d: Uint8Array): Uint8Array | number | null {
    if (op === STORE) {
      if (d.length !== 64) return 2;
      if (at % 32 || at >= PLACES * 0x400) return 3;
      this.table[at >> 10] = 0;
      this.bank.set(d, at * 2);
      return new Uint8Array();
    }
    if (op === COMMIT) {
      const [program = 0, many = 0, hi = 0, lo = 0] = d, n = many & 0x7f;
      if (at >= PLACES || program >= 150) return 3;
      if ((d.length !== 4 && d.length !== 19) || n < 1 || n > 30) return 2;
      const whole = crc16(this.bank.subarray(at * 0x800, at * 0x800 + n * 64)) === ((hi << 8) | lo);
      if (whole) this.table.forEach((x, i) => x === program + 1 && (this.table[i] = 0)); // a program has one effect
      this.table[at] = whole ? program + 1 : 0;
      this.shows[at] = readNames(d.subarray(4))?.shows ?? "";
      this.changed();
      return whole ? this.table.slice() : 5;
    }
    if (op === FORGET) {
      if (d.length) return 2;
      this.table.fill(0);
      return this.table.slice();
    }
    return op > 1 ? 1 : null;
  }
  private answer(m: Uint8Array): Uint8Array | null {
    if (this.power !== "normal" || !this.started) return null;
    if (same(m, IDENTITY)) return Uint8Array.of(0xf0, 0x7e, 0x0f, 6, 2, 0x42, 0x1a, 1, 0, 0, 0, 2, 0, 1, 0xf7);
    if (m.length === 9 && m[0] === 0xf0 && m[1] === 0x42 && m[2] === 0x3f && m[5] === 0x1a && m[6] === 0x1c) {
      const d = new Uint8Array(702), f = FACTORY[m[7] ?? 0];
      d[0] = f?.program ?? 0;
      d[6] = f?.depth ?? 0;
      return Uint8Array.from([0xf0, 0x42, 0x3f, 0, 1, 0x1a, 0x4c, m[7] ?? 0, ...pack7(d), 0xf7]);
    }
    if (!this.ours || !same(m.subarray(0, 6), SERVICE)) return null;
    const b = unpack7(m.subarray(6, -1)), [op = 9, seq = 0] = b;
    if (b.length < 10 || crc16(b) !== 0) return null;
    const at = new DataView(b.buffer).getUint32(2), n = ((b[6] ?? 0) << 8) | (b[7] ?? 0);
    const said = this.effect(op, at, b.slice(8, -2));
    if (typeof said === "number") return Uint8Array.from([...SERVICE, 0x7f, seq, 0, 0, 0, 0, 0, said, 0, 0, 0xf7]);
    const d = said ?? (op === 0 ? Uint8Array.from(NAME, (c) => c.charCodeAt(0)) : at === TABLE && n === PLACES ? this.table.slice() : at >= 0x40000 ? new Uint8Array(n) : this.flash.slice(at, at + n));
    const sevens = (v: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(v / 2 ** (7 * i)) & 0x7f);
    return Uint8Array.from([...SERVICE, op + 0x40, seq, ...sevens(at, 5), ...sevens(d.length, 3), ...pack7(d), 0xf7]);
  }
}
