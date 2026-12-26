/** Taking Zadig's driver off again. Screenshots from Windows 11, by the first owner who did it (26 Dec 2026). */
import menu from "../img/uninstall-1.png?inline";
import confirm from "../img/uninstall-2.png?inline";

export const Undo = () => (
  <>
    <p>With the unit connected and showing IPL, right-click the Windows Start button and open <b>Device Manager</b>. (Zadig itself can't do this: it only swaps one driver for another.)</p>
    <p>Open <b>Universal Serial Bus devices</b>, right-click <b>KP3+ Version up mode</b>, and choose <b>Uninstall device</b>:</p>
    <img class="shot" src={menu} width={530} height={232} alt="Device Manager: under Universal Serial Bus devices, KP3+ Version up mode is selected, and its menu is open at Uninstall device" />
    <p><b>Tick the box</b> "Attempt to remove the driver for this device", then press Uninstall:</p>
    <img class="shot" src={confirm} width={426} height={290} alt="The window Uninstall Device for KP3+ Version up mode, with the box Attempt to remove the driver for this device ticked" />
  </>
);
