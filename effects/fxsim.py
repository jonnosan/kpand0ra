"""Hear an effect without a KP3+: its listing (asm55's format) turned into C, instruction by instruction, and run on audio.

    from fxsim import Sim; s = Sim(kit.text()); s.data({...}); out = s.run(sound, events)      fx.py does it for you

The C has the C55x state the effects are allowed to count on (40-bit accumulators saturated at 32 bits, SXMD, FRCT, SATD; M40 off) and stops the
program (exit 3) at an odd dbl() address, an access outside `ring`, or a high part left in an XAR (the kernel gives and wants them 0). Unknown instructions stop the build. It counts instructions, not
the chip's cycles, and knows nothing of its pipeline or of how long the big memory takes to answer."""
import ctypes
import hashlib
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np

import asm55

HEAD = """
#include <stdint.h>
#include <string.h>
typedef int64_t L;
static uint16_t m[1<<23]; static L ac[4], t0, ar[8]; static uint32_t lo, hi, low=0x3000; static int bad; static int64_t steps;
static L sat(L v){ return v>2147483647LL?2147483647LL:v<-2147483648LL?-2147483648LL:v; }
static int ok(L a){ if(a>=0&&(a<low||(a>=lo&&a<hi))) return 1; bad=1; return 0; }
static L r1(L a){ return ok(a)?(int16_t)m[a]:0; }
static L r2(L a){ if(a&1) bad=2; return ok(a)&&ok(a+1)?(int32_t)((uint32_t)m[a]<<16|m[a+1]):0; }
static void w1(L a,L v){ if(ok(a)) m[a]=(uint16_t)v; }
static void w2(L a,L v){ if(a&1) bad=2; if(ok(a)&&ok(a+1)){ m[a]=(uint16_t)(v>>16); m[a+1]=(uint16_t)v; } }
uint16_t *mem(void){ return m; }
void ring(uint32_t a,uint32_t b){ lo=a; hi=b; }
void chip(uint32_t a){ low=a; }
int64_t count(void){ return steps; }
static void one(void);
int run(int n,const int32_t *in,int32_t *out,uint32_t src,uint32_t bus,uint32_t data,uint32_t work,int ne,const int32_t *ev){
  int e=0; bad=0; steps=0;
  for(int i=0;i<n;i++){
    while(e<ne&&ev[3*e]<=i){ m[ev[3*e+1]]=(uint16_t)ev[3*e+2]; e++; }
    for(int c=0;c<2;c++){ m[src+2*c]=(uint16_t)(in[2*i+c]>>16); m[src+2*c+1]=(uint16_t)in[2*i+c]; }
    ar[2]=data; ar[3]=work; for(int k=0;k<4;k++) ac[k]=0x5A5A5A; ar[0]=ar[1]=ar[4]=ar[5]=ar[6]=ar[7]=0x5A5A; t0=0x5A5A;
    one(); for(int k=0;k<8;k++) if(ar[k]>>16) bad=3; if(bad) return -(i+1);
    for(int c=0;c<2;c++) out[2*i+c]=(int32_t)((uint32_t)m[bus+2*c]<<16|m[bus+2*c+1]);
  } return 0; }
static void one(void){
"""


def ea(x):
    """C for an address and what follows the access: (expression, after-code with N = how far one step goes)."""
    r = re.fullmatch(r"\*ar(\d)([+-]?)(?:\((0x\w+)\))?", x)
    if not r:
        raise ValueError(x)
    k = int(r[3], 16) if r[3] else 0
    return f"ar[{r[1]}]+{k - ((k & 0x8000) << 1)}", {"": "", "+": f"ar[{r[1]}]+=N;", "-": f"ar[{r[1]}]-=N;"}[r[2]]


def load(x):
    d = x.startswith("dbl(")
    a, then = ea(x[4:-1] if d else x)
    return f"{'r2' if d else 'r1'}({a})", then.replace("N", "2" if d else "1")


def reg(x):
    return "t0" if x == "t0" else f"ac[{x[2]}]" if x.startswith("ac") else f"ar[{x.lstrip('xar')}]"


def cond(c):
    x, op, _ = c.split(" ")
    return f"{reg(x)} {op} 0"


def num(x):
    return int(x.lstrip("#").split(" ")[0], 16)


def c_of(text, target):
    op, _, rest = text.partition(" ")
    p = rest.split(", ")
    if op in ("ret", "nop"):
        return "return;" if op == "ret" else ";"
    if op == "bcc":
        return f"if({cond(p[1])}) goto L_{target};"
    if op == "amar":
        if len(p) == 1:
            return ea(p[0])[1].replace("N", "1")
        return f"{reg(p[1])}={int(p[0][2:-1], 16) if p[0].startswith('*(') else ea(p[0])[0]};"
    if op == "mov":
        a, b = p
        then = ""
        if a.startswith("0x") and a.endswith("<< #16"):
            v = f"{num(a) - ((num(a) & 0x8000) << 1)}*65536LL"
        elif a.endswith("<< #16"):
            v, then = load(a.split(" ")[0])
            v += "*65536"
        elif a.startswith("hi("):
            v = f"({reg(a[3:-1])}>>16)"
        elif "*" in a:
            v, then = load(a)
        else:
            v = str(num(a)) if a.startswith("0x") else reg(a)
        if "*" in b:
            d = b.startswith("dbl(")
            at, late = ea(b[4:-1] if d else b)
            return f"{{L v={v};{then} {'w2' if d else 'w1'}({at},v);{late.replace('N', '2' if d else '1')}}}"
        if b.startswith("xar"):
            v = f"({v})&0x7FFFFF"
        elif b == "t0":
            v = f"(int16_t)({v})"
        return f"{{L v={v};{then} {reg(b)}=v;}}"
    if op in ("add", "sub", "and"):
        then = ""
        if p[0].startswith("0x"):
            v = str(num(p[0]) - ((num(p[0]) & 0x8000) << 1 if "<<" in p[0] else 0)) + ("*65536LL" if "<< #16" in p[0] else "")
        elif "*" in p[0]:
            v, then = load(p[0])
        else:
            v = reg(p[0])
        s = {"add": "+", "sub": "-", "and": "&"}[op]
        return f"{{L v={v};{then} {reg(p[-1])}=sat({reg(p[1])}{s}v);}}"
    if op == "neg":
        return f"{reg(p[-1])}=sat(-{reg(p[0])});"
    if op == "abs":
        return f"{reg(p[-1])}=sat({reg(p[0])}<0?-{reg(p[0])}:{reg(p[0])});"
    if op in ("min", "max"):
        return f"if({reg(p[0])}{'<' if op == 'min' else '>'}{reg(p[1])}) {reg(p[1])}={reg(p[0])};"
    if op == "sfts":
        k = int(p[1].lstrip("#"), 0)
        k -= (k & 0x20) << 1 if p[1].startswith("0x") else 0
        return f"{reg(p[-1] if len(p) == 3 else p[0])}=" + (f"sat({reg(p[0])}*{1 << k}LL);" if k > 0 else f"{reg(p[0])}>>{-k};")
    if op == "mpym":
        v, then = load(p[0])
        return f"{{L v={v};{then} {reg(p[-1])}=sat(v*({reg(p[1])}>>16)*2);}}"
    if op in ("macm", "masm"):
        v, then = load(p[0])
        return f"{{L v={v};{then} {reg(p[-1])}=sat({reg(p[-1])}{'+' if op == 'macm' else '-'}sat(v*({reg(p[1])}>>16)*2));}}"
    if op == "mpyk":
        return f"{reg(p[-1])}=sat({num(p[0]) - ((num(p[0]) & 0x8000) << 1)}LL*({reg(p[1])}>>16)*2);"
    raise ValueError(f"no C for: {text}")


def source(text):
    names = {}
    at = 0
    for line in filter(str.strip, text.splitlines()):
        r = re.fullmatch(r"(\w+:)?\s*([0-9A-F]+)(?:>(\w+))?\s+(.*?)\s*(?:;.*)?", line)
        if r[1]:
            names[at] = r[1][:-1]
        at += len(r[2]) // 2 + (0 if not r[3] else 2 if r[2].startswith("6D") else 1)
    out, skip = [], ""
    for at, raw, t in asm55.assemble(text):
        target = t.split(" ")[1].rstrip(",") if t.startswith("bcc") else None
        prefix = f"if({cond(t.partition(' ')[2])}) " if t.startswith("xcc") else \
            f"for(int r=0;r<={num(t.split(' ')[1])};r++) " if t.startswith("rpt ") else None
        c = c_of(t.replace("|| ", ""), target) if prefix is None else None
        lab = f"L_{names[at]}: " if at in names else ""
        if c is None:
            assert not skip
            skip = prefix
            out.append(f"{lab};steps++;")
        else:
            out.append(f"{lab}steps++; {skip}{{{c}}}")
            skip = ""
    return HEAD + "\n".join(out) + "\n}\n"


class Sim:
    """One effect in a slot: SDRAM ring of `size` words at 0x8000, data block 0x0800, work RAM 0x1200, input 0x1C52, bus 0x1CB2."""

    def __init__(self, text, size=0x88000, junk=0, fast=True):
        c = source(text)
        d = Path(tempfile.gettempdir()) / f"fxsim-{hashlib.sha256(c.encode()).hexdigest()[:16]}"
        d.mkdir(exist_ok=True)
        lib = d / "fx.so"
        if not lib.exists():
            (d / "fx.c").write_text(c)
            tmp = d / f"fx-{id(self)}.so"
            subprocess.run(["cc", "-O2", "-fwrapv", "-w", "-shared", "-fPIC", "-o", str(tmp), str(d / "fx.c")], check=True)
            tmp.rename(lib)
        self.dir = tempfile.TemporaryDirectory()                                   # its own copy: the state is static
        mine = Path(self.dir.name) / "fx.so"
        mine.write_bytes(lib.read_bytes())
        self.lib = ctypes.CDLL(str(mine))
        self.lib.mem.restype = ctypes.POINTER(ctypes.c_uint16)
        self.lib.count.restype = ctypes.c_int64
        self.mem = np.ctypeslib.as_array(self.lib.mem(), (1 << 23,))
        self.mem[0x8000:0x8000 + size] = junk
        self.lib.ring(0x8000, 0x8000 + size)
        self.data({0: 0x1C52, 0x26: 0x1CB2, 0x1A: size >> 16, 0x1B: size & 0xFFFF, 0x1E: 0, 0x1F: 0x8000})

    def data(self, words):
        for a, v in words.items():
            self.mem[0x0800 + a] = v & 0xFFFF

    def run(self, x, events=()):
        """x: float (frames, 2), full scale 1. events: (frame, data word, value) in order of time. Returns float (frames, 2)."""
        x = np.ascontiguousarray(np.clip(np.round(np.asarray(x) * 2 ** 31), -2 ** 31, 2 ** 31 - 1).astype(np.int32))
        out = np.zeros_like(x)
        ev = np.array([[f, 0x0800 + a, v & 0xFFFF] for f, a, v in events], dtype=np.int32).reshape(-1, 3)
        p = ctypes.POINTER(ctypes.c_int32)
        r = self.lib.run(len(x), x.ctypes.data_as(p), out.ctypes.data_as(p), 0x1C52, 0x1CB2, 0x0800, 0x1200, len(ev), ev.ctypes.data_as(p))
        if r:
            raise RuntimeError(f"stopped at frame {-r - 1}: an address outside the ring, an odd one, or an XAR left high")
        self.per_frame = self.lib.count() / len(x)
        return out / 2 ** 31


def release_echo(out, let_go, bpm=145.3, depth=50):
    """What KORG's FX RELEASE makes of an effect's output once the pad is let go (at frame `let_go`), when it is on for the program and the effect
    isn't marked to keep its own tail: the effect is cut, and the last half beat repeats, each time quieter by the program's depth (0-127).
    The time is the unit's own tempo's. From the 1.04 code (0xCE56, 0xD85A); time and gain measured on a unit at 145.3 BPM and depth 50."""
    half = 7_200_000 // round(bpm * 10) * 2
    while half >= 0x11FFF:
        half //= 2
    gain = depth * depth * 0x7FFF // 0x3F01 / 32768
    y = np.array(out, float)
    for a in range(let_go, len(y), half):
        n = min(half, len(y) - a)
        y[a:a + n] = gain * y[a - half:a - half + n] if a >= half else 0
    return y
