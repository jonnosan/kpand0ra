import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fromHex, same, sha256, toHex } from "../src/bytes.js";
import { demoRecipe, demoStock, DemoUnit } from "../src/demo.js";
import { build, openFile, OURS as RECIPE } from "../src/firmware.js";
import { crc16, pack7, parseReply, peek, ping, Unit, unpack7 } from "../src/monitor.js";
import { openUsb, webUsbWire, type UsbDeviceLike } from "../src/wire.js";
import vectors from "./vectors/monitor.json";

const ZIP = process.env.KP3_ZIP, OURS = process.env.KP3_OURS;
describe("the firmware file", () => {
  it.skipIf(!ZIP)("KORG's zip becomes, byte for byte, the file our build script makes", async () => {
    const g = await openFile(readFileSync(ZIP as string));
    if (g.is !== "stock") throw new Error(g.why);
    const ours = await build(g.image);
    expect(await sha256(ours)).toBe(RECIPE.result);
    if (OURS) expect(createHash("sha256").update(readFileSync(OURS)).digest("hex")).toBe(RECIPE.result);
    const cut = readFileSync(ZIP as string).subarray(0, 700_000);
    expect(await openFile(cut)).toMatchObject({ is: "other" });
  });
  it("other files are named and refused", async () => {
    for (const b of [new Uint8Array(), Uint8Array.of(0x3c, 0x21), Uint8Array.of(0x50, 0x4b, 3, 4), new Uint8Array(262_400), new Uint8Array(9)]) expect(await openFile(b)).toMatchObject({ is: "other" });
  });
  it("a recipe that would touch the first 8 KB, or doesn't fit, makes nothing", async () => {
    const r = await demoRecipe(), image = demoStock().slice(0x100), [e] = r.edits;
    if (!e?.was) throw new Error();
    await expect(build(image, { ...r, edits: [{ ...e, at: 0x1ffe }] })).rejects.toThrow();
    await expect(build(image, { ...r, edits: r.edits.slice(1) })).rejects.toThrow();
    await expect(build(image, { ...r, edits: [{ ...e, was: { ...e.was, sha256: "00" } }, ...r.edits.slice(1)] })).rejects.toThrow();
    await expect(build(image.fill(0, 5, 6), r)).rejects.toThrow();
  });
});

describe("the add-on's messages", () => {
  it("are those of our Python tool", () => {
    for (const v of vectors.requests) expect(toHex(v.op === 0 ? ping(v.seq) : peek(v.seq, v.at, v.n))).toBe(v.hex);
    expect(crc16(Uint8Array.from("123456789", (c) => c.charCodeAt(0)))).toBe(0x29b1);
    for (const n of [0, 1, 6, 7, 8, 200]) { const d = Uint8Array.from({ length: n }, (_, i) => i * 37); expect(same(unpack7(pack7(d)), d)).toBe(true); }
  });
  it("replies the add-on's own code gave in the emulator are read", () => {
    for (const v of vectors.replies) expect(parseReply(fromHex(v.hex))).toMatchObject({ op: v.op, seq: v.seq, at: v.at, data: fromHex(v.data) });
  });
  it("nothing outside the firmware can be read", () => {
    for (const [at, n] of [[-1, 1], [0, 0], [0, 193], [0x40000, 1], [0x3ffff, 2], [0xffb000, 1]] as const) expect(() => peek(1, at, n)).toThrow();
  });
  it("tells ours, KORG's and silence apart, and compares", async () => {
    const r = await demoRecipe(), d = new DemoUnit(r), who = async () => { const u = new Unit(d.port(), 5); try { return (await u.who()).is; } finally { u.close(); } };
    expect(await who()).toBe("original");
    const ours = await build(demoStock().slice(0x100), r);
    d.flash.set(ours);
    expect(await who()).toBe("ours");
    const u = new Unit(d.port(), 200);
    expect(await u.compare(ours, () => undefined)).toBeNull();
    d.flash[0x30000] = (d.flash[0x30000] ?? 0) ^ 1;
    expect(await u.compare(ours, () => undefined)).toMatch(/differ, near 192/);
    d.flash.set(ours);
    const p = d.port(), old = { ...p, listen: (fn: (m: Uint8Array) => void) => p.listen((m) => { const r = parseReply(m); if (r?.op === 0) (m = m.slice())[m.length - 2] = 0x31; fn(m); }) }, first = new Unit(old, 5);
    expect((await first.who()).is).toBe("earlier");
    const third = new Unit({ ...p, listen: (fn) => p.listen((m) => { const r = parseReply(m); if (r?.op === 0) (m = m.slice())[m.length - 2] = 0x39; fn(m); }) }, 5);
    expect((await third.who()).is).toBe("other");
    await d.switchTo("off");
    expect(await who()).toBe("silent");
  });
});

describe("WebUSB", () => {
  const device = (over: Partial<UsbDeviceLike> = {}): UsbDeviceLike & { did: string[] } => {
    const did: string[] = [];
    return { did, vendorId: 0x0944, productId: 0x1001, configuration: null, open: async () => void did.push("open"), close: async () => void did.push("close"), selectConfiguration: async (n) => void did.push(`conf ${n}`),
      claimInterface: async (n) => void did.push(`claim ${n}`), transferOut: async (e, d) => (did.push(`out ${e} ${d.length}`), { status: "ok", bytesWritten: d.length }), transferIn: async (e, n) => (did.push(`in ${e} ${n}`), { status: "ok", data: new DataView(Uint8Array.of(9, 1, 2, 3).buffer, 1, 2) }), ...over };
  };
  const err = (name: string) => Object.assign(new Error(name), { name });
  it("opens the unit's one interface", async () => {
    const d = device(), w = await openUsb({ requestDevice: async (o) => (expect(o.filters).toEqual([{ vendorId: 0x0944, productId: 0x1001 }]), d) });
    await w?.send(new Uint8Array(1024));
    expect([...((await w?.receive(50)) ?? [])]).toEqual([1, 2]);
    await w?.close();
    expect(d.did).toEqual(["open", "conf 1", "claim 0", "out 2 1024", "in 2 64", "close"]);
    await expect(w?.send(new Uint8Array(1))).rejects.toThrow("closed");
  });
  it("nothing picked, another device, a driver in the way", async () => {
    expect(await openUsb({ requestDevice: async () => { throw err("NotFoundError"); } })).toBeNull();
    await expect(openUsb({ requestDevice: async () => device({ productId: 0x26 }) })).rejects.toThrow("isn't a KP3+");
    const d = device({ open: async () => { throw err("SecurityError"); } });
    await expect(openUsb({ requestDevice: async () => d })).rejects.toThrow("WinUSB");
    expect(d.did).toEqual(["close"]);
  });
  it("a short write, a stall, a lost lead, silence", async () => {
    await expect(webUsbWire(device({ transferOut: async () => ({ status: "ok", bytesWritten: 3 }) })).send(new Uint8Array(4))).rejects.toThrow("all of a message");
    await expect(webUsbWire(device({ transferOut: async () => ({ status: "stall", bytesWritten: 4 }) })).send(new Uint8Array(4))).rejects.toThrow();
    await expect(webUsbWire(device({ transferIn: async () => { throw err("NetworkError"); } })).receive(50)).rejects.toThrow("broke off");
    await expect(webUsbWire(device({ transferOut: () => new Promise(() => undefined) }), 5).send(new Uint8Array(4))).rejects.toThrow("stopped taking");
    expect(await webUsbWire(device({ transferIn: () => new Promise(() => undefined) })).receive(5)).toBeNull();
  });
});
