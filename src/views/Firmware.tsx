/** Putting a firmware on, step by step. The order and the locks are in model.ts, the sending in flasher.ts. */
import { useState } from "preact/hooks";
import { PortPicker } from "../../kit/src/view/PortPicker.js";
import { FIRST_WRITTEN } from "../loader.js";
import { RESTART } from "../flasher.js";
import type { Trouble } from "../demo.js";
import type { Model, Step, Way } from "../model.js";
import { Out, Troubles, Untested } from "./bits.js";
import { KORG_PAGE, ZADIG } from "./links.js";
import { Older } from "./Older.js";
import { Undo } from "./Undo.js";
import { BackView, FrontView, TopView } from "./Unit.js";

const NAMES: Record<Step, string> = { choose: "Choose", save: "Save what is yours", version: "Its version", trial: "Test block", file: "KORG's file", mode: "Update mode", send: "Send", check: "Check" };
const WAYS: readonly [Way, string, string][] = [
  ["practice", "Practice run: put KORG's own 1.04 on again", "Proves the lead, the driver and the way back before anything of ours is sent. Do this first."],
  ["install", "Put kpand0ra on", "KORG's 1.04 with our add-on, M3. Over an earlier add-on too: no need to go back first. Your unit still shows 1.04 afterwards."],
  ["back", "Go back to KORG's 1.04", "The same steps, with KORG's file untouched."],
  ["raise", "Bring a KP3+ with 1.02 to KORG's 1.04", "For an older unit, before anything else. The one way here that also changes the update mode: read the warning."],
  ["recover", "My KP3+ doesn't start any more", "Puts KORG's 1.04 on, if the unit can still show IPL."],
];
const Lamp = ({ text }: { text: string }) => <div class="disp" role="img" aria-label={text ? `The display shows ${text}` : "The display is dark"}>{text || "\u00a0"}</div>;

function DemoBox({ app }: { app: Model }) {
  const d = app.demo;
  if (!d) return null;
  const power = (p: "off" | "normal" | "update", id: string, text: string) => <button class={`btn small ${d.power === p ? "lit" : ""}`} id={id} aria-pressed={d.power === p} disabled={app.busy} onClick={() => void d.press(p)}>{text}</button>;
  const next: readonly [Trouble, string][] = [["none", "goes well"], ["unfound", "isn't found by the computer"], ["breaks", "breaks off at block 120"], ["refuses", "refuses block 31"], ["older", "says it has firmware 1.02"], ["last", "breaks off at the last block"]];
  return (
    <div class="card demo" id="demo-box">
      <h2>The demo unit <span class="mute">stands in for your KP3+. Its files are made up.</span></h2>
      <div class="row"><Lamp text={d.display} />{power("off", "p-off", "Off")}{power("normal", "p-on", "On")}{power("update", "p-ipl", "On, holding SAMPLING + C + D")}<button class="btn small" id="p-pull" disabled={app.busy} onClick={() => void d.switchTo("off")}>Pull out the adapter</button></div>
      {d.ignored && <p class="bad" id="p-deaf" role="status">Nothing happens. In update mode the Power button stops working once the page has spoken to the unit: pull out the adapter.</p>}
      <label class="row">What happens next: it <select id="trouble" value={d.trouble} disabled={app.busy} onChange={(e) => ((d.trouble = e.currentTarget.value as Trouble), app.tell())}>{next.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    </div>
  );
}

function Choose({ app }: { app: Model }) {
  return (
    <>
      <h2>What do you want to do? <Untested part="send" /></h2>
      {WAYS.map(([w, title, text]) => <label class="opt" key={w}><input type="radio" name="way" id={`way-${w}`} checked={app.way === w} onChange={() => app.choose(w)} /> <b>{title}</b> {w === "recover" && <Untested part="recover" />}<span>{text}</span></label>)}
      <table><tbody>
        <tr><td>For</td><td>The KP3+ with firmware <b>1.04</b>. Not the KP3 or other KAOSS PADs. One with 1.02 is brought to 1.04 first: the fourth choice.</td></tr>
        <tr><td>You need</td><td>its power adapter, a USB lead, and this computer with Chrome or Edge. About 15 minutes the first time; more if it has an older version.</td></tr>
        <tr><td>Risk</td><td>{app.way === "raise" ? <><b>At the very end the unit also rewrites the part that holds its update mode. If its power fails in that moment, it may not show IPL again, and would need service.</b> KORG's own updater makes the same change. At your own risk. <Untested part="raise" /></> : <>If sending breaks off, the unit won't start until a firmware is sent whole. This page never changes the part that holds the update mode, so you should always be able to try again. At your own risk.</>}</td></tr>
      </tbody></table>
    </>
  );
}
const Save = ({ app }: { app: Model }) => (
  <>
    <h2>Save what is yours</h2>
    <p><b>Samples in the unit are lost whenever it is switched off</b>, and you will have to switch it off. We haven't yet checked on a unit that your PROGRAM MEMORY settings come through an update either.</p>
    <p>To save everything, with an SD card in the unit:</p>
    <figure><FrontView mark={{ card: "" }} label="The front edge of the KP3+, with the SD card slot in the middle marked" /><figcaption>The front edge: the SD card slot</figcaption></figure>
    <ol><li>Hold SHIFT and press PROGRAM MEMORY 3 (SAVE).</li><li>Turn the PROGRAM/BPM knob to <b>ALL</b>, and press it.</li><li>Choose a file number with the knob, and press it. A number between <b>dashes</b> is free; one in <b>brackets</b> replaces the file that is there.</li><li>Choose <b>YES</b>, and press it. Wait for <b>End</b> on the display.</li><li>Take the card out.</li></ol>
    <p class="mute">To load it again later: SHIFT and PROGRAM MEMORY 2 (LOAD).</p>
    <label class="opt"><input type="checkbox" id="saved" checked={app.saved} onChange={(e) => app.tick(e.currentTarget.checked)} /> I've saved it, or there is nothing I want to keep</label>
  </>
);
const Version = ({ app }: { app: Model }) => (
  <>
    <h2>Its version</h2>
    <p>Look now, before you install anything on the computer. Switch the KP3+ off. Hold <b>TAP/RANGE</b> and <b>SAMPLING</b>, and press Power on the back. The display shows the version.</p>
    <figure class="face"><TopView mark={{ tap: "", sampling: "" }} label="The top of the KP3+, with TAP/RANGE and SAMPLING, both on the right edge, marked" /><figcaption>Hold the two marked buttons</figcaption></figure>
    <label class="opt"><input type="radio" name="shows" id="shows-known" checked={app.shows === "known"} onChange={() => app.reads("known")} /> <b>It shows 1.04</b></label>
    <label class="opt"><input type="radio" name="shows" id="shows-older" checked={app.shows === "older"} onChange={() => app.reads("older")} /> <b>It shows something older</b><span>such as 1.02</span></label>
    {app.shows === "older" && <Older app={app} />}
  </>
);
function File({ app }: { app: Model }) {
  const f = app.file;
  const take = async (input: HTMLInputElement) => {
    const x = input.files?.[0];
    input.value = "";
    if (x) await app.pick(x.size > 20_000_000 ? new Uint8Array(1) : new Uint8Array(await x.arrayBuffer()));
  };
  return (
    <>
      <h2>KORG's file <Untested part="build" /></h2>
      <p>We don't pass on KORG's firmware. Get the updater from KORG, then choose the zip here as it is. It must be the zip for <b>Windows</b>, on a Mac too.</p>
      <div class="row">
        <Out href={KORG_PAGE}>KORG's download page</Out>
        {app.demo
          ? <><button class="btn main" id="demo-file" disabled={app.busy} onClick={() => void app.pick(null)}>Choose the demo's file</button><button class="btn" id="demo-bad" disabled={app.busy} onClick={() => void app.pick(new Uint8Array(262_400).fill(1))}>Choose a damaged one</button></>
          : <label class={`btn ${f.is === "ready" ? "" : "main"}`}>Choose KP3PlusUpdater_0104.zip…<input type="file" id="pick" class="hide" accept=".zip,.vsb,.VSB" onChange={(e) => void take(e.currentTarget)} /></label>}
      </div>
      <div role="status" id="file-state">
        {f.is === "checking" && <p>Checking…</p>}
        {f.is === "bad" && <p class="bad">{f.why}</p>}
        {f.is === "ready" && <><p class="good">✓ KORG's 1.04{app.demo ? " (made up, for the demo)" : ""}, unchanged</p>
          {app.puts === "ours" ? <p class="good">✓ Our add-on is in it: about 800 bytes. The first 8 KB, which holds the update mode, is the same as KORG's.</p> : <p>It will be sent exactly as it is.</p>}</>}
      </div>
      <p class="mute">The page opens the file on your computer. Nothing is uploaded.{!app.demo && " This browser keeps it for your next visit."} {!app.demo && f.is === "ready" && <button class="btn small" id="forget" disabled={app.busy} onClick={() => app.forgetFile()}>Forget it</button>}</p>
    </>
  );
}
function Mode({ app }: { app: Model }) {
  const u = app.usb, windows = /Windows/.test(navigator.userAgent), [all, setAll] = useState(windows);
  return (
    <>
      <h2>Update mode <Untested part="send" /></h2>
      <h3>1. The unit</h3>
      <ol><li>Switch the KP3+ off. If its Power button does nothing, pull the power adapter out and wait a few seconds. On its back, plug in the power adapter (<b>1</b>), and the USB lead (<b>2</b>) straight into the computer, without a hub.</li><li>On top, hold <b>SAMPLING</b> and <b>SAMPLE BANK C</b> and <b>D</b>. Still holding them, press Power (<b>3</b>) on the back. The display shows <b>IPL</b>.</li></ol>
      <figure><BackView mark={{ dc: "1", usb: "2", power: "3" }} label="The back of the KP3+. From the left: Power, DC 9V, MIDI OUT and IN, USB, CONNECTION, LINE OUT, LINE IN" /><figcaption>The back</figcaption></figure>
      <figure class="face"><TopView display="IPL" mark={{ sampling: "", C: "", D: "" }} label="The top of the KP3+, with SAMPLING (right edge) and SAMPLE BANK C and D (bottom row) marked, and IPL on the display" /><figcaption>The top: hold the three marked buttons</figcaption></figure>
      <details open={all} onToggle={(e) => setAll(e.currentTarget.open)}>
        <summary><h3>2. Windows, the first time only</h3></summary>
        <p>Windows needs a driver for this mode, and will ask for an administrator's OK. Leave the unit on, showing IPL.</p>
        <p><b>Not sure whether it has it?</b> Try Find my KP3+ below first. If the page finds the unit, skip this part.</p>
        <p>Zadig sets up one kind of device at a time: having used it for something else doesn't cover the KP3+. Unplug such devices first, so that you can't pick the wrong one. Close KORG's updater, and keep to one USB socket: in another, Windows may want the driver again.</p>
        <ol><li>Get <Out href={ZADIG}>Zadig</Out> (free) and open it. Look for <b>KP3+ Version up mode</b> in its list. Only if it isn't there: Options &gt; <b>List All Devices</b>; it may then be called KORG USB Version Up Device, which also means that KORG's driver is on it: replace that one.</li><li>Choose it, and check that its USB ID is <b>0944 1001</b>. <b>If you don't see exactly that number, stop</b>: another device would lose its driver.</li><li>Choose <b>WinUSB</b> as the new driver, then Install Driver (or Replace Driver).</li></ol>
        <p class="mute">KORG's own updater can't use the unit on this computer until you take that driver off again. Your KP3+ in normal use isn't touched by it.</p>
        <details id="undo"><summary>How to take that driver off again</summary><Undo /></details>
      </details>
      {!windows && <p class="mute">On a Mac no driver should be needed.</p>}
      <h3>3. Find it</h3>
      <div class="row"><button class="btn main" id="find" disabled={app.busy || (!app.demo && !app.canUsb)} onClick={() => void app.find()}>{u.is === "looking" ? "Looking…" : "Find my KP3+…"}</button>
        <span class="mute">Your browser lists it as KP3+ Version up mode.</span>
        <span role="status" id="found" class={u.is === "ready" ? "good" : u.is === "bad" ? "bad" : ""}>{u.is === "ready" ? `✓ A KP3+ in update mode, firmware ${u.version}` : u.is === "bad" ? u.why : ""}</span></div>
      {u.is === "bad" && u.older && <Older app={app} />}
      {!app.demo && !app.canUsb && <p class="bad">This browser can't do it. Use Chrome or Edge on a computer.</p>}
    </>
  );
}
function Trial({ app }: { app: Model }) {
  const t = app.tested;
  return (
    <>
      <h2>Test block</h2>
      <p class="warn">First a test that changes nothing. The page sends one block with a wrong checksum, and the unit has to refuse it. Only then does it send the real thing.</p>
      {t.is !== "passed" && <Mode app={app} />}
      <h3>{t.is === "passed" ? "The test block" : "4. Send the test block"} <Untested part="raise" /></h3>
      {t.is !== "passed" && <button class="btn main" id="try" disabled={app.busy || app.usb.is !== "ready"} onClick={() => void app.tryIt()}>{t.is === "running" ? "Sending…" : "Send the test block"}</button>}
      <div role="status" id="trial-state">
        {t.is === "passed" && <><p class="good">✓ The unit refused the damaged block, as it should. Its display should show <b>Err</b> and <b>6</b>.</p><p>{RESTART} Then press Next.</p></>}
        {t.is === "no" && <p class="bad">{t.why}</p>}
      </div>
    </>
  );
}
function Send({ app }: { app: Model }) {
  const s = app.send, done = s.is === "running" || s.is === "failed" ? s.confirmed : s.is === "done" ? 256 : 0;
  const what = app.puts === "ours" ? "KORG's 1.04 with kpand0ra" : "KORG's own 1.04";
  return (
    <>
      <h2>Send it <Untested part={app.way === "install" ? "send" : app.way === "raise" ? "raise" : app.way === "recover" ? "recover" : "back"} /></h2>
      {s.is === "none" && <p>Ready to send <b id="what">{what}</b> to the unit, which says it has {app.usb.is === "ready" ? app.usb.version : "1.04"}.</p>}
      {app.way === "raise" && s.is !== "failed" && s.is !== "done" && <p class="warn"><b>The unit's power must not fail, above all at the end.</b> Use a wall socket nobody will knock, and keep the computer on its charger. When the count is nearly at the end, the unit rewrites its update mode. Its display may then show 4000, stand still or go partly dark. <b>That is the moment not to touch it:</b> wait for End.</p>}
      {s.is !== "failed" && <p class="warn">Don't unplug anything, close this tab or let the computer sleep until the display shows <b>End</b>. Keep this tab in front: it is slower behind others.</p>}
      <div class="row">
        {(s.is === "none" || s.is === "running") && <button class="btn main" id="send" disabled={app.busy || app.usb.is !== "ready"} onClick={() => void app.sendIt()}>{s.is === "running" ? "Sending…" : `Send ${what}`}</button>}
        {s.is === "running" && !app.stopping && <button class="btn" id="stop" onClick={() => app.stop(null)}>Stop…</button>}
      </div>
      {s.is === "running" && app.stopping && <div class="warn" id="sure"><p>{s.confirmed < FIRST_WRITTEN && app.unhurt ? "This attempt has changed nothing yet." : "If you stop now, the unit won't start until a firmware is sent whole."}</p>
        <div class="row"><button class="btn main" id="keep" onClick={() => app.stop(false)}>Keep going</button><button class="btn" id="stop-sure" onClick={() => app.stop(true)}>Stop it</button></div></div>}
      <progress max={256} value={done} aria-label="Blocks confirmed" />
      <div role="status" id="send-state">
        {s.is === "none" && <p class="mute">256 blocks. The unit confirms each one before the next is sent. It took about a minute on our unit. The display counts up from 0200 to 3FC0, then shows End.</p>}
        {s.is === "running" && <p>Block {s.confirmed} of 256 confirmed</p>}
        {s.is === "done" && <p class="good">✓ All 256 blocks confirmed. The display should show <b>End</b>.</p>}
        {app.held && s.is === "failed" && <div class="warn" id="keep-on"><p class="bad">{s.why}</p>
          <p><b>Leave the unit's power on. Don't pull its adapter.</b> It may be rewriting its update mode, and its display may stand still or go partly dark meanwhile. Wait <b>five minutes</b>, then say what it shows:</p>
          <div class="row"><button class="btn main" id="held-end" onClick={() => app.release(true)}>It shows End</button><button class="btn" id="held-else" onClick={() => app.release(false)}>Five minutes have passed, and it shows something else</button></div></div>}
        {s.is === "failed" && s.ended && <div id="ended"><p class="bad">{s.why}</p><p>First copy the log (tab Log). If the display shows <b>3F80</b>, the last block never arrived, and its update mode should be untouched. With <b>Err</b> or anything else we can't tell.</p>
          <p>Now pull the power adapter out, wait a few seconds, plug it in and enter update mode again. If it shows IPL, start again below. If it doesn't, the unit needs service.</p><button class="btn main" id="raise-again" onClick={() => app.begin("raise")}>Start again</button></div>}
        {s.is === "failed" && !s.keepOn && !s.ended && <><p class="bad">{s.why} {s.confirmed > 0 && `${s.confirmed} of 256 blocks were confirmed.`}</p>
          <p>{app.unhurt ? "This attempt changed nothing in the unit. " : "The unit won't start normally now, but its update mode is untouched. "}Nothing is being sent any more, so it is safe to pull the adapter. {!s.why.includes(RESTART) && `${RESTART} `}Then send from the start.</p>
          <button class="btn main" id="again" onClick={() => app.at("mode")}>Back to update mode</button></>}
      </div>
    </>
  );
}
function Check({ app }: { app: Model }) {
  const c = app.check, m = app.compared, open = !!app.demo || app.ports?.link === "open", want = app.puts;
  return (
    <>
      <h2>Check it <Untested part="check" /></h2>
      <ol><li>Switch the KP3+ off and on, with no buttons held. It should start as usual: that is the first check.</li>
        <li>With kpand0ra on, it <b>still shows 1.04</b>, so the display can't tell you: this page asks the unit.</li>
        <li>Leave its MIDI filter for System Exclusive on ENA. Ask over its USB lead, or over MIDI leads in both directions.</li></ol>
      {!app.demo && (app.ports ? <><PortPicker ports={app.ports} /><p class="mute">Your KP3+ isn't in the lists? Give it a few seconds after it has started, then <button class="btn small" id="again-midi" disabled={app.busy} onClick={() => void app.connectMidi()}>Look again</button></p></> : app.canMidi ? <button class="btn main" id="midi" onClick={() => void app.connectMidi()}>Connect MIDI…</button> : <p class="bad">This browser has no MIDI. Use Chrome or Edge.</p>)}
      <div class="row"><button class={`btn ${open ? "main" : ""}`} id="ask" disabled={!open || app.busy} onClick={() => void app.ask()}>{c.is === "asking" ? "Asking…" : "Ask the unit"}</button></div>
      <div role="status" id="answer">
        {c.is === "ours" && <p class={want === "ours" ? "good" : "bad"}>{want === "ours" ? "✓ kpand0ra M3 answers." : "kpand0ra M3 answers, so KORG's own firmware isn't on it."}</p>}
        {c.is === "ours" && want === "ours" && <p>Now for the new sounds: <button class="btn main" id="to-effects" onClick={() => (app.go("Effects"), void app.look())}>New effects</button></p>}
        {c.is === "earlier" && <p class="bad">{want === "ours" ? `kpand0ra ${c.name} answers: an earlier add-on. M3 isn't on it${app.send.is === "done" ? ", so the update didn't go in" : ""}.` : `kpand0ra ${c.name} answers, so KORG's own firmware isn't on it.`}</p>}
        {c.is === "other" && <p class="bad">An add-on answers that this page doesn't know, so neither M3 nor KORG's own firmware is on it. Is this page out of date? Load it again.</p>}
        {c.is === "original" && <p class={want === "stock" ? "good" : "bad"}>{want === "stock" ? "✓ It answers, without kpand0ra: KORG's own firmware." : "It answers, but kpand0ra isn't on it."}</p>}
        {c.is === "silent" && <p class="bad">Nothing answers. See “It works, but doesn't answer” below.</p>}
      </div>
      {c.is === "ours" && (app.file.is === "ready"
        ? <><p>Compare all 256 KB on the unit with the file. <Untested part="compare" /> It only reads. Up to a few minutes: leave the panel alone meanwhile.</p>
            <div class="row"><button class="btn main" id="compare" disabled={!open || app.busy} onClick={() => void app.compare()}>Compare</button>{m.is === "running" && <button class="btn" onClick={() => app.stopCompare()}>Stop</button>}</div>
            <div role="status" id="compared">{m.is === "running" && <progress max={262144} value={m.done} />}{m.is === "same" && <p class="good">✓ All 256 KB are the same as the file.</p>}{m.is === "bad" && <p class="bad">{m.why}</p>}</div></>
        : <p class="mute">To compare the whole firmware, choose KORG's file first (step “KORG's file”).</p>)}
      {app.way === "raise" && <><h3>Then look at its version</h3><p>Switch it off. Hold <b>TAP/RANGE</b> and <b>SAMPLING</b>, and press Power on the back. It should show 1.04.</p><figure class="face"><TopView mark={{ tap: "", sampling: "" }} label="The top of the KP3+, with TAP/RANGE and SAMPLING, both on the right edge, marked" /><figcaption>Hold the two marked buttons</figcaption></figure><p>If it does: <button class="btn main" id="now-practice" onClick={() => app.begin("practice")}>Go on to the practice run</button></p></>}
      {app.way === "practice" && c.is === "original" && <p>The way back works. When you like: <button class="btn main" id="now-install" onClick={() => app.begin("install")}>Put kpand0ra on</button></p>}
    </>
  );
}
const STEPS = { choose: Choose, save: Save, version: Version, file: File, trial: Trial, mode: Mode, send: Send, check: Check };

export function FirmwareView({ app }: { app: Model }) {
  const Now = STEPS[app.step], here = app.steps.indexOf(app.step), last = here === app.steps.length - 1;
  const jumped = (s: Step) => (s === "save" || s === "version" || s === "file") && !!app.lacks(s);
  return (
    <>
      <div class="steps">
        <ol>{app.steps.map((s, i) => <li key={s} class={i === here ? "on" : i < here && !jumped(s) ? "done" : ""} {...(i === here ? { "aria-current": "step" as const } : {})}><button disabled={i >= here || app.busy} onClick={() => app.at(s)}><b>{i < here && !jumped(s) ? "✓" : i + 1}</b>{NAMES[s]}</button></li>)}</ol>
        <div class="card" id="step">
          <DemoBox app={app} />
          <Now app={app} />
          <div class="row end">
            <button class="btn" id="back" disabled={here === 0 || app.busy} onClick={() => app.at(app.steps[here - 1] ?? "choose")}>Back</button>
            {!last && <button class="btn main" id="next" disabled={app.busy || !!app.missing} aria-describedby="missing" onClick={() => app.next()}>Next</button>}
            <span class="mute" id="missing">{!last && app.missing ? `First: ${app.missing}` : ""}</span>
            {app.step === "choose" && <button class="btn small" id="just-ask" disabled={app.busy} onClick={() => app.onlyAsk()}>Only ask which firmware is on it</button>}
          </div>
        </div>
      </div>
      {!app.held && <div class="card"><h2>If something goes wrong</h2><Troubles /></div>}
    </>
  );
}
