/** What to do with a KP3+ whose firmware is older than KORG's 1.04: the page's own way from 1.02, or KORG's updater. Either way the unit also
 *  erases and rewrites its first 8 KB, the update mode included (the loader's code, 0xCBC: it does so whenever they differ, and the version is in them). */
import { useState } from "preact/hooks";
import { Out, Untested } from "./bits.js";
import { KORG_MAC, KORG_PAGE } from "./links.js";
import type { Model } from "../model.js";
import { Undo } from "./Undo.js";

export function Older({ app }: { app: Model }) {
  const found = app.usb.is === "bad", mac = /Mac/.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent), [on, setOn] = useState<"windows" | "mac">(mac ? "mac" : "windows");
  return (
    <div id="older">
      <h3>First bring it to KORG's 1.04</h3>
      <p>Nothing was sent to it just now. {app.way === "recover" && <>If an update from 1.02 broke off, the unit still says 1.02: go on with this. </>}<b>If it has 1.02, this page can do it</b>, with KORG's own file. <Untested part="raise" /></p>
      <button class="btn main" id="raise" disabled={app.busy} onClick={() => app.begin("raise")}>Bring it from 1.02 to 1.04</button>
      <details id="korgs"><summary>With KORG's own updater instead (any older version) <Untested part="older" /></summary>
      <p class="warn"><b>This update must not be interrupted.</b> Near its end the unit also rewrites the part that holds its update mode. If the power fails just then, it may not show IPL again, and would need service. Use a wall socket nobody will knock, keep the computer on its charger and awake, and touch nothing until KORG's updater says it has finished.</p>
      <div class="row" role="group" aria-label="Your computer">{([["windows", "Windows"], ["mac", "Mac"]] as const).map(([v, t]) => <button key={v} class={`btn small ${on === v ? "lit" : ""}`} id={`older-${v}`} aria-pressed={on === v} onClick={() => setOn(v)}>{t}</button>)}</div>
      {on === "windows" && <p><b>Windows 11 may block KORG's driver</b>, which is from 2012. KORG's updater then keeps asking you to plug the unit in, and Device Manager shows Code 39. Leave Windows' protection on, and use this page instead.</p>}
      {on === "windows" ? (
        <ol>
          <li><b>{found ? "Take the WinUSB driver off again" : "Only if you have used Zadig on this KP3+: take its driver off again"}</b>, or KORG's updater can't use the unit.<Undo /></li>
          <li>Pull out the KP3+'s power adapter and its USB lead. Close this page's other tabs.</li>
          <li>Get KORG's updater from <Out href={KORG_PAGE}>KORG's download page</Out>: KP3PlusUpdater_0104.zip. You need the same file later on this page. Unpack the whole zip into a folder (right-click, Extract All).</li>
          <li>Plug the power adapter and the USB lead in again, with the unit off. Start <b>KP3PlusUpdater64.exe</b> from that folder (KP3PlusUpdater.exe on a 32-bit Windows).</li>
          <li>Hold <b>SAMPLING</b> and <b>SAMPLE BANK C</b> and <b>D</b>, and press Power on the back, so that the display shows IPL. Go on in KORG's updater, and let it install KORG's driver if it asks.</li>
          <li>Press <b>Update</b>, and wait until it says it has finished. That takes several minutes.</li>
          <li>Unplug the USB lead when it tells you to, and let it take its driver off.</li>
        </ol>
      ) : (
        <ol>
          <li>Pull out the KP3+'s power adapter and its USB lead. Close this page's other tabs, and any music program.</li>
          <li>Get KORG's updater for the Mac from <Out href={KORG_MAC}>KORG's download page</Out>: KP3PlusUpdater_0104.dmg. Open it, and start <b>KP3+ Updater</b>. It is from 2016: a Mac with an Apple chip may first ask to install Rosetta.</li>
          <li>Plug the power adapter and the USB lead in again. Hold <b>SAMPLING</b> and <b>SAMPLE BANK C</b> and <b>D</b>, and press Power on the back, so that the display shows IPL.</li>
          <li>Press <b>Update</b>, and wait until it says it has finished. That takes several minutes.</li>
        </ol>
      )}
      <p>If KORG's updater doesn't find the unit, stop there: nothing has been changed, and you can try again.</p>
      <p><b>Afterwards</b> switch the unit off and on, and check that it works and shows 1.04 as its version. Then go on here.{on === "windows" && " This page will need the WinUSB driver, so Zadig comes (again) in the step Update mode."}</p>
      </details>
    </div>
  );
}
