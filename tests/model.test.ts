import { expect, it, vi } from "vitest";
import { Model } from "../src/model.js";
import type { UsbLike } from "../src/wire.js";

async function ready(way: "practice" | "install" | "back" | "recover") {
  const m = new Model(null);
  await m.startDemo();
  m.choose(way);
  m.next();
  if (way !== "recover") { expect(m.missing).not.toBe(""); m.next(); expect(m.step).toBe("save"); m.tick(true); m.next(); m.reads("older"); m.next(); expect(m.step).toBe("version"); m.reads("known"); m.next(); }
  m.next();
  expect(m.step).toBe("file");
  await m.pick(null);
  m.next();
  await m.demo?.switchTo("update");
  await m.find();
  m.next();
  expect(m.step).toBe("send");
  return m;
}
it("there and back on the demo unit", async () => {
  const m = await ready("practice");
  for (const [way, want] of [["practice", "original"], ["install", "ours"], ["back", "original"]] as const) {
    m.choose(way);
    await m.demo?.switchTo("update");
    await m.find();
    await m.sendIt();
    expect(m.send).toEqual({ is: "done" });
    expect(m.demo?.display).toBe("End");
    await m.demo?.switchTo("normal");
    await m.ask();
    expect(m.check).toEqual({ is: want });
    if (want === "ours") { await m.compare(); expect(m.compared).toEqual({ is: "same" }); }
  }
  expect(m.log.entries.length).toBeLessThan(60);
}, 60_000);
it("after a failure the unit must be found again, and changing the way or the file forgets it", async () => {
  const m = await ready("install");
  if (m.demo) m.demo.trouble = "refuses";
  await m.sendIt();
  expect(m.send).toMatchObject({ is: "failed", confirmed: 30, written: true });
  expect(m.usb.is).toBe("none");
  await m.sendIt();
  expect(m.send.is).toBe("failed");
  await m.find();
  expect(m.usb.is).toBe("bad"); // still the broken one: it wants to be switched off and on
  await m.demo?.switchTo("update");
  await m.find();
  expect(m.usb.is).toBe("ready");
  m.choose("back");
  expect(m.usb.is).toBe("none");
}, 60_000);
it("the demo's file is gone when the demo is left, and a real unit is never asked meanwhile", async () => {
  let asked = 0;
  const usb: UsbLike = { requestDevice: async () => { asked++; throw Object.assign(new Error(), { name: "NotFoundError" }); } };
  const m = new Model(usb);
  await m.startDemo();
  await m.pick(null);
  await m.demo?.switchTo("update");
  await m.find();
  expect(asked).toBe(0);
  m.leaveDemo();
  expect(m.file.is).toBe("none");
  expect(m.image()).toBeNull();
  await m.find();
  expect(asked).toBe(1);
});
it("one that doesn't start: KORG's own file goes on, and the page never says that nothing was changed", async () => {
  const m = await ready("install");
  if (m.demo) m.demo.trouble = "breaks";
  await m.sendIt();
  expect([m.hurt, m.unhurt]).toEqual([true, false]);
  await m.find(); // it broke off between two blocks, so it answers; what was erased is remembered all the same
  expect(m.unhurt).toBe(false);
  await m.demo?.press("off");
  expect([m.demo?.power, m.demo?.ignored]).toEqual(["update", true]);
  m.choose("recover");
  expect(m.steps).not.toContain("save");
  expect(m.image()).toEqual(m.file.is === "ready" ? m.file.stock : null);
  await m.demo?.switchTo("update");
  await m.find();
  await m.sendIt();
  expect(m.send).toEqual({ is: "done" });
  expect(m.hurt).toBe(false);
  await m.demo?.press("off"); // after the end the button works again
  await m.demo?.press("normal");
  await m.ask();
  expect(m.check).toEqual({ is: "original" });
}, 60_000);
it("stopping takes two clicks, and another file means finding the unit again", async () => {
  const m = await ready("install"), run = m.sendIt();
  m.stop(null);
  expect(m.stopping).toBe(true);
  m.stop(false);
  await new Promise((ok) => setTimeout(ok, 100));
  expect(m.send.is).toBe("running");
  m.stop(true);
  await run;
  expect(m.send).toMatchObject({ is: "failed", stopped: true });
  await m.demo?.switchTo("update");
  await m.find();
  await m.pick(null);
  expect(m.usb.is).toBe("none");
}, 60_000);
it("an older unit: nothing is sent, and the page knows what to say", async () => {
  const m = await ready("install");
  m.at("mode");
  if (m.demo) m.demo.trouble = "older";
  await m.find();
  expect(m.usb).toMatchObject({ is: "bad", older: true });
  expect(m.shows).toBe("older");
  expect(m.missing).not.toBe("");
  await m.sendIt();
  expect(m.send).toEqual({ is: "none" });
  if (m.demo) m.demo.trouble = "none"; // brought to 1.04 since
  await m.find();
  expect([m.usb.is, m.shows]).toEqual(["ready", "known"]);
});
it("from 1.02 on the demo unit: the test block first, then the update, then an ordinary practice run", async () => {
  const m = new Model(null), up = async () => { await m.demo?.switchTo("off"); await m.demo?.switchTo("update"); await m.find(); };
  await m.startDemo();
  m.choose("raise");
  m.next(); m.tick(true); m.next();
  await m.pick(null);
  m.next();
  expect(m.step).toBe("trial");
  await up();
  expect(m.usb).toMatchObject({ is: "ready", version: "1.02" });
  await m.sendIt();
  expect(m.send.is).toBe("none"); // not before the test block
  m.next();
  expect(m.step).toBe("trial");
  await m.tryIt();
  expect(m.tested).toEqual({ is: "passed" });
  expect(m.usb.is).toBe("none");
  m.next();
  expect(m.step).toBe("mode");
  await m.find();
  expect(m.usb.is).toBe("bad"); // it still shows Err6
  await up();
  if (m.demo) m.demo.trouble = "last";
  await m.sendIt();
  expect(m.send).toMatchObject({ is: "failed", keepOn: true, confirmed: 255 });
  // nothing here may lead to the adapter being pulled until its owner has said what it shows
  await m.find(); m.at("mode"); m.choose("practice"); m.begin("recover"); m.leaveDemo();
  expect(m).toMatchObject({ held: true, way: "raise", step: "mode" });
  m.release(false);
  expect(m).toMatchObject({ held: false, send: { is: "failed", ended: true } });
  await m.demo?.switchTo("off");
  m.begin("raise");
  expect(m.tested).toEqual({ is: "none" });
  m.next(); m.next(); m.next();
  await up();
  await m.tryIt();
  await up();
  await m.sendIt();
  expect(m.send).toEqual({ is: "done" });
  await m.demo?.switchTo("normal");
  await m.ask();
  expect(m.check).toEqual({ is: "original" });
  m.choose("practice");
  await up();
  expect(m.usb).toMatchObject({ is: "ready", version: "1.04" });
}, 60_000);
it("a test block passed on the demo unit doesn't count for a real one, nor for the next unit", async () => {
  const m = new Model(null);
  await m.startDemo();
  m.choose("raise");
  await m.pick(null);
  await m.demo?.switchTo("update");
  await m.find();
  await m.tryIt();
  expect(m.tested.is).toBe("passed");
  m.leaveDemo();
  expect(m.tested).toEqual({ is: "none" });
}, 60_000);
it("an update from 1.02 that broke off half-way: the unit still says 1.02, and the same way mends it, as after a reload", async () => {
  const m = new Model(null), up = async () => { await m.demo?.switchTo("off"); await m.demo?.switchTo("update"); await m.find(); };
  await m.startDemo();
  m.choose("raise");
  await m.pick(null);
  await up(); await m.tryIt(); await up();
  if (m.demo) m.demo.trouble = "breaks";
  await m.sendIt();
  expect(m.send).toMatchObject({ is: "failed", written: true });
  expect(m.held).toBe(false);
  await m.demo?.switchTo("normal");
  expect(m.demo?.display).toBe("");
  m.way = "recover";
  await up();
  expect(m.usb).toMatchObject({ is: "bad", older: true });
  m.way = "raise"; m.tested = { is: "none" };
  await up(); await m.tryIt(); await up(); await m.sendIt();
  expect(m.send).toEqual({ is: "done" });
}, 60_000);
it("switching the unit off, which takes its MIDI port away, doesn't take its answer away; choosing another port does", async () => {
  const on = new Set<(e: unknown) => void>(), end = { addEventListener() {}, removeEventListener() {}, send() {}, state: "connected" };
  const all = ["a", "b"].map((id) => ({ ...end, id, name: `KP3+ ${id}` })), map = new Map(all.map((p) => [p.id, p]));
  const access = { inputs: map, outputs: map, addEventListener: (_: string, f: (e: unknown) => void) => on.add(f), removeEventListener() {} };
  vi.stubGlobal("navigator", { requestMIDIAccess: async () => access });
  const m = new Model(null), settle = () => new Promise((ok) => setTimeout(ok, 5)), change = async () => { on.forEach((f) => f({})); await settle(); };
  await m.connectMidi();
  const a = all[0] as (typeof all)[0];
  await m.ports?.choose("input", "a"); await m.ports?.choose("output", "a"); await settle();
  expect(m.ports?.link).toBe("open");
  await m.ask(); // nobody answers here
  expect(m.check).toEqual({ is: "silent" });
  expect((m.ports as unknown as { ears: Set<unknown> }).ears.size, "nobody still listens: the log would have every later answer twice").toBe(0);
  m.check = { is: "original" };
  map.delete("a"); await change();
  expect(m.ports?.link).toBe("unplugged");
  expect(m.check).toEqual({ is: "original" });
  map.set("a", a); await change();
  expect(m.ports?.link).toBe("open");
  expect(m.check).toEqual({ is: "original" });
  await m.ports?.choose("input", "b"); await settle();
  expect(m.check).toEqual({ is: "none" });
  vi.unstubAllGlobals();
}, 20_000);
it("after only asking, the steps that were jumped over can't be skipped on the way to sending", async () => {
  const m = new Model(null);
  await m.startDemo();
  m.choose("install");
  m.onlyAsk();
  expect(m.step).toBe("check");
  m.at("mode");
  expect(m.step).toBe("save");
  m.tick(true); m.next(); m.reads("known"); m.next();
  expect(m.step).toBe("file");
  m.onlyAsk(); m.at("send");
  expect(m.step).toBe("file");
  await m.pick(null);
  m.onlyAsk(); m.at("send");
  expect(m.step).toBe("mode");
  await m.demo?.switchTo("update"); await m.find(); m.next();
  expect(m.step).toBe("send");
  await m.sendIt();
  expect(m.send).toEqual({ is: "done" });
}, 60_000);
it("a unit that is switched on after MIDI was connected turns up by itself, and the port used before is taken again", async () => {
  const kept = new Map<string, string>(), on = new Set<(e: unknown) => void>();
  const p = { id: "k", name: "KP3+", state: "connected", addEventListener() {}, removeEventListener() {}, send() {} }, map = new Map([["k", p]]);
  const access = { inputs: map, outputs: map, addEventListener: (_: string, f: (e: unknown) => void) => on.add(f), removeEventListener: (_: string, f: (e: unknown) => void) => on.delete(f) };
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("location", { pathname: "/" });
  vi.stubGlobal("navigator", { requestMIDIAccess: async () => access });
  const settle = () => new Promise((ok) => setTimeout(ok, 5)), first = new Model(null);
  await first.connectMidi();
  await first.ports?.choose("input", "k"); await first.ports?.choose("output", "k"); await settle();
  expect(first.ports?.link).toBe("open");
  map.delete("k");
  const m = new Model(null);
  let told = 0;
  await m.connectMidi(); await settle();
  expect(m.ports?.link).toBe("none");
  m.subscribe(() => told++);
  map.set("k", p); [...on].forEach((f) => f({})); await settle();
  expect(told).toBeGreaterThan(0);
  expect(m.ports?.ports("output").length).toBe(1);
  expect(m.ports?.link).toBe("open");
  vi.unstubAllGlobals();
}, 20_000);
