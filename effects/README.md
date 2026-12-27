# Write your own KP3+ effects

An effect here is a short Python function. The kit turns it into a program for the KP3+'s effects chip, plays it to you on the computer, checks it, and packs it for
the unit. You don't need a KP3+ to start, nor to know the chip.

**Where this stands:** the ten effects in `examples/dub.py` have run on a real KP3+, put into its memory with our own test tools, at five places of the pad each. Seven of them sounded as the
simulator says (waveforms 0.99 alike, 1 being the same); the others have random or free-running parts that can't be lined up. `first.py` has only been in the simulator, and the add-on that takes effects from
you (1.04-M4) has put eight of the ten on one. Ensemble was made stronger after that and hasn't been on a unit since. What the simulator can't tell you is at the end.

## Hear one now

You need Python 3.10 or later with `numpy`, and a C compiler called `cc` (on a Mac: `xcode-select --install`; Windows: use WSL).

    cd effects
    pip install numpy pytest
    python fx.py hear examples/dub.py dark_echo -x .55 -y .3 .9

That writes `dark_echo.wav`: two bars dry, four with the pad held, two after letting go. `-x` and `-y` are where the finger is, 0 to 1; two numbers make it move.
`--song my.wav --bpm 126 --start 31.5` uses your own music (48 kHz WAV).

## Your first effect

This is all of `volume` in [examples/first.py](examples/first.py):

    def volume(k):
        k.start()                       # what comes in: inl, inr
        for i, o in (("inl", "outl"), ("inr", "outr")):
            k.ld(i, "ac0")              # ac0 = the sound
            k.mul("y", "ac0")           # x the pad's height
            k.mul("g", "ac0")           # only while touched, without a click
            k.st("ac0", o)
        k.end(dry=False)                # outl, outr go out

It runs once for every frame of sound, 48,000 times a second. To make your own:

1. Copy `examples/first.py` to `mine.py`. Rename a function and put it in the list `EFFECTS` at the end.
2. Change something, such as `k.mul("x", "ac0")` in place of `y`.
3. `python fx.py hear mine.py NAME`, and listen.
4. `python fx.py check mine.py`. Put right whatever says `NO`.

`tremolo`, next in that file, adds a slow wave and a table. Then read `duck_echo` in [examples/dub.py](examples/dub.py), a whole echo in 40 lines.

## How it thinks

- **Four accumulators**, `ac0` to `ac3`, hold numbers while you work on them. `t0` is a small counter.
- **Anything with a name is kept** until the next frame: `k.st("ac0", "level")` puts it away, `k.ld("level", "ac0")` fetches it. All names are 0 at the start. There is
  room for 96.
- **Numbers go from -1 to 1.** A result beyond that stays at the edge. Sound comes in at half level, so two sounds can be added; `k.end()` doubles it again.
- **A product uses the top 16 bits** of each side. So multiply first and make things smaller after: a very small number has nothing left in its top half.

| ID | To do this | Write | Uses also |
|---|---|---|---|
| K1 | fetch, put away | `k.ld("a", "ac0")`, `k.st("ac0", "a")` | |
| K2 | add, take away a name | `k.addm("a", "ac0")`, `k.subm("a", "ac0")` | |
| K3 | times a name, times a number | `k.mul("a", "ac0")`, `k.mulk(.35, "ac0")` | |
| K4 | a number; add one, take one away | `k.k(.5, "ac0")`, `k.addk(.1, "ac0")`, `k.subk(.1, "ac0")` | |
| K5 | between accumulators | `k.reg("add", "ac1", "ac0")`: ac0 = ac0 + ac1. Also `mov sub min max abs neg` | |
| K6 | double n times, or halve | `k.sh(2, "ac0")`, `k.sh(-1, "ac0")` | |
| K7 | only if | `k.when("ac1 < 0")`: the **one** instruction after it is skipped if not | |
| K8 | low-pass, high-pass | `k.lp("s1", .25, "ac0")`, `k.hp("s2", .02, "ac0", "ac1")`. The number is 1 - e^(-2 pi Hz / 48000); a name can stand there too | |
| K9 | warm clipping | `k.soft("ac0", "ac1")` | ac1 |
| K10 | a slow wave | `k.sine("phase", "ac0", "ac1", .6)`: 0.6 Hz, into ac0 | ac1 |
| K11 | noise | `k.noise("ac0")` | t0, xar5 |
| K12 | how loud is it? | `k.follow()`, into ac0 and `env` | ac1 |
| K13 | echo: remember | `k.record("recl", "recr")`, once a frame | ac0-ac2, xar6 |
| K14 | echo: a time in step with the tempo, by pad X | `k.echo_time()`, into `lag` | ac0, ac3, t0, xar5 |
| K15 | echo: hear it again | `k.ld("lag", "ac0")`, `k.tap("el", "er")` | everything |
| K16 | steps across the pad | `k.step(PADX, 6, [..])`, then `k.ldh(("ar5", 0), "ac0")` | ac3, t0, xar5 |

After `k.start()` these are there: `inl`, `inr`, `mid` (the sound), `x`, `y` (the pad, 0 to 1, smoothed), `g` (0 to 1 as it is touched), `age`. `lag` and `age` count frames x 8192:
the longest echo is 5.4 seconds.

**Give each filter and wave a name of its own.** Two with the same name spoil each other.

## What `check` looks for

| ID | It says | If it says NO |
|---|---|---|
| C1 | fits | at most 960 words of program and 192 of names. Use fewer taps or names |
| C2 | silent until touched | something goes out that wasn't multiplied by `g`. Echoes may sound on after you let go |
| C3 | old memory isn't heard | you read the big memory before writing it. `k.tap` takes care of this by itself |
| C4 | doesn't run away | the feedback is too much. Below 1 it dies away; above, put `k.soft` in the loop |
| C5 | stays in its memory | an echo longer than the memory, or a negative one. **On a real unit this could freeze it** |
| C6 | not too much work | more than 600 instructions a frame. How many really fit isn't measured |
| C7 | goes quiet again | a hum or a standing offset stays behind when nothing is playing. The chip cuts numbers downwards, and a loop piles that small loss up. Put `k.inward("ac0")` before a value is stored in the loop, or take the offset out with `k.hp`. Shift Echo hummed like this on a real KP3+ until it was put right |

## Onto a KP3+

    python fx.py pack mine.py NAME --program 104 --tail

`--tail` is for echoes and reverbs: the effect sounds on after you let go. Without it, KORG's FX RELEASE does what that program has it set to: if it is on, the effect is cut
and its last half beat repeats, quieter each time. `hear` lets every effect ring out; `hear ... --release 50` gives you KORG's way (the simulator's copy of it was checked
against recordings of a KP3+).

makes `NAME.syx`. The effect then plays in place of that program, 0 to 149, until the unit is switched off; KORG's own is untouched and comes back then. The unit answers every
message, and the next may only be sent after that: programs that pour out a whole file at once will not do.

**Its name on the unit.** The display has four characters, and a longer name runs over the pad's lights. Say them at the end of your file; without this the kit makes them of the function's name:

    NAMES = {"volume": ("VoL.", "My Volume")}

First 1 to 4 of `0-9 A-Z a-z - _` and space, with a dot after any; then 1 to 10 plain characters. `K M V W X` are hard to read on that display. Files made here need M4: M3 refuses the names.

**From the SD card** (add-on 1.04-M4, **never on a unit yet**; [the page](https://kpand0ra.jamtronix.com) takes your `.syx` files too, and makes this one):

    python fx.py card examples/dub.py dark_echo=104 tide=105 --tail

makes `00.syx` with up to eight effects, each in place of the program after its `=`. Copy it to the card itself, not into a folder: the unit loads it at every switch-on. Hold MUTE while you
switch on to leave it alone.

**The first time on a real unit:** monitors right down, nothing in the sampler that you would miss. A bad effect can make a loud noise, or freeze the unit until its power is
pulled. At your own risk.

## What the simulator can't tell you

- **Time.** It counts instructions, not what they cost. The big memory answers more slowly than the chip's own, and every `k.tap` asks it twice.
- **The chip's fine print**, such as what happens when memory is read right after it was written.
- **Which bits are used with which.** The instruction forms were checked against another disassembler and against forms in KORG's own program, not one by one on the chip.

## The files

| ID | File | What |
|---|---|---|
| E1 | `fx.py` | the four commands |
| E2 | `kit55.py` | the blocks above, and the assembler under them. An instruction that is missing goes in here |
| E3 | `fxsim.py` | the simulator: turns the listing into C. A new instruction needs its line here too |
| E4 | `asm55.py` | listing to bytes |
| E5 | `examples/` | `first.py` to learn from, `dub.py` with ten for dub techno |
| E6 | `tests/` | `python -m pytest tests` |

Made something good? A pull request with it in `examples/` is welcome: one file, `check` all ok, your name in its first line.
Not made, checked or endorsed by KORG. Nothing of KORG's is in here. Licence: [MIT](../LICENSE).
