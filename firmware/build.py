"""Builds KP3+ firmware 1.04-M4: KORG's 1.04 with the add-on in mon.s, fx.s, card.s and names.s. Reads and writes files only; sends nothing to any device.

    python3 build.py KP3Plus.VSB OUTDIR

KP3Plus.VSB is the file in KORG's updater 1.04 (checked by SHA-256). OUTDIR gets KP3Plus-M4.VSB (KORG's 256-byte header, then our image), .bin (the
image), mon.lst and build.txt. Nothing is written unless every check passes. The files hold KORG's work: keep them to yourself.
It needs GNU binutils for h8300-elf (`as`, `ld`, `objdump`, `objcopy`, `nm`) on the PATH, or their folder in H8_BIN.

Changes to the image, and there are no others (checked byte by byte):
  0x12334  8 bytes: a jump to our dispatcher, which handles KORG's own messages as before
  0x7426   10 bytes: which effects a program has, looked up; a program we lend gets another's
  0x1ADB8  4 bytes: an effect's code is loaded; for a lent program ours is
  0x23FE   4 bytes: the end of the main loop; the pad and the tempo are handed to our effect
  0xCDDC   4 bytes: is FX RELEASE on, when the pad is let go; "no" for an effect with a tail of its own
  0x22208  8 bytes: start-up has mounted the SD card; ours looks for 00.syx on it
  0xA5A0   6 bytes: the word on the display; for a lent program its effect's own
  0x743C   4 bytes: a program's record has been fetched; the name in it, for the pad's lights, becomes the effect's
  0x76F2   4 bytes: the FX DEPTH a PROGRAM MEMORY button brings; full for a lent program
  0x3EAB0  the add-on, in flash that KORG left empty (0xFF)
  0x3FFFE  one word, so that the image's 16-bit words still sum to 0
The first 8 KB (vectors and the update mode) must be KORG's: the update mode leaves itself alone then, so a bad build or a power cut can be put right.
"""
import hashlib
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
VSB_SIZE = 0x40100
VSB_SHA256 = "3866a47072c37689d8f490a5e8d7bff319dac022deb388d8bda0ee9983e13183"
IMAGE_SHA256 = "1556b6f9a718393a95eef3d7dc39defd1c9f6e2afaaf244f84c62d3765e0913b"
RESULT_SHA256 = "e263c3577497fd9f9e0cec2da914f4a3b68b75aa6b08727315b4cf0d19f7280e"  # change it with the source
AS, LD, OBJDUMP, OBJCOPY, NM = (os.path.join(os.environ.get('H8_BIN', ''), 'h8300-elf-' + x) for x in ('as', 'ld', 'objdump', 'objcopy', 'nm'))
HOOK = 0x12334
# eight more places of KORG's code (which bytes stand there is settled by IMAGE_SHA256): this many -> a jsr to ours, then nops
HOOKS2 = ((0x7426, 10, 'fx_record'), (0x1ADB8, 4, 'fx_load'), (0x23FE, 4, 'fx_pad'), (0xCDDC, 4, 'fx_tail'), (0x22208, 8, 'fx_card'),
          (0xA5A0, 6, 'fx_name'), (0x743C, 4, 'fx_long'), (0x76F2, 4, 'fx_depth'))
BASE, END = 0x3EAB0, 0x40000
SUM_AT = 0x3FFFE
LOADER_END = 0x2000
KEEP = (0x23292, 0x11256, 0x23476)      # firmware the update mode's USB code can reach
RAM_LO, RAM_HI = 0xFFE8A0, 0xFFEA20     # the monitor's own RAM


def run(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode or r.stderr.strip():
        sys.exit(f'{os.path.basename(cmd[0])}: {r.stderr or r.returncode}')
    return r.stdout


def need(ok, what, log):
    if not ok:
        sys.exit('REFUSED: ' + what)
    log.append('ok  ' + what)


def word_sum(b):
    return sum(int.from_bytes(b[i:i + 2], 'big') for i in range(0, len(b), 2)) & 0xFFFF


def branches(obj, code, syms):
    """Check every pc-relative branch against its symbol: GNU as and ld wrap one that is out of reach."""
    n, sec = 0, None
    for line in run(OBJDUMP, '-r', obj).splitlines():
        if line.startswith('RELOCATION RECORDS FOR'):
            sec = line.split('[')[1].split(']')[0]
        f = line.split()
        if len(f) != 3 or not f[1].startswith('R_H8_PCREL'):
            continue
        if sec != '.text' or f[1] not in ('R_H8_PCREL8', 'R_H8_PCREL16'):
            sys.exit(f'REFUSED: unexpected relocation {line}')
        size = 2 if f[1].endswith('16') else 1
        off = int(f[0], 16)
        got = BASE + off + size + int.from_bytes(code[off:off + size], 'big', signed=True)
        if syms.get(f[2]) != got:
            sys.exit(f'REFUSED: the branch at {BASE + off - 1:#x} goes to {got:#x}, not {f[2]!r} '
                     f'({syms.get(f[2], 0):#x}): use the :16 form')
        n += 1
    return n


def build(vsb, tmp):
    log = []
    need(len(vsb) == VSB_SIZE and hashlib.sha256(vsb).hexdigest() == VSB_SHA256, "input is KORG's KP3Plus.VSB 1.04, header and all", log)
    header, stock = vsb[:0x100], vsb[0x100:]
    need(hashlib.sha256(stock).hexdigest() == IMAGE_SHA256, "input image is KORG's 1.04", log)
    need(word_sum(stock) == 0, "stock image's words sum to 0", log)
    obj, elf, binf = (os.path.join(tmp, x) for x in ('mon.o', 'mon.elf', 'mon.bin'))
    run(AS, '-I', HERE, '--defsym', 'M2=1', '--defsym', 'M3=1', '--defsym', 'M4=1', '-o', obj, os.path.join(HERE, 'mon.s'))
    run(LD, '-m', 'h8300self', f'-Ttext={BASE:#x}', '-e', 'mon_sub', '-o', elf, obj)
    run(OBJCOPY, '-O', 'binary', elf, binf)
    with open(binf, 'rb') as f:
        code = f.read()
    syms = {p[2]: int(p[0], 16) for p in (x.split() for x in run(NM, '-a', elf).splitlines()) if len(p) == 3}
    log.append(f'ok  {branches(obj, code, syms)} branches land on their labels')
    need(syms['name_end'] - syms['name'] == syms['NAME_LEN'], "the ping text's length", log)
    need(all(RAM_LO <= syms[x] < RAM_HI for x in ('HEAD', 'RESULT', 'KIND', 'INCALL')), "the monitor's RAM", log)
    need(not len(code) % 2 and BASE + len(code) <= SUM_AT, f'the monitor fits ({len(code)} bytes)', log)
    need(set(stock[BASE - 2:END]) == {0xFF}, 'its place is erased flash in stock', log)
    image = bytearray(stock)
    image[HOOK:HOOK + 8] = b'\x5a' + syms['mon_sub'].to_bytes(3, 'big') + bytes(4)
    for at, n, to in HOOKS2:
        image[at:at + n] = b'\x5e' + syms[to].to_bytes(3, 'big') + bytes(n - 4)
    image[BASE:BASE + len(code)] = code
    image[SUM_AT:] = bytes(2)
    image[SUM_AT:] = (-word_sum(image) & 0xFFFF).to_bytes(2, 'big')
    image = bytes(image)

    need(len(image) == 0x40000, 'the image is 256 KB', log)
    need(image[:LOADER_END] == stock[:LOADER_END], 'the first 8 KB is stock', log)
    allowed = set(range(HOOK, HOOK + 8)) | set(range(BASE, BASE + len(code))) | {SUM_AT, SUM_AT + 1}
    for at, n, _ in HOOKS2:
        allowed |= set(range(at, at + n))
    changed = {i for i in range(len(image)) if image[i] != stock[i]}
    need(changed <= allowed, f'nothing else changed ({len(changed)} bytes differ)', log)
    need(all(image[a:a + 0x200] == stock[a:a + 0x200] for a in KEEP), "the loader's USB helpers are stock", log)
    need(word_sum(image) == 0, "the image's words sum to 0", log)
    need(hashlib.sha256(image).hexdigest() == RESULT_SHA256, 'it is byte for byte the file the page makes', log)
    listing = run(OBJDUMP, '-d', elf)
    return header + image, image, listing, log


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1], 'rb') as f:
        vsb = f.read()
    names = ('KP3Plus-M4.VSB', 'KP3Plus-M4.bin', 'mon.lst', 'build.txt')
    for name in names:          # a refused build must not leave an older image behind to be taken for this one
        if os.path.exists(os.path.join(sys.argv[2], name)):
            os.remove(os.path.join(sys.argv[2], name))
    with tempfile.TemporaryDirectory() as tmp:
        out_vsb, image, listing, log = build(vsb, tmp)
    log += [f'sha256 {hashlib.sha256(b).hexdigest()}  {n}' for n, b in (('VSB', out_vsb), ('image', image))]
    out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for name, data in zip(names, (out_vsb, image, listing.encode(), ('\n'.join(log) + '\n').encode())):
        with open(os.path.join(out, name), 'wb') as f:
            f.write(data)
    print('\n'.join(log))


if __name__ == '__main__':
    main()
