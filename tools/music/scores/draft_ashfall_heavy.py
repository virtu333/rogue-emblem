"""Draft: Ashfall played by the heavy band.

The riff, lament, harmony and tempo of battle_act4. Everything in it is low: celli, basses,
trombones, tuba, electric bass, a drum kit tuned for weight, and anvils where other themes have
cymbals. No violins, trumpets, woodwinds or choir; the only things above the smoke are the
army's horns and one violin. An audition of "each act has its own band" (Act IV the summit's).
"""

from engine.patterns import chart, drums
from engine.score import Score

from scores._battle import Battle
from scores.battle_act4 import CH_A, CH_B, LAMENT, RIFF

KEY = 'music_draft_ashfall_heavy'
DRAFT = True

STOMP = {'kick': 'x..x..x.x.x.....', 'snare': '........X.......', 'tom_floor': '..x..x......x.x.',
         'china': 'x...............'}
STOMP_FILL = {'kick': 'x..x..x.x.......', 'snare': '........X...x.xx', 'tom_floor': '..x..x....xxxxxx'}
DRIVE = {'kick': 'x.x.x.x.x.x.x.x.', 'snare': '....X.......X...', 'ride_bell': 'x...x...x...x...'}
DRIVE_FILL = {'kick': 'x.x.x.x.x.......', 'snare': '....X...xxxxXXXX', 'tom_floor': '............x.x.'}
CRUSH = {'kick': 'xxx.xxx.xxx.xxx.', 'snare': '....X.......X...', 'china': 'x...x...x...x...'}


def build():
    s = Score('draft_ashfall_heavy', tonic='C#', bpm=132, intro_bars=27,
              title='Ashfall, the Heavy Band', seed=1207, one_shot=True)
    s.reverb = dict(rt60=1.9, predelay_ms=20, wet_db=-2.0, damp=0.65)
    s.master = dict(lufs=-13.5, glue_ratio=1.8)
    b = Battle(s, full_lufs=-13.5, adaptive=False)
    b.section('intro', 1, CH_A[:3]).section('A', 3, CH_A).section('B', 11, CH_B)
    b.section('A2', 19, CH_B).section('end', 27, chart('C#m'))

    riff8 = RIFF * 4
    for sec, text in (('intro', RIFF), ('A', riff8)):
        b.lead(sec, text, inst='celli', name='riff_vc', transpose=12, dyn='ff', role='lead')
        b.lead(sec, text, inst='basses', name='riff_cb', transpose=0, dyn='ff', role='low', art='sus')
        b.rbass(sec, text=text, transpose=12)
    b.lead('A', riff8, inst='trombones', name='riff_tbn', transpose=12, dyn='ff', role='lead2')
    b.lead('A', riff8, inst='tuba', name='riff_tuba', transpose=0, dyn='ff', role='low')
    # a second line that grinds a semitone over the riff's turn
    b.lead('A', 'rw | rw | rw | rw | G#3h. A3q | C#4h. C4q | G#3h. A3q | D4h C#4h |', inst='horns',
           name='hn_low', dyn='f', role='counter')

    # the army, above the smoke
    b.lead('B', LAMENT, inst='horns', name='hn', dyn='ff', gain=2.5)
    b.lead('A2', LAMENT, inst='horns', name='hn', dyn='ff', gain=2.5)
    b.lead('A2', LAMENT, inst='solo_violin', name='vn', transpose=12, dyn='ff', gain=3.0)
    for sec, v in (('B', 0.66), ('A2', 0.74)):
        b.spic8(sec, 'celli', degrees='b b b b b b b b', lo=37, hi=54, vel=v)
        b.low(sec, 'q', vel=v)
        b.rbass(sec, rhythm='e e e e e e e e', notes='r r r r r r 8 r')
        b.sub(sec)
    b.sub('A')
    b.brass_pad('B', 'trombones', n=2, lo=40, hi=56, vel=0.5)
    b.stabs('A2', rhythm='q. q. q', lo=44, hi=60, vel=0.7, inst='trombones')
    tb = b.part('tuba_b', 'tuba', role='low')
    from engine.patterns import bass
    bass(tb, 19, CH_B, 'w', 'b', floor=30, vel=0.66)

    b.groove('intro', {'tom_floor': 'x..x..x.x.x.x.xx'}, crash=False)
    b.groove('A', STOMP, STOMP_FILL, every=4)
    b.groove('B', DRIVE, DRIVE_FILL, every=4)
    b.groove('A2', CRUSH, DRIVE_FILL, every=4)
    # anvils where the cymbals would be
    an = b.part('anvil', 'orch_perc', role='accent', gain=3.0)
    for bar in range(1, 27):
        drums(an, bar, {'anvil': '........X.......' if bar < 3 else '........X.....x.' if bar < 11
                        else '....x.......X...' if bar < 19 else '....X..x....X.x.'}, vel=0.7)
    low = b.part('blows', 'orch_perc', role='accent')
    for bar in (3, 7, 11, 15, 19, 23, 27):
        drums(low, bar, {'bd': 'X', 'gong' if bar in (3, 19, 27) else 'crash': 'x'}, vel=0.75)
    bells = b.part('bells', 'bells', role='accent')
    for bar in (1, 3, 7, 19, 23):
        bells.at(bar).play('@f C#5h G#4h |')
    b.timp('B', '@ff C#3q rq rh |')
    b.timp('A2', '@ff C#3q rq C#3q C#3e C#3e |')
    b.riser(9, beats=8)
    for name, tr in (('riff_vc', 12), ('riff_cb', 0), ('riff_tbn', 12), ('hn', 24), ('riff_tuba', 0)):
        s.parts[name].at(27).play('@ff C#2q rq rh |', transpose=tr)
    return b.finish()
