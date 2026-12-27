/** The frame of the page: the kit's, with the KP3+'s words and views in it. */
import type { ComponentType } from "preact";
import { useEffect } from "preact/hooks";
import { useLive } from "jtx-panel-kit/app/live";
import { Notice, Shell } from "jtx-panel-kit/app/Shell";
import { LogView } from "jtx-panel-kit/view/LogView";
import type { Model, Tab } from "./model.js";
import { reportOf, SOURCES, Wordmark } from "./views/bits.js";
import { EffectsView } from "./views/Effects.js";
import { FirmwareView } from "./views/Firmware.js";
import { HelpView } from "./views/Help.js";
import { StartView } from "./views/Start.js";

const LogTab = ({ app }: { app: Model }) => (
  <LogView log={app.log} about={() => `kpand0ra ${__VERSION__}, firmware: ${app.firmware}`} report={() => reportOf(app)} what="the unit" />
);
const TABS: readonly { id: Tab; name: string }[] = [{ id: "Start", name: "Start" }, { id: "Effects", name: "Effects" }, { id: "Firmware", name: "Firmware" }, { id: "Log", name: "Log" }, { id: "Help", name: "Help" }];
const VIEWS: Record<Tab, ComponentType<{ app: Model }>> = { Start: StartView, Effects: EffectsView, Firmware: FirmwareView, Log: LogTab, Help: HelpView };

export function Page({ app }: { app: Model }) {
  useLive((again) => app.subscribe(again), [app]);
  useEffect(() => scrollTo(0, 0), [app.tab]);
  const View = VIEWS[app.tab], c = app.check, d = app.demo;
  const real = app.usb.is === "ready" ? `KP3+ in update mode, firmware ${app.usb.version}` : c.is === "ours" ? "KP3+ with kpand0ra M3" : c.is === "earlier" ? `KP3+ with kpand0ra ${c.name}` : c.is === "other" ? "KP3+ with an add-on this page doesn't know" : c.is === "original" ? "KP3+ with KORG's firmware" : "Not connected";
  const known = app.usb.is === "ready" || ["ours", "earlier", "other", "original"].includes(c.is);
  return (
    <Shell name={<Wordmark />} lamp={known ? "on" : "off"}
      status={d ? `Demo unit · ${known ? real.replace("KP3+ ", "") : d.power === "off" ? "off" : d.power === "update" ? "in update mode" : "on"}` : real}
      actions={d && <button id="leave-demo" disabled={app.busy} onClick={() => app.leaveDemo()}>Leave the demo</button>}
      tabs={TABS} tab={app.tab} go={(t) => app.go(t as Tab)}
      notices={<>
        {app.said && <Notice alert>{app.said}</Notice>}
        {(app.send.is === "running" || app.held) && app.tab !== "Firmware" && <Notice id="sending">{app.held ? "Leave the unit's power on, and go back to the tab Firmware." : "The firmware is being sent. Leave this tab open."}</Notice>}
        {app.elsewhere && <Notice alert id="other-tab"><b>Another tab of this page is sending a firmware to a KP3+.</b> Leave the unit's power on, and go on in that tab.</Notice>}
        {!d && app.job.broke && !(app.tab === "Firmware" && (app.way === "recover" || app.send.is === "failed")) && <Notice alert id="hurt">Sending a firmware broke off on this computer, and none has gone in whole since: that KP3+ won't start normally. <button class="small" id="mend" onClick={() => app.begin("recover")}>Bring it back</button> <button class="small" id="mended" onClick={() => void app.starts()}>It starts normally</button></Notice>}
      </>}
      about={() => reportOf(app)} sources={SOURCES} small={<>kpand0ra {__VERSION__}. Not made or endorsed by KORG.</>}>
      <View app={app} />
    </Shell>
  );
}
