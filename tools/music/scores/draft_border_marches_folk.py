"""Draft: Border Marches played by another band.

The same tune, harmony and tempo as battle_act1_2 (bars 3-26), with none of the players
every other battle theme uses: no string sections, no brass, no drum kit, no bass guitar.
A fiddle and a flute carry it over accordion, strummed guitar, a plucked bass and hand
drums: the people of the border, not an orchestra. An audition of "each act has its own
band" (Act I the border's players).
"""

from engine.patterns import arp, drums
from engine.score import Score

from scores._battle import Battle
from scores.battle_act1_2 import CH_A, CH_B, MEL_A, OATH

KEY = 'music_draft_border_marches_folk'
DRAFT = True


def strum(part, bar, ch, lo=50, hi=70):
    """Down on one, up-strokes between: the gallop on six strings."""
    t = part.score.bar(bar)
    for c, beats in ch:
        tones = c.tones_in_range(lo, hi)[:4]
        for k in range(int(beats / 1.5)):
            for off, vel, order in ((0, 0.72, 1), (1.0, 0.46, -1), (1.5, 0.6, 1), (2.5, 0.48, -1)):
                if off >= beats - k * 3 + 1e-9 or k * 3 + off >= beats - 1e-9:
                    continue
                for j, p in enumerate(tones[::order]):
                    part.note(t + k * 3 + off + 0.02 * j, p, 0.45, vel=vel)
        t += beats


def build():
    s = Score('draft_border_marches_folk', tonic='G', bpm=150, meter=(6, 8), intro_bars=26,
              title='Border Marches, the Border Band', seed=1204, one_shot=True)
    s.palette = {'solo_violin': 'legacy'}
    s.reverb = dict(rt60=1.3, predelay_ms=14, wet_db=-3.0)
    s.master = dict(lufs=-14.0, glue_ratio=1.5)
    b = Battle(s, full_lufs=-14.0, adaptive=False)
    b.section('intro', 1, CH_A[:1] * 2)
    b.section('A1', 3, CH_A).section('A2', 11, CH_A).section('B', 19, CH_B)

    b.lead('A1', MEL_A, inst='solo_violin', name='fiddle', dyn='f')
    b.lead('A2', MEL_A, inst='solo_violin', name='fiddle', dyn='ff')
    b.lead('A2', MEL_A, inst='flute', name='fl', dyn='f', role='lead2')
    b.lead('B', OATH, inst='accordion', name='squeeze', dyn='ff', role='lead')
    b.lead('B', OATH, inst='clarinet', name='cl', dyn='f', role='lead2', transpose=-12)
    # the fiddle dances over the oath
    fd = s.parts['fiddle']
    arp(fd, 19, CH_B, '2 1 0 1 2 3', step=0.5, lo=62, hi=82, vel=0.55, accent_every=1.5)

    gt = b.part('gtr', 'nylon', role='ostinato', gain=3.0)
    for sec in ('intro', 'A1', 'A2', 'B'):
        strum(gt, b.bar(sec), b.chart(sec))
    # the accordion breathes on the off-beats
    ac = b.part('acc', 'accordion', role='pad', gain=2.0)
    for sec in ('A1', 'A2'):
        t = s.bar(b.bar(sec))
        for c, beats in b.chart(sec):
            tones = [p for p in c.tones_in_range(55, 69)][:3]
            k = 0.5
            while k < beats - 0.1:
                for p in tones:
                    ac.note(t + k, p, 0.9, vel=0.55)
                k += 1.5
            t += beats
    bs = b.part('bass', 'basses', role='bass', art='pizz', gain=2.0)
    from engine.patterns import bass
    for sec in ('intro', 'A1', 'A2', 'B'):
        bass(bs, b.bar(sec), b.chart(sec), 'q. q.', 'r 5', floor=31, vel=0.8, art='pizz')
    mb = b.part('mar', 'marimba', role='ostinato', gain=-1.0)
    arp(mb, 11, CH_A, '0 2 1 2 1 2', step=0.5, lo=60, hi=79, vel=0.5, accent_every=1.5)
    hand = b.part('hand', 'taiko', role='timp')
    op = b.part('sticks', 'orch_perc', role='accent', gain=2.0)
    for bar in range(1, 27):
        hand.at(bar).play('@f D3e D3e D3e D3q D3e |' if bar % 4 else '@f D3e D3e D3e D3e D3e D3e |')
        drums(op, bar, {'log_lo': 'x.....x.....', 'log_hi': '....o.x.o.o.' if bar >= 3 else '............',
                        'tamb': '......x.....' if bar < 11 else 'o.o.o.x.o.o.'}, vel=0.6)
    return b.finish()
