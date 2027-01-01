"""Steal the Dawn, by the Fire: Home Base after a run that was won.

The opening film's song at a little over half speed, hummed where the film shouts it. Form
(bars): guitar 1-2 | the second chorus on a flute 3-10, then on the solo violin 11-18 | the
first chorus on a clarinet 19-26, then violin and flute together 27-34. Loop 3-34: 32 bars,
77 s. Notes of the song: _opening_song.py.
"""

from engine.patterns import arp, bass, chart, pad
from engine.score import Score

from scores._opening_song import (CHORDS_1, CHORDS_2, CHORUS_1, CHORUS_2, THREAD_UNDER,
                                  THREAD_UNDER_2)


def build():
    s = Score('home_base_dawn', tonic='D', bpm=100, intro_bars=2, loop_bars=32,
              title='Steal the Dawn, by the Fire', seed=1202)
    s.reverb = dict(rt60=2.6, predelay_ms=28, wet_db=0.5)
    s.master = dict(lufs=-17.0, glue_ratio=1.2)
    s.variant('full', {}, lufs=-17.0)
    ch = chart(CHORDS_2)
    ch[3] = chart('F#m')[0]
    gtr = s.part('gtr', 'nylon', role='keys')
    arp(gtr, 1, chart('D D'), '0 2 3 4 3 2 4 3', step=0.5, lo=48, hi=74, vel=0.5, accent_every=2)
    for bar in (3, 11):
        arp(gtr, bar, ch[:-1], '0 2 3 4 3 2 4 3', step=0.5, lo=45, hi=74, vel=0.5, accent_every=2)
    gtr.at(10).play('@mp G2e D3e G3e B3e A2e E3e A3e C#4e |')
    gtr.at(18).play('@mp D3e A3e D4e F#4e A4e F#4e D4e A3e |')
    one = chart(CHORDS_1)
    one[3] = chart('F#m')[0]
    for bar in (19, 27):
        arp(gtr, bar, one, '0 2 3 4 3 2 4 3', step=0.5, lo=45, hi=74, vel=0.5, accent_every=2)
    fl = s.part('fl', 'flute', role='lead')
    fl.at(3).play('@mf' + CHORUS_2, transpose=12)
    vn = s.part('vn', 'solo_violin', role='lead')
    vn.at(11).play('@mf' + CHORUS_2, transpose=12)
    cl = s.part('cl', 'clarinet', role='lead')
    cl.at(19).play('@mf' + CHORUS_1)
    vn.at(27).play('@mf' + CHORUS_1, transpose=12)
    fl.at(27).play('@mp' + CHORUS_1)
    vc = s.part('vc', 'celli', role='counter', art='soft')
    vc.at(11).play('@mp' + THREAD_UNDER_2)
    vc.at(27).play('@mp' + THREAD_UNDER)
    va = s.part('va', 'violas', role='pad', art='soft')
    pad(va, 11, ch[:-1], n=2, lo=53, hi=66, vel=0.4, art='soft')
    pad(va, 19, one, n=2, lo=53, hi=66, vel=0.34, art='soft')
    pad(va, 27, one, n=2, lo=53, hi=66, vel=0.42, art='soft')
    hp = s.part('hp', 'harp', role='accent')
    for i, c in enumerate('D4 E4 F#4 F#4 D4 E4 E4 D4'.split()):
        hp.at(11 + i).play(f'@mp {c}q rq rh |', transpose=12)
    for i, c in enumerate('B3 C#4 D4 C#4 B3 C#4 B3 D4'.split()):
        hp.at(27 + i).play(f'@mp {c}q rq rh |', transpose=12)
    cb = s.part('cb', 'basses', role='low', art='soft')
    bass(cb, 11, ch, 'w', 'r', floor=28, vel=0.45, art='soft')
    bass(cb, 19, one, 'w', 'r', floor=28, vel=0.4, art='soft')
    bass(cb, 27, one, 'w', 'r', floor=28, vel=0.45, art='soft')
    return s
