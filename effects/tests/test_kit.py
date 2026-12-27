"""python -m pytest tests"""
import re
import sys
from pathlib import Path

import numpy as np
import pytest

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import fx
import fxsim

ALL = [(p, n) for p in ("first", "dub") for n in fx.effects(HERE / "examples" / f"{p}.py")]


@pytest.mark.parametrize("file,name", ALL)
def test_every_example_passes_its_own_check(file, name):
    bad = [c for c in fx.check(fx.effects(HERE / "examples" / f"{file}.py")[name]) if not c[1]]
    assert not bad


def test_volume_follows_the_pad():
    f = fx.effects(HERE / "examples/first.py")["volume"]
    for y in (0, .5, 1):
        out = fx.unit(fx.built(f), y=y, touch=1).run(np.full((fx.SR, 2), .5))
        assert abs(out[-1, 0] - .5 * round(y * 127) / 128) < .001


@pytest.mark.parametrize("x,hz", [(0, .5), (.3, 1), (.5, 2), (.7, 4), (1, 8)])
def test_tremolo_goes_at_the_speed_it_says(x, hz):
    f = fx.effects(HERE / "examples/first.py")["tremolo"]
    y = fx.unit(fx.built(f), x=x, y=1, touch=1).run(np.full((fx.SR * 9, 2), .5))[fx.SR:, 0]
    a = np.abs(np.fft.rfft(y - y.mean()))
    assert abs(np.fft.rfftfreq(len(y), 1 / fx.SR)[a.argmax()] - hz) < .1 and y.min() < .01 and y.max() > .49


def failing(f):
    return {what for what, fine, _ in fx.check(f) if not fine}


def test_check_sees_a_bad_effect():
    def open_all_the_time(k):
        k.start()
        k.ld("inl", "ac0")
        k.st("ac0", "outl")
        k.end(dry=False)

    def howls(k):
        k.start()
        k.k(.1, "ac0")
        k.tap("e")
        k.ld("e", "ac0")
        k.sh(1, "ac0")
        k.addm("inl", "ac0")
        k.st("ac0", "outl")
        k.record("outl")
        k.end()

    def echo_from_the_future(k):
        k.start()
        k.k(-.01, "ac0")
        k.tap("outl")
        k.record("inl")
        k.end()

    def too_long(k):
        k.start()
        for i in range(9):
            k.ld("inl", "ac0")
            for j in range(8):
                k.soft("ac0", "ac1")
        k.st("ac0", "outl")
        k.end()
    assert "silent until touched" in failing(open_all_the_time)
    assert "doesn't run away" in failing(howls)
    assert "stays in its memory" in failing(echo_from_the_future)
    assert "fits" in failing(too_long)


def test_the_guide_names_only_what_exists():
    from kit55 import Kit
    text = (HERE / "README.md").read_text()
    for name in set(re.findall(r"\bk\.(\w+)\(", text)):
        assert hasattr(Kit, name), name
    listed = re.search(r"    def volume.*?\n\n", text, re.S)[0]
    code = [re.sub(r"\s*#.*", "", x).strip() for x in listed.strip().splitlines()]
    real = [re.sub(r"\s*#.*", "", x).strip() for x in re.search(r"def volume.*?\n\n", (HERE / "examples/first.py").read_text(), re.S)[0].strip().splitlines()]
    assert code == [x for x in real if not x.startswith('"""')]


def test_the_messages():
    m = fx.messages(list(range(40)), 104, 2)
    assert len(m) == 3 and all(x[0] == 0xF0 and x[-1] == 0xF7 and max(x[1:-1]) < 128 for x in m)
    for bad in (([], 1, 0), ([0], 150, 0), ([0], 1, 8), ([0] * 961, 1, 0)):
        with pytest.raises(ValueError):
            fx.messages(*bad)


def test_release_echo_is_half_a_beat_and_quieter_each_time():
    x = np.zeros((60000, 2))
    x[19900] = 1
    y = fxsim.release_echo(x, 20000, 145.3, 50)
    at = np.flatnonzero(y[:, 0])
    assert list(np.diff(at)) == [9910] * (len(at) - 1)
    assert np.allclose(20 * np.log10(y[at[1:], 0] / y[at[:-1], 0]), -16.2, atol=.05)
    assert not fxsim.release_echo(x, 20000, 145.3, 0)[20000:].any()


def test_tail_is_one_bit_of_the_commit():
    a, b = fx.messages([0x4804], 104), fx.messages([0x4804], 104, tail=True)
    assert a[:-1] == b[:-1] and a[-1] != b[-1]


def test_names():
    assert fx.names("d.A.", "0123456789") == b"dA  \x0c0123456789"
    assert fx.effects(HERE / "examples/first.py")["volume"].names == b"volu\0Volume" + bytes(4)
    plain, named = fx.messages([0x4804], 104), fx.messages([0x4804], 104, names=fx.names("a", "b"))
    assert plain[:-1] == named[:-1] and len(named[-1]) > len(plain[-1])
    for bad in (("", "a"), ("  ", "a"), (" .", "a"), ("abcde", "a"), (".a", "a"), ("a..", "a"), ("a!", "a"), ("é", "a"), ("a", ""), ("a", "x" * 11), ("a", "\n"), ("a", "b\n")):
        with pytest.raises(ValueError):
            fx.names(*bad)


def test_card():
    dub = fx.effects(HERE / "examples/dub.py")
    raw = fx.card(dub, ["dark_echo=104", "tide=5"], tail=True)
    assert raw == b"".join(fx.messages(fx.built(dub["dark_echo"]).words(), 104, 0, True, b"dArk\0Dark Echo\0") + fx.messages(fx.built(dub["tide"]).words(), 5, 1, True, b"tIdE\0Tide" + bytes(6)))
    assert len(fx.card(dub, [f"{n}={i}" for i, n in enumerate(list(dub)[:8])])) <= fx.CARD_MAX
    for bad in ([], ["tide"], ["tide=x"], ["tide=150"], ["nothing=1"], ["tide=1", "dust=1"], ["tide=1", "dust=01"], [f"tide={i}" for i in range(9)]):
        with pytest.raises(ValueError):
            fx.card(dub, bad)
