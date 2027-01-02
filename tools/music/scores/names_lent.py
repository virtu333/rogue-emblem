"""Lent: under the names, in the true ending.

The Sleeper is down and the cloth is over it. One after another the army say their own names
and give them to Sera, and as each does, that lord's own tune is heard over this (the keyed
cues in stingers/_lords.py, here in D). So it has no tune of its own: an open fifth on D that
breathes, a harp that lets a note fall now and then, and far voices that change one note at a
time. Nothing in it is a third until the last two bars of the round, where F-sharp is let in.

4/4, 58 bpm, D. Intro 1 bar, loop 12 bars (50 s).
"""

from engine.score import Score

KEY = 'music_names_lent'

HIGH = """
[A4 D5]w~ | [A4 D5]w | [A4 E5]w~ | [A4 E5]w | [G4 D5]w~ | [G4 D5]w |
[A4 D5]w~ | [A4 D5]w | [B4 E5]w~ | [B4 E5]w | [A4 D5]w | [A4 F#5]w |
"""
LOW = """
[D3 A3]w~ | [D3 A3]w | [D3 A3]w~ | [D3 A3]w | [D3 G3]w~ | [D3 G3]w |
[D3 A3]w~ | [D3 A3]w | [G2 D3]w~ | [G2 D3]w | [D3 A3]w~ | [D3 A3]w |
"""
HARP = """
D4e A4e D5e A5q.~ A5q | rw | rh E5e A4e re D4e~ | D4h rh | G3e D4e G4e D5q.~ D5q | rw |
rq A5e E5e D5e A4q.~ | A4h rh | G3e D4e B4e E5q.~ E5q | rw | rh D5e A4e D4q~ | D4h rh |
"""


def build():
    s = Score('names_lent', tonic='D', bpm=58, intro_bars=1, loop_bars=12, title='Lent', seed=1305)
    s.reverb = dict(rt60=4.6, predelay_ms=40, wet_db=2.5, damp=0.45)
    s.master = dict(lufs=-23.0, glue_ratio=1.1, lead_duck=0)
    s.variant('full', {}, lufs=-23.0)
    breath = [(2 + 2 * k + d, v) for k in range(6) for d, v in ((0, 0.6), (1, 1.0), (1.95, 0.65))]
    low = s.part('low', 'celli', role='pad', art='soft')
    low.at(1).play('@mp [D3 A3]w |')
    low.at(2).play('@mp' + LOW)
    low.expr((1, 0.1), *breath)
    va = s.part('high', 'violas', role='pad', art='soft', gain=-2)
    va.at(2).play('@mp' + HIGH)
    va.expr(*breath)
    far = s.part('far', 'oohs', role='choir', gain=-2)
    far.at(2).play('@p' + HIGH)
    far.expr(*breath)
    cb = s.part('cb', 'basses', role='low', art='soft', gain=-3)
    cb.at(1).play('@p D2w |')
    cb.at(2).play('@p' + 'D2w~ | D2w |' * 4 + 'G2w~ | G2w | D2w~ | D2w |')
    hp = s.part('harp', 'harp', role='lead')
    hp.at(1).play('@mp rh A3e D4e A4q |')
    hp.at(2).play('@mp' + HARP)
    bell = s.part('bell', 'glock', role='accent', gain=-6)
    bell.at(2).play('@p rw | rh A5h | rw | rw | rw | rh D6h | rw | rw | rw | rh E6h | rw | rw |')
    return s
