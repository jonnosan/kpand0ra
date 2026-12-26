/** The KP3+ drawn from three sides, after photos of a real one (26 Dec 2026). Our own drawing; the names are what is printed on it.
 *  `mark` rings the parts a step talks about: a number is shown beside the ring, "" only rings it. */
import type { ComponentChildren } from "preact";

export type Marks = Readonly<Record<string, string>>;
interface Look { mark?: Marks; label: string }
type Box = readonly [x: number, y: number, w: number, h: number];

const INK = "#e6e6ea", BODY = "#26282d", EDGE = "#3b3e46", CAP = "#83867f", CAP_INK = "#17181b", ACCENT = "var(--accent)";
const T = ({ x, y, s = 15.5, a = "middle", f = INK, w = 500, children }: { x: number; y: number; s?: number; a?: "start" | "middle" | "end"; f?: string; w?: number; children: ComponentChildren }) =>
  <text x={x} y={y} font-size={s} text-anchor={a} fill={f} font-weight={w} dominant-baseline="central">{children}</text>;
/** A printed name in a frame: what the button does with SHIFT. */
const Framed = ({ x, y, w, s = 12, children }: { x: number; y: number; w: number; s?: number; children: string }) => <g><rect x={x - w / 2} y={y - 9} width={w} height={18} fill="none" stroke={INK} /><T x={x} y={y + 1} s={s}>{children}</T></g>;

/** Rings, drawn last so that nothing covers them. */
function Rings({ at, mark, size, above }: { at: Readonly<Record<string, Box>>; mark: Marks | undefined; size: number; /** where the numbers go: clear of the case, so that they cover no name */ above: number }) {
  return <>{Object.entries(mark ?? {}).map(([id, n]) => {
    const b = at[id];
    if (!b) return null;
    const [x, y, w, h] = b;
    return (
      <g key={id} data-mark={id}>
        <rect x={x - 7} y={y - 7} width={w + 14} height={h + 14} rx={12} fill={ACCENT} fill-opacity={0.08} stroke={ACCENT} stroke-width={5} />
        {n && <><circle cx={x + w / 2} cy={above} r={size} fill={ACCENT} /><T x={x + w / 2} y={above + 1} s={size * 1.35} f="#1c0603" w={700}>{n}</T></>}
      </g>
    );
  })}</>;
}

/* a b c d e f g, clockwise from the top, the middle last */
const SEGMENTS: Readonly<Record<string, string>> = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg", A: "abcefg", C: "adef", D: "bcdeg", E: "adefg", F: "aefg", I: "ef", L: "def", N: "ceg", P: "abefg", R: "eg", " ": "" };
const SHAPE: Readonly<Record<string, string>> = { a: "M5 2H25", b: "M27 5V24", c: "M27 30V49", d: "M5 52H25", e: "M3 30V49", f: "M3 5V24", g: "M5 27H25" };
const Digit = ({ x, y, c }: { x: number; y: number; c: string }) => <g transform={`translate(${x} ${y}) skewX(-5)`} fill="none" stroke-width={5} stroke-linecap="round">{Object.entries(SHAPE).map(([s, d]) => <path key={s} d={d} stroke={(SEGMENTS[c.toUpperCase()] ?? "").includes(s) ? "#ff4d3d" : "#ffffff0d"} />)}</g>;

const Cap = ({ b: [x, y, w, h], r = 6, children }: { b: Box; r?: number; children?: ComponentChildren }) => <g><rect x={x} y={y} width={w} height={h} rx={r} fill={CAP} stroke="#101114" stroke-width={2} /><rect x={x + 3} y={y + 2} width={w - 6} height={h * 0.3} rx={r - 2} fill="#fff" opacity={0.13} />{children}</g>;
function Knob({ x, y, r = 42, turn = 0 }: { x: number; y: number; r?: number; turn?: number }) {
  const n = 14, points = Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI * i) / n, d = i % 2 ? r * 0.88 : r; return `${(x + d * Math.sin(a)).toFixed(1)},${(y - d * Math.cos(a)).toFixed(1)}`; }).join(" ");
  return <g><polygon points={points} fill="#4b4e55" stroke="#0c0d0f" stroke-width={2} stroke-linejoin="round" /><circle cx={x} cy={y} r={r * 0.68} fill="#1b1c20" stroke="#6c7078" /><line x1={x} y1={y - r * 0.25} x2={x} y2={y - r * 0.64} stroke="#fff" stroke-width={4} stroke-linecap="round" transform={`rotate(${turn} ${x} ${y})`} /></g>;
}

const MEMORY = ["CARD", "LOAD", "SAVE", "MIDI FILTER", "MESSAGE", "PAD LED", "USB", "EXT.CTRL"], BANK = ["A", "B", "C", "D"];
const memory = (i: number): Box => [183 + i * 81, 232, 60, 62], bank = (i: number): Box => [207 + i * 159, 948, 108, 70];
const TOP: Readonly<Record<string, Box>> = {
  sampling: [883, 728, 112, 70], write: [703, 101, 100, 34], shift: [703, 147, 100, 34], tap: [893, 230, 90, 90], knob: [896, 84, 86, 86], display: [399, 110, 192, 78],
  ...Object.fromEntries(MEMORY.map((_, i) => [`m${i + 1}`, memory(i)])), ...Object.fromEntries(BANK.map((n, i) => [n, bank(i)])),
};
export function TopView({ mark, label, display = "" }: Look & { display?: string }) {
  const shown = display.padEnd(4).slice(0, 4);
  return (
    <svg class="unit top" viewBox="-8 -2 1016 1080" role="img" aria-label={label}>
      <rect x={3} y={3} width={994} height={1070} rx={20} fill={BODY} stroke={EDGE} stroke-width={4} />
      <path d="M150 5H850V318L826 340V845L880 905V1071H120V905L174 845V340L150 318Z" fill="#1d1f24" stroke="#111216" stroke-width={2} />
      <T x={239} y={52} s={42} w={900}>KORG</T><T x={495} y={46} s={34} w={400}>KAOSS PAD</T><line x1={398} x2={592} y1={65} y2={65} stroke={INK} stroke-width={2} /><T x={495} y={77} s={13} w={700}>DYNAMIC EFFECT/SAMPLER</T><T x={750} y={48} s={32} w={800}>KP3+</T>
      <T x={62} y={62}>INPUT</T><T x={62} y={77}>VOLUME</T><Knob x={62} y={132} turn={40} />
      <T x={62} y={205}>FX DEPTH</T><Knob x={62} y={262} turn={-30} />
      <Framed x={62} y={366} w={100}>FX RELEASE</Framed><T x={62} y={387}>LEVEL</T>
      <rect x={55} y={412} width={14} height={282} rx={4} fill="#0a0b0d" stroke="#8a8d95" /><rect x={8} y={508} width={108} height={42} rx={5} fill="#565960" stroke="#0c0d0f" stroke-width={2} /><line x1={8} x2={116} y1={529} y2={529} stroke="#dcdde2" stroke-width={3} />
      <Cap b={[6, 746, 112, 70]}><T x={62} y={782} s={19} f={CAP_INK}>HOLD</T></Cap>
      <T x={239} y={100}>INPUT SELECT</T><T x={208} y={117}>MIC</T><T x={268} y={117}>LINE</T>
      <rect x={198} y={138} width={82} height={36} rx={18} fill="#0a0b0d" stroke="#4b4e55" /><line x1={250} y1={158} x2={204} y2={138} stroke="#d5d6da" stroke-width={12} stroke-linecap="round" />
      <T x={348} y={141}>PEAK</T><rect x={312} y={155} width={72} height={30} rx={5} fill="#0f1013" stroke="#4b4e55" /><circle cx={348} cy={170} r={6} fill="#4a4c52" />
      <rect x={399} y={110} width={192} height={78} rx={6} fill="#120a1f" stroke="#3d3559" stroke-width={4} />{[...shown].map((c, i) => <Digit key={i} x={416 + i * 42} y={122} c={c} />)}
      {[104, 150].map((y) => <rect key={y} x={606} y={y} width={74} height={32} rx={5} fill="#0f1013" stroke="#4b4e55" />)}
      <Cap b={[703, 101, 100, 34]}><T x={753} y={119} s={17} f={CAP_INK}>WRITE</T></Cap><Cap b={[703, 147, 100, 34]}><rect x={724} y={154} width={58} height={20} fill="none" stroke={CAP_INK} /><T x={753} y={165} s={15} f={CAP_INK}>SHIFT</T></Cap>
      <T x={497} y={201} s={14} w={600}>PROGRAM MEMORY</T><rect x={173} y={211} width={648} height={17} fill="none" stroke={INK} />
      {MEMORY.map((n, i) => { const b = memory(i); return <g key={n}><T x={b[0] + 30} y={220.5} s={11.5}>{n}</T><Cap b={b}><T x={b[0] + 30} y={264} s={24} f={CAP_INK}>{i + 1}</T></Cap></g>; })}
      <T x={938} y={40}>PROGRAM</T><T x={938} y={60}>BPM</T><Knob x={938} y={127} r={43} turn={-20} />
      <Framed x={938} y={213} w={90}>ALIGN</Framed><circle cx={938} cy={275} r={44} fill={CAP} stroke="#101114" stroke-width={2} /><T x={938} y={267} s={17} f={CAP_INK}>TAP/</T><T x={938} y={285} s={17} f={CAP_INK}>RANGE</T>
      <Cap b={[890, 398, 98, 44]}><T x={939} y={421} s={15} f={CAP_INK}>AUTO BPM</T></Cap>
      <Framed x={938} y={481} w={94}>REVERSE</Framed><Cap b={[890, 498, 98, 46]}><T x={939} y={513} s={15} f={CAP_INK}>PAD</T><T x={939} y={530} s={15} f={CAP_INK}>MOTION</T></Cap>
      <Cap b={[890, 605, 98, 46]}><T x={939} y={629} s={17} f={CAP_INK}>MUTE</T></Cap>
      <Framed x={938} y={708} w={106}>RESAMPLING</Framed><Cap b={[883, 728, 112, 70]}><T x={939} y={764} s={18} f={CAP_INK}>SAMPLING</T></Cap>
      <path d="M186 322H814L820 834H180Z" fill="#33353b" stroke="#111216" stroke-width={2} /><rect x={226} y={360} width={548} height={430} rx={12} fill="#2b2a31" stroke="#c4303a" stroke-width={10} />
      {Array.from({ length: 7 }, (_, i) => <g key={i} stroke="#ffffff12" stroke-width={2}><line x1={231 + (i + 1) * 67.2} x2={231 + (i + 1) * 67.2} y1={366} y2={784} /><line x1={232} x2={768} y1={365 + (i + 1) * 52.5} y2={365 + (i + 1) * 52.5} /></g>)}
      <T x={499} y={900} s={15} w={600}>SAMPLE BANK</T><Framed x={499} y={922} w={600} s={14}>LOOP EDIT</Framed>
      {BANK.map((n, i) => { const b = bank(i); return <Cap key={n} b={b}><T x={b[0] + 54} y={985} s={26} f={CAP_INK}>{n}</T></Cap>; })}
      <T x={62} y={1050} s={14}>PHONES · VOLUME</T><T x={940} y={1050} s={14}>TRIM · MIC</T><path d="M493 1041h9l5 5v14h-14z" fill={INK} />
      <Rings at={TOP} mark={mark} size={24} above={-24} />
    </svg>
  );
}

const Jack = ({ x }: { x: number }) => <g><circle cx={x} cy={60} r={27} fill="#15161a" /><circle cx={x} cy={60} r={18} fill="#0a0a0a" stroke="#c9a24a" stroke-width={7} /></g>;
const Small = ({ x, turn }: { x: number; turn: number }) => <g><circle cx={x} cy={60} r={33} fill="#0f1013" /><circle cx={x} cy={60} r={27} fill="#5a5c60" stroke="#0c0d0f" stroke-width={2} /><line x1={x} y1={57} x2={x} y2={36} stroke="#fff" stroke-width={4} transform={`rotate(${turn} ${x} 60)`} /></g>;
export const FrontView = ({ mark, label }: Look) => (
  <svg class="unit" viewBox="0 -30 1000 150" role="img" aria-label={label}>
    <rect x={3} y={3} width={994} height={114} rx={8} fill={BODY} stroke={EDGE} stroke-width={4} />
    <T x={76} y={-14} s={18}>PHONES</T><Jack x={76} /><T x={167} y={-14} s={18}>VOLUME</T><Small x={167} turn={45} />
    <rect x={271} y={12} width={471} height={105} rx={8} fill="#2c2843" stroke="#151320" stroke-width={3} /><path d="M415 114V30Q415 20 425 20H587Q597 20 597 30V114Q506 88 415 114Z" fill="#241f3a" stroke="#151320" stroke-width={2} />
    <T x={343} y={66} s={30} f="#a9a6b8" w={800}>SD</T><rect x={449} y={46} width={114} height={16} rx={3} fill="#050506" stroke="#55526a" />
    <T x={845} y={-14} s={18}>TRIM</T><Small x={845} turn={0} /><T x={931} y={-14} s={18}>MIC</T><Jack x={931} />
    <Rings at={{ card: [449, 46, 114, 16] }} mark={mark} size={22} above={-28} />
  </svg>
);

const Din = ({ x }: { x: number }) => <g><circle cx={x} cy={88} r={43} fill="#b9bab8" stroke="#0c0d0f" stroke-width={2} /><circle cx={x} cy={88} r={33} fill="#111215" /><rect x={x - 6} y={55} width={12} height={9} fill="#b9bab8" />{[-90, -45, 0, 45, 90].map((a) => <circle key={a} cx={x + 20 * Math.sin((a * Math.PI) / 180)} cy={86 + 20 * Math.cos((a * Math.PI) / 180)} r={3.4} fill="#caa95a" />)}</g>;
const Phono = ({ x, n }: { x: number; n: "R" | "L" }) => <g><T x={x} y={42} s={18}>{n}</T><circle cx={x} cy={88} r={25} fill="#c9a24a" stroke="#0c0d0f" stroke-width={2} /><circle cx={x} cy={88} r={17} fill={n === "R" ? "#c3202b" : "#f1f1ee"} /><circle cx={x} cy={88} r={7} fill="#0a0a0a" /></g>;
export const BackView = ({ mark, label }: Look) => (
  <svg class="unit" viewBox="0 -52 1000 224" role="img" aria-label={label}>
    <rect x={3} y={3} width={994} height={166} rx={8} fill={BODY} stroke={EDGE} stroke-width={4} />
    <circle cx={108} cy={104} r={13} fill="#b9b39a" stroke="#0c0d0f" /><path d="M101 104h14M108 97v14" stroke="#4b4636" stroke-width={3} />
    <g fill="none" stroke={INK} stroke-width={3} stroke-linecap="round"><path d="M185 29a11 11 0 1 0 14 0M192 22v13" /></g><rect x={155} y={66} width={74} height={44} rx={4} fill="#090a0c" stroke="#4b4e55" stroke-width={2} />
    <T x={284} y={36} s={18} w={700}>DC 9V</T><circle cx={284} cy={88} r={25} fill="#111215" stroke="#4b4e55" stroke-width={3} /><circle cx={284} cy={88} r={13} fill="#050506" /><circle cx={284} cy={88} r={5} fill="#d5d6da" />
    <Din x={390} /><Din x={492} /><T x={441} y={150} s={18} w={600}>OUT — MIDI — IN</T>
    <T x={600} y={36} s={18} w={700}>USB</T><path d="M570 60h60v54h-60z" fill="#a9aaa9" stroke="#0c0d0f" stroke-width={2} /><path d="M578 76l8-9h28l8 9v31h-44z" fill="#0c0d0f" /><rect x={588} y={82} width={24} height={14} fill="#3a3c42" />
    <T x={634} y={46} s={11} a="start">DIRECT</T><T x={702} y={30} s={11}>SEND</T><path d="M652 55v17h8M696 38v34h-8" fill="none" stroke={INK} /><rect x={660} y={68} width={28} height={20} fill="#0a0b0d" stroke="#4b4e55" /><rect x={676} y={70} width={9} height={24} fill="#4b4e55" /><T x={674} y={128} s={14} w={600}>CONNECTION</T>
    <Phono x={757} n="R" /><Phono x={819} n="L" /><T x={788} y={132} s={16} w={600}>LINE OUT</T><Phono x={883} n="R" /><Phono x={945} n="L" /><T x={914} y={132} s={16} w={600}>LINE IN</T>
    <Rings at={{ power: [155, 66, 74, 44], dc: [259, 63, 50, 50], usb: [570, 60, 60, 54] }} mark={mark} size={22} above={-28} />
  </svg>
);
