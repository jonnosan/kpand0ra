"""A small assembler for effects written as TEXT listings (`label: HEX>target  text ; comment`): the bytes are given, the branch distances worked out."""
import re


def assemble(text):
    """[(byte offset, bytes, text)], branch distances filled in and range-checked."""
    rows, labels, at = [], {}, 0
    for line in filter(str.strip, text.splitlines()):
        m = re.fullmatch(r"(\w+:)?\s*([0-9A-F]+)(?:>(\w+))?\s+(.*?)\s*(?:;.*)?", line)
        label, code, target, text = m.groups()
        if label:
            labels[label[:-1]] = at
        rows.append((at, code, target, text))
        at += len(code) // 2 + (0 if not target else 2 if code.startswith("6D") else 1)
    out = []
    for at, code, target, text in rows:
        raw = bytes.fromhex(code)
        if target:
            assert text.startswith(f"bcc {target}, "), (target, text)
            n = 2 if raw[0] == 0x6D else 1                                          # bcc with 16 or 8 bits of distance
            far = labels[target] - (at + len(raw) + n)
            assert -1 << 8 * n - 1 <= far < 1 << 8 * n - 1, (target, far)
            raw += far.to_bytes(n, "big", signed=True)
        out.append((at, raw, text))
    return out


def words(text):
    raw = b"".join(r for _, r, _ in assemble(text))
    raw += b"\x20" * (len(raw) % 2)                                                # nop
    return tuple(int.from_bytes(raw[i:i + 2], "big") for i in range(0, len(raw), 2))
