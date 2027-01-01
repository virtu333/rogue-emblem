"""Draft: the same song by the fire, for Home Base or the quiet after a run.

The second chorus at a little over half speed: nylon guitar and harp under a flute, then
the solo violin. The film shouts "steal the dawn"; here it is hummed.
"""

from engine.patterns import arp, chart, pad
from engine.score import Score

from scores._opening_song import CHORDS_2, CHORUS_2, THREAD_UNDER_2

KEY = 'music_draft_steal_the_dawn_camp'
DRAFT = True


def build():
    s = Score('draft_steal_the_dawn_camp', tonic='D', bpm=100, intro_bars=18,
              title='Steal the Dawn, by the Fire', seed=1202, one_shot=True)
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
    gtr.at(18).play('@mp [D3 A3 D4 F#4]w |')
    fl = s.part('fl', 'flute', role='lead')
    fl.at(3).play('@mf' + CHORUS_2, transpose=12)
    vn = s.part('vn', 'solo_violin', role='lead')
    vn.at(11).play('@mf' + CHORUS_2, transpose=12)
    vc = s.part('vc', 'celli', role='counter', art='soft')
    vc.at(11).play('@mp' + THREAD_UNDER_2)
    va = s.part('va', 'violas', role='pad', art='soft')
    pad(va, 11, ch[:-1], n=2, lo=53, hi=66, vel=0.4, art='soft')
    hp = s.part('hp', 'harp', role='accent')
    for i, c in enumerate('D4 E4 F#4 F#4 D4 E4 E4 D4'.split()):
        hp.at(11 + i).play(f'@mp {c}q rq rh |', transpose=12)
    cb = s.part('cb', 'basses', role='low', art='soft')
    from engine.patterns import bass
    bass(cb, 11, ch, 'w', 'r', floor=28, vel=0.45, art='soft')
    return s
