"""Two effects to learn from. The guide (README.md) goes through both."""
from kit55 import PADX


def volume(k):
    """Pad Y is the volume. The smallest effect there is"""
    k.start()                       # what comes in: inl, inr, mid; the pad, smoothed: x, y; g goes from 0 to 1 as it is touched
    for i, o in (("inl", "outl"), ("inr", "outr")):
        k.ld(i, "ac0")              # ac0 = the sound
        k.mul("y", "ac0")           # x the pad's height
        k.mul("g", "ac0")           # only while touched, without a click
        k.st("ac0", o)
    k.end(dry=False)                # outl, outr go out; dry=True would add the sound that came in


def tremolo(k):
    """X how fast (0.5, 1, 2, 4, 8 Hz), Y how deep"""
    k.start()
    k.step(PADX, 5, [round(hz / 48000 * 2 ** 31 / 16) for hz in (.5, 1, 2, 4, 8)])      # xar5 = the pad's place in this table
    k.ldw(("ar5", 0), "ac0")        # a small number: a step of the phase, / 16
    k.sh(4, "ac0")
    k.st("ac0", "speed")
    k.sine("phase", "ac0", "ac1", "speed")      # ac0 = -1 to 1
    k.sh(-1, "ac0")
    k.addk(.5, "ac0")               # 0 to 1
    k.mul("y", "ac0")
    k.k(.9999, "ac1")
    k.reg("sub", "ac0", "ac1")      # 1 - depth x wave
    k.mul("g", "ac1")
    k.st("ac1", "level")
    for i, o in (("inl", "outl"), ("inr", "outr")):
        k.ld(i, "ac0")
        k.mul("level", "ac0")
        k.st("ac0", o)
    k.end(dry=False)


EFFECTS = [volume, tremolo]
