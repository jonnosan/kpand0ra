import type { ComponentChildren } from "preact";
import type { Report } from "jtx-panel-kit/core/report";
import { Untested as Label } from "jtx-panel-kit/app/Untested";
import type { Model } from "../model.js";
import { TRIED, type Part } from "../tried.js";

/** The name, with a zero that has a clear line through it (drawn in style.css, since fonts differ). */
export const Wordmark = () => <span class="wm" role="img" aria-label="kpand0ra">kpand<i>0</i>ra</span>;
export const REPO = "jonnosan/kpand0ra";
export const SOURCES = { firmware: `https://github.com/${REPO}/tree/main/firmware`, page: `https://github.com/${REPO}`, effects: `https://github.com/${REPO}/tree/main/effects`, notes: "https://wiki.jamtronix.com/kp3plus/" };
export const reportOf = (app: Model): Report => ({ repo: REPO, page: `kpand0ra ${__VERSION__}`, firmware: app.firmware });
export const Untested = ({ part }: { part: Part }) => <Label of={TRIED[part]}>UNTESTED ON A UNIT</Label>;
export const Out = ({ href, children }: { href: string; children: ComponentChildren }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export const TROUBLES: readonly [string, string][] = [
  ["The display stays dark, or the unit won't start", "Pull its power adapter out, wait a few seconds and plug it in. Hold SAMPLING and SAMPLE BANK C and D while you press Power. If it shows IPL, send KORG's 1.04."],
  ["Err and a digit", "It refused something. Unless the page tells you to leave its power on: pull the power adapter out, plug it in, enter update mode, and send again from the start."],
  ["The Power button does nothing", "That is normal in update mode once the page has spoken to it. Unless it is being sent something, or the page tells you to leave its power on, pull the power adapter out, wait a few seconds and plug it in."],
  ["The page can't find it", "Is IPL on the display? Is the lead straight into the computer, without a hub? On Windows: has it got the WinUSB driver? Are KORG's updater and other tabs with this page closed?"],
  ["The page says it has an older firmware", "It first needs KORG's 1.04. From 1.02 this page can do it: under Firmware, choose “Bring a KP3+ with 1.02 to KORG's 1.04”. Also when that broke off half-way: the unit still says 1.02 then."],
  ["It was found, but doesn't answer", "Something is left over from an update that broke off. Pull the power adapter out, plug it in, and enter update mode again."],
  ["It works, but doesn't answer the page's questions", "It must be on without any keys held. Its MIDI filter SYS.E must be EnA: hold SHIFT and press PROGRAM MEMORY 4 (MIDI FILTER). Both MIDI directions must be connected, or its USB lead. No other program may have the MIDI port."],
  ["The new effects aren't there after switching on", "Is the file on the card called 00.syx, and outside any folder? Was MUTE held? In the tab Effects, “Ask the unit” says which effects it has."],
  ["It hangs at switch-on with the card in", "Take the card out and switch on again. A damaged card can do this with KORG's own firmware too: format it in the unit, and copy the file again."],
  ["It shows no IPL at all", "This page can't help any further: the unit needs service."],
];
export const Troubles = () => (
  <table id="troubles"><tbody><tr><th>You see</th><th>Try</th></tr>{TROUBLES.map(([see, what]) => <tr key={see}><td>{see}</td><td>{what}</td></tr>)}</tbody></table>
);
