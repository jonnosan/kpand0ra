# The add-on: source

What our firmware adds to KORG's 1.04 for the KP3+, and how it is built. KORG's code isn't here: the build starts from their file, which you
[get from them](https://www.korg.com/us/support/download/software/0/124/3090/). To put it on a KP3+ you need none of this: use
[the page](https://kpand0ra.jamtronix.com).

**M2 has not been on a KP3+ yet.** It has run in an emulator, over 1,000 messages, damaged ones among them. The first add-on, M1 (ops 0 to 3 only), has been on one since
26 Dec 2026.

| ID | File | What it is |
|---|---|---|
| S1 | [`mon.s`](mon.s) | the messages, and ops 0 to 3 (H8S assembly). Its head says which messages it answers |
| S2 | [`fx.s`](fx.s) | ops 4 to 6: effects of your own, in place of a program's |
| S3 | [`starter.inc`](starter.inc) | a small program for the effects chip that fetches such an effect; its listing is in it |
| S4 | [`build.py`](build.py) | builds the firmware from S1 to S3 (1,966 bytes) and KORG's file, and refuses if anything but seven known places would change |

    python3 firmware/build.py KP3Plus.VSB OUTDIR

With the source as it stands the image is byte for byte the one the page makes, SHA-256
`f00ee7ec43e3b9fc2a449b2b1c4c0d16c74b8d416814877da0ce4ee807c52c19`, and the script checks it.

## What it answers

SysEx, over USB or MIDI leads, while the unit works as usual. Request `F0 42 21 72 7F 4C <packed> F7`; packed 7 bytes into 8: op, sequence number, address
(4 bytes), length (2), data, CRC-16/CCITT of all that.

| ID | Op | Does |
|---|---|---|
| O1 | 0 | answers `KP3+M2` |
| O2 | 1 | reads 1 to 1,024 bytes of flash or RAM |
| O3 | 2 | writes 1 to 96 bytes of RAM; flash and the live stack are refused |
| O4 | 3 | calls a routine. **It can crash the unit**: it runs what it is given |
| O5 | 4 | stores 64 bytes of an effect. Address = word offset, a multiple of 32: place 0 to 7, `0x400` words each |
| O6 | 5 | puts a place to use. Address = place; data = program (0 to 149), pieces of 32 words (1 to 30; + 128: the effect keeps its own tail when the pad is let go), CRC-16 of the pieces as stored. Refused unless that is right |
| O7 | 6 | forgets all effects, and loads the program again. If the unit is busy it answers the same, and KORG's own effect is back at the next program change |

O6 and O7 answer with the eight places: program + 1, or 0. Refusals: 1 = unknown op, 2 = a wrong length, 3 = a wrong address or program,
4 = the unit is busy (WRITE, a sampling page, the card), 5 = a wrong CRC, or a transfer inside the unit that didn't end.
**A store empties its place, and so does a commit that ends in refusal 5**: the effect that was there is gone.

**For a sender:** wait for each answer, 1 second at least. The sound stops while an effect is stored, and HOLD, pad motion and unsaved changes to a program are lost when it is put
to use, and when all are forgotten. Don't send while the unit is sampling. An effect that is wrong can freeze the unit or be very loud: monitors down, and switch off to be rid of it. Moving the
FX RELEASE slider with the pad up cuts the tail of an effect that keeps its own.

The page uses only O1 and O2. Nothing written lasts longer than until the unit is switched off.

Licence: MIT, for what is in this folder. The file you build holds KORG's work: keep it to yourself.
