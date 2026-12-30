import type { Model } from "../model.js";
import { TRIED } from "../tried.js";
import { BugReport } from "jtx-panel-kit/view/Links";
import { Out, reportOf, SOURCES, Troubles } from "./bits.js";

export function HelpView({ app }: { app: Model }) {
  return (
    <>
      <div class="two">
        <div class="card"><h2>Start</h2><p>No KP3+? Start the demo: it goes through every step, and things can go wrong on it.</p><p>With a KP3+: Chrome or Edge on a computer, its power adapter, and a USB lead straight into the computer. Begin with the practice run.</p><p>Every step is worked by mouse, touch or keyboard. A dimmed button has its reason beside it.</p></div>
        <div class="card"><h2>The KP3+ with the add-on</h2><p>It holds up to eight new effects, each in the place of one of KORG's programs. They come from the SD card when you switch on, or from the tab Effects. KORG's other effects, the pad and the samples should work as before.</p><p>On the card the file must be called 00.syx and lie outside any folder. The display shows a new effect's own name.</p><p>A program on a computer can also read the unit's memory over MIDI, and change it until you switch off.</p></div>
        <div class="card"><h2>If an effect goes wrong</h2><p>Turn down first: a faulty effect can be very loud, or freeze the unit. Pull the power adapter out to be rid of it. If it came from the card, take the card out or hold MUTE while you switch on.</p><p>While effects are being sent the sound stops, and HOLD, pad motion and unsaved changes to the program are lost.</p></div>
        <div class="card"><h2>Firmware</h2><p>The add-on is version M4, for KORG's 1.04. The unit still shows 1.04: ask it in the last step under Firmware. Going back is there too.</p><p>This page is version {__VERSION__}.</p></div>
        <div class="card"><h2>Limits</h2><p>No live panel yet. Safari, iPhone and iPad can run the demo and make the file for the SD card, no more.</p><p>The page can't see the display. It can't tell you whether your settings come through an update. Samples are lost whenever the unit is switched off. Save both first.</p></div>
      </div>
      <div class="card"><h2>Nothing happens?</h2><Troubles /><p>Something else? <BugReport about={() => reportOf(app)} />, with a copy of the Log.</p></div>
      <div class="card"><h2>What was tried</h2><table id="tried"><tbody><tr><th>Part</th><th>On a KP3+, through this page</th><th>How so far</th></tr>{Object.values(TRIED).map((t) => <tr key={t.part}><td>{t.part}</td><td>{t.unit ? "yes" : "no"}</td><td>{t.how}</td></tr>)}</tbody></table></div>
      <div class="two">
        <div class="card"><h2>More</h2><p><Out href={SOURCES.firmware}>The add-on's source code</Out>, with the script that builds the same file as this page. <Out href={SOURCES.page}>This page's source code</Out>. <Out href={SOURCES.notes}>Our technical notes on the KP3+</Out>, on the Jamtronix wiki.</p></div>
        <div class="card"><h2>Credits</h2><p>Made by Jonno Downes. Not made, checked or endorsed by KORG. KORG, KAOSS PAD and KP3+ are KORG's names, used only to say what this works with. Nothing of KORG's firmware is on this page. The effects are our own, and so are the sounds you hear.</p><p>Built with <Out href="https://preactjs.com/">Preact</Out> (MIT). <Out href="https://zadig.akeo.ie/">Zadig</Out>, by Pete Batard, is a program of its own (GPL). <a href="./THIRD-PARTY.txt">All licences</a>. This page and the add-on: MIT licence.</p></div>
        <div class="card"><h2>Privacy</h2><p>Nothing is sent anywhere but to your KP3+. KORG's file is read in your browser, and this browser keeps KORG's 256 KB for your next visit, until you press Forget it in the step KORG's file. It also remembers the names of the MIDI ports you chose, and, if sending a firmware broke off, that it did, until one has gone in or the unit has answered. Nothing else.</p><p>Report a bug opens GitHub with this page's version, the firmware and your browser filled in. You see all of it before you send it.</p></div>
      </div>
    </>
  );
}
