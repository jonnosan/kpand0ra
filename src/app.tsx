/** The frame of the page: the name, the unit, the tabs, and one view at a time. */
import type { ComponentType } from "preact";
import { useEffect, useReducer } from "preact/hooks";
import { LogView } from "../kit/src/view/LogView.js";
import { Footer } from "../kit/src/view/Links.js";
import type { Model, Tab } from "./model.js";
import { reportOf, SOURCES, Wordmark } from "./views/bits.js";
import { EffectsView } from "./views/Effects.js";
import { FirmwareView } from "./views/Firmware.js";
import { HelpView } from "./views/Help.js";
import { StartView } from "./views/Start.js";

const LogTab = ({ app }: { app: Model }) => (
  <div class="card kit"><LogView log={app.log} about={() => `kpand0ra ${__VERSION__}, firmware: ${app.firmware}`} report={() => reportOf(app)} what="the unit" /></div>
);
const VIEWS: readonly [Tab, ComponentType<{ app: Model }>][] = [["Start", StartView], ["Effects", EffectsView], ["Firmware", FirmwareView], ["Log", LogTab], ["Help", HelpView]];

export function Page({ app }: { app: Model }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => app.subscribe(() => again(undefined)), [app]);
  const running = app.send.is === "running" || app.held;
  useEffect(() => {
    if (!running || app.demo) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", stay);
    return () => removeEventListener("beforeunload", stay);
  }, [running, app]);
  useEffect(() => scrollTo(0, 0), [app.tab, app.step]);
  const View = VIEWS.find(([t]) => t === app.tab)?.[1] ?? StartView;
  const step = (by: number) => {
    const next = VIEWS[(VIEWS.findIndex(([t]) => t === app.tab) + by + VIEWS.length) % VIEWS.length]?.[0] ?? "Start";
    app.go(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  const real = app.usb.is === "ready" ? `KP3+ in update mode, firmware ${app.usb.version}` : app.check.is === "ours" ? "KP3+ with kpand0ra M3" : app.check.is === "earlier" ? `KP3+ with kpand0ra ${app.check.name}` : app.check.is === "other" ? "KP3+ with an add-on this page doesn't know" : app.check.is === "original" ? "KP3+ with KORG's firmware" : "Not connected";
  const known = app.usb.is === "ready" || ["ours", "earlier", "other", "original"].includes(app.check.is);
  return (
    <>
      <header>
        <Wordmark />
        <span class="status" role="status"><span class={`dot ${known ? "on" : ""}`} />{app.demo ? `Demo unit · ${known ? real.replace("KP3+ ", "") : app.demo.power === "off" ? "off" : app.demo.power === "update" ? "in update mode" : "on"}` : real}</span>
        {app.demo && <button class="btn small" id="leave-demo" disabled={app.busy} onClick={() => app.leaveDemo()}>Leave the demo</button>}
      </header>
      <nav role="tablist" aria-label="Parts of the page" onKeyDown={(e) => (e.key === "ArrowRight" ? step(1) : e.key === "ArrowLeft" && step(-1))}>
        {VIEWS.map(([t]) => <button key={t} role="tab" id={`tab-${t}`} aria-selected={t === app.tab} aria-controls="view" tabIndex={t === app.tab ? 0 : -1} onClick={() => app.go(t)}>{t}</button>)}
      </nav>
      {app.said && <p class="notice" role="alert">{app.said}</p>}
      {running && app.tab !== "Firmware" && <p class="notice" role="status">The firmware is being sent. Leave this tab open.</p>}
      <main><div id="view" role="tabpanel" aria-labelledby={`tab-${app.tab}`}><View app={app} /></div></main>
      <Footer about={() => reportOf(app)} sources={SOURCES} />
    </>
  );
}
