/** KORG's 256 KB, kept in this browser so that the owner needn't choose the file again after a reload. Checked by SHA-256 when it comes back. */
import { sha256 } from "./bytes.js";
const KEY = "kpand0ra.korg-1.04";
const store = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // switched off in the browser
  }
};
export function keep(image: Uint8Array) {
  let s = "";
  for (let i = 0; i < image.length; i += 0x2000) s += String.fromCharCode(...image.subarray(i, i + 0x2000));
  try {
    store()?.setItem(KEY, btoa(s));
  } catch {
    // no room: it is only a convenience
  }
}
export function forget() {
  try {
    store()?.removeItem(KEY);
  } catch {
    // nothing kept
  }
}
export async function kept(sha: string): Promise<Uint8Array | null> {
  try {
    const s = store()?.getItem(KEY);
    if (!s) return null;
    const image = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    if ((await sha256(image)) === sha) return image;
  } catch {
    // not ours, or damaged
  }
  forget();
  return null;
}
