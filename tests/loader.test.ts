/** The demo's update mode against what the KP3+'s own code answered in an emulator (vectors/loader.json), and the messages. */
import { describe, expect, it } from "vitest";
import { toHex } from "../src/bytes.js";
import { DemoLoader, demoStock } from "../src/demo.js";
import * as L from "../src/loader.js";
import vectors from "./vectors/loader.json";

/** the display's four digits as segments, as the unit drives them */
const FONT: Record<string, number> = { 0: 0x3f, 1: 0x06, 2: 0x5b, 3: 0x4f, 4: 0x66, 5: 0x6d, 6: 0x7d, 7: 0x07, 8: 0x7f, 9: 0x6f, A: 0x77, B: 0x7c, C: 0x39, D: 0x5e, E: 0x79, F: 0x71, r: 0x50 };
const segments = (t: string) => (t === "IPL" ? "06733800" : t === "End" ? "79545e00" : Array.from(t, (c) => (FONT[c] ?? 0).toString(16).padStart(2, "0")).join(""));
function rand(seed: number) {
  let x = seed;
  return Uint8Array.from({ length: 1024 }, () => (x = Number((BigInt(x) * 1103515245n + 12345n) & 0xffffffffn)) >>> 16);
}

describe("the demo's update mode does what the real code did", () => {
  for (const s of vectors as unknown as { name: string; steps: [string, string][] }[]) {
    it(s.name, () => {
      let u = new DemoLoader(demoStock().slice(0x100));
      const was = toHex(u.flash.slice(0, 0x2000));
      for (const [i, [cmd, want]] of s.steps.entries()) {
        if (cmd === "reset") { u = new DemoLoader(demoStock().slice(0x100)); continue; }
        if (cmd === "flash") continue;
        const m = cmd === "ff 1024" ? new Uint8Array(1024).fill(0xff) : cmd.startsWith("rand") ? rand(Number(cmd.split(" ")[1])) : Uint8Array.from(cmd.split(" ").slice(1), (h) => parseInt(h, 16));
        const before = u.did.length, dead = u.dead, out = u.transfer(m);
        const got = [...u.did.slice(before), ...out.map((a) => `in:${toHex(a)}`), ...(dead ? [] : [`disp:${segments(u.display)}`])];
        expect(got, `step ${i}: ${cmd}`).toEqual(want === "" ? [] : want.split(" "));
      }
      if (!u.did.includes("last:differs")) expect(toHex(u.flash.slice(0, 0x2000))).toBe(was); // touched only by the last step of another version
    });
  }
  it("a command number it doesn't know is the end of it", () => {
    const u = new DemoLoader(demoStock().slice(0x100));
    u.transfer(Uint8Array.from([...L.HEAD, 8, 0xf7]));
    expect(u.dead).toBe("lost");
  });
});

describe("messages", () => {
  it("only commands 0, 2, 4 and 6 can be made", () => {
    const all = [L.areYouThere(), L.whichVersion(), L.start(), ...Array.from({ length: L.BLOCKS }, (_, n) => L.blockHeader(n))];
    expect(new Set(all.map((m) => m[6]))).toEqual(new Set([0, 2, 4, 6]));
    expect([...L.start()]).toEqual([...L.HEAD, 4, 1, 0, 0x41, 4, 0xf7]); // 8-bit data, blocks of 1,024, 1.04 with 0x40
    expect([...L.blockHeader(255)]).toEqual([...L.HEAD, 6, 1, 127]);
    for (const n of [-1, 256, 1.5, NaN]) expect(() => L.blockHeader(n)).toThrow();
  });
  it("answers", () => {
    const m = (...b: number[]) => Uint8Array.from([...L.HEAD, ...b, 0xf7, ...Array(16).fill(0)]).slice(0, 16);
    expect(L.parse(m(1, 0, 8, 0, 1))).toEqual({ is: "here" });
    expect(L.parse(m(3, 1, 4))).toEqual({ is: "version", version: [1, 4] });
    expect(L.parse(m(5, 0))).toEqual({ is: "ok" });
    expect(L.parse(m(5, 6))).toMatchObject({ is: "error", code: 6 });
    for (const bad of [new Uint8Array(), new Uint8Array(16), m(5), m(5, 0, 0), m(1, 0, 8, 0, 2), Uint8Array.of(...L.HEAD, 5, 0), Uint8Array.of(...L.HEAD, 5, 0, 0xf7, 1)]) expect(L.parse(bad)).toEqual({ is: "other" });
  });
});
