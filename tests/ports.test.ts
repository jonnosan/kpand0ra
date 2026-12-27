/** The Effects tab over MIDI ports that come, go and are changed: what the page says of the unit must stay true. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, expect, it, vi } from "vitest";
import { DemoUnit, demoRecipe } from "../src/demo.js";
import { Model } from "../src/model.js";
import { pack7, SERVICE, unpack7 } from "../src/monitor.js";

afterEach(() => vi.unstubAllGlobals());
const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
async function rig(names: string[]) {
  const r = await demoRecipe();
  const ears: ((e: unknown) => void)[] = [], ins = new Map<string, any>(), outs = new Map<string, any>(), units: any[] = [];
  const change = () => [...ears].forEach((f) => f({}));
  for (const [i, name] of names.entries()) {
    const d = new DemoUnit(r); d.carries(); await d.switchTo("normal");
    const p = d.port(), fns = new Set<any>();
    const u: any = { d, seen: [] as Uint8Array[], filter: (m: Uint8Array): Uint8Array | null | "drop" => null, delay: 0 };
    p.listen((m) => setTimeout(() => fns.forEach((f) => f({ data: m })), u.delay));
    const inp = { id: `i${i}`, name, state: "connected", open: async () => 0, addEventListener: (_: string, f: any) => fns.add(f), removeEventListener: (_: string, f: any) => fns.delete(f) };
    const out = { id: `o${i}`, name, state: "connected", open: async () => 0, send: (m: Uint8Array) => { u.seen.push(m); const x = u.filter(m); if (x === "drop") return; if (x) queueMicrotask(() => fns.forEach((f) => f({ data: x }))); else p.send(m); } };
    u.plug = (on: boolean) => { if (on) { ins.set(inp.id, inp); outs.set(out.id, out); } else { ins.delete(inp.id); outs.delete(out.id); } change(); };
    units.push(u); u.plug(true);
  }
  const access = { inputs: ins, outputs: outs, addEventListener: (_: string, f: any) => ears.push(f), removeEventListener: (_: string, f: any) => { const i = ears.indexOf(f); if (i >= 0) ears.splice(i, 1); } };
  vi.stubGlobal("navigator", { userAgent: "Chrome/1 ", requestMIDIAccess: async () => access });
  const m = new Model(null as never);
  await m.connectMidi();
  const pick = async (i: number) => { await m.ports!.choose("input", `i${i}`); await m.ports!.choose("output", `o${i}`); };
  return { m, units, pick, access };
}
const op = (m: Uint8Array) => (m[5] === SERVICE[5] ? unpack7(m.subarray(6, -1))[0] : -1);
const knows = (m: Model) => [m.has, m.read, m.given.is, m.reachable];
const nothing = [null, null, "none", false];

it("a unit that was switched off is not said to have the effects still; nor is another with the same name", async () => {
  const { m, units: [a, b], pick } = await rig(["KP3+", "KP3+"]);
  b.plug(false);
  await pick(0);
  await m.look();
  await m.give();
  expect([m.given.is, m.has?.length]).toEqual(["done", 8]);
  a.plug(false);
  await sleep(5);
  expect([m.check.is, ...knows(m)]).toEqual(["ours", ...nothing]); // the Firmware steps go on from the answer
  await a.d.switchTo("normal");
  a.plug(true);
  await sleep(5);
  expect(knows(m)).toEqual(nothing);
  await m.give();
  await m.takeBack();
  expect([m.given.is, [...a.d.table].some((x) => x)]).toEqual(["none", false]);
  a.plug(false);
  b.plug(true);
  await sleep(5);
  expect([knows(m), b.seen.length]).toEqual([nothing, 0]);
}, 30_000);
it("asking again under Firmware forgets what was known, and doesn't say the buttons were asked for", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  await pick(0);
  await m.look();
  await m.give();
  await m.ask();
  expect([m.has, m.read, m.asked, m.given.is, m.reachable]).toEqual([null, null, false, "none", true]);
  u.filter = () => "drop";
  await m.ask();
  expect([m.check.is, m.reachable]).toEqual(["silent", false]);
}, 30_000);
it("another port chosen while effects are sent: that unit gets none of them", async () => {
  const { m, units: [a, b], pick } = await rig(["A", "B"]);
  await pick(0);
  await m.look();
  a.delay = 2;
  const g = m.give();
  while (!a.d.table.some((x: number) => x)) await sleep(1);
  await pick(1);
  await g;
  expect([b.seen.length, m.given.is, m.has, m.reachable, m.busy]).toEqual([0, "failed", null, false, false]);
  expect((m.given as { why: string }).why).toMatch(/may still have some/);
}, 60_000);
it("another port chosen while the unit is asked: nothing is taken for known", async () => {
  const { m, units: [a], pick } = await rig(["A", "B"]);
  await pick(0);
  a.delay = 10;
  const g = m.look();
  while (!m.reading) await sleep(1);
  await pick(1);
  await g;
  expect([m.has, m.read, m.asked, m.busy]).toEqual([null, null, false, false]);
}, 60_000);
it("the lead pulled half-way: it says so, and is free again", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  await pick(0);
  await m.look();
  let n = 0;
  u.filter = (x: Uint8Array) => (op(x) === 4 && ++n === 60 ? (u.plug(false), "drop") : null);
  await m.give();
  expect([m.given.is, m.has, m.busy]).toEqual(["failed", null, false]);
  expect((m.given as { why: string }).why).toMatch(/take out a card/);
}, 60_000);
it("a busy unit: the effects are taken back, and it doesn't promise that KORG's plays at once", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  await pick(0);
  await m.look();
  await m.give();
  let n = 0;
  u.filter = (x: Uint8Array) => (op(x) === 4 && ++n > 40 ? Uint8Array.from([...SERVICE, 0x7f, unpack7(x.subarray(6, -1))[1] ?? 0, 0, 0, 0, 0, 0, 4, 0, 0, 0xf7]) : null);
  await m.give();
  expect([m.given.is, m.has, [...u.d.table].some((x) => x)]).toEqual(["failed", [], false]); // some were in use already
  expect((m.given as { why: string }).why).toMatch(/busy.*until you choose a program/);
}, 60_000);
it("right after its dumps KORG's firmware hears nothing of ours: a send goes well all the same", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  let until = 0;
  u.filter = (x: Uint8Array) => { if (x[6] === 0x1c) until = performance.now() + 600; return op(x) !== -1 && performance.now() < until ? "drop" : null; };
  await pick(0);
  await m.look();
  const n = u.seen.length;
  await m.give();
  expect(m.given.is).toBe("done");
  expect(op(u.seen[n])).toBe(6);
  expect(op(u.seen[n + 1])).toBe(4); // not asked twice
}, 60_000);
it("with MIDI connected, the demo sends the real unit nothing", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  await pick(0);
  await m.look();
  const n = u.seen.length;
  await m.startDemo("Effects");
  await m.connectMidi();
  await pick(0);
  await m.look();
  await m.give();
  expect([u.seen.length, m.given.is]).toEqual([n, "done"]);
  m.leaveDemo();
  expect(knows(m)).toEqual(nothing);
}, 60_000);
void pack7;
it("the port going in the very moment after the answer: the unit isn't taken for known when a port of that name returns", async () => {
  const { m, units: [u], pick } = await rig(["KP3+"]);
  await pick(0);
  let free: () => void = () => undefined;
  m.job.runs = () => new Promise((r) => (free = () => r(true))); // a mark is there, and the browser is slow
  const asking = m.look();
  await sleep(100);
  u.plug(false);
  await sleep(5);
  free();
  await asking;
  u.plug(true);
  await sleep(5);
  expect(m.reachable).toBe(false);
}, 30_000);
