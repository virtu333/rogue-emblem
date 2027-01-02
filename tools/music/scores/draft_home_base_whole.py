"""The camp after the true ending: "Somebody Else's Turn to Sing".

The opening film's song in the camp's own rocking meter. Nobody is counting any more, so the
tune goes round the fire, two bars each: clarinet, oboe, flute, violin, then horn, accordion,
bassoon and violin again. In the middle the camp's first tune (home_base, "Embers of the Old
Kingdom") comes back in this key, the two having been the same four notes all along. Then
everyone plays the song, and the voices hum it.

12/8, dotted quarter = 72, D major. Form (bars): guitar 1-2 | the second chorus, passed round
3-10 | the first chorus, passed round 11-18 | the camp's tune 19-26 | everyone 27-34.
Loop 3-34: 32 bars, 107 s.
"""

from engine.patterns import arp, bass, chart, drums, pad
from engine.score import Score

from scores import home_base
from scores._opening_song import (CHORDS_1, CHORDS_2, CHORUS_1, CHORUS_2, THREAD_UNDER_2,
                                  lilt)

KEY = 'music_home_base_whole'
DRAFT = True
ROCK = '0 2 4 5 4 2'


def _slow(text):
    """A 4/4 chart in this piece's bars (six eighth-pairs for four quarters)."""
    return [(c, beats * 1.5) for c, beats in chart(text)]


def _bars(text, a, b):
    """Bars a..b of a line (1-based), a tie out of the last bar dropped."""
    out = ' |'.join(text.strip().strip('|').split('|')[a - 1:b]).rstrip()
    return out.rstrip('~') + ' |'


def build():
    s = Score('draft_home_base_whole', tonic='D', bpm=108, meter=(12, 8), intro_bars=2,
              loop_bars=32, title="Somebody Else's Turn to Sing", seed=1302)
    s.reverb = dict(rt60=2.4, predelay_ms=26, wet_db=0.0)
    s.master = dict(lufs=-17.0, glue_ratio=1.2, lead_duck=1.5)
    s.variant('full', {}, lufs=-17.0)
    two, one = _slow(CHORDS_2), _slow(CHORDS_1)
    two[3] = one[3] = (chart('F#m')[0][0], 6.0)
    camp = [(c, beats) for c, beats in chart('D:3 F#m:3 G:3 A:3 D:3 Bm:3 Em7:1.5 A7:1.5 D:3')]
    A, B, C, D = 3, 11, 19, 27

    gtr = s.part('gtr', 'nylon', role='keys')
    arp(gtr, 1, chart('D:6 D:6'), ROCK, step=0.5, lo=50, hi=76, vel=0.52, accent_every=1.5)
    for bar, ch in ((A, two), (B, one), (C, camp * 2), (D, two)):
        arp(gtr, bar, ch, ROCK, step=0.5, lo=48, hi=76, vel=0.5, accent_every=1.5)

    # ---------------------------------------------------- round the fire
    def turn(name, inst, bar, text, a, b, transpose=0, dyn='mf', **opts):
        p = s.part(name, inst, role='lead', **opts) if name not in s.parts else s.parts[name]
        lilt(p, bar, _bars(text, a, b), transpose=transpose, dyn=dyn)
        return p
    turn('cl', 'clarinet', A, CHORUS_2, 1, 2)
    turn('ob', 'oboe', A + 2, CHORUS_2, 3, 4)
    turn('fl', 'flute', A + 4, CHORUS_2, 5, 6, transpose=12)
    turn('vn', 'solo_violin', A + 6, CHORUS_2, 7, 8, transpose=12)
    turn('hn', 'horns', B, CHORUS_1, 1, 2)
    turn('acc', 'accordion', B + 2, CHORUS_1, 3, 4)
    turn('bsn', 'bassoon', B + 4, CHORUS_1, 5, 6, transpose=-12)
    turn('vn', 'solo_violin', B + 6, CHORUS_1, 7, 8, transpose=12)

    # ---------------------------------------------------- the camp's own tune (6/8 in F)
    def camp_line(part, bar, text, transpose, dyn):
        part.at(bar)
        part.play(f'@{dyn} ' + text.replace('|', ' '), transpose=transpose)
    camp_line(s.parts['fl'], C, home_base.MEL, -3, 'mf')
    camp_line(s.parts['cl'], C, home_base.COUNTER, -3, 'mp')
    camp_line(s.parts['vn'], C + 4, home_base.MEL, -3, 'mf')
    hn2 = s.part('hn2', 'horns', role='counter')
    camp_line(hn2, C + 4, home_base.COUNTER, -3, 'mp')
    camp_line(s.parts['fl'], C + 4, home_base.COUNTER, 9, 'mp')

    # ---------------------------------------------------- everyone
    strings = s.part('strings', 'violins', role='lead', art='sus')
    lilt(strings, D, CHORUS_2, transpose=12, dyn='mf')
    lilt(s.parts['vn'], D, CHORUS_2, transpose=12, dyn='mf')
    hum = s.part('hum', 'oohs', role='lead2')
    lilt(hum, D, CHORUS_2, dyn='mf')
    lilt(s.parts['cl'], D, CHORUS_2, dyn='mp')
    thr = s.part('thread', 'celli', role='counter', art='sus')
    lilt(thr, D, THREAD_UNDER_2, dyn='mf')
    lilt(thr, A, THREAD_UNDER_2, dyn='mp')
    glock = s.part('glock', 'glock', role='accent', gain=-4)
    for i, n in enumerate('D6 E6 F#6 C#6 D6 B5 E6 D6'.split()):
        glock.at(D + i).play(f'@mp r:3 {n}:3 |')

    # ---------------------------------------------------- the bed
    va = s.part('va', 'violas', role='pad', art='soft')
    vn2 = s.part('vn2', 'violins2', role='pad', art='soft')
    cb = s.part('cb', 'basses', role='low', art='pizz')
    for bar, ch in ((A, two), (B, one), (C, camp * 2), (D, two)):
        pad(va, bar, ch, n=2, lo=53, hi=67, vel=0.4, art='soft')
        bass(cb, bar, ch, 'q. q.', 'r 5', floor=28, vel=0.5, art='pizz')
    for bar, ch in ((C, camp * 2), (D, two)):
        pad(vn2, bar, ch, n=2, lo=60, hi=74, vel=0.4, art='soft')
    hp = s.part('hp', 'harp', role='keys', gain=-3)
    for bar, ch in ((B, one), (D, two)):
        arp(hp, bar, ch, '2 3 4 5 4 3', step=0.5, lo=62, hi=86, vel=0.42)
    tap = s.part('tap', 'orch_perc', role='accent', gain=-5)
    for bar in range(B, D + 8):
        drums(tap, bar, {'tamb': '..x..x..x..x' if bar >= C else '.....x.....x'}, step=0.5, vel=0.34)
    drums(tap, D, {'tri': 'x'}, step=0.5, vel=0.5)
    return s
