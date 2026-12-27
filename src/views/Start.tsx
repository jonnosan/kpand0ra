import { Start } from "jtx-panel-kit/app/Start";
import type { Model } from "../model.js";
import { Untested, Wordmark } from "./bits.js";
import { TopView } from "./Unit.js";

export const StartView = ({ app }: { app: Model }) => (
  <Start name={<Wordmark />} lead="Open up your KORG KAOSS PAD KP3+" picture={<TopView label="A KORG KAOSS PAD KP3+ from above" />}
    text="New effects on its eight PROGRAM MEMORY buttons, from the SD card at every switch-on or straight from this page. A small free add-on to its firmware 1.04 makes room for them: put it on here, and take it off again."
    cant={app.canUsb ? null : <><b>This browser can't reach a KP3+ in update mode.</b> That needs Chrome or Edge on a computer. The demo works here.</>}
    demo={{ id: "demo", title: "Try it without a KP3+", text: "A demo unit. Every step works, failures included.", children: <><button class={app.canUsb ? "" : "main"} id="demo" onClick={() => void app.startDemo()}>Start the demo</button><button id="demo-fx" onClick={() => void app.startDemo("Effects")}>Its new effects</button></> }}
    cards={[
      { id: "has", title: "My KP3+ has kpand0ra on it", text: "Load new effects, or take the add-on off again.", children: <><button id="to-fx" onClick={() => app.go("Effects")}>New effects</button><button id="has" onClick={() => app.begin("back")}>Take it off</button></> },
      { id: "stock", title: "My KP3+ still has its original firmware", text: <>Put the add-on on, step by step. <Untested part="send" /></>, children: <button class="main" id="stock" onClick={() => app.begin("practice")}>Show me how</button> },
    ]}
    small="Not made or endorsed by KORG. At your own risk." />
);
