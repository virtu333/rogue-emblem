"""The Lieutenant's marked fights, "He Was Here First".

On the two hardest difficulties he reaches one stop an act before the army does. This is
what that stop sounds like: his own music, without him in the room. Nothing here is the
usual battle band: no drum kit, no bass guitar, no violins on the tune until the end.

Three ideas, all of them his (scores/boss_lieutenant.py):

  HEARD BEFORE IT HAPPENS. Each phrase of the first strain is heard backwards in the bar
  before it is played (`reverse`: reversed piano and voices that end on the phrase's own
  first note, on its downbeat).
  THE SAME CLOCK. 84 bpm, so a sixteenth here is an eighth of his theme at 168; it counts
  5 + 5 + 6 and never lines up with the bar until the next one begins.
  HIS EIGHT NOTES. Everything is inside his scale (B C D Eb F F# G# A), whose home notes
  are B, D, F and A-flat. The army's theme, in B, needs a C-sharp, which the scale does
  not have: the solo violin starts it twice, and is struck down where that note is due.

And the last bar of each strain is played twice, exactly, before the music goes on.

Form (bars): intro 1-2 | A 3-11 (his sign, low, on each of the four home notes) |
B 12-20 (his soldiers' chant; the army's theme cut off twice) | C 21-29 (his second tune,
rising through all four futures with everyone). Loop 3-29: 27 bars, 77 s.

Calm mix (before anyone has struck): the clock, the backwards phrases and his sign on one
clarinet. The soldiers hum, and his second tune is a bassoon alone.
"""

from engine.patterns import chart, drums
from engine.score import Score

from scores._battle import Battle

# his sign (5-1-b7-5, falling), slow, on B, D, F and A-flat; each answered a beat late
SIGN = """
F#4q. B3e~ B3q A3q | F#3h. rq | A4q. D4e~ D4q C4q | A3h. rq |
C5q. F4e~ F4q Eb4q | C4h. rq | Eb5q. Ab4e~ Ab4q F#4q | Eb4e F4e D4e Eb4e C4e D4e B3q | {last}
"""
LAST_A = 'Eb4e F4e D4e Eb4e C4e D4e B3q |'
SHADOW = """
rq C5q. F4e~ F4q | Eb4q C4h. | rq Eb5q. Ab4e~ Ab4q | F#4q Eb4h. |
rq F#5q. B4e~ B4q | A4q F#4h. | rq A4q. D4e~ D4q | C4q A3h. | C4q A3h. |
"""
# the soldiers: one note, and the note above it
CHANT = """
B2e B2e B2q C3e B2e rq | B2e B2e D3q C3e B2e rq | B2e B2e B2q C3e B2e rq | F3e F3e F3q Eb3e D3e rq |
B2e B2e B2q C3e B2e rq | B2e B2e D3q C3e B2e rq | F3e F3e F3q G#3e F3e rq | F#3e F3e Eb3q D3e C3e rq |
F#3e F3e Eb3q D3e C3e rq |
"""
# his second tune: it rises as the Thread does and slips at the top, in all four futures
TUNE = """
F#4e B4e D5e F#5q. F5q~ | F5h Eb5q D5q | A4e D5e F5e A5q. G#5q~ | G#5h F#5q F5q |
C5e F5e Ab5e C6q. B5q~ | B5h A5q G#5q | Eb5e Ab5e B5e Eb6q. D6q~ | D6q C6e B5e A5e G#5e F#5e F5e |
D6q C6e B5e A5e G#5e F#5e F5e |
"""
INTRO, A, B, C = 1, 3, 12, 21
CH_A = chart('Bm Bm Dm Dm Fm Fm Abm Bdim Bdim')
CH_B = chart('Bm Bm Bm Fdim Bm Bm Fdim Cdim Cdim')
CH_C = chart('Bm:3 Bdim:5 Dm:3 Ddim:5 Fm:3 Fdim:5 Abm:3 Abdim:5 Abdim')
HEADS = (0, 5, 10)          # the clock's groups, in sixteenths


def clock(part, bar, lo, hi, vel):
    """Sixteenths in groups of 5, 5 and 6: each group leans on its first note."""
    t = part.score.bar(bar)
    for k in range(16):
        head = k in HEADS
        part.note(t + k * 0.25, hi if (k - max(h for h in HEADS if h <= k)) % 2 else lo, 0.25,
                  vel=min(1.0, vel + (0.2 if head else 0)))


def build():
    s = Score('battle_marked', tonic='B', bpm=84, intro_bars=2, loop_bars=27,
              title='He Was Here First', seed=1203)
    s.reverb = dict(rt60=3.0, predelay_ms=32, wet_db=1.0)
    s.master = dict(lufs=-14.0, glue_ratio=1.5)
    b = Battle(s)
    b.section('intro', INTRO, chart('Bm Bm')).section('A', A, CH_A)
    b.section('B', B, CH_B).section('C', C, CH_C)

    # ---------------------------------------------------------------- the clock
    mar = b.part('clock', 'marimba', role='ostinato', gain=1.0)
    pizz = b.part('clock_pizz', 'violas', role='ostinato', art='pizz', pan=0.45)
    low = b.part('clock_low', 'celli', layer='full', role='ostinato', art='spic')
    cel = b.part('glass', 'celesta', role='accent', pan=-0.5)
    roots = {'intro': [(47, 54)] * 2, 'A': [(47, 54), (47, 54), (50, 57), (50, 57), (53, 60), (53, 60),
             (56, 63), (47, 53), (47, 53)],
             'B': [(47, 54), (47, 54), (47, 54), (47, 53), (47, 54), (47, 54), (50, 56), (48, 54), (48, 54)],
             'C': [(47, 54), (47, 53), (50, 57), (50, 56), (53, 60), (53, 59), (56, 63), (56, 62), (56, 62)]}
    for sec, pairs in roots.items():
        for i, (lo, hi) in enumerate(pairs):
            bar = b.bar(sec) + i
            clock(mar, bar, lo + 12, hi + 12, 0.5)
            if sec != 'intro':
                clock(pizz, bar, lo + 12, hi + 12, 0.45)
            if sec in ('B', 'C'):
                clock(low, bar, lo - 12 if lo - 12 >= 36 else lo, hi - 12, 0.6 if sec == 'C' else 0.5)
    for i, top in enumerate((78, 81, 84, 87)):
        t = s.bar(A + 2 * i + 1)
        for k, p in enumerate((top, top - 7, top - 9, top - 12)):
            cel.note(t + 2 + 0.5 * k, p, 0.5, vel=0.55)

    # ---------------------------------------------------------------- A: the sign
    sign = SIGN.format(last=LAST_A)
    b.lead('A', sign, inst='clarinet', name='sign_cl', dyn='f')
    b.lead('A', sign, inst='bassoon', name='sign_bn', layer='full', dyn='f', role='lead2')
    b.lead('A', sign, inst='celli', name='sign_vc', layer='full', dyn='f', role='lead2', art='sus')
    b.lead('A', SHADOW, inst='trumpets', name='shadow', layer='full', dyn='f', role='lead')
    # each phrase backwards, in the bar before it is played
    first = [('F#4', 'B3', 'A3'), ('A4', 'D4', 'C4'), ('C5', 'F4', 'Eb4'), ('Eb5', 'Ab4', 'F#4')]
    wins = [A - 1, A + 1, A + 3, A + 5, C + 8]   # the last one is the loop's way back to A
    gp = b.part('ghost_pno', 'grand', role='lead2', reverse=[(w, w + 1) for w in wins], gain=2.0)
    go = b.part('ghost_ooh', 'oohs', role='lead2', reverse=[(w, w + 1) for w in wins])
    for w, (x, y, z) in zip(wins, first + first[:1]):
        for g, up in ((gp, 12), (go, 0)):
            g.at(w).play(f'@f {x}q. {y}e~ {y}q {z}q |', transpose=up)
    b.pads('A', 'violas', n=2, lo=50, hi=65, art='trem', name='trem', vel=0.42)

    # ---------------------------------------------------------------- B: the soldiers
    b.lead('B', CHANT, inst='choir', name='chant', dyn='f', role='lead', transpose=12)
    b.lead('B', CHANT, inst='trombones', name='chant_tb', layer='full', dyn='mf', role='lead2', transpose=0)
    sv = b.part('army', 'solo_violin', role='lead')
    # F# B (C#...): the third note of the army's theme never comes
    sv.at(B + 1).play('@f rh F#5h | B5h. rq |')
    sv.at(B + 5).play('@ff rh F#5h | B5h. rq |')
    st = b.part('blow', 'trombones', layer='full', role='accent', art='stac')
    st.at(B + 2).play('@ff rh rq [B2 F3]q |')
    st.at(B + 6).play('@ff rh rq [B2 F3]q |')
    bl = b.part('blow_tp', 'trumpets', layer='full', role='accent', art='stac')
    bl.at(B + 2).play('@ff rh rq [C5 F5]q |')
    bl.at(B + 6).play('@ff rh rq [C5 F#5]q |')
    b.pads('B', 'violins2', n=2, lo=62, hi=76, art='trem', name='trem_hi', vel=0.4)

    # ---------------------------------------------------------------- C: every future
    b.lead('C', TUNE, inst='violins', layer='full', dyn='ff', art='sus')
    b.lead('C', TUNE, inst='bassoon', name='c_tune', layer='calm', dyn='mp', transpose=-12)
    b.lead('C', TUNE, inst='trumpets', name='tune_tp', layer='full', dyn='f', role='lead2', transpose=-12)
    b.lead('C', TUNE, inst='celli', name='sign_vc', layer='full', dyn='ff', role='lead2', transpose=-24, art='sus')
    b.choir('C', 'choir', n=3, lo=53, hi=70, vel=0.62)
    b.brass_pad('C', 'horns', n=3, lo=48, hi=65, vel=0.62)
    tb = b.part('ring', 'trombones', layer='full', role='pad')
    for i, (r, f) in enumerate(((47, 54), (47, 53), (50, 57), (50, 56), (53, 60), (53, 59), (56, 59),
                                (56, 62), (56, 62))):
        tb.note(s.bar(C + i), r, 3.8, vel=0.66)
        tb.note(s.bar(C + i), f, 3.8, vel=0.6)

    # ---------------------------------------------------------------- the floor
    cb = b.part('cb', 'basses', role='low')
    tu = b.part('tuba', 'tuba', layer='full', role='low')
    sub = b.part('sub', 'sub', role='sub')
    lowline = [35] * 2 + [35, 35, 38, 38, 41, 41, 32, 35, 35] + [35, 35, 35, 41, 35, 35, 41, 36, 36] \
        + [35, 35, 38, 38, 41, 41, 32, 32, 32]
    for i, p in enumerate(lowline):
        t = s.bar(1 + i)
        for h, d in ((0, 1.25), (1.25, 1.25), (2.5, 1.5)):
            cb.note(t + h, p, d, vel=0.66, art='sus')
        sub.note(t, p, 3.9, vel=0.55)
        if i >= C - 1:
            tu.note(t, p, 3.8, vel=0.66)
    tk = b.part('taiko', 'taiko', layer='full', role='timp')
    op = b.part('ritual', 'orch_perc', layer='full', role='accent')
    for bar in range(1, 30):
        sec = 'i' if bar < A else 'A' if bar < B else 'B' if bar < C else 'C'
        if sec in 'iA':
            tk.at(bar).play('@mp D2q~ D2s D2q~ D2s D2q. |')
            drums(op, bar, {'claves': '.....o....x.....', 'log_lo': 'x....x....x..o..'}, vel=0.5)
        elif sec == 'B':
            tk.at(bar).play('@mf D2q~ D2s D2q~ D2s D2e D2e D2e |')
            drums(op, bar, {'bd': 'x.........x.....', 'log_lo': 'x.o..x.o..x.o.o.',
                            'log_hi': '..o....o....o...', 'anvil': '............x...'}, vel=0.55)
        else:
            tk.at(bar).play('@ff D2e D2e D2s D2e D2e D2s D2e D2e D2s D2s |')
            drums(op, bar, {'bd': 'X....x....x.....', 'anvil': '....x.......x...',
                            'log_hi': 'x.xx.x.xx.x.x.xx'}, vel=0.62)
    cd = b.part('c_drum', 'taiko', layer='calm', role='timp')
    for bar in range(1, 30):
        cd.at(bar).play('@pp D2q~ D2s rs re rs D2s rq. |')
    for bar in (B, C):
        drums(op, bar, {'gong': 'x...............'}, vel=0.55)
    return b.finish()
