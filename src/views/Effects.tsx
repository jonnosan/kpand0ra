/** New effects: choose, hear, place them, then into 00.syx for the SD card or straight to the unit. */
import { useEffect, useRef, useState } from "preact/hooks";
import { PortPicker } from "../../kit/src/view/PortPicker.js";
import { clips } from "../clips.js";
import { CARD_FILE, NAMES, programOf, PROGRAMS, type Effect, type Spot } from "../effects.js";
import { LATEST, type Model } from "../model.js";
import { Out, SOURCES, Untested } from "./bits.js";

const named = (n: number) => `${n} ${NAMES[n] ?? ""}`;
const spotText = (s: Spot) => ("button" in s ? `b${s.button}` : `p${s.program}`);
const spotOf = (v: string): Spot => (v[0] === "b" ? { button: Number(v.slice(1)) } : { program: Number(v.slice(1)) });

function One({ app, e, playing, play }: { app: Model; e: Effect; playing: boolean; play: () => void }) {
  const spot = app.spots.get(e.id), depth = spot && "button" in spot ? app.read?.[spot.button]?.depth : undefined;
  return (
    <li class="fx" data-id={e.id}>
      <label class="tick"><input type="checkbox" checked={!!spot} disabled={app.busy} onChange={(ev) => app.want(e.id, ev.currentTarget.checked)} /><b>{e.name}</b></label>
      <p>{e.what}</p>
      {e.x && <p class="mute"><b>X</b> {e.x} · <b>Y</b> {e.y}</p>}
      <div class="row">
        {!e.own && <button class="btn small play" aria-pressed={playing} aria-label={playing ? `Stop ${e.name}` : `Hear ${e.name}`} onClick={play}>{playing ? "■ Stop" : "▶ Hear it"}</button>}
        {spot && <label class="mute">on <select value={spotText(spot)} disabled={app.busy} aria-label={`Where ${e.name} goes`} onChange={(ev) => app.put(e.id, spotOf(ev.currentTarget.value))}>
          <optgroup label="PROGRAM MEMORY buttons">{app.buttons.map((b, i) => <option key={i} value={`b${i}`}>button {i + 1} ({named(b.program)})</option>)}</optgroup>
          <optgroup label="In place of a program">{Array.from({ length: PROGRAMS }, (_, n) => <option key={n} value={`p${n}`}>{named(n)}</option>)}</optgroup>
        </select></label>}
      </div>
      {depth !== undefined && depth < 90 && <p class="mute low">This button brings FX DEPTH down to {Math.round((depth / 127) * 100)}%. Push the slider up to hear the effect in full.</p>}
    </li>
  );
}

function Connect({ app }: { app: Model }) {
  const c = app.check, open = !!app.demo || app.ports?.link === "open";
  return (
    <div class="card" id="fx-unit"><h2>Your KP3+</h2>
      {app.demo ? <p class="mute">The demo unit stands in for it.</p> : !app.canMidi ? <p><b>This browser has no MIDI</b>, so it can't send effects to the unit. Chrome and Edge can. The file for the SD card can be made here.</p>
        : app.ports ? <fieldset disabled={app.busy}><PortPicker ports={app.ports} /></fieldset> : <p>Connect it by its USB lead, or MIDI leads both ways. The page then sees what your buttons hold, and can send the effects straight away.</p>}
      {!app.demo && !app.ports && app.canMidi && <button class="btn" id="fx-midi" onClick={() => void app.connectMidi()}>Connect MIDI…</button>}
      {open && <button class="btn" id="fx-ask" disabled={app.busy} onClick={() => void app.look()}>{app.check.is === "asking" || app.reading ? "Asking…" : "Ask the unit"}</button>}
      <div role="status" id="fx-says">
        {c.is === "ours" && app.read && <p class="good">✓ The buttons are read from your unit: {app.read.map((b) => b.program).join(", ")}.</p>}
        {app.asked && !app.read && <p class="bad">It didn't say what its buttons hold. The list has the ones it left the factory with.</p>}
        {app.has && <p id="fx-has">{app.has.length ? `When last asked, it had new effects in place of ${[...app.has].sort((a, b) => a - b).map(named).join(", ")}.` : "When last asked, it had no new effects: every program is KORG's."}</p>}
        {(c.is === "earlier" || c.is === "original") && <p class="bad">{c.is === "original" ? "It has KORG's own firmware" : `It has our earlier add-on, ${c.name}`}: new effects need M3. <button class="btn small" id="fx-install" onClick={() => app.begin("install")}>Put it on</button></p>}
        {c.is === "other" && <p class="bad">It has an add-on this page doesn't know. Load the page again.</p>}
        {c.is === "silent" && <p class="bad">Nothing answers. Is it on, and is its MIDI filter SYS.E set to EnA? (SHIFT and PROGRAM MEMORY 4)</p>}
      </div>
    </div>
  );
}

export function EffectsView({ app }: { app: Model }) {
  const [now, setNow] = useState(""), audio = useRef<HTMLAudioElement>(null), placed = app.placed, g = app.given, d = app.demo;
  useEffect(() => () => audio.current?.pause(), []);
  const play = (id: string) => {
    const a = audio.current;
    if (!a) return;
    a.pause();
    if (now === id) return setNow("");
    a.src = clips(id);
    setNow(id);
    a.play().catch(() => setNow((n) => (n === id ? "" : n)));
  };
  const save = () => {
    const file = app.card(), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([new Uint8Array(file)], { type: "application/octet-stream" }));
    a.download = CARD_FILE;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const list = placed.map((p) => {
    const s = app.spots.get(p.effect.id);
    return `${p.effect.name} ${s && "button" in s ? `on button ${s.button + 1}` : `at ${programOf(s ?? { program: 0 }, app.buttons)}`}`;
  });
  const shut = app.busy || !placed.length || !!app.clash;
  return (
    <>
      <h2 class="lead">New effects <Untested part="give" /></h2>
      <p class="intro">Tick up to eight. They go on the eight PROGRAM MEMORY buttons, one press away after you switch on. Each takes the place of one of KORG's programs, which is back as soon as the unit starts without the card.</p>
      <audio ref={audio} onEnded={() => setNow("")} />
      <ul class="list">{app.effects.map((e) => <One key={e.id} app={app} e={e} playing={now === e.id} play={() => play(e.id)} />)}</ul>
      <p class="mute">What you hear is our own loop through a simulation of the effect, not a recording of a KP3+.</p>
      <Connect app={app} />
      <div class="card" id="fx-go"><h2>{placed.length ? `${placed.length} of 8 chosen` : "None chosen yet"}</h2>
        <p class="mute" id="fx-list">{list.join(", ")}</p>
        {app.clash && <p class="bad" id="fx-clash">{app.clash}</p>}
        {!app.read && <p class="mute" id="fx-guess">The buttons are taken to hold what they left the factory with. Changed yours? Ask the unit first, above.</p>}
        <div class="row"><button class="btn main" id="fx-save" disabled={shut} onClick={save}>Save {CARD_FILE} for the SD card</button>
          <button class="btn" id="fx-give" disabled={shut || !app.reachable} onClick={() => void app.give()}>{g.is === "running" ? "Sending…" : "Try them now"}</button>
          <button class="btn" id="fx-back" disabled={app.busy || !app.reachable} onClick={() => void app.takeBack()}>Back to KORG's effects</button>
          {d && <button class="btn" id="fx-card" disabled={shut} onClick={() => ((d.card = app.card()), void d.switchTo("normal").then(() => app.look()))}>Demo: put the card in and switch on</button>}</div>
        {g.is === "running" && <progress max={g.of} value={g.done} aria-label="Pieces confirmed" />}
        <div role="status" id="fx-state">
          {g.is === "done" && <p class="good">✓ The unit has them, until you switch it off. {g.button ? "Press a PROGRAM MEMORY button" : "Turn to one of their programs"} and touch the pad.</p>}
          {g.is === "gone" && <p class="good">✓ KORG's effects are back. {LATEST}</p>}
          {g.is === "failed" && <p class="bad">{g.why}</p>}
        </div>
        <p class="warn"><b>Turn your monitors down first.</b> An effect can be louder than you expect. Sending stops the sound for a moment, and loses HOLD, the pad motion and any change to the program you haven't stored. Don't ask or send while you sample or are in a WRITE or sampling page: the unit may leave it.</p>
      </div>
      <div class="two">
        <div class="card"><h2>With the SD card <Untested part="card" /></h2><ol><li>Copy <b>{CARD_FILE}</b> to the card itself, not into a folder. Keep that name.</li><li>Put the card in, and switch the KP3+ on.</li><li>Press a PROGRAM MEMORY button. The display still shows KORG's name for the program.</li></ol></div>
        <div class="card"><h2>Something wrong?</h2><p>Hold <b>MUTE</b> while you switch on: the card's effects are left alone. Without the card, everything is KORG's again.</p></div>
      </div>
      <details class="card" id="fx-own"><summary><h3>Add effects from a file, or make your own</h3></summary>
        <p>Choose a <code>.syx</code> file made with <Out href={SOURCES.effects}>the effects kit</Out>, on the same site as this page's source. An effect is a program: a bad one can freeze the unit until you pull its adapter, or be very loud. The page checks that the file is whole and holds effects only, not what they do.</p>
        <label class="btn">Choose a file…<input class="hide" id="fx-pick" type="file" accept=".syx" disabled={app.busy} onChange={(e) => { const i = e.currentTarget, f = i.files?.[0]; i.value = ""; if (f) void f.arrayBuffer().then((b) => app.addFile(new Uint8Array(b), f.name)); }} /></label>
      </details>
    </>
  );
}
