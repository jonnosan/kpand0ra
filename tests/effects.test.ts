import { describe, expect, it } from "vitest";
import { sha256 } from "../src/bytes.js";
import { demoRecipe, demoStock, DemoUnit } from "../src/demo.js";
import { build } from "../src/firmware.js";
import { cardFile, namesOf, readNames, clash, EFFECTS, FACTORY, FORGET, message, NAMES, openEffects, orders, programOf, type Order, type Placed } from "../src/effects.js";
import { Model } from "../src/model.js";
import { askButton, crc16, pack7, parseButton, parseRefusal, SERVICE, TABLE, Unit, unpack7 } from "../src/monitor.js";
import type { Port } from "jtx-panel-kit/core/port";
import card from "./vectors/card.json";

const eight: Placed[] = EFFECTS.slice(0, 8).map((effect, i) => ({ effect, program: FACTORY[i]?.program ?? 0 }));
const ready = async () => {
  const r = await demoRecipe(), d = new DemoUnit(r);
  d.flash.set(await build(demoStock().slice(0x100), r));
  return d;
};
/** The demo's port with something in between: what it returns goes out, null is swallowed. */
const between = (p: Port, out: (m: Uint8Array, n: number) => Uint8Array | null): Port => {
  let n = 0;
  return { ...p, name: p.name, listen: p.listen, close: p.close, send: (m) => { const x = out(m, n++); if (x) p.send(x); } };
};
const opOf = (m: Uint8Array) => (m[5] === SERVICE[5] ? unpack7(m.subarray(6, -1))[0] : -1);

describe("effects", () => {
  it("there are 150 names and ten effects", () => {
    expect([NAMES.length, EFFECTS.length, NAMES[67], NAMES[149]]).toEqual([150, 10, "Delay", "VocoderMix"]);
  });
  it("the card's file is byte for byte that of our Python tool", async () => {
    const f = cardFile(eight);
    expect([f.length, await sha256(f)]).toEqual([card.length, card.sha256]);
  });
  it("what goes in comes out, and nothing else is taken", () => {
    const f = cardFile(eight), back = openEffects(f, "mine");
    expect(back.map((p) => p.program)).toEqual(eight.map((p) => p.program));
    expect([...cardFile(back)]).toEqual([...f]);
    const poke = message({ op: 2, at: 0xffe000, data: Uint8Array.of(1) }, 0), call = message({ op: 3, at: 0x1000, data: new Uint8Array(12) }, 0), forget = message({ op: FORGET, at: 0, data: new Uint8Array() }, 0);
    for (const extra of [poke, call, forget, Uint8Array.of(0xf0, 0x42, 0xf7), Uint8Array.of(0), Uint8Array.of(0xf0, 0x42)]) expect(() => openEffects(Uint8Array.from([...f, ...extra]), "x")).toThrow(/Nothing was taken/);
    for (const at of [3, 20, 60, f.length - 3]) { const g = f.slice(); g[at] = (g[at] ?? 0) ^ 1; expect(() => openEffects(g, "x")).toThrow(); }
    for (const g of [new Uint8Array(), f.slice(0, 700), new Uint8Array(40_000)]) expect(() => openEffects(g, "x")).toThrow();
    // a store after its commit empties the place
    const [first] = orders(eight[0] as Placed, 0);
    expect(openEffects(Uint8Array.from([...f, ...message(first as never, 0)]), "x").length).toBe(7);
  });
  it("messages that are whole, but not what the unit takes, refuse the file", () => {
    const one = orders({ effect: EFFECTS[1] as never, program: 5 }, 2), last = one[one.length - 1] as Order, first = one[0] as Order, n = (last.data[1] ?? 0) & 0x7f;
    const file = (...o: Order[]) => Uint8Array.from(o.flatMap((x) => [...message(x, 0)])), body = one.slice(0, -1), end = (...d: number[]): Order => ({ ...last, data: Uint8Array.of(...d) }), [p = 0, , hi = 0, lo = 0] = last.data;
    expect(openEffects(file(...one), "x").length).toBe(1);
    const blank = Array.from({ length: 32 }, (_, i): Order => ({ op: 4, at: 0x800 + 32 * i, data: new Uint8Array(64) })), sum = crc16(new Uint8Array(31 * 64));
    const bad: Record<string, Uint8Array> = {
      "wrong sum": file(...body, end(p, n, hi, lo ^ 1)), "a piece missing": file(...body.slice(1), last), "program 150": file(...body, end(150, n, hi, lo)), "no pieces": file(...body, end(p, 0, 0xff, 0xff)),
      "31 pieces": file(...blank, end(p, 31, sum >> 8, sum & 255)), "place 8": file(...body, last, { ...last, at: 8 }), "a commit far away": file(...body, last, { ...last, at: 0x80000002 }), "a short commit": file(...body, last, end(p, n, hi)),
      "a store at 0x2000": file(...one, { ...first, at: 0x2000 }), "a store out of step": file(...one, { ...first, at: 0xc10 }), "a short store": file(...one, { ...first, data: new Uint8Array(62) }), "stores only": file(...body),
    };
    for (const [what, f] of Object.entries(bad)) expect(() => openEffects(f, "x"), what).toThrow(/Nothing was taken/);
    const high = file(...one), at = 6; // a byte above 0x7F that unpacks to the same
    high[at] = (high[at] ?? 0) | 0x80;
    expect(() => openEffects(high, "x")).toThrow();
  });
  it("names go with the effect, and come back out of a file", () => {
    expect([...namesOf("d.A.", "0123456789")]).toEqual([0x64, 0x41, 0x20, 0x20, 0x0c, ...[..."0123456789"].map((c) => c.charCodeAt(0))]);
    for (const [a, b] of [["", "a"], ["  ", "a"], [" .", "a"], ["abcde", "a"], [".a", "a"], ["a..", "a"], ["a!", "a"], ["é", "a"], ["a", ""], ["a", "x".repeat(11)], ["a", "\n"], ["a", "b\n"]] as const) expect(() => namesOf(a, b), a + b).toThrow();
    expect(readNames(namesOf("a.bcd.", "~"))).toEqual({ shows: "a.bcd.", lights: "~" });
    const back = openEffects(cardFile(eight), "mine").map((p) => p.effect);
    expect(back.map((e) => [e.name, e.shows])).toEqual(eight.map((p) => [p.effect.name, p.effect.shows]));
    const plain = { ...(eight[0] as Placed).effect, shows: undefined, lights: undefined }, o = orders({ effect: plain, program: 3 }, 0), last = o[o.length - 1] as Order;
    expect(last.data.length).toBe(4);
    const file = (d: Uint8Array) => Uint8Array.from([...o.slice(0, -1), { ...last, data: Uint8Array.from([...last.data, ...d]) }].flatMap((x) => [...message(x, 0)]));
    expect(openEffects(file(new Uint8Array()), "mine")[0]?.effect).toMatchObject({ name: "mine" });
    expect(openEffects(file(namesOf("a", "b")), "mine")[0]?.effect.name).toBe("b");
    const good = namesOf("abcd", "Name"), odd = (at: number, v: number) => { const g = good.slice(); g[at] = v; return g; };
    for (const g of [odd(4, 0x80), odd(4, 0x10), odd(0, 0), odd(5, 0), odd(12, 0x41), odd(6, 7), good.slice(0, 14)]) expect(() => openEffects(file(g), "x")).toThrow(/Nothing was taken/);
  });
  it("eight at most, and no program twice", () => {
    expect(clash(eight)).toBe("");
    expect(clash([...eight, { effect: EFFECTS[8] as never, program: 1 }])).toMatch(/untick 1/);
    expect(clash([eight[0] as Placed, { ...(eight[1] as Placed), program: 0 }])).toMatch(/0 MorphFilt/);
    expect(() => cardFile([])).toThrow();
    expect(() => orders({ ...(eight[0] as Placed), program: 150 }, 0)).toThrow();
    expect(() => orders(eight[0] as Placed, 8)).toThrow();
  });
  it("a button is read from KORG's own dump", () => {
    expect([...askButton(15, 2)]).toEqual([0xf0, 0x42, 0x3f, 0, 1, 0x1a, 0x1c, 2, 0xf7]);
    const d = new Uint8Array(702); d[0] = 129; d[6] = 23;
    const m = Uint8Array.from([0xf0, 0x42, 0x3f, 0, 1, 0x1a, 0x4c, 7, ...pack7(d), 0xf7]);
    expect(parseButton(m)).toEqual({ n: 7, button: { program: 129, depth: 23 } });
    expect(parseButton(m.subarray(1))).toBeNull();
    expect(programOf({ button: 7 }, [])).toBe(0);
  });
});

describe("giving them to the unit", () => {
  it("all eight, and back; the unit's list is what was asked for", async () => {
    const d = await ready(), u = new Unit(d.port(), 200);
    expect(TABLE).toBe(0xffe8b6); // firmware/fx.s, TAB
    let last = [0, 0];
    await u.give(eight, (a, b) => (last = [a, b]));
    expect(d.display).toBe("dArk"); // it stands at program 0
    expect(last[0]).toBe(last[1]);
    expect(await u.table()).toEqual(eight.map((p) => p.program));
    expect((await u.buttons())?.map((b) => b.program)).toEqual(FACTORY.map((b) => b.program));
    await u.give(eight.slice(0, 2), () => undefined);
    expect(await u.table()).toEqual([0, 22, -1, -1, -1, -1, -1, -1]);
    await u.forget();
    expect([...d.table]).toEqual(Array(8).fill(0));
  });
  it("lost messages are sent again; damaged ones are never put to use", async () => {
    const d = await ready(), u = new Unit(between(d.port(), (m, n) => (n % 5 === 3 ? null : m)), 20);
    await u.give(eight.slice(0, 3), () => undefined);
    expect([...d.table.slice(0, 4)]).toEqual([1, 23, 41, 0]);
    const bad = new Unit(between(d.port(), (m) => { // one bit of a piece, with a CRC that fits it
      if (opOf(m) !== 4) return m;
      const b = unpack7(m.subarray(6, -1)); b[20] = (b[20] ?? 0) ^ 1;
      const c = crc16(b.subarray(0, -2)); b[b.length - 2] = c >> 8; b[b.length - 1] = c & 255;
      return Uint8Array.from([...SERVICE, ...pack7(b), 0xf7]);
    }), 50);
    await expect(bad.give(eight.slice(0, 1), () => undefined)).rejects.toThrow(/refused it \(5\)/);
    expect([...d.table]).toEqual(Array(8).fill(0));
  });
  it("only the answer to this very message counts", async () => {
    const d = await ready(), twist = (f: (m: Uint8Array) => Uint8Array): Unit => { const p = d.port(); return new Unit({ ...p, name: "x", close: p.close, send: p.send, listen: (fn) => p.listen((m) => fn(f(m.slice()))) }, 20); };
    const one = eight.slice(0, 1), seq = twist((m) => ((m[7] = ((m[7] ?? 0) + 1) & 127), m)), kind = twist((m) => ((m[6] = m[6] === 0x44 ? 0x45 : 0x44), m));
    for (const u of [seq, kind]) await expect(u.give(one, () => undefined)).rejects.toThrow(/stopped answering/);
    const late = twist((m) => (m[6] === 0x44 ? Uint8Array.from([...SERVICE, 0x7f, ((m[7] ?? 0) + 1) & 127, 0, 0, 0, 0, 0, 2, 0, 0, 0xf7]) : m));
    await expect(late.give(one, () => undefined)).rejects.toThrow(/stopped answering/); // another message's refusal is none of this one
    const liar = twist((m) => (m[6] === 0x45 ? Uint8Array.from([...m.subarray(0, 16), ...pack7([9, 0, 0, 0, 0, 0, 0, 0]), 0xf7]) : m));
    await expect(liar.give(one, () => undefined)).rejects.toThrow(/doesn't list/);
    const keeps = twist((m) => (m[6] === 0x46 ? Uint8Array.from([...m.subarray(0, 16), ...pack7([9, 0, 0, 0, 0, 0, 0, 0]), 0xf7]) : m));
    await expect(keeps.forget()).rejects.toThrow(/let go/);
    const swapped = twist((m) => (m.length === 812 ? ((m[7] = 7 - (m[7] ?? 0)), m) : m));
    expect(await swapped.buttons()).toBeNull();
  });
  it("a busy unit is asked again, then left alone; a silent one is given up", async () => {
    const d = await ready(), busy = (times: number): Port => {
      const p = d.port(), ears: ((m: Uint8Array) => void)[] = [];
      return { ...p, name: "x", close: p.close, listen: (f) => (ears.push(f), p.listen(f)), send: (m) => {
        const seq = unpack7(m.subarray(6, -1))[1] ?? 0, no = Uint8Array.from([...SERVICE, 0x7f, seq, 0, 0, 0, 0, 0, 4, 0, 0, 0xf7]);
        if (times-- > 0) { expect(parseRefusal(no)).toEqual({ seq, code: 4 }); ears.forEach((e) => e(no)); } else p.send(m);
      } };
    };
    await new Unit(busy(4), 20).give(eight.slice(0, 1), () => undefined);
    expect(d.table[0]).toBe(1);
    await expect(new Unit(busy(99), 20).give(eight, () => undefined)).rejects.toThrow(/busy/);
    await expect(new Unit(between(d.port(), () => null), 5).give(eight, () => undefined)).rejects.toThrow(/stopped answering/);
  });
});

describe("the tab", () => {
  it("asks, places, gives and takes back; a card does the same at switch-on", async () => {
    const m = new Model(null as never);
    await m.startDemo("Effects");
    expect([m.tab, m.check.is, m.read?.length, m.has]).toEqual(["Effects", "ours", 8, []]);
    expect(m.placed.map((p) => p.program)).toEqual(FACTORY.map((b) => b.program));
    await m.give();
    expect([m.given.is, m.has]).toEqual(["done", FACTORY.map((b) => b.program)]);
    await m.takeBack();
    expect([m.given.is, m.has, m.demo?.table.some((x) => x)]).toEqual(["gone", [], false]);
    m.want("tide", true);
    expect(m.clash).toMatch(/untick 1/);
    await m.give();
    expect(m.demo?.table.some((x) => x)).toBe(false);
    m.want("sink", false);
    m.put("tide", { button: 0 }); // two in one place
    await m.give();
    expect([m.given.is, m.demo?.table.some((x) => x)]).toEqual(["none", false]);
    m.put("tide", { button: 2 });
    expect(m.clash).toBe("");
    if (m.demo) m.demo.card = m.card();
    await m.demo?.switchTo("normal");
    await m.look();
    expect(m.has?.length).toBe(8);
    m.addFile(m.card(), "mine.syx");
    expect([m.effects.length, m.said]).toEqual([18, ""]);
    m.addFile(Uint8Array.of(1, 2, 3), "x.syx");
    expect(m.said).toMatch(/Nothing was taken/);
    m.leaveDemo();
    expect([m.read, m.has, m.given.is, m.check.is]).toEqual([null, null, "none", "none"]);
  });
  it("with an earlier add-on nothing is given", async () => {
    const m = new Model(null as never);
    await m.startDemo("Effects");
    m.check = { is: "earlier", name: "M2" };
    await m.give();
    expect(m.given.is).toBe("none");
  });
});
