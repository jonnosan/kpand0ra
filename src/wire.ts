/** The USB connection to a KP3+ in update mode. `Wire` is what the flasher sees: the real one is WebUSB, the other the demo unit. */
import type { Direction } from "../kit/src/core/port.js";

export interface Wire {
  /** One transfer out. Rejects when it didn't all go. */
  send(bytes: Uint8Array): Promise<void>;
  /** One transfer in, or null when nothing came in time. After a null the wire must be closed: a late answer would be taken for the next. */
  receive(ms: number): Promise<Uint8Array | null>;
  close(): Promise<void>;
}
export class WireError extends Error {
  override name = "WireError";
}
export const tapWire = (w: Wire, see: (dir: Direction, m: Uint8Array) => void): Wire => ({
  async send(b) {
    see("out", b);
    await w.send(b);
  },
  async receive(ms) {
    const m = await w.receive(ms);
    if (m) see("in", m);
    return m;
  },
  close: () => w.close(),
});

/** The part of WebUSB used here, so that tests can drive it. */
export interface UsbDeviceLike {
  readonly vendorId: number;
  readonly productId: number;
  readonly configuration: unknown;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  transferOut(endpoint: number, data: Uint8Array<ArrayBuffer>): Promise<{ status?: string; bytesWritten: number }>;
  transferIn(endpoint: number, length: number): Promise<{ status?: string; data?: DataView }>;
}
export interface UsbLike {
  requestDevice(o: { filters: { vendorId: number; productId: number }[] }): Promise<UsbDeviceLike>;
}
export const VENDOR = 0x0944, PRODUCT = 0x1001;
const ENDPOINT = 2, PACKET = 64;
export const usbOf = (nav: unknown = globalThis.navigator): UsbLike | null => (nav as { usb?: UsbLike } | undefined)?.usb ?? null;

/** Asks the owner to pick the unit (only on a click). null: nothing was picked. */
export async function openUsb(usb: UsbLike): Promise<Wire | null> {
  let d: UsbDeviceLike;
  try {
    d = await usb.requestDevice({ filters: [{ vendorId: VENDOR, productId: PRODUCT }] });
  } catch (e) {
    if ((e as Error).name === "NotFoundError") return null;
    throw new WireError(`The browser refused USB: ${(e as Error).message}`);
  }
  if (d.vendorId !== VENDOR || d.productId !== PRODUCT) throw new WireError("That isn't a KP3+ in update mode.");
  try {
    await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    await d.claimInterface(0);
  } catch (e) {
    await d.close().catch(() => undefined);
    throw new WireError(`The KP3+ is there, but this computer won't let the page use it. On Windows it needs the WinUSB driver (step 2 on this page). Close KORG's updater too, if it is open. (${(e as Error).message})`);
  }
  return webUsbWire(d);
}
export function webUsbWire(d: UsbDeviceLike): Wire {
  let shut = false;
  const open = () => {
    if (shut) throw new WireError("The connection is closed.");
  };
  return {
    async send(bytes) {
      open();
      const r = await d.transferOut(ENDPOINT, new Uint8Array(bytes)).catch((e: Error) => { throw new WireError(`The USB connection broke off. (${e.message})`); });
      if ((r.status ?? "ok") !== "ok" || r.bytesWritten !== bytes.length) throw new WireError("The unit didn't take all of a message.");
    },
    async receive(ms) {
      open();
      let t: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((ok) => (t = setTimeout(() => ok(null), ms)));
      const r = d.transferIn(ENDPOINT, PACKET).catch((e: Error) => { throw new WireError(`The USB connection broke off. (${e.message})`); });
      r.catch(() => undefined); // when the time is up first, closing makes this one fail with nobody listening
      try {
        const got = await Promise.race([r, late]);
        if (!got) return null;
        if ((got.status ?? "ok") !== "ok" || !got.data) throw new WireError("An answer arrived damaged.");
        return new Uint8Array(got.data.buffer, got.data.byteOffset, got.data.byteLength).slice();
      } finally {
        clearTimeout(t);
      }
    },
    async close() {
      if (shut) return;
      shut = true;
      await d.close().catch(() => undefined);
    },
  };
}
