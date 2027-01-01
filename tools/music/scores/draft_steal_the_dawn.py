"""Draft: the opening film's song as battle music, for the army's last push.

"Steal the Dawn" sung once by a stranger in the film, then by the army in the game: the
chorus on strings and trumpets with the band under it, the game's own Thread in the
horns beneath (it fits over the same chords), then the second chorus a step up with the
choir on the tune. D major into E major, 180 bpm. A one-shot sample, not a loop.
"""

from engine.patterns import chart
from engine.score import Score

from scores._battle import Battle
from scores._opening_song import (CHORDS_1, CHORDS_2, CHORUS_1, CHORUS_2, OPENING_LINE,
                                  THREAD_UNDER, THREAD_UNDER_2)

KEY = 'music_draft_steal_the_dawn'
DRAFT = True

DRIVE = {'kick': 'x.....x.x.....x.', 'rim': '....X.......X...', 'hat': 'X.x.X.x.X.x.X.x.'}
OPEN = {'kick': 'x.x...x.x.x...x.', 'rim': '....X.......X...', 'ride': 'X.x.X.x.X.x.X.x.'}
FILL = {'kick': 'x.....x.x.......', 'snare': '....X...xxxxXXXX', 'tom_lo': '............xx..'}


def build():
    s = Score('draft_steal_the_dawn', tonic='D', bpm=180, intro_bars=40, title='Steal the Dawn',
              seed=1201, one_shot=True)
    s.reverb = dict(rt60=2.1, predelay_ms=24, wet_db=-1.0)
    s.master = dict(lufs=-13.5, glue_ratio=1.6)
    b = Battle(s, full_lufs=-13.5, adaptive=False)
    b.section('line', 1, chart('D5 D5 A A7'))
    b.section('run', 5, chart('Bm A G A'))
    b.section('c1', 9, chart(CHORDS_1)).section('c2', 17, chart(CHORDS_2))
    b.section('d1', 25, chart('A B E G#5 C#m G#m A:2 B:2 E'))
    b.section('d2', 33, chart('A B E G#5 C#m F# B E'))

    # the line alone, then the band
    b.lead('line', OPENING_LINE, inst='solo_violin', dyn='mp', transpose=12)
    b.pads('line', 'violas', n=2, lo=50, hi=66, vel=0.34, art='soft')
    b.part('pno', 'grand', role='keys').at(1).play(
        '@mp [D3 A3 D4]w | [B2 F#3 D4]w | [G2 D3 B3]w | [A2 E3 C#4]w |')
    b.lead('run', 'F#5e D5e F#5e B5q. A5e F#5e | E5e C#5e E5e A5q. G5e E5e |'
                  ' D5e B4e D5e G5q. F#5e D5e | E5q F#5q G5q A5q |', inst='violins', dyn='ff')
    b.riser(3, beats=8)

    a = dict(rig=True, gain_db=25, mid_hz=650, mid_db=1.5, bias=0.3, treble_db=1.0)
    gl = b.part('gtr_L', 'egtr', role='section', pan=-0.9, width=0.0, amp=a, reverb=0.06)
    gr = b.part('gtr_R', 'egtr2', role='section', pan=0.9, width=0.0, amp=a, reverb=0.06)
    for sec in ('run', 'c1', 'c2', 'd1', 'd2'):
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
        b.groove(sec, DRIVE if sec in ('run', 'c1') else OPEN, FILL, every=4 if sec == 'run' else 8)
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
    b.riser(23, beats=8)
    b.timp('run', '@f B2q rq rq B2q | A2q rq rq A2q | G2q rq rq G2q | %roll A2w |')
    return b.finish()
