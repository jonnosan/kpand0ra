"""Writes src/patch-1.04-M4.json: how to make our firmware from KORG's own file. Opens no port, sends nothing.

    python3 -I tools/make_patch.py KP3Plus.VSB OURS.VSB [--check]

KP3Plus.VSB is from KORG's updater 1.04, OURS the file firmware/build.py made from it. The data holds only our bytes; of KORG's it holds places,
lengths and SHA-256 over 64 bytes or more. Before it writes, it rebuilds OURS from KORG's file and the data.
"""
import hashlib
import json
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'src/patch-1.04-M4.json'
HEADER = 0x100
SITES = [(0x23FE, 4, 'the pad and the tempo for our effect'), (0x7426, 10, 'which effects a program has'), (0x743C, 4, 'the name on the pad lights'), (0x76F2, 4, 'full FX DEPTH for our effect'), (0xA5A0, 6, 'the name on the display'), (0xCDDC, 4, 'the tail when the pad is let go'), (0x12334, 8, 'our messages are taken here'), (0x1ADB8, 4, 'loads our effect in place of its own'), (0x22208, 8, 'looks for effects on the SD card'), (0x3EAB0, None, 'our code, in flash that KORG left empty'), (0x3FFFE, 2, 'keeps the sum of the file right')]


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main():
    a, b = (pathlib.Path(p).read_bytes() for p in sys.argv[1:3])
    if len(a) != 0x40100 or len(b) != len(a) or a[:HEADER] != b[:HEADER]:
        sys.exit('not the two files expected')
    stock, ours = a[HEADER:], b[HEADER:]
    if stock[:0x2000] != ours[:0x2000]:
        sys.exit('REFUSED: the first 8 KB differ')
    edits, covered = [], set()
    for at, n, what in SITES:
        if n is None:
            n = max(i for i in range(at, 0x3FFFE) if stock[i] != ours[i]) + 1 - at
            n += n & 1
            if set(stock[at:at + n]) != {0xFF}:
                sys.exit('REFUSED: that place is not empty')
        w = max(0, min(at - 28, len(stock) - max(64, n)))
        m = max(64, n)
        edits.append({'at': at, 'what': what, 'was': {'at': w, 'length': m, 'sha256': sha(stock[w:w + m])}, 'now': ours[at:at + n].hex()})
        covered |= set(range(at, at + n))
    if any(x != y and i not in covered for i, (x, y) in enumerate(zip(stock, ours))):
        sys.exit('REFUSED: a change outside the known places')
    made = bytearray(stock)
    for e in edits:
        now = bytes.fromhex(e['now'])
        made[e['at']:e['at'] + len(now)] = now
    if bytes(made) != ours:
        sys.exit('REFUSED: the data does not give the same file')
    text = json.dumps({'version': '1.04-M4', 'file': sha(a), 'stock': sha(stock), 'result': sha(ours), 'edits': edits}, indent=1) + '\n'
    if '--check' in sys.argv:
        sys.exit(0 if OUT.read_text() == text else 'the data in the repo is not this')
    OUT.write_text(text)
    print(OUT, len(text), 'bytes;', [(hex(e['at']), len(e['now']) // 2) for e in edits])


main()
