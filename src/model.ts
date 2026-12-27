/** What the page knows and does. Views only draw it. */
import { Log } from "../kit/src/core/log.js";
import { MidiPorts, midiSupport, requestMidi, type MidiAccessLike } from "../kit/src/core/midi.js";
import { tap, type Port } from "../kit/src/core/port.js";
import { demoRecipe, demoStock, DemoUnit } from "./demo.js";
import { describer } from "./describe.js";
import { build, openFile, OURS, type Recipe } from "./firmware.js";
import { flash, identify, trial, type Outcome } from "./flasher.js";
import { forget, keep, kept } from "./kept.js";
import { Unit, type Heard } from "./monitor.js";
import { openUsb, tapWire, usbOf, WireError, type Wire } from "./wire.js";

export type Tab = "Start" | "Firmware" | "Log" | "Help";
export type Way = "practice" | "install" | "back" | "recover" | "raise";
export type Step = "choose" | "save" | "version" | "file" | "trial" | "mode" | "send" | "check";
export const stepsOf = (w: Way): readonly Step[] => (w === "recover" ? ["choose", "file", "mode", "send", "check"] : w === "raise" ? ["choose", "save", "file", "trial", "mode", "send", "check"] : ["choose", "save", "version", "file", "mode", "send", "check"]);

export type FileState = { is: "none" } | { is: "checking" } | { is: "bad"; why: string } | { is: "ready"; stock: Uint8Array; ours: Uint8Array };
export type UsbState = { is: "none" } | { is: "looking" } | { is: "bad"; why: string; older?: boolean } | { is: "ready"; version: string };
export type SendState = { is: "none" } | { is: "running"; confirmed: number } | Outcome;
export type TrialState = { is: "none" } | { is: "running" } | { is: "passed" } | { is: "no"; why: string };
export type CheckState = { is: "none" } | { is: "asking" } | Heard;
export type CompareState = { is: "none" } | { is: "running"; done: number } | { is: "same" } | { is: "bad"; why: string };

export class Model {
  tab: Tab = "Start";
  way: Way = "practice";
  step: Step = "choose";
  saved = false;
  /** the version its owner has read on its display */
  shows: "" | "known" | "older" = "";
  file: FileState = { is: "none" };
  usb: UsbState = { is: "none" };
  /** from 1.02 only: the block that must be refused */
  tested: TrialState = { is: "none" };
  send: SendState = { is: "none" };
  check: CheckState = { is: "none" };
  compared: CompareState = { is: "none" };
  /** an attempt broke off after the unit may have begun to erase, and none has ended well since: it won't start normally */
  hurt = false;
  /** the owner has asked to stop, and must say it again */
  stopping = false;
  demo: DemoUnit | null = null;
  ports: MidiPorts | null = null;
  said = "";
  readonly log = new Log(describer());
  readonly canUsb = !!usbOf();
  readonly canMidi = midiSupport().ok;
  private wire: Wire | null = null;
  private stopper: AbortController | null = null;
  private reader: AbortController | null = null;
  private listeners = new Set<() => void>();
  /** @param usb the browser's, or a test's */
  constructor(private readonly usbApi = usbOf()) {
    void this.recall();
  }
  /** KORG's file from the last visit, if this browser kept it. */
  async recall() {
    const stock = await kept(OURS.stock);
    if (!stock) return;
    const ours = await build(stock);
    if (this.demo || this.file.is !== "none") return; // something was chosen meanwhile
    this.file = { is: "ready", stock, ours };
    this.tell();
  }
  forgetFile() {
    if (this.busy || this.demo) return;
    forget();
    this.file = { is: "none" };
    void this.drop();
    this.tell();
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  tell = () => this.listeners.forEach((l) => l());

  /** The last block from 1.02 went wrong: the unit may be rewriting its update mode, so nothing here may lead to its power being cut,
   *  until its owner has said what its display shows. */
  get held() {
    return this.send.is === "failed" && !!this.send.keepOn;
  }
  release(end: boolean) {
    if (this.send.is !== "failed" || !this.held) return;
    if (end) this.hurt = false;
    this.send = end ? { is: "done" } : { ...this.send, keepOn: false, ended: true };
    this.tell();
  }
  get busy() {
    return this.held || this.send.is === "running" || this.usb.is === "looking" || this.tested.is === "running" || this.check.is === "asking" || this.compared.is === "running";
  }
  get steps() {
    return stepsOf(this.way);
  }
  get recipe(): Promise<Recipe> {
    return this.demo ? demoRecipe() : Promise.resolve(OURS);
  }
  /** Whether the page may say that this attempt changed nothing. Not more: a reload forgets what an earlier one did. */
  get unhurt() {
    return !this.hurt && this.way !== "recover" && !(this.send.is === "failed" && this.send.written);
  }
  /** which firmware this way puts on */
  get puts(): "ours" | "stock" {
    return this.way === "install" ? "ours" : "stock";
  }
  /** why Next is shut, or "" */
  get missing(): string {
    return this.lacks(this.step);
  }
  lacks(step: Step): string {
    switch (step) {
      case "save": return this.saved ? "" : "tick the box";
      case "version": return this.shows === "known" ? "" : this.shows === "older" ? "bring it to 1.04" : "say what it shows";
      case "file": return this.file.is === "ready" ? "" : "choose KORG's file";
      case "trial": return this.tested.is === "passed" ? "" : "send the test block";
      case "mode": return this.usb.is === "ready" ? "" : "find the KP3+";
      case "send": return this.send.is === "done" ? "" : "send the firmware";
      default: return "";
    }
  }

  go(tab: Tab) {
    this.tab = tab;
    this.tell();
  }
  choose(way: Way) {
    if (this.busy) return;
    this.way = way;
    this.demo?.has(way === "raise" ? 2 : 4);
    this.fresh();
  }
  /** Everything about the unit is asked again; the file stays. */
  private fresh() {
    void this.drop();
    this.tested = { is: "none" };
    this.send = { is: "none" };
    this.check = { is: "none" };
    this.compared = { is: "none" };
    this.tell();
  }
  at(step: Step) {
    const all = this.steps, to = all.indexOf(step), from = all.indexOf(this.step);
    if (this.busy || to < 0 || to > from) return; // forward only by Next
    // "Only ask" jumps to the end: a step that was never done stops the way back down
    this.step = all.slice(0, to).find((s) => this.lacks(s)) ?? step;
    this.tell();
  }
  next() {
    const n = this.steps[this.steps.indexOf(this.step) + 1];
    if (this.busy || this.missing || !n) return;
    this.step = n;
    this.tell();
  }
  begin(way: Way) {
    if (this.busy) return;
    this.tab = "Firmware";
    this.step = "choose";
    this.choose(way);
  }
  /** Straight to the last step: a unit that runs is asked over MIDI, and nothing is sent to its update mode. */
  onlyAsk() {
    if (this.busy) return;
    this.step = "check";
    this.tell();
  }
  tick(on: boolean) {
    this.saved = on;
    this.tell();
  }

  reads(v: "known" | "older") {
    this.shows = v;
    this.tell();
  }

  async startDemo() {
    if (this.busy) return;
    this.ports?.close();
    this.ports = null;
    const recipe = await demoRecipe();
    if (this.busy) return; // something was begun meanwhile
    await this.drop();
    this.hurt = false;
    this.demo = new DemoUnit(recipe, this.tell);
    this.file = { is: "none" };
    this.saved = false;
    this.shows = "";
    this.begin("practice");
  }
  leaveDemo() {
    if (this.busy) return;
    this.demo = null;
    this.hurt = false;
    this.file = { is: "none" }; // the demo's file can never go to a real unit
    this.saved = false;
    this.shows = "";
    this.step = "choose";
    this.tab = "Start";
    this.fresh();
    void this.recall();
  }

  async pick(bytes: Uint8Array | null) {
    if (this.busy) return;
    const demo = this.demo;
    this.file = { is: "checking" };
    void this.drop(); // what was found was found for another file
    this.tell();
    let now: FileState;
    try {
      const r = await this.recipe, g = await openFile(bytes ?? demoStock(), r);
      now = g.is === "stock" ? { is: "ready", stock: g.image, ours: await build(g.image, r) } : { is: "bad", why: g.why };
    } catch (e) {
      now = { is: "bad", why: (e as Error).message };
    }
    if (this.demo !== demo) return;
    this.file = now;
    if (!demo && now.is === "ready") keep(now.stock);
    this.tell();
  }
  /** What will be sent. */
  image(): Uint8Array | null {
    return this.file.is === "ready" ? (this.puts === "ours" ? this.file.ours : this.file.stock) : null;
  }

  private async drop() {
    const w = this.wire;
    this.wire = null;
    this.usb = { is: "none" };
    await w?.close();
  }
  async find() {
    if (this.busy) return;
    await this.drop();
    this.usb = { is: "looking" };
    this.send = { is: "none" };
    this.tell();
    try {
      const raw = this.demo ? this.demo.wire() : this.usbApi ? await openUsb(this.usbApi) : null;
      if (!raw) {
        this.usb = { is: "bad", why: this.demo ? "Nothing was found. Is IPL on the display?" : "Nothing was chosen. If the browser's list was empty: is IPL on the display, and is the lead straight into the computer?" };
        return this.tell();
      }
      const wire = tapWire(raw, (d, m) => this.log.add(d, m)), f = await identify(wire, this.way === "raise");
      if (f.is === "ready") {
        this.wire = wire;
        this.usb = { is: "ready", version: f.version };
        if (this.way !== "raise") this.shows = "known";
      } else {
        await wire.close();
        this.usb = { is: "bad", why: f.why, older: !!f.older };
        if (f.older) this.shows = "older"; // the unit knows better
      }
    } catch (e) {
      this.usb = { is: "bad", why: e instanceof WireError ? e.message : `Something went wrong in the page: ${(e as Error).message}` };
    }
    this.tell();
  }

  /** The test block. Afterwards the unit wants its power taken away, so it must be found again. */
  async tryIt() {
    const wire = this.wire, image = this.image();
    if (this.busy || this.way !== "raise" || !wire || !image || this.usb.is !== "ready") return;
    this.tested = { is: "running" };
    this.tell();
    try {
      this.tested = await trial(wire, image);
    } catch (e) {
      this.tested = { is: "no", why: `Something went wrong in the page: ${(e as Error).message}` };
    }
    await this.drop();
    this.tell();
  }
  async sendIt() {
    const wire = this.wire, image = this.image();
    if (this.way === "raise" && this.tested.is !== "passed") return;
    if (this.busy || !wire || !image || this.usb.is !== "ready") return;
    this.stopper = new AbortController();
    this.stopping = false;
    this.send = { is: "running", confirmed: 0 };
    this.check = { is: "none" };
    this.compared = { is: "none" };
    this.tell();
    let lock: { release(): Promise<void> } | null = null;
    const awake = async () => void (lock = (await (navigator as { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").catch(() => null)) ?? lock);
    const again = () => void (document.visibilityState === "visible" && this.send.is === "running" && awake()); // the browser drops it when the tab is hidden
    globalThis.document?.addEventListener("visibilitychange", again);
    try {
      await awake();
      const r = await this.recipe;
      this.send = await flash(wire, image, {
        allowed: [this.puts === "ours" ? r.result : r.stock], signal: this.stopper.signal, raise: this.way === "raise", ...(this.demo ? { pause: 0 } : {}),
        progress: (confirmed) => ((this.send = { is: "running", confirmed }), this.tell()),
      });
    } catch (e) {
      const confirmed = this.send.is === "running" ? this.send.confirmed : 0;
      this.send = { is: "failed", confirmed, written: true, stopped: false, ...(this.way === "raise" && confirmed >= 255 ? { keepOn: true } : {}), why: `Something went wrong in the page: ${(e as Error).message}` };
    }
    if (this.send.is === "done") this.hurt = false;
    else if (this.send.is === "failed" && this.send.written) this.hurt = true;
    this.stopping = false;
    this.stopper = null;
    globalThis.document?.removeEventListener("visibilitychange", again);
    await (lock as { release(): Promise<void> } | null)?.release().catch(() => undefined);
    await this.drop(); // also after a failure: only taking its power away brings the unit back to a known state
    this.tell();
  }
  /** Asked for once, then said again. */
  stop(sure: boolean | null) {
    if (this.send.is !== "running") return;
    if (sure) this.stopper?.abort();
    this.stopping = sure !== false;
    this.tell();
  }

  private access: MidiAccessLike | null = null;
  async connectMidi() {
    try {
      const access = await requestMidi();
      this.access = access;
      // The kit tells only of the port that was chosen. One that turns up later, as a KP3+ does when it is switched on, must be seen too.
      access.addEventListener("statechange", () => {
        if (this.access !== access) return;
        const p = this.ports;
        if (p && !p.chosen.input && !p.chosen.output) this.usePorts(access); // perhaps it is the one remembered from before
        this.tell();
      });
      this.usePorts(access);
      this.said = "";
    } catch {
      this.said = "The browser didn't allow MIDI. Allow it beside the page's address, then try again.";
    }
    this.tell();
  }
  private usePorts(access: MidiAccessLike) {
    this.ports?.close();
    this.ports = new MidiPorts(access);
    this.ports.watch((link) => {
      // What the unit answered stays when its port goes: it goes whenever the unit is switched off, as the next step asks. Another port is another unit.
      if (link === "open" && this.check.is !== "asking" && this.answeredOn !== this.portNames()) this.check = { is: "none" };
      this.tell();
    });
  }
  private answeredOn = "";
  private portNames = () => JSON.stringify([this.ports?.chosen.input?.name, this.ports?.chosen.output?.name]);
  private midi(): Port | null {
    const p = this.demo ? this.demo.port() : this.ports?.link === "open" ? this.ports.port : null;
    return p;
  }
  async ask() {
    const p = this.midi();
    if (this.busy || !p) return;
    this.check = { is: "asking" };
    this.answeredOn = this.portNames();
    this.compared = { is: "none" };
    this.tell();
    const port = this.logged(p), unit = new Unit(port, this.demo ? 60 : 1_000);
    try {
      this.check = await unit.who();
      if (this.check.is !== "silent") this.hurt = false; // it runs
    } catch (e) {
      this.check = { is: "silent" };
      this.said = (e as Error).message;
    } finally {
      unit.close();
      port.close(); // the log's ear, not the port itself
    }
    this.tell();
  }
  async compare() {
    const p = this.midi();
    if (this.busy || !p || this.file.is !== "ready") return;
    const image = this.file.ours, port = this.logged(p), unit = new Unit(port, 1_000);
    this.reader = new AbortController();
    this.compared = { is: "running", done: 0 };
    this.tell();
    try {
      let last = 0;
      const why = await unit.compare(image, (done) => {
        if (done - last < 4096 && done < image.length) return;
        last = done;
        this.compared = { is: "running", done };
        this.tell();
      }, this.reader.signal);
      this.compared = why ? { is: "bad", why } : { is: "same" };
    } catch (e) {
      this.compared = this.reader.signal.aborted ? { is: "none" } : { is: "bad", why: (e as Error).message };
    } finally {
      unit.close();
      port.close(); // the log's ear, not the port itself
    }
    this.tell();
  }
  stopCompare() {
    this.reader?.abort(new Error("stopped"));
  }
  /** `tap` would close the port with itself; the port is kept for the next question. */
  private logged(p: Port): Port {
    return tap({ ...p, name: p.name, send: (m, at) => p.send(m, at), listen: (f) => p.listen(f), close: () => undefined }, (d, m) => this.log.add(d, m));
  }
  get firmware(): string {
    const u = this.demo ? "demo unit, " : "";
    return u + (this.check.is === "ours" ? "1.04-M2" : this.check.is === "earlier" ? "1.04-M1" : this.check.is === "other" ? "an add-on this page doesn't know" : this.check.is === "original" ? "KORG's own" : this.usb.is === "ready" ? `${this.usb.version}, in update mode` : "not known");
  }
}
