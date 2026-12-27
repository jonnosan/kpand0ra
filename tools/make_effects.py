"""Writes src/effects.json, the effects the page offers, from effects/examples/dub.py. With --clips also public/clips/, what "Hear it" plays (needs macOS's
afconvert). The clips are made by the kit's simulator from a loop the kit makes itself. Opens no port, sends nothing.

    python tools/make_effects.py [--check | --clips]
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'effects'))
import fx  # noqa: E402

OUT = ROOT / 'src/effects.json'
# name, words for a player, X, Y, does it keep its own tail when the pad is let go. The first eight are the page's first choice, for buttons 1 to 8
LIST = (
    ('dark_echo', 'Dark Echo', 'Echo that builds up. Each repeat is darker, dirtier and a little out of tune.', 'echo time', 'feedback, past the point where it feeds itself', True),
    ('duck_echo', 'Duck Echo', 'Echo that steps back while the music plays and comes up in the gaps.', 'echo time', 'how far it steps back', True),
    ('sink', 'Sink', 'Each repeat falls in pitch, up to an octave.', 'echo time', 'how far it falls', True),
    ('shift_echo', 'Shift Echo', "Echo whose repeats climb or fall by a few Hz, like a barber's pole.", 'down, none, up', 'feedback', True),
    ('chord_comb', 'Chord Comb', 'Anything you play rings as a minor 9th chord.', 'root note', 'how long it rings', True),
    ('ensemble', 'Ensemble', 'Three slow voices, wide. The lows are left alone.', 'speed', 'amount', False),
    ('worn_tape', 'Worn Tape', 'Wow, flutter, dropouts and hiss.', 'how unsteady', 'how worn', False),
    ('dust', 'Dust', 'Crackle and surface noise that breathe with the music.', 'how much crackle', 'its tone', False),
    ('sub_drop', 'Sub Drop', 'A note an octave under the bass, and the top taken away.', 'level of the low note', 'how much of the top goes', False),
    ('tide', 'Tide', 'The pump of a side-chain, in time from the moment you touch.', 'every 1, 3/4, 1/2 or 1/4 beat', 'how deep', False),
)


def main():
    made = fx.effects(ROOT / 'effects/examples/dub.py')
    if set(made) != {e[0] for e in LIST}:
        sys.exit('dub.py and the list here name different effects')
    text = json.dumps([{'id': i, 'name': n, 'what': w, 'x': x, 'y': y, 'tail': t, 'shows': made[i].names[:4].decode(), 'lights': made[i].names[5:].rstrip(b'\0').decode(), 'code': ''.join(f'{v:04x}' for v in fx.built(made[i]).words())} for i, n, w, x, y, t in LIST], indent=1) + '\n'
    if '--check' in sys.argv:
        sys.exit(0 if OUT.read_text() == text else 'src/effects.json is not what effects/ makes')
    OUT.write_text(text)
    if '--clips' in sys.argv:
        for name in made:
            with tempfile.TemporaryDirectory() as tmp:
                wav = f'{tmp}/a.wav'
                subprocess.run([sys.executable, ROOT / 'effects/fx.py', 'hear', ROOT / 'effects/examples/dub.py', name, '-x', '.5', '.8', '-y', '.4', '.9', '-o', wav], check=True, stdout=subprocess.DEVNULL)
                subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', wav, ROOT / f'public/clips/{name}.m4a'], check=True)


main()
