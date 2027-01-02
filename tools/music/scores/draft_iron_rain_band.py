"""Draft: Iron Rain played by the Empire's marching band.

The tunes, harmony and tempo of battle_act2, with no strings but one violin, no drum kit and
no bass guitar. Fifes and bell lyre carry the occupiers' march over low brass and a line of
field drums; one piano plays the quiet tune alone, as somebody indoors might; then the army's
horns and solo violin answer in E-flat and the march comes back at full strength. An audition
of "each act has its own band" (Act II the Empire's).
"""

from engine.patterns import bass, chart, drums, ostinato
from engine.score import Score

from scores._battle import Battle
from scores.battle_act2 import CH_A, CH_A2, CH_B, CH_C, LONE, MEL_A2, RIFF, THREAD_B

KEY = 'music_draft_iron_rain_band'
DRAFT = True

FIFES = """
G5h. Eb5q | C6h Bb5h | D6h Bb5h | G5w | G5h. Eb5q | C6h D6h | Ab5h C6h | D6h B5h |
"""
ROUND = [('peak', 2900, 0.8, -2.0), ('highshelf', 5000, 0.7, -3.0)]
MARCH = 'x.xxx.x.x.xxx.xx'
ROLL_OFF = 'x.xxx.xxxxxxXXXX'


def build():
    s = Score('draft_iron_rain_band', tonic='C', bpm=160, intro_bars=35,
              title='Iron Rain, the Occupation Band', seed=1205, one_shot=True)
    s.reverb = dict(rt60=1.7, predelay_ms=24, wet_db=-1.5)
    s.master = dict(lufs=-13.5, glue_ratio=1.5)
    b = Battle(s, full_lufs=-13.5, adaptive=False)
    b.section('intro', 1, chart('Cm Cm')).section('A', 3, CH_A).section('C', 11, CH_C)
    b.section('B', 19, CH_B).section('A2', 27, CH_A2).section('end', 35, chart('Cm'))

    # the drill, on everything low that can be carried on a march
    for sec in ('A', 'A2'):
        b.lead(sec, RIFF + RIFF, inst='trombones', name='riff_tbn', dyn='f', art='stac', role='lead2')
        b.lead(sec, RIFF + RIFF, inst='bassoon', name='riff_bsn', dyn='f', art='stac', role='counter')
        b.lead(sec, RIFF + RIFF, inst='tuba', name='riff_tuba', dyn='f', transpose=-12, art='stac',
               role='bass', gain=2.0)

    # the occupiers: fifes and a bell lyre
    # wooden fifes, not a piccolo on top: the tune an octave lower, a clarinet inside it
    b.lead('A', MEL_A2, inst='flute', name='fife1', transpose=12, dyn='f', eq=ROUND,
           fader=[(1, 0.0), (26.9, 0.0), (27, -4.0)])
    b.lead('A', MEL_A2, inst='clarinet', name='fife_cl', transpose=12, dyn='mf', role='lead2')
    b.lead('A', MEL_A2, inst='piccolo', name='fife2', transpose=12, dyn='mf', role='counter', eq=ROUND)
    b.lead('A2', MEL_A2, inst='trumpets', transpose=12, dyn='ff')
    b.lead('A2', MEL_A2, inst='horns', name='hn', dyn='ff', role='lead2')
    b.lead('A2', FIFES, inst='flute', name='fife1', dyn='f')
    b.lead('A2', FIFES, inst='piccolo', name='fife2', dyn='mf', role='counter')
    lyre = b.part('lyre', 'glock', role='accent', gain=-3.0)
    for bar, notes in ((3, 'C5q G4q C5q Eb5q'), (7, 'C5q G4q C5q Eb5q'), (27, 'C5q G4q C5q Eb5q'),
                       (31, 'C5q G4q C5q Eb5q')):
        lyre.at(bar).play(f'@f {notes} |')

    # somebody indoors
    pn = b.part('pno', 'grand', role='lead', gain=2.0)
    pn.at(11).play('@mf ' + LONE)
    pn.at(11).play('@mp ' + LONE, transpose=12)
    left = b.part('pno_l', 'grand', role='keys')
    ostinato(left, 11, CH_C, 'q q q q', '0 2 1 2', lo=41, hi=60, vel=0.42)

    # the army: a violin and horns, over the same band turned to E-flat
    b.lead('B', THREAD_B, inst='solo_violin', name='vn', dyn='ff', gain=1.5)
    b.lead('B', THREAD_B, inst='horns', name='hn', transpose=-12, dyn='ff')
    tb = b.part('tuba_b', 'tuba', role='bass', art='stac')
    bass(tb, 19, CH_B, 'q q q q', 'r 5 r 5', floor=34, vel=0.7, art='stac')
    # the off-beats every band in the world plays
    off = b.part('offs', 'clarinet', role='ostinato')
    tp = b.part('offs_tpt', 'trumpets', role='accent', art='stac', gain=-2.0)
    for p, lo, hi, vel in ((off, 60, 76, 0.6), (tp, 58, 74, 0.5)):
        for sec in ('B',):
            t = s.bar(b.bar(sec))
            for c, beats in b.chart(sec):
                tones = c.tones_in_range(lo, hi)[:3]
                for k in range(int(beats)):
                    for q in tones[:2] if p is tp else tones[1:2]:
                        p.note(t + k + 0.5, q, 0.4, vel=vel)
                t += beats
    b.brass_pad('B', 'trombones', n=3, lo=46, hi=62, vel=0.5)
    b.brass_pad('A2', 'trombones', n=3, lo=48, hi=64, vel=0.5, name='bpad_hi')

    # a line of field drums; only their sticks are left under the piano
    fd = b.part('field', 'orch_perc', role='timp', gain=2.5)
    big = b.part('big_drum', 'orch_perc', role='timp', gain=4.0)
    for bar in range(1, 35):
        if 11 <= bar < 19:
            drums(fd, bar, {'sn_taps': 'x.......x.......' if bar < 17 else 'x...x...x.x.xxxx'}, vel=0.4)
            continue
        last = bar in (2, 6, 10, 22, 26, 30, 34)
        drums(fd, bar, {'sn': ROLL_OFF if last else MARCH, 'sn_off': 'x..ox..ox..ox..o'},
              vel=0.66)
        drums(big, bar, {'bd': 'X.......x.......'}, vel=0.75)
    cym = b.part('cym', 'orch_perc', role='accent')
    for bar in (3, 7, 19, 23, 27, 31, 35):
        drums(cym, bar, {'crash': 'X', 'bd': 'X'}, vel=0.72)
    end = '@ff C4q rq rh |'
    for inst, name, tr in (('trumpets', 'lead_trumpets', 12), ('horns', 'hn', 0),
                           ('trombones', 'riff_tbn', -12), ('flute', 'fife1', 24),
                           ('tuba', 'riff_tuba', -24)):
        s.parts[name].at(35).play(end, transpose=tr)
    return b.finish()
