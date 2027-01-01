"""Draft: Bleached Rite played in the church it is about.

The tunes, harmony and 7/8 of battle_act3, with no drum kit, no bass guitar and no string
sections. The organ is the motor: a toccata in sixteenths over a limping pedal. An oboe starts
the tune, the army's solo violin and horns take it up, the priests chant on E and F under the
bells, and the choir has the bright strain with every stop out. An audition of "each act has
its own band" (Act III the rite's).
"""

from engine.patterns import arp, chart, drums, pad
from engine.score import Score

from scores._battle import Battle
from scores.battle_act3 import CH_A, CH_B, CH_C, MEL_A, MEL_B

KEY = 'music_draft_bleached_rite_choir'
DRAFT = True

CHANT = """
E3q E3q E3e E3q | F3q F3q F3q. | E3q E3q G3e F3q | F3h. re |
D3q D3q D3e E3q | F3q F3q A3q. | G3q F3q E3q. | B2h. re |
"""


def build():
    s = Score('draft_bleached_rite_choir', tonic='E', bpm=144, meter=(7, 8), intro_bars=35,
              title='Bleached Rite, in the Nave', seed=1206, one_shot=True)
    s.reverb = dict(rt60=3.6, predelay_ms=34, wet_db=1.0, damp=0.4, bright=1.2)
    s.master = dict(lufs=-14.0, glue_ratio=1.4)
    b = Battle(s, full_lufs=-14.0, adaptive=False)
    b.section('intro', 1, chart('Em:3.5 F:3.5')).section('A1', 3, CH_A).section('A1b', 11, CH_A)
    b.section('C', 19, CH_C).section('B', 27, CH_B).section('end', 35, chart('E:3.5'))

    # the motor: hands in sixteenths, feet on 2+2+3
    toc = b.part('toccata', 'organ', role='ostinato', gain=1.5,
                 fader=[(1, 0.0), (2.9, 0.0), (3, -10.0), (10.9, -10.0), (11, -3.0), (26.9, -3.0), (27, 0.0)])
    for sec in ('intro', 'A1', 'A1b'):
        arp(toc, b.bar(sec), b.chart(sec), '0 2 1 2 3 2 1', step=0.25, lo=59, hi=79, vel=0.55,
            dur=0.2)
    arp(toc, 27, CH_B, '0 1 2 3 4 3 2', step=0.25, lo=59, hi=84, vel=0.62, dur=0.2)
    ped = b.part('pedal', 'organ', role='bass', art='loud', gain=2.0)
    deep = b.part('pedal_32ft', 'sub', role='sub')   # the longest pipes
    for sec in ('intro', 'A1', 'A1b', 'B'):
        t = s.bar(b.bar(sec))
        for c, beats in b.chart(sec):
            root = 36 + (c.bass if hasattr(c, 'bass') and c.bass is not None else c.root) % 12
            if sec != 'intro':
                deep.note(t, 24 + root % 12 + (12 if root % 12 < 4 else 0), beats, vel=0.6)
            k = 0.0
            for step in ((1, 1, 1.5) if beats == 3.5 else (1, 1) if beats == 2 else (1.5,)):
                ped.note(t + k, root, step * 0.8, vel=0.66)
                k += step
            t += beats
    full = b.part('org_full', 'organ', role='pad', art='loud')
    pad(full, 27, CH_B, n=4, lo=52, hi=76, vel=0.55)
    soft = b.part('org_soft', 'organ', role='pad')
    pad(soft, 19, CH_C, n=3, lo=52, hi=69, vel=0.45)

    # the tune: a reed, then the army, then everyone with a voice
    b.lead('A1', MEL_A, inst='oboe', dyn='ff', gain=3.5)
    b.lead('A1', MEL_A, inst='flute', name='fl_low', dyn='f', role='lead2')
    b.lead('A1b', MEL_A, inst='solo_violin', name='vn', dyn='ff', gain=1.0)
    b.lead('A1b', MEL_A, inst='horns', name='hn', transpose=-12, dyn='f', role='lead2')
    b.choir('A1b', 'oohs', n=3, lo=55, hi=72, vel=0.55)
    b.lead('C', CHANT, inst='choir', name='priests', dyn='ff', gain=1.5)
    b.lead('C', CHANT, inst='bassoon', name='bsn', dyn='f', role='lead2')
    cry = 'rw. re | rw. re | rq rq B4e E5q | F5h. re | rw. re | rq rq A4e D5q | E5q F5q E5q. | D#5h. re |'
    b.lead('C', cry.replace('w.', 'h.'), inst='clarinet', name='cl', dyn='ff', gain=1.5)
    b.lead('B', MEL_B, inst='choir', name='people', dyn='ff', transpose=-12, gain=1.5)
    b.lead('B', MEL_B, inst='horns', name='hn', transpose=-12, dyn='ff', role='lead2')
    b.lead('B', MEL_B, inst='flute', name='fl', dyn='f', role='counter')
    b.choir('B', 'oohs', n=3, lo=55, hi=72, vel=0.6)

    bells = b.part('bells', 'bells', role='accent', gain=1.0)
    bells.at(1).play('@f E4q rq rq. | F4q rq rq. |')
    for bar in (3, 7, 11, 15):
        bells.at(bar).play('@f E4q rq rq. |')
    bells.at(19).play('@f E4q rq rq. | F4q rq rq. | E4q rq rq. | F4q rq rq. |'
                      ' D4q rq rq. | F4q rq rq. | E4q rq rq. | F#4q rq rq. |')
    bells.at(27).play('@ff E4q G#4q B4q. | C#5q A4q E4q. | F#4q A4q C#5q. | E4q G#4q B4q. |'
                      ' E4q G#4q B4q. | D5q A4q F#4q. | B4q F#4q D#5q. | B4q F#4q B4q. |')
    # skins only where a procession would carry them
    dr = b.part('procession', 'orch_perc', role='timp')
    for bar in range(11, 35):
        drums(dr, bar, {'bd': 'x...x...x.....' if bar < 27 else 'X...x...X...x.',
                        'tamb': '..............' if bar < 27 else 'x.x.x.x.x.x.x.'}, vel=0.6)
    hit = b.part('hits', 'orch_perc', role='accent')
    for bar in (11, 19, 27, 35):
        drums(hit, bar, {'gong' if bar == 19 else 'crash': 'X', 'bd': 'X'}, vel=0.7)
    b.timp('C', '@f E2q rq rq. | F2q rq rq. | E2q rq rq. | F2q rq rq. |'
                ' D2q rq rq. | F2q rq rq. | E2q rq rq. | B2e B2e B2e B2e B2e B2e B2e |')
    full.at(35).play('%loud @f [E3 B3 E4 G#4 B4]h. re |')
    s.parts['people'].at(35).play('@ff [E4 B4]h. re |')
    ped.at(35).play('%loud @f E2h. re |')
    bells.at(35).play('@ff E4h. re |')
    return b.finish()
