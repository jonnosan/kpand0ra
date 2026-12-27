"""Building blocks for KP3+ effects: a C55x assembler for the few instruction forms they use, and filters, echo taps, slow sines, noise on top of it.

An effect is a function that calls these on a `Kit`; `Kit.text()` is a listing in asm55's format, so fxsim.py runs it, 
and asm55.words() gives what is loaded. Every byte form here was listed by decoding all register combinations with radare2.

Conventions: signals are 32-bit at half scale (room for sums; the end doubles them and saturates). State is in work RAM from 0x1240, by name, zero at the
start. xar4 = the state, xar5 = tables, xar6 = the big memory, ac0-ac3 and t0 free. Effects run at word 0x3040 only (their tables are absolute).
The add-on (1.04-M2) keeps these words of the data block up to date: PADX, PADY 0-127, BPM x 10, BEAT = frames in a beat (32 bits)."""
import asm55

IN, OUT, SIZE, BASE, TOUCH = 0x00, 0x26, 0x1A, 0x1E, 0x2E
PADX, PADY, BPM, BEAT = 0xF0, 0xF1, 0xF2, 0xF4
ORG, STATE, ROOM = 0x3040, 0x1240, 0xC0
CODE = {r: i for i, r in enumerate(["ac0", "ac1", "ac2", "ac3", "t0", "t1", "t2", "t3", "ar0", "ar1", "ar2", "ar3", "ar4", "ar5", "ar6", "ar7"])}
OPS = {"mov": 0x22, "add": 0x24, "sub": 0x26, "max": 0x2E, "min": 0x30, "abs": 0x32, "neg": 0x34}
SMALL = {"mov": 0x3C, "add": 0x40, "sub": 0x42}
COND = {"== 0": 0, "!= 0": 1, "< 0": 2, "<= 0": 3, "> 0": 4, ">= 0": 5}
ONE = 0x7FFF


def q15(v):
    return max(-32768, min(32767, round(v * 32768)))


class Kit:
    def __init__(self):
        self.rows, self.at, self.free, self.n, self.tables = [], {}, 0, 0, []

    # --- assembler
    def row(self, code, text, target=None):
        self.rows.append([None, code, target, text])

    def label(self, name=None):
        self.n += 1
        return name or f"l{self.n}"

    def here(self, name):
        self.rows.append([name, None, None, None])

    def var(self, name, words=2):
        """The state's offset of a name; two words, even, unless said."""
        if name not in self.at:
            self.free += self.free % 2 if words > 1 else 0
            self.at[name] = self.free
            self.free += words
        return self.at[name]

    def place(self, m):
        """'name', 'name.lo', ('ar2', k) or ('ar5', 0), ('ar5', '+') -> (byte, extra hex, text)"""
        if isinstance(m, str):
            m = ("ar4", self.var(m[:-3]) + 1 if m.endswith(".lo") else self.var(m))
        r, k = m
        n = int(r[2])
        if k == "+":
            return n << 5 | 3, "", f"*{r}+"
        return (n << 5 | 1, "", f"*{r}") if k == 0 else (n << 5 | 0x0D, f"{k:04X}", f"*{r}(0x{k:04X})")

    def mem(self, op, m, tail, text):
        b, k, t = self.place(m)
        self.row(f"{op:02X}{b:02X}{'' if tail is None else f'{tail:02X}'}{k}", text.format(t))

    def ld(self, m, ac):
        self.mem(0xED, m, 0x08 | CODE[ac] << 4, f"mov dbl({{}}), {ac}")

    def st(self, ac, m):
        self.mem(0xEB, m, 0x08 | CODE[ac] << 4, f"mov {ac}, dbl({{}})")

    def addm(self, m, ac, to=None, sub=False):
        to = to or ac
        self.mem(0xED, m, CODE[ac] << 6 | CODE[to] << 4 | 2 * sub, f"{'sub' if sub else 'add'} dbl({{}}), {ac}" + (f", {to}" if to != ac else ""))

    def subm(self, m, ac, to=None):
        self.addm(m, ac, to, True)

    def ldw(self, m, r):
        self.mem(0xA0 | CODE[r], m, None, f"mov {{}}, {r}")

    def stw(self, r, m):
        self.mem(0xC0 | CODE[r], m, None, f"mov {r}, {{}}")

    def ldh(self, m, ac):
        self.mem(0xB0 | CODE[ac], m, None, f"mov {{}} << #16, {ac}")

    def sth(self, ac, m):
        self.mem(0xBC | CODE[ac], m, None, f"mov hi({ac}), {{}}")

    def mul(self, m, ac, to=None, op="mpym"):
        """to = ac's high word x the word at m (as Q31); macm / masm add to or take from `to`."""
        to = to or ac
        self.mem(0xD3 if op == "mpym" else 0xD2, m, CODE[to] << 4 | (op == "masm") << 2 | CODE[ac], f"{op} {{}}, {ac}" + (f", {to}" if to != ac else ""))

    def mulk(self, v, ac, to=None):
        to, k = to or ac, (q15(v) if isinstance(v, float) else v) & 0xFFFF
        self.row(f"79{k:04X}{CODE[ac] << 6 | CODE[to] << 4:02X}", f"mpyk 0x{k:04X}, {ac}" + (f", {to}" if to != ac else ""))

    def k(self, v, ac):
        """ac = v, a fraction of full scale"""
        k = q15(v) & 0xFFFF
        self.row(f"7A{k:04X}{0x0A | CODE[ac] << 4:02X}", f"mov 0x{k:04X} << #16, {ac}")

    def addk(self, v, ac, to=None, sub=False):
        to, k = to or ac, q15(v) & 0xFFFF
        self.row(f"7A{k:04X}{CODE[ac] << 6 | CODE[to] << 4 | 2 * sub:02X}", f"{'sub' if sub else 'add'} 0x{k:04X} << #16, {ac}" + (f", {to}" if to != ac else ""))

    def subk(self, v, ac, to=None):
        self.addk(v, ac, to, True)

    def small(self, op, v, r):
        self.row(f"{SMALL[op]:02X}{v << 4 | CODE[r]:02X}", f"{op} 0x{v:X}, {r}")

    def reg(self, op, a, b):
        self.row(f"{OPS[op]:02X}{CODE[a] << 4 | CODE[b]:02X}", f"{op} {a}" + (f", {b}" if op == "mov" or a != b else ""))

    def sh(self, n, ac, to=None):
        """ac x 2^n"""
        to = to or ac
        self.row(f"10{CODE[to] << 6 | CODE[ac] << 4 | 5:02X}{n & 0x3F:02X}", f"sfts {ac}, 0x{n & 0x3F:02X}" + (f", {to}" if to != ac else ""))

    def andk(self, v, a, b):
        self.row(f"7D{v:04X}{CODE[a] | CODE[b] << 4:02X}", f"and 0x{v:04X}, {a}, {b}")

    def when(self, c):
        r, op = c.split(" ", 1)
        self.row(f"96{COND[op] << 4 | CODE[r]:02X}", f"xcc {c}")

    def go(self, c, label):
        r, op = c.split(" ", 1)
        self.row(f"6D{COND[op] << 4 | CODE[r]:02X}", f"bcc {label}, {c}", label)

    def table(self, words):
        """xar5 = a table of these words behind the code"""
        self.tables.append(list(words))
        self.rows.append([None, "EC31DE000000", None, ("table", len(self.tables) - 1)])

    def far(self, ac):
        self.row(f"90{CODE[ac] << 4 | 0xE:02X}", f"mov {ac}, xar6")

    # --- blocks. "in ac" = in place; every one names what else it uses
    def lp(self, s, a, ac):
        """One-pole low-pass in ac, state s; a = a number, or the name of a word."""
        self.subm(s, ac)
        self.mulk(a, ac) if isinstance(a, (float, int)) else self.mul(a, ac)
        self.addm(s, ac)
        self.st(ac, s)

    def hp(self, s, a, ac, tmp):
        self.reg("mov", ac, tmp)
        self.lp(s, a, tmp)
        self.reg("sub", tmp, ac)

    def soft(self, ac, tmp):
        """v - 4/27 v^3, flat from 1.5 (at half scale)"""
        self.k(.75, tmp)
        self.reg("min", tmp, ac)
        self.k(-.75, tmp)
        self.reg("max", tmp, ac)
        self.sth(ac, "cube")
        self.mul("cube", ac, tmp)
        self.mul("cube", tmp)
        self.mulk(.5926, tmp)
        self.reg("sub", tmp, ac)

    def sine(self, s, ac, tmp, hz=None, quarter=False):
        """ac = a sine; its phase s runs at hz (None: leave it), `quarter` = a quarter turn on. A parabola, set right to 0.1 %"""
        self.ld(s, ac)
        if hz is not None:
            if isinstance(hz, float):
                self.addstep(hz / 48000, ac)
            else:
                self.addm(hz, ac)
            self.wrap(ac, tmp)
            self.st(ac, s)
        if quarter:
            self.addk(.25, ac)
            self.wrap(ac, tmp)
        self.reg("abs", ac, tmp)
        self.reg("neg", tmp, tmp)
        self.addk(.5, tmp)
        self.sth(tmp, "cube")
        self.mul("cube", ac)
        self.sh(4, ac)
        self.reg("abs", ac, tmp)
        self.sth(tmp, "cube")
        self.mul("cube", ac, tmp)
        self.mulk(.775, ac)
        self.mulk(.225, tmp)
        self.reg("add", tmp, ac)

    def addstep(self, turns, ac):
        """A phase step too small for a high word: 16 bits, unsigned below 0x8000, added whole."""
        v = round(turns * 2 ** 31)
        assert v < 0x7FFF0000
        if v < 0x8000:
            self.row(f"70{v:04X}{CODE[ac] << 6 | CODE[ac] << 4:02X}", f"add 0x{v:04X} << 0x0, {ac}")
        else:
            self.addk(v / 2 ** 31, ac)

    def inward(self, ac):
        """Before the high word of ac is used in a loop: a step of 16 bits up if it is below 0, so that it is cut towards 0. Cut downwards, as it comes, the
        loss piles up in the loop: a standing offset that never dies"""
        for _ in range(2):
            self.when(f"{ac} < 0")
            self.addstep(0x7FFF / 2 ** 31, ac)

    def wrap(self, ac, tmp):
        """phase in -1/2 .. 1/2 (it moves less than 1/2 at a time)"""
        self.subk(.5, ac, tmp)
        self.when(f"{tmp} >= 0")
        self.subk(.5, tmp, ac)
        self.addk(.5, ac, tmp)
        self.when(f"{tmp} < 0")
        self.addk(.5, tmp, ac)

    def noise(self, ac):
        """ac = white noise at full scale: x[n] = x[n-5] + x[n-17], 16 bits. Uses t0, xar5"""
        self.var("dice", 17)
        ok, seeded = self.label(), self.label()
        self.ldw("die", "t0")
        self.row(f"EC8DDE{self.at['dice']:04X}", f"amar *ar4(0x{self.at['dice']:04X}), xar5")
        self.reg("add", "t0", "ar5")
        self.ldw(("ar5", 0), ac)
        self.small("sub", 5, "ar5")
        self.small("sub", 5, "t0")
        self.when("t0 < 0")
        self.addsmall(17, "ar5")
        self.ldw(("ar5", 0), "t0")
        self.reg("add", "t0", ac)
        self.ldw("die", "t0")
        self.go("t0 != 0", ok)
        self.row(f"70{0x3619:04X}{CODE[ac] << 6 | CODE[ac] << 4:02X}", f"add 0x3619 << 0x0, {ac}")     # never stuck at 0
        self.here(ok)
        self.row(f"EC8DDE{self.at['dice']:04X}", f"amar *ar4(0x{self.at['dice']:04X}), xar5")
        self.reg("add", "t0", "ar5")
        self.stw(ac, ("ar5", 0))
        self.ldh(("ar5", 0), ac)
        self.small("add", 1, "t0")
        self.stw("t0", "die")
        self.small("sub", 15, "t0")
        self.small("sub", 2, "t0")
        self.go("t0 < 0", seeded)
        self.small("mov", 0, "t0")
        self.stw("t0", "die")
        self.here(seeded)

    def addsmall(self, v, r):
        self.row(f"7B{v:04X}{CODE[r] << 4 | CODE[r]:02X}", f"add 0x{v:04X}, {r}")

    def addword(self, v, ac):
        self.row(f"70{v:04X}{CODE[ac] << 6 | CODE[ac] << 4:02X}", f"add 0x{v:04X} << 0x0, {ac}")

    def follow(self):
        """ac0 = env = the level of what comes in: up in 5 ms, down in 300"""
        self.ld("mid", "ac0")
        self.reg("abs", "ac0", "ac0")
        self.subm("env", "ac0")
        self.mulk(2, "ac0", "ac1")
        self.when("ac0 > 0")
        self.mulk(.004, "ac0", "ac1")
        self.addm("env", "ac1", "ac0")
        self.st("ac0", "env")

    def start(self):
        """Input at half scale in inl, inr, mid; the pad glides in x, y; g = 0-1 as it is touched; age = frames since the start x 8192"""
        self.row("A841", "mov *ar2, ar0")
        self.ldw(("ar2", OUT), "ar1")
        self.row("EC6DCE0040", "amar *ar3(0x0040), xar4")
        for name, k in (("inl", 0), ("inr", 2)):
            self.ld(("ar0", k), "ac0")
            self.sh(-1, "ac0")
            self.st("ac0", name)
        self.addm("inl", "ac0")
        self.sh(-1, "ac0")
        self.st("ac0", "mid")
        self.ld("age", "ac0")
        self.row("70200000", "add 0x2000 << 0x0, ac0")
        self.st("ac0", "age")
        for name, w in (("x", PADX), ("y", PADY)):
            self.ldh(("ar2", w), "ac0")
            self.sh(8, "ac0")
            self.lp(name, 45, "ac0")
        self.ldw(("ar2", TOUCH), "t0")
        self.small("mov", 0, "ac0")
        self.when("t0 != 0")
        self.k(.9999, "ac0")
        self.lp("g", 85, "ac0")

    def end(self, dry=True):
        """The bus = outl, outr, and the dry sound while the pad is touched"""
        for i, (o, d) in enumerate((("outl", "inl"), ("outr", "inr"))):
            self.ld(o, "ac0")
            if dry:
                self.ld(d, "ac1")
                self.mul("g", "ac1")
                self.reg("add", "ac1", "ac0")
            self.sh(1, "ac0")
            self.st("ac0", ("ar1", 2 * i))
        self.row("EC31EE000000", "amar *(0x000000), xar6")
        self.row("4804", "ret")

    def step(self, word, n, table):
        """t0's word of a table picked by the pad in n steps -> xar5 points at it. Uses ac3, t0"""
        self.ldh(("ar2", word), "ac3")
        self.mulk(n * 256, "ac3")
        self.row("4434", "mov hi(ac3), t0")
        self.table(table)
        self.reg("add", "t0", "ar5")

    def echo_time(self, glide=8):
        """lag = the beat x one of six notes, by pad X; frames x 8192. Uses ac0, ac3, t0, xar5"""
        self.step(PADX, 6, [q15(v / 2) for v in (.25, 1 / 3, .5, .75, 1, 1.5)])
        self.ld(("ar2", BEAT), "ac0")
        self.sh(13, "ac0")
        self.mul(("ar5", 0), "ac0")
        self.sh(1, "ac0")
        fresh = self.label()
        self.ld("lag", "ac3")
        self.go("ac3 != 0", fresh)
        self.st("ac0", "lag")
        self.here(fresh)
        self.lp("lag", glide, "ac0")

    def tap(self, l, r=None):
        """What was recorded ac0 (frames x 8192) ago, between two frames, into l (and r). 0 where nothing was recorded yet. Uses all, xar5, xar6"""
        self.ld("age", "ac3")
        self.subk(1 / 32768, "ac3")                 # 8 frames to spare
        self.reg("sub", "ac0", "ac3")
        self.sth("ac3", "early")
        self.sh(-13, "ac0", "ac3")
        self.sh(13, "ac3", "ac2")
        self.reg("sub", "ac2", "ac0")
        self.sh(18, "ac0")
        self.k(1., "ac1")
        self.reg("sub", "ac0", "ac1")
        self.ldw("early", "t0")
        for a in ("ac0", "ac1"):
            self.when("t0 < 0")
            self.small("mov", 0, a)
        self.sh(1, "ac3")
        self.ld("w", "ac2")
        self.reg("sub", "ac3", "ac2")
        for name in ("new", "old"):
            self.when("ac2 < 0")
            self.addm(("ar2", SIZE), "ac2")
            self.addm(("ar2", BASE), "ac2", "ac3")
            self.far("ac3")
            self.ld(("ar6", 0), "ac3")
            self.st("ac3", name)
            self.small("sub", 2, "ac2")
        for out, half in ((l, ""), (r, ".lo")):
            if out:
                self.mul("new" + half, "ac1", "ac3")
                self.mul("old" + half, "ac0", "ac3", "macm")
                self.st("ac3", out)

    def record(self, l, r=None):
        """The next frame of the ring = l, r (states). Uses ac0-ac2, xar6"""
        self.ld("w", "ac0")
        self.small("add", 2, "ac0")
        self.subm(("ar2", SIZE), "ac0", "ac1")
        self.when("ac1 >= 0")
        self.reg("mov", "ac1", "ac0")
        self.st("ac0", "w")
        self.addm(("ar2", BASE), "ac0")
        self.far("ac0")
        self.ld(l, "ac1")
        self.sth("ac1", ("ar6", 0))
        self.ld(r or l, "ac1")
        self.sth("ac1", ("ar6", 1))

    # --- the listing
    def text(self):
        size = sum(len(c) // 2 + (2 if t else 0) for _, c, t, _ in self.rows if c)
        base, where = ORG + (size + 1) // 2, []
        for t in self.tables:
            where.append(base)
            base += len(t)
        out, name = [], ""
        for lab, code, target, text in self.rows:
            if code is None:
                if name:
                    out.append(f"{name:8}20              nop")
                name = lab + ":"
                continue
            if isinstance(text, tuple):
                a = where[text[1]]
                code, text = f"EC31DE{a:06X}", f"amar *(0x{a:06X}), xar5"
            out.append(f"{name:8}{code + ('>' + target if target else ''):16}{text}")
            name = ""
        assert not name
        return "\n".join(out) + "\n"

    def words(self):
        w = list(asm55.words(self.text()))
        for t in self.tables:
            w += [v & 0xFFFF for v in t]
        return w
