import type { Model } from "../model.js";
import { TRIED } from "../tried.js";
import { BugReport } from "../../kit/src/view/Links.js";
import { Out, reportOf, SOURCES, Troubles } from "./bits.js";

export function HelpView({ app }: { app: Model }) {
  return (
    <>
      <div class="two">
        <div class="card"><h2>Start</h2><p>No KP3+? Start the demo: it goes through every step, and things can go wrong on it.</p><p>With a KP3+: Chrome or Edge on a computer, its power adapter, and a USB lead straight into the computer. Begin with the practice run.</p><p>Every step is worked by mouse, touch or keyboard. A dimmed button has its reason beside it.</p></div>
        <div class="card"><h2>The KP3+ with the add-on</h2><p>It answers questions about its memory over MIDI, and a program on a computer can change that memory until you switch off. KORG's effects, the pad and the samples should work as before.</p><p>M2 is also made to hold up to eight new effects, each in place of a program you choose, until you switch off. That hasn't been tried on a unit, and this page can't send them yet. A faulty effect can freeze the unit or be very loud: turn down first, and switch off to be rid of it. While they are being sent the sound stops, and HOLD, pad motion and unsaved changes to the program are lost: don't send any while you play or sample.</p><p>For now that is for people who want to look inside: this page uses it to check what is on the unit. A live panel comes next.</p></div>
        <div class="card"><h2>Firmware</h2><p>The add-on is version M2, for KORG's 1.04. The unit still shows 1.04: ask it in the last step under Firmware. Going back is there too.</p><p>This page is version {__VERSION__}.</p></div>
        <div class="card"><h2>Limits</h2><p>No new effects yet, and no live panel. Safari, Firefox, iPhone and iPad can only run the demo.</p><p>The page can't see the display. It can't tell you whether your settings come through an update. Samples are lost whenever the unit is switched off. Save both first.</p></div>
      </div>
      <div class="card"><h2>Nothing happens?</h2><Troubles /><p>Something else? <BugReport about={() => reportOf(app)} />, with a copy of the Log.</p></div>
      <div class="card"><h2>What was tried</h2><table id="tried"><tbody><tr><th>Part</th><th>On a KP3+, through this page</th><th>How so far</th></tr>{Object.values(TRIED).map((t) => <tr key={t.part}><td>{t.part}</td><td>{t.unit ? "yes" : "no"}</td><td>{t.how}</td></tr>)}</tbody></table></div>
      <div class="two">
        <div class="card"><h2>More</h2><p><Out href={SOURCES.firmware}>The add-on's source code</Out>, with the script that builds the same file as this page. <Out href={SOURCES.page}>This page's source code</Out>.</p></div>
        <div class="card"><h2>Credits</h2><p>Made by Jonno Downes. Not made, checked or endorsed by KORG. KORG, KAOSS PAD and KP3+ are KORG's names, used only to say what this works with. Nothing of KORG's firmware is on this page.</p><p>Built with <Out href="https://preactjs.com/">Preact</Out> (MIT). <Out href="https://zadig.akeo.ie/">Zadig</Out>, by Pete Batard, is a program of its own (GPL). <a href="./THIRD-PARTY.txt">All licences</a>. This page and the add-on: MIT licence.</p></div>
        <div class="card"><h2>Privacy</h2><p>Nothing is sent anywhere but to your KP3+. KORG's file is read in your browser, and this browser keeps KORG's 256 KB for your next visit, until you press Forget it in the step KORG's file. It also remembers the names of the MIDI ports you chose, nothing else.</p><p>Report a bug opens GitHub with this page's version, the firmware and your browser filled in. You see all of it before you send it.</p></div>
      </div>
    </>
  );
}
