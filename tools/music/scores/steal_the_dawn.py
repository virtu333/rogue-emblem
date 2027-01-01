"""Steal the Dawn: the opening film's song, for the Lieutenant's last health bar.

One stranger sings it in the film; here the army takes it up. His theme stops when his last
Revival Stone breaks (at half health where he carries none), and this is what comes back: the
song's first line on one violin, then the band, and both choruses on strings and trumpets
with the game's own Thread in the horns beneath (it fits over the same chords). Then both
again a step up, with the choir on the tune.

D major into E major, 180 bpm. Form (bars): the line 1-4 | the run-in 5-8 | chorus one 9-16 |
chorus two 17-24 | both a step up 25-40 | the line again, over the Thread 41-48 | the run-in
49-52. Loop 9-52: 44 bars, 59 s. Notes of the song: _opening_song.py.
"""

from engine.patterns import chart
from engine.score import Score

from scores._battle import Battle
from scores._opening_song import (CHORDS_1, CHORDS_2, CHORUS_1, CHORUS_2, OPENING_LINE,
                                  THREAD_UNDER, THREAD_UNDER_2)

DRIVE = {'kick': 'x.....x.x.....x.', 'rim': '....X.......X...', 'hat': 'X.x.X.x.X.x.X.x.'}
OPEN = {'kick': 'x.x...x.x.x...x.', 'rim': '....X.......X...', 'ride': 'X.x.X.x.X.x.X.x.'}
FILL = {'kick': 'x.....x.x.......', 'snare': '....X...xxxxXXXX', 'tom_lo': '............xx..'}

RUN_IN = """
F#5e D5e F#5e B5q. A5e F#5e | E5e C#5e E5e A5q. G5e E5e | D5e B4e D5e G5q. F#5e D5e |
E5q F#5q G5q A5q |
"""


def build():
    s = Score('steal_the_dawn', tonic='D', bpm=180, intro_bars=8, loop_bars=44,
              title='Steal the Dawn', seed=1201)
    s.reverb = dict(rt60=2.1, predelay_ms=24, wet_db=-1.0)
    s.master = dict(lufs=-14.0, glue_ratio=1.6)
    b = Battle(s, full_lufs=-14.0, adaptive=False)
    b.section('line', 1, chart('D5 D5 A A7'))
    b.section('run', 5, chart('Bm A G A'))
    b.section('c1', 9, chart(CHORDS_1)).section('c2', 17, chart(CHORDS_2))
    b.section('d1', 25, chart('A B E G#5 C#m G#m A:2 B:2 E'))
    b.section('d2', 33, chart('A B E G#5 C#m F# B E'))
    b.section('rest', 41, chart('D5 D5 A A7 D5 D5 A A7')).section('run2', 49, chart('Bm A G A'))

    # the line alone, then the band
    b.lead('line', OPENING_LINE, inst='solo_violin', dyn='mp', transpose=12)
    b.pads('line', 'violas', n=2, lo=50, hi=66, vel=0.34, art='soft')
    b.part('pno', 'grand', role='keys').at(1).play(
        '@mp [D3 A3 D4]w | [B2 F#3 D4]w | [G2 D3 B3]w | [A2 E3 C#4]w |')
    for sec in ('run', 'run2'):
        b.lead(sec, RUN_IN, inst='violins', dyn='ff')
    b.riser(3, beats=8)

    a = dict(rig=True, gain_db=25, mid_hz=650, mid_db=1.5, bias=0.3, treble_db=1.0)
    gl = b.part('gtr_L', 'egtr', role='section', pan=-0.9, width=0.0, amp=a, reverb=0.06)
    gr = b.part('gtr_R', 'egtr2', role='section', pan=0.9, width=0.0, amp=a, reverb=0.06)
    for sec in ('run', 'c1', 'c2', 'd1', 'd2', 'run2'):
        t = s.bar(b.bar(sec))
        for c, beats in b.chart(sec):
            r = 40 + (c.root - 4) % 12
            r -= 12 if r > 47 else 0
            if r < 38:
                r += 12
            for g in (gl, gr):
                for p in (r, r + 7, r + 12):
                    g.note(t, p, beats * 0.96, vel=0.78)
            t += beats
        b.rbass(sec)
        b.groove(sec, DRIVE if sec in ('run', 'c1', 'run2') else OPEN, FILL, every=4 if sec.startswith('run') else 8)
        b.spic8(sec, 'celli', lo=38, hi=55)
        b.spic16(sec, 'violins2', pattern='0 1 2 1', lo=62, hi=81, vel=0.5)
        b.low(sec, 'q')
        b.hit(b.bar(sec))

    b.lead('c1', CHORUS_1, inst='violins', name='tune', dyn='ff', art='sus', transpose=12)
    b.lead('c1', CHORUS_1, inst='trumpets', name='tune_tpt', dyn='f', role='lead2')
    b.lead('c1', THREAD_UNDER, inst='horns', name='thread', dyn='f', role='counter')
    b.lead('c2', CHORUS_2, inst='violins', name='tune', dyn='ff', art='sus', transpose=12)
    b.lead('c2', CHORUS_2, inst='trumpets', name='tune_tpt', dyn='ff', role='lead2')
    b.lead('c2', THREAD_UNDER_2, inst='horns', name='thread', dyn='ff', role='counter')
    # a step up, the army sings it
    b.lead('d1', CHORUS_1, inst='violins', name='tune', dyn='fff', art='sus', transpose=14)
    b.lead('d1', CHORUS_1, inst='trumpets', name='tune_tpt', dyn='ff', role='lead2', transpose=2)
    b.lead('d1', CHORUS_1, inst='choir', name='sung', dyn='ff', role='lead2', transpose=2)
    b.lead('d1', THREAD_UNDER, inst='horns', name='thread', dyn='ff', role='counter', transpose=2)
    end = CHORUS_2.strip().split('|')
    d2 = '|'.join(end[:6]) + '| E4q E4e C#4q D4q E4e | D5w |'
    for inst, name, tr, role in (('violins', 'tune', 14, 'lead'), ('trumpets', 'tune_tpt', 2, 'lead2'),
                                 ('choir', 'sung', 2, 'lead2')):
        b.lead('d2', d2, inst=inst, name=name, dyn='ff', role=role, transpose=tr,
               art='sus' if inst == 'violins' else None)
    b.lead('d2', THREAD_UNDER_2, inst='horns', name='thread', dyn='ff', role='counter', transpose=2)
    for sec in ('c1', 'c2', 'd1', 'd2'):
        b.brass_pad(sec, 'trombones', n=2, lo=45, hi=61, vel=0.6)
        b.pads(sec, 'violas', n=2, lo=53, hi=67, art='sus')
    # a breath before it all comes round: the violin alone again, over the Thread
    b.lead('rest', OPENING_LINE, inst='solo_violin', dyn='f', transpose=12)
    b.lead('rest', 'rw | rw | rw | rw |' + OPENING_LINE, inst='violins', name='tune', dyn='f',
           art='sus', transpose=12)
    b.lead('rest', 'A3h D4h | E4h A4h | E4h A4h | G4h E4h |' * 2, inst='horns', name='thread',
           dyn='mf', role='counter')
    b.pads('rest', 'violas', n=2, lo=53, hi=67, art='sus')
    b.low('rest', 'w')
    b.groove('rest', {'kick': 'x.......x.......', 'ride': 'x...x...x...x...'}, every=8)
    b.timp('rest', '@mp D2q rq rh | D2q rq rh | A2q rq rh | A2q rq rh |'
                   ' D2q rq rh | D2q rq rh | A2q rq rh | @f %roll A2w |')
    b.riser(23, beats=8)
    b.riser(47, beats=8)
    for sec in ('run', 'run2'):
        b.timp(sec, '@f B2q rq rq B2q | A2q rq rq A2q | G2q rq rq G2q | %roll A2w |')
    return b.finish()
