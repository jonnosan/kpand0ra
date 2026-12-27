/** The KP3+ in update mode, as the kit's USB connection looks for it. */
import { openUsb as open, type UsbDeviceLike, type UsbLike, type UsbUnit, usbWire, type Wire } from "jtx-panel-kit/install/wire";
export { tapWire, type UsbDeviceLike, type UsbLike, usbOf, type Wire, WireError } from "jtx-panel-kit/install/wire";

export const VENDOR = 0x0944, PRODUCT = 0x1001;
/** The unit takes a message at once or not at all: when it has stopped taking them, a transfer would wait for ever. */
export const SEND_MS = 5_000;
export const KP3: UsbUnit = {
  vendorId: VENDOR, productId: PRODUCT, interface: 0, endpoint: 2, packet: 64, sendMs: SEND_MS,
  words: {
    other: "That isn't a KP3+ in update mode.",
    taken: "The KP3+ is there, but this computer won't let the page use it. Close KORG's updater, and other tabs with this page. On Windows it needs the WinUSB driver (part 2 above).",
  },
};
export const openUsb = (usb: UsbLike): Promise<Wire | null> => open(usb, KP3);
export const webUsbWire = (d: UsbDeviceLike, sendMs = SEND_MS): Wire => usbWire(d, { ...KP3, sendMs });
