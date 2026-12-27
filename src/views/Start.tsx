import type { Model } from "../model.js";
import { Untested, Wordmark } from "./bits.js";
import { TopView } from "./Unit.js";

export function StartView({ app }: { app: Model }) {
  const mine = [
    <div class="card" key="has"><h2>My KP3+ has kpand0ra on it</h2><p class="mute">Load new effects, or take the add-on off again.</p>
      <div class="row"><button class="btn" id="to-fx" onClick={() => app.go("Effects")}>New effects</button><button class="btn" id="has" onClick={() => app.begin("back")}>Take it off</button></div></div>,
    <div class="card" key="stock"><h2>My KP3+ still has its original firmware</h2><p class="mute">Put the add-on on, step by step. <Untested part="send" /></p>
      <button class="btn main" id="stock" onClick={() => app.begin("practice")}>Show me how</button></div>,
  ];
  const demo = (
    <div class="card" key="demo"><h2>Try it without a KP3+</h2><p class="mute">A demo unit. Every step works, failures included.</p>
      <div class="row"><button class={`btn ${app.canUsb ? "" : "main"}`} id="demo" onClick={() => void app.startDemo()}>Start the demo</button><button class="btn" id="demo-fx" onClick={() => void app.startDemo("Effects")}>Its new effects</button></div></div>
  );
  return (
    <>
      <div class="hero"><div>
      <h1 class="name"><Wordmark /></h1>
      <h2 class="lead">Open up your KORG KAOSS PAD KP3+</h2>
      <p class="intro mute">New effects on its eight PROGRAM MEMORY buttons, from the SD card at every switch-on or straight from this page. A small free add-on to its firmware 1.04 makes room for them: put it on here, and take it off again.</p>
      </div><TopView label="A KORG KAOSS PAD KP3+ from above" /></div>
      {!app.canUsb && <p id="no-usb"><b>This browser can't reach a KP3+ in update mode.</b> That needs Chrome or Edge on a computer. The demo works here.</p>}
      <div class="three">{app.canUsb ? [...mine, demo] : [demo, ...mine]}</div>
      <p class="mute">Not made or endorsed by KORG. At your own risk.</p>
    </>
  );
}
