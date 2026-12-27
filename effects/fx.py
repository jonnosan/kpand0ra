"""Check, hear and pack effects for a KP3+ with the kpand0ra add-on 1.04-M4. No KP3+ needed; nothing here sends anything. See README.md.

    python fx.py check examples/first.py [NAME]            does it fit, does it behave?
    python fx.py hear  examples/first.py NAME [options]    a WAV: two bars dry, four with the pad held, two let go
    python fx.py list  examples/first.py NAME              the instructions
    python fx.py pack  examples/first.py NAME --program 104 [--place 0]      a .syx file for the unit
    python fx.py card  examples/dub.py dark_echo=104 tide=105 [--tail]        up to 8 of them in 00.syx, for the SD card (add-on 1.04-M4)"""
import argparse
import binascii
import importlib.util
import re
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from fxsim import Sim, release_echo
from kit55 import BEAT, BPM, ORG, PADX, PADY, ROOM, TOUCH, Kit

SR, MOST = 48000, 960
STOCK = 449                                                 # instructions a frame of KORG's own Slice Loop, for comparison


def effects(path):
    spec = importlib.util.spec_from_file_location("effects_file", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    for f in mod.EFFECTS:                                   # what the unit shows: from the file's NAMES, or made of the function's name
        plain = re.sub(r"[^0-9A-Za-z]", "", f.__name__) or "FX"
        f.names = names(*getattr(mod, "NAMES", {}).get(f.__name__, (plain[:4], re.sub(r"[^0-9A-Za-z]+", " ", f.__name__).strip().title()[:10] or "FX")))
    return {f.__name__: f for f in mod.EFFECTS}


def names(shows, lights):
    """As the unit takes them: `shows` for its display, up to 4 of 0-9 A-Z a-z - _ and space, a dot after any; `lights` runs over the pad, up to 10 characters"""
    m = re.findall(r"([-_ 0-9A-Za-z])(\.?)", shows)
    if "".join(a + b for a, b in m) != shows or not shows.strip(" .") or len(m) > 4 or not re.fullmatch(r"[ -~]{1,10}", lights):
        raise ValueError(f"NAMES: {shows!r}, {lights!r}: 1 to 4 of 0-9 A-Z a-z - _ and space, a dot after any; then 1 to 10 plain characters")
    return "".join(a for a, _ in m).ljust(4).encode() + bytes([sum(8 >> i for i, (_, b) in enumerate(m) if b)]) + lights.encode().ljust(10, b"\0")


def built(f):
    k = Kit()
    f(k)
    return k


def unit(k, bpm=120., x=0., y=0., touch=0, junk=0):
    """The simulated chip with this effect in it"""
    s, w, b = Sim(k.text(), junk=junk), k.words(), round(28_800_000 / (bpm * 10))
    s.mem[ORG:ORG + len(w)] = w
    s.lib.chip(0x4000)
    s.data({PADX: round(x * 127), PADY: round(y * 127), TOUCH: touch, BPM: round(bpm * 10), BEAT: b >> 16, BEAT + 1: b})
    return s


def loop(n, bpm):
    """A kick, an off-beat hat and a minor chord, made here"""
    beat, x = SR * 60 / bpm, np.zeros((n, 2))
    t, rng = np.arange(SR // 2) / SR, np.random.default_rng(3)
    kick = np.sin(2 * np.pi * (48 * t + 5.5 * (1 - np.exp(-t * 38)))) * np.exp(-t * 11) * .5
    hat = np.diff(rng.standard_normal(len(t) + 1)) * np.exp(-t * 45) * .04
    chord = sum(np.sin(2 * np.pi * f * h * t) / h ** 1.5 for f in (220, 261.6, 329.6, 392) for h in range(1, 6)) * np.exp(-t * 9) * np.minimum(t / .003, 1) * .06
    for i in range(int(n / beat) + 1):
        for at, sound, on in ((i, kick, True), (i + .5, hat, True), (i + .5, chord, i % 4 == 1), (i + .75, chord, i % 4 == 2)):
            a = int(at * beat)
            if on and a < n:
                x[a:a + len(t)] += sound[:max(0, n - a), None]
    return x


def read(path):
    with wave.open(path) as w:
        c, b = w.getnchannels(), w.getsampwidth()
        if w.getframerate() != SR or b not in (2, 3):
            sys.exit("a WAV of 48,000 Hz and 16 or 24 bits, please")
        raw = np.frombuffer(w.readframes(w.getnframes()), np.uint8).reshape(-1, c, b)
    v = sum(raw[:, :, i].astype(np.int32) << 8 * (4 - b + i) for i in range(b)) / 2 ** 31
    return np.stack([v[:, 0], v[:, -1]], 1)


def save(path, x):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def check(f):
    """[(what, fine, detail)]"""
    k = built(f)
    rng, out = np.random.default_rng(1), []
    loud = rng.standard_normal((SR * 4, 2)) * .2
    out.append(("fits", len(k.words()) <= MOST and k.free <= ROOM, f"{len(k.words())} of {MOST} words, {k.free} of {ROOM} of state"))
    if not out[0][1]:
        return out                                          # the rest would run into other memory
    try:
        q = np.abs(unit(k, x=.5, y=.5).run(loud)).max()
        out.append(("silent until touched", q < 1e-3, f"{q:.4f}"))
        a, b = (unit(k, x=.5, y=.5, touch=1, junk=j).run(loud * 0) for j in (0, 0x7000))
        out.append(("old memory isn't heard", np.abs(a - b).max() < 1e-3, f"{np.abs(a - b).max():.4f}"))
        stops = most = 0
        for x, y in ((0, 0), (0, 1), (1, 0), (1, 1), (.5, .5)):
            s = unit(k, x=x, y=y, touch=1)
            stops, most = max(stops, (np.abs(s.run(np.tile(loud, (2, 1)))) > .999).mean()), max(most, s.per_frame)
        out.append(("doesn't run away", stops < .02, f"{stops:.2%} of the time at full scale, in the pad's worst corner"))
        rest = 0
        for x, y in ((0, 0), (0, 1), (1, 0), (1, 1), (.5, .5)):         # played, let go, then 40 s of nothing: what is left?
            o = unit(k, x=x, y=y).run(np.concatenate([loud, np.zeros((SR * 40, 2))]), [(0, TOUCH, 1), (SR * 3, TOUCH, 0)])
            rest = max(rest, np.abs(o[-SR:]).max())
        out.append(("goes quiet again", rest < 2e-4, f"{rest:.6f}, 40 seconds after the sound stopped"))
        ev = [e for at in range(0, SR * 4, 700) for e in ((at, PADX, int(rng.integers(128))), (at, PADY, int(rng.integers(128))), (at, TOUCH, int(rng.random() < .7)))]
        for bpm in (20, 120, 300):
            s = unit(k, bpm)
            s.run(loud * 4, ev)
            most = max(most, s.per_frame)
        out.append(("stays in its memory", True, "loud noise, a hand all over the pad, 20 to 300 BPM"))
        out.append(("not too much work", most < 600, f"{most:.0f} instructions a frame; KORG's Slice Loop has {STOCK}"))
    except RuntimeError as e:
        out.append(("stays in its memory", False, str(e)))
    return out


def hear(f, a):
    beat = SR * 60 / a.bpm
    bar = round(4 * beat)
    n = 8 * bar
    x = np.zeros((n, 2))
    src = read(a.song)[int(a.start * SR):][:n] if a.song else loop(n, a.bpm)
    x[:len(src)] = src
    ramp = np.clip((np.arange(n) - 2 * bar) / (4 * bar), 0, 1)
    ev = [(0, TOUCH, 0), (2 * bar, TOUCH, 1), (6 * bar, TOUCH, 0)]
    for at in range(0, n, 480):
        ev += [(at, PADX, round((a.x[0] + (a.x[-1] - a.x[0]) * ramp[at]) * 127)), (at, PADY, round((a.y[0] + (a.y[-1] - a.y[0]) * ramp[at]) * 127))]
    s = unit(built(f), a.bpm, a.x[0], a.y[0])
    wet = s.run(x, sorted(ev, key=lambda e: e[0]))
    if a.release is not None:
        wet = release_echo(wet, 6 * bar, a.bpm, a.release)
    up = np.ones(n)
    up[2 * bar:6 * bar] = 0                                 # with the pad up, the KP3+ itself passes the sound
    y = wet + x * np.convolve(up, np.ones(384) / 384)[:n, None]
    save(a.out or f"{f.__name__}.wav", y)
    print(f"{a.out or f.__name__ + '.wav'}: peak {np.abs(y).max():.2f}, {s.per_frame:.0f} instructions a frame")


def pack7(b):
    """KORG's 7 bytes in 8: the high bits first, the first byte's lowest"""
    return b"".join(bytes([sum((v >> 7) << i for i, v in enumerate(p)), *(v & 0x7F for v in p)]) for p in (b[i:i + 7] for i in range(0, len(b), 7)))


def request(op, seq, address, data):
    body = bytes([op, seq & 0x7F]) + address.to_bytes(4, "big") + len(data).to_bytes(2, "big") + data
    return b"\xf0\x42\x21\x72\x7f\x4c" + pack7(body + binascii.crc_hqx(body, 0xFFFF).to_bytes(2, "big")) + b"\xf7"


def messages(words, program, place=0, tail=False, names=b""):
    """Pieces of 32 words (op 4), then the commit (op 5) with a CRC-16 of them all, and the names. tail: it sounds on after the pad is let go"""
    if not (0 <= program < 150 and 0 <= place < 8 and 0 < len(words) <= MOST):
        raise ValueError("program 0-149, place 0-7, at most 960 words")
    code = b"".join(w.to_bytes(2, "big") for w in words)
    code += b"\x20" * (-len(code) % 64)
    n = len(code) // 64
    out = [request(4, i, place * 0x400 + 32 * i, code[64 * i:64 * i + 64]) for i in range(n)]
    return [*out, request(5, n, place, bytes([program, n | tail << 7]) + binascii.crc_hqx(code, 0xFFFF).to_bytes(2, "big") + names)]


CARD_MAX = 0x8000                                           # bytes; the unit leaves a longer file alone


def card(fx, wanted, tail=False):
    """What goes in 00.syx: name=program for each effect, each in a place of its own"""
    pairs = [w.rpartition("=")[::2] for w in wanted]
    if not 0 < len(pairs) <= 8:
        raise ValueError("1 to 8 effects")
    for name, program in pairs:
        if name not in fx or not program.isascii() or not program.isdigit():
            raise ValueError(f"{name}={program}: write NAME=PROGRAM. Effects here: " + ", ".join(fx))
    if len({int(p) for _, p in pairs}) < len(pairs):
        raise ValueError("two effects can't take the place of the same program")
    out = b"".join(b"".join(messages(built(fx[n]).words(), int(p), i, tail, fx[n].names)) for i, (n, p) in enumerate(pairs))
    if len(out) > CARD_MAX:
        raise ValueError(f"{len(out):,} bytes: too long for the unit, at most {CARD_MAX:,}")
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("do", choices=("check", "hear", "list", "pack", "card"))
    p.add_argument("file")
    p.add_argument("name", nargs="?")
    p.add_argument("more", nargs="*", help="card: more NAME=PROGRAM")
    p.add_argument("--song", help="a WAV, 48 kHz; without it a loop made here")
    p.add_argument("--start", type=float, default=0, help="seconds into the song")
    p.add_argument("--bpm", type=float, default=122)
    p.add_argument("-x", type=float, nargs="+", default=[.5], help="the pad's X, 0-1, or from and to")
    p.add_argument("-y", type=float, nargs="+", default=[.2, 1], help="the same for Y")
    p.add_argument("--program", type=int, help="the program it is played in place of, 0-149 as on the display")
    p.add_argument("--place", type=int, default=0, help="one of 8 in the unit's memory")
    p.add_argument("--release", type=int, choices=range(128), metavar="0-127", help="hear: KORG's FX RELEASE echo at this depth in place of the effect's own tail")
    p.add_argument("--tail", action="store_true", help="pack, card: the effect keeps its own tail when the pad is let go")
    p.add_argument("-o", "--out")
    a = p.parse_args()
    fx = effects(a.file)
    if a.do == "card":
        try:
            raw = card(fx, [a.name or "", *a.more], a.tail)
        except ValueError as e:
            sys.exit(str(e))
        out = Path(a.out or "00.syx")
        out.write_bytes(raw)
        print(f"{out}: {len(raw):,} bytes. Put it in the card's root folder, not in a folder, as 00.syx")
        return 0
    if a.more:
        sys.exit("one effect at a time; only card takes more")
    if a.name and a.name not in fx or not a.name and a.do != "check":
        sys.exit("effects here: " + ", ".join(fx))
    if a.do == "check":
        bad = 0
        for name in [a.name] if a.name else fx:
            print(name)
            for what, fine, detail in check(fx[name]):
                bad += not fine
                print(f"  {'ok ' if fine else 'NO '} {what}: {detail}")
        return bool(bad)
    if a.do == "hear":
        hear(fx[a.name], a)
    elif a.do == "list":
        print(built(fx[a.name]).text(), end="")
    else:
        if a.program is None:
            sys.exit("--program: which one shall it take the place of?")
        m = messages(built(fx[a.name]).words(), a.program, a.place, a.tail, fx[a.name].names)
        out = Path(a.out or f"{a.name}.syx")
        out.write_bytes(b"".join(m))
        print(f"{out}: {len(m)} messages, {out.stat().st_size:,} bytes. Wait for the unit's answer to each before the next")
    return 0


if __name__ == "__main__":
    sys.exit(main())
