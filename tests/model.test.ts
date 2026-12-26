import { expect, it } from "vitest";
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
