# The add-on: source

What our firmware adds to KORG's 1.04 for the KP3+, and how it is built. KORG's code isn't here: the build starts from their file, which you
[get from them](https://www.korg.com/us/support/download/software/0/124/3090/). To put it on a KP3+ you need none of this: use
[the page](https://kpand0ra.jamtronix.com).

**It has not been on a KP3+ yet.** It has run in an emulator, over 1,000 messages, damaged ones among them.

| ID | File | What it is |
|---|---|---|
| S1 | [`mon.s`](mon.s) | 1.04-M1, all of our code (H8S assembly, 798 bytes built). Its head says which messages it answers |
| S2 | [`build.py`](build.py) | builds the firmware from S1 and KORG's file, and refuses if anything but three known places would change |

    python3 firmware/build.py KP3Plus.VSB OUTDIR

With the source as it stands the image is byte for byte the one the page makes, SHA-256
`3e5cce462cbc13ef6967f3015032b78d8c4ffc308adcc7e7de46dc7640a41610`, and the script checks it.

## What it answers

SysEx, over USB or MIDI leads, while the unit works as usual. Request `F0 42 21 72 7F 4C <packed> F7`; packed 7 bytes into 8: op, sequence number, address
(4 bytes), length (2), data, CRC-16/CCITT of all that.

| ID | Op | Does |
|---|---|---|
| O1 | 0 | answers `KP3+M1` |
| O2 | 1 | reads 1 to 1,024 bytes of flash or RAM |
| O3 | 2 | writes 1 to 96 bytes of RAM; flash and the live stack are refused |
| O4 | 3 | calls a routine. **It can crash the unit**: it runs what it is given |

The page uses only O1 and O2. Nothing written lasts longer than until the unit is switched off.

Licence: MIT, for what is in this folder. The file you build holds KORG's work: keep it to yourself.
