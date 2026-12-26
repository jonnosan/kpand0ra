import { describe, expect, it } from "vitest";
import { same, sha256 } from "../src/bytes.js";
import { DemoLoader, demoRecipe, demoStock, DemoUnit } from "../src/demo.js";
import { build, openFile } from "../src/firmware.js";
import { flash, identify, trial } from "../src/flasher.js";
import { BLOCK, HEAD } from "../src/loader.js";
import { WireError, type Wire } from "../src/wire.js";

const stock = () => demoStock().slice(0x100);
/** `change(n, m)`: the n-th transfer out; undefined goes on as it is, null is lost, a throw is a broken wire. */
function rig(u: DemoLoader, change: (n: number, m: Uint8Array) => Uint8Array | null | undefined = () => undefined, answer: (n: number, a: Uint8Array) => Uint8Array | null = (_, a) => a) {
  const sent: Uint8Array[] = [], q: Uint8Array[] = [];
  let ins = 0;
  const wire: Wire = {
    async send(m) {
      const c = change(sent.length, m);
      sent.push(m.slice());
      if (c !== null) q.push(...u.transfer(c ?? m));
    },
    async receive() {
      const a = q.shift();
      return a ? answer(ins++, a) : null;
    },
    async close() {},
  };
  return { wire, sent };
}
const send = async (w: Wire, image: Uint8Array, more = {}) => flash(w, image, { allowed: [await sha256(image)], pause: 0, ...more });

describe("sending", () => {
  it("the whole image arrives, in order, with nothing else sent", async () => {
    const r = await demoRecipe(), ours = await build(stock(), r), u = new DemoLoader(stock()), { wire, sent } = rig(u), seen: number[] = [];
    expect(await send(wire, ours, { progress: (n: number) => seen.push(n) })).toEqual({ is: "done" });
    expect(same(u.flash, ours)).toBe(true);
    expect(u.dead).toBe("end");
    expect(u.did.at(-1)).toBe("last:same");
    expect(seen).toEqual(Array.from({ length: 256 }, (_, i) => i + 1));
    expect(sent.length).toBe(3 + 256 * 3);
    expect(sent.filter((m) => m.length !== BLOCK && m.length !== 2).every((m) => same(m.subarray(0, 6), HEAD) && [0, 2, 4, 6].includes(m[6] ?? 9))).toBe(true);
  });
  it("an image that isn't allowed is never sent", async () => {
    const u = new DemoLoader(stock()), { wire, sent } = rig(u), image = stock();
    expect(await flash(wire, image, { allowed: ["00"] })).toMatchObject({ is: "failed", written: false });
    expect(await flash(wire, image.slice(1), { allowed: [await sha256(image.slice(1))] })).toMatchObject({ is: "failed" });
    expect(sent.length).toBe(0);
  });
  const at102 = () => { const f = stock(); f[0x205] = 2; return f; };
  it("from 1.02: only when asked for, and the unit ends up with the whole file, its first 8 KB too", async () => {
    const u = new DemoLoader(at102()), { wire } = rig(u);
    expect(await send(wire, stock(), { raise: true })).toEqual({ is: "done" });
    expect(u.did.slice(-4)).toEqual(["last:differs", "erase:0", "erase:1", "write:0:8192"]);
    expect(same(u.flash, stock())).toBe(true);
    for (const x of [0, 1, 3, 4, 5]) {
      const f = stock(), { wire, sent } = rig(new DemoLoader(f));
      f[0x205] = x;
      expect(await send(wire, stock(), { raise: true })).toMatchObject({ is: "failed", written: false });
      expect(sent.length).toBe(2);
    }
  });
  it("from 1.02: only a failure in the last block says to keep the power on", async () => {
    for (const [n, keep] of [[3, false], [30, false], [765, false], [767, false], [768, true], [770, true]] as const) {
      const { wire } = rig(new DemoLoader(at102()), (i) => (i === n ? null : undefined)), r = await send(wire, stock(), { raise: true });
      expect(r.is === "failed" && !!r.keepOn, `${n}`).toBe(keep);
      const plain = await send(rig(new DemoLoader(stock()), (i) => (i === n ? null : undefined)).wire, stock());
      expect(plain.is === "failed" && !plain.keepOn).toBe(true);
    }
  });
  it("from 1.02: whatever is wrong with the last answer, the power stays on, and there is time enough", async () => {
    for (const a of [null, ...[3, 6, 9].map((c) => Uint8Array.of(...HEAD, 5, c, 0xf7))]) {
      const waits: number[] = [], { wire } = rig(new DemoLoader(at102()), undefined, (i, x) => (i === 3 + 255 ? a : x)), get = wire.receive;
      wire.receive = (ms) => (waits.push(ms), get(ms));
      expect(await send(wire, stock(), { raise: true })).toMatchObject({ is: "failed", confirmed: 255, keepOn: true });
      expect(waits.at(-1)).toBeGreaterThanOrEqual(90_000);
    }
  });
  it("the test block is refused and changes nothing; a unit that takes it, or says nothing, doesn't pass", async () => {
    const u = new DemoLoader(at102()), { wire, sent } = rig(u);
    expect(await trial(wire, stock())).toEqual({ is: "passed" });
    expect(u.did).toEqual([]);
    expect(same(u.flash, at102())).toBe(true);
    expect(sent.length).toBe(6);
    for (const last of [null, Uint8Array.of(...HEAD, 5, 0, 0xf7), Uint8Array.of(...HEAD, 5, 3, 0xf7)])
      expect(await trial(rig(new DemoLoader(at102()), undefined, (i, a) => (i === 3 ? last : a)).wire, stock())).toMatchObject({ is: "no" });
    const other = rig(new DemoLoader(stock()));
    expect(await trial(other.wire, stock())).toMatchObject({ is: "no" });
    expect(other.sent.length).toBe(2);
  });
  it("another version is refused before anything is started", async () => {
    for (const v of [[1, 3], [1, 5], [2, 4]]) {
      const f = stock();
      f.set(v, 0x204);
      const { wire, sent } = rig(new DemoLoader(f));
      expect(await identify(wire)).toMatchObject({ is: "no", older: v[0] === 1 && v[1] === 3 });
      expect(await send(wire, stock())).toMatchObject({ is: "failed", written: false });
      expect(sent.some((m) => m[6] === 4 || m[6] === 6)).toBe(false);
    }
  });
  it("whatever goes wrong at whatever transfer: it ends there, sends nothing more, and says truly whether the unit was changed", async () => {
    const image = stock(), at = [0, 1, 2, 3, 4, 5, 6, 26, 27, 28, 29, 30, 31, 400, 768, 769, 770];
    for (const n of at) {
      for (const [what, change] of Object.entries({
        lost: () => null,
        broken: () => { throw new WireError("off"); },
        damaged: (m: Uint8Array) => { const c = m.slice(); c[c.length >> 1] = (c[c.length >> 1] ?? 0) ^ 1; return c; },
      })) {
        const u = new DemoLoader(stock()), { wire, sent } = rig(u, (i, m) => (i === n ? change(m) : undefined));
        const r = await send(wire, image);
        expect(r.is, `${what} at ${n}`).toBe("failed");
        if (r.is !== "failed") continue;
        if (!r.written) expect(u.did, `${what} at ${n}`).toEqual([]);
        expect(sent.length, `${what} at ${n}`).toBeLessThanOrEqual(n + 3);
        expect(r.confirmed).toBe(Math.max(0, Math.floor((n - 3) / 3)));
      }
    }
  });
  it("an answer that is missing, damaged or an error ends it", async () => {
    for (const n of [0, 1, 2, 3, 11, 12, 100, 258])
      for (const a of [null, new Uint8Array(16), Uint8Array.of(...HEAD, 5, 9, 0xf7)]) {
        const u = new DemoLoader(stock()), { wire, sent } = rig(u, undefined, (i, x) => (i === n ? a : x));
        expect(await send(wire, stock())).toMatchObject({ is: "failed", confirmed: Math.max(0, n - 3) });
        expect(sent.length).toBe(n < 3 ? n + 1 : 3 + (n - 2) * 3);
      }
  });
  it("the ninth block with its answer lost: the unit has begun to erase, and it is said", async () => {
    for (const [answers, written] of [[10, false], [11, true]] as const) {
      const u = new DemoLoader(stock()), { wire } = rig(u, undefined, (i, a) => (i === answers ? null : a));
      expect(await send(wire, stock())).toMatchObject({ is: "failed", confirmed: answers - 3, written });
      expect(u.did.length > 0).toBe(written);
    }
  });
  it("waits long enough for the slowest erase, and not for ever", async () => {
    const waits: number[] = [], { wire } = rig(new DemoLoader(stock())), get = wire.receive;
    wire.receive = (ms) => (waits.push(ms), get(ms));
    expect(await send(wire, stock())).toEqual({ is: "done" });
    expect(Math.min(...waits.slice(0, 3))).toBeGreaterThanOrEqual(1_000);
    expect(Math.min(...waits.slice(3))).toBeGreaterThanOrEqual(20_000);
    expect(Math.max(...waits)).toBeLessThanOrEqual(60_000);
  });
  it("stopping", async () => {
    for (const [n, written] of [[3, false], [8, false], [9, true], [200, true]] as const) {
      const c = new AbortController(), u = new DemoLoader(stock()), { wire } = rig(u);
      expect(await send(wire, stock(), { signal: c.signal, progress: (k: number) => k === n && c.abort() })).toMatchObject({ stopped: true, confirmed: n, written });
      expect(u.did.length > 0).toBe(written);
    }
  });
  it("after a break the unit doesn't start, and the next whole one mends it", async () => {
    const r = await demoRecipe(), d = new DemoUnit(r, undefined, 0), image = stock();
    await d.switchTo("update");
    d.trouble = "breaks";
    expect(await send(d.wire() as Wire, await build(image, r))).toMatchObject({ is: "failed", written: true, confirmed: 120 });
    await d.switchTo("normal");
    expect(d.display).toBe("");
    await d.switchTo("update");
    expect(await send(d.wire() as Wire, image)).toEqual({ is: "done" });
    await d.switchTo("normal");
    expect(d.display).not.toBe("");
  });
});
it("the demo's file is not KORG's, and KORG's place for it refuses it", async () => {
  expect(await openFile(demoStock())).toMatchObject({ is: "other" });
});
