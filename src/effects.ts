/** Effects of our own for a KP3+ with the add-on: which there are, where they go, and the messages that carry them, to the unit or into 00.syx for its
 *  SD card. An effect lies in one of eight places and is played in the place of one of KORG's programs. */
import { crc16, pack7, SERVICE, unpack7 } from "./monitor.js";
import { same } from "./bytes.js";
import list from "./effects.json";

/** `code`: 16-bit words in hex. `tail`: it sounds on by itself when the pad is let go. `shows`: what the unit's display says, up to four characters and a
 *  dot after any; `lights`: what runs over the pad, up to ten. An effect from a file may have neither. */
export interface Effect { id: string; name: string; what: string; x: string; y: string; tail: boolean; code: string; shows?: string; lights?: string; own?: boolean }
export const EFFECTS: readonly Effect[] = list;
export const PLACES = 8, PROGRAMS = 150, CARD_FILE = "00.syx", CARD_MOST = 0x8000;
const PIECE = 64, PIECES = 30;
export const STORE = 4, COMMIT = 5, FORGET = 6;

/** KORG's names, as the display and the manual have them. */
export const NAMES = "MorphFilt|LPF|HPF|BPF|72dB LPF|LPF&Delay|HPF&Delay|BPF+&Delay|LPF&Reverb|HPF&Reverb|BPF+&Rvb|VowelFilt|PhoneFilt|RadioFilt|RadioIso|Center Cut|MidCutFilt|Isolator|Iso&Dist|Iso&Delay|4bandEQ|8bandEQ|VinylBreak|BreakVerb|JET+|JET-|ManuPhaser|TalkFilter|DigiTalk|Duck Comp|Compressor|LowComp|Decimator|Decima&HPF|FuzzDist|BrokenMod|RingMod&HP|PitchShift|MidPitch|Pitch&Dly|Jag Filter|LFO LPF|LFO HPF|LFO BPF+|LFO HP&Dly|InfinitHP+|RandomLPF|RandomHPF+|Yoi Yoi|Flanger|DeepFlange|MidFlanger|Flange&LPF|Flange&Dly|InfiniFlng|Phaser|MidPhaser|Phaser&Dly|StepPhaser|AutoPan|MidAutoPan|Slicer|MidSlicer|Slicer&LPF|Slicer&HPF|Gate&LPF|Gate&HPF|Delay|Echo Break|RvsEchoBrk|Lofi Echo|One Delay|TapeEcho|DubEcho|FdbckEcho|SmoothDly|LowCutDly|PingPongDl|LCR Delay|3bandDelay|RvsDlyMix|3bandRvsDl|GateRvbDly|Delay&Rvb|PumpReverb|FreezeVerb|Reverbreak|Reverb|Reverb2|SpringRvb|GateReverb|ReversGate|GrainShift|Beat Grain|MidGrain|MidGrain+|Grain&HPF|StuttGrain|LooperF/R|BreakLoop|Loop&Rvs|FreezeLoop|HighLooper|ShuttleLop|Slice Loop|BreakLoop2|KP2 Looper|VinylLoop|RewindLoop|Looper&LPF|Looper&HPF|Loop&Flang|Loop&Pitch|Loop&Decim|LoopIso&HP|Loop&Iso+|Loop&OSC|Loop&Noise|SmplEndPnt|SmplRoll|SmplFw/Rvs|SmpFastF/R|SmplF/R&Dl|SmplStrtch|SmplGrain|4smpXFader|XFadeStrch|XFade&LPF|XFade&HPF|HouseBeat|BeatBox|TribalBeat|ElectrBeat|PadDrum1|PadDrum2|SawBass|SquBass|Pump Noize|Lofi Talk|MetalicSyn|Siren|LFOSin|LFOSqu|Resonator|SynLooper|Vocoder|Voc Bass|Vocoder M7|Vocoder m7|VocoderMix".split("|");

/** What one of the eight PROGRAM MEMORY buttons holds. */
export interface Button { program: number; depth: number }
/** As the unit leaves the factory (KORG's firmware 1.04 fills them in so). */
export const FACTORY: readonly Button[] = [0, 22, 40, 67, 84, 92, 98, 145].map((program) => ({ program, depth: 127 }));

/** Where an effect goes: on a PROGRAM MEMORY button (0 to 7), whatever program that holds, or in place of a program by its number. */
export type Spot = { button: number } | { program: number };
export const programOf = (s: Spot, buttons: readonly Button[]) => ("button" in s ? (buttons[s.button]?.program ?? 0) : s.program);

export interface Placed { effect: Effect; program: number }
export interface Order { op: number; at: number; data: Uint8Array }

export const bytesOf = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const NAMED = 15;
/** Both names as the unit takes them: four characters, a byte with their dots, ten characters. */
export function namesOf(shows: string, lights: string): Uint8Array {
  const m = [...shows.matchAll(/([-_ 0-9A-Za-z])(\.?)/g)], out = new Uint8Array(NAMED).fill(0x20, 0, 4);
  if (m.map((x) => x[0]).join("") !== shows || !/[^ .]/.test(shows) || m.length > 4 || !/^[ -~]{1,10}$/.test(lights)) throw new Error("A name the unit can't show");
  m.forEach((x, i) => { out[i] = (x[1] ?? "").charCodeAt(0); if (x[2]) out[4] = (out[4] ?? 0) | (8 >> i); });
  out.set(Array.from(lights, (c) => c.charCodeAt(0)), 5);
  return out;
}
/** The names in a commit's last 15 bytes, or null if they aren't as namesOf() makes them. */
export function readNames(d: Uint8Array): { shows: string; lights: string } | null {
  const text = (b: Uint8Array) => String.fromCharCode(...b), end = d.indexOf(0, 5), lights = text(d.subarray(5, end < 0 ? NAMED : end));
  const shows = Array.from(d.subarray(0, 4), (c, i) => String.fromCharCode(c) + ((d[4] ?? 0) & (8 >> i) ? "." : "")).join("").trimEnd();
  try {
    return same(namesOf(shows, lights), d) ? { shows, lights } : null;
  } catch {
    return null;
  }
}
/** An effect in pieces of 32 words, the last filled up as the kit does it, then the word that puts it to use. */
export function orders(e: Placed, place: number): Order[] {
  const raw = bytesOf(e.effect.code), n = Math.ceil(raw.length / PIECE);
  if (!(e.program >= 0 && e.program < PROGRAMS && Number.isInteger(e.program) && place >= 0 && place < PLACES && n > 0 && n <= PIECES)) throw new Error("An effect that doesn't fit the unit");
  const code = new Uint8Array(n * PIECE).fill(0x20);
  code.set(raw);
  const c = crc16(code);
  const out: Order[] = Array.from({ length: n }, (_, i) => ({ op: STORE, at: place * 0x400 + 32 * i, data: code.slice(i * PIECE, (i + 1) * PIECE) }));
  return [...out, { op: COMMIT, at: place, data: Uint8Array.of(e.program, n | (e.effect.tail ? 0x80 : 0), c >> 8, c & 0xff, ...(e.effect.shows && e.effect.lights ? namesOf(e.effect.shows, e.effect.lights) : [])) }];
}
export function message(o: Order, seq: number): Uint8Array {
  const b = [o.op, seq & 0x7f, (o.at >>> 24) & 0xff, (o.at >>> 16) & 0xff, (o.at >>> 8) & 0xff, o.at & 0xff, o.data.length >> 8, o.data.length & 0xff, ...o.data], c = crc16(b);
  return Uint8Array.from([...SERVICE, ...pack7([...b, c >> 8, c & 0xff]), 0xf7]);
}
/** Why these can't go together, or "". */
export function clash(all: readonly Placed[]): string {
  if (all.length > PLACES) return `The KP3+ has room for eight: untick ${all.length - PLACES}.`;
  const twice = all.find((a, i) => all.findIndex((b) => b.program === a.program) !== i);
  return twice ? `Two effects are at ${twice.program} ${NAMES[twice.program] ?? ""}: choose another place for one of them.` : "";
}
export function cardFile(all: readonly Placed[]): Uint8Array {
  const why = all.length ? clash(all) : "Choose an effect first.";
  if (why) throw new Error(why);
  const out = Uint8Array.from(all.flatMap((e, i) => orders(e, i).flatMap((o, k) => [...message(o, k)])));
  if (out.length > CARD_MOST) throw new Error("Together they are too long for the card: untick one.");
  return out;
}

/** The effects in somebody's .syx. Anything in it but effects refuses the file whole: an effect is a program for the unit, and that is risk enough. */
export function openEffects(file: Uint8Array, name: string): Placed[] {
  const no = (why: string) => new Error(`${why} Nothing was taken from it.`);
  if (!file.length || file.length > CARD_MOST) throw no("This isn't a file of KP3+ effects.");
  const bank = new Map<number, Uint8Array>(), found = new Map<number, Placed>();
  for (let at = 0; at < file.length; ) {
    const end = file.indexOf(0xf7, at), m = file.subarray(at, end + 1), b = end < 0 ? new Uint8Array() : unpack7(m.subarray(6, -1));
    if (end < 0 || !same(m.subarray(0, 6), SERVICE) || m.subarray(1, -1).some((x) => x > 0x7f) || b.length < 10 || crc16(b) !== 0) throw no("This isn't a file of KP3+ effects, or it is damaged.");
    const op = b[0] ?? 0, to = ((b[2] ?? 0) * 2 ** 24) + ((b[3] ?? 0) << 16) + ((b[4] ?? 0) << 8) + (b[5] ?? 0), d = b.slice(8, -2);
    if (d.length !== ((b[6] ?? 0) << 8 | (b[7] ?? 0))) throw no("This file is damaged.");
    if (op === STORE && d.length === PIECE && to % 32 === 0 && to < PLACES * 0x400) {
      bank.set(to, d);
      found.delete(to >> 10);
    } else if (op === COMMIT && (d.length === 4 || d.length === 4 + NAMED) && to < PLACES) {
      const [program = 0, many = 0, hi = 0, lo = 0] = d, n = many & 0x7f, parts = Array.from({ length: n }, (_, i) => bank.get(to * 0x400 + 32 * i));
      if (program >= PROGRAMS || n < 1 || n > PIECES || parts.some((p) => !p)) throw no("An effect in this file isn't whole.");
      const code = Uint8Array.from(parts.flatMap((p) => [...(p as Uint8Array)]));
      if (crc16(code) !== ((hi << 8) | lo)) throw no("An effect in this file is damaged.");
      const names = d.length > 4 ? readNames(d.subarray(4)) : undefined;
      if (names === null) throw no("An effect in this file has a name the unit can't show.");
      const hex = [...code].map((x) => x.toString(16).padStart(2, "0")).join("");
      found.set(to, { program, effect: { id: `own-${name}-${to}-${crc16(code).toString(16)}`, name: names?.lights ?? `${name}${found.size || to ? ` ${to + 1}` : ""}`, ...names, what: "From your file. This page can't tell what it does.", x: "", y: "", tail: !!(many & 0x80), code: hex, own: true } });
    } else throw no("There is something else in this file than effects.");
    at = end + 1;
  }
  if (!found.size) throw no("There is no whole effect in this file.");
  return [...found.values()];
}
