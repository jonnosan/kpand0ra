import { expect, it } from "vitest";
import { Model } from "../src/model.js";
import type { UsbLike } from "../src/wire.js";

async function ready(way: "practice" | "install" | "back" | "recover") {
  const m = new Model(null);
  await m.startDemo();
  m.choose(way);
  m.next();
  if (way !== "recover") { expect(m.missing).not.toBe(""); m.next(); expect(m.step).toBe("save"); m.tick(true); m.next(); }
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
