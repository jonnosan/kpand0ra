/** KORG's file and ours made from it. Only our own bytes are in this page (patch-1.04-M3.json, by tools/make_patch.py): the owner brings KORG's
 *  file, and every step is checked by SHA-256. Nothing is given out that isn't exactly the file it should be. */
import { fromHex, same, sha256 } from "./bytes.js";
import { IMAGE } from "./loader.js";
import { unzip, ZipError } from "./zip.js";
import ours from "./patch-1.04-M3.json";

export interface Recipe {
  version: string;
  /** SHA-256 of KORG's .VSB, of the 256 KB in it, and of ours */
  file: string;
  stock: string;
  result: string;
  edits: readonly { at: number; what: string; was: { at: number; length: number; sha256: string }; now: string }[];
}
export const OURS: Recipe = ours;
export const HEADER = 0x100, FILE_NAME = "KP3Plus.VSB";
/** The unit's update mode lives in the first 8 KB: never changed. */
export const UPDATE_MODE = 0x2000;

export type Given = { is: "stock"; image: Uint8Array } | { is: "other"; why: string };
export async function openFile(bytes: Uint8Array, r: Recipe = OURS): Promise<Given> {
  const no = (why: string): Given => ({ is: "other", why });
  let file = bytes;
  if (bytes.length === 0) return no("The file is empty.");
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const all = [...(await unzip(bytes))].filter(([n]) => n.split("/").pop()?.toLowerCase() === FILE_NAME.toLowerCase());
      if (all.length !== 1 || !all[0]) return no(`There is no ${FILE_NAME} in this zip. Is it KORG's KP3PlusUpdater_0104.zip?`);
      file = all[0][1];
    } catch (e) {
      if (e instanceof ZipError) return no(`${e.message}. Download it again.`);
      throw e;
    }
  } else if (bytes[0] === 0x3c) return no("This is a web page, not the updater: download the zip itself.");
  if ((await sha256(file)) !== r.file)
    return no(file.length === IMAGE + HEADER ? "This is a KP3+ firmware, but not KORG's 1.04 unchanged: another version, or a damaged file." : "This isn't KORG's KP3+ updater 1.04. Choose KP3PlusUpdater_0104.zip, the one for Windows, on a Mac too.");
  const image = file.slice(HEADER);
  return image.length === IMAGE && (await sha256(image)) === r.stock ? { is: "stock", image } : no("The page's own data is damaged: load it again.");
}
/** Ours from KORG's. */
export async function build(stock: Uint8Array, r: Recipe = OURS): Promise<Uint8Array> {
  const wrong = () => new Error("The page's own data doesn't fit the file: nothing was made. Load the page again.");
  if (stock.length !== IMAGE || (await sha256(stock)) !== r.stock) throw wrong();
  const out = new Uint8Array(stock);
  for (const e of r.edits) {
    const now = fromHex(e.now);
    if (e.at < UPDATE_MODE || e.at + now.length > IMAGE || (await sha256(stock.subarray(e.was.at, e.was.at + e.was.length))) !== e.was.sha256) throw wrong();
    out.set(now, e.at);
  }
  if (!same(out.subarray(0, UPDATE_MODE), stock.subarray(0, UPDATE_MODE)) || (await sha256(out)) !== r.result) throw wrong();
  return out;
}
