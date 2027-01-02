"""The Entity's finale in the true ending: "Everyone Made It Home".

The Sleeper has eaten every name in the army, and the music with them: until Sera rings the
handbell there is only its hum. This is what comes back with the names. It is the opening
film's song, three quarters as fast, sung by the army that one stranger sang about.

  intro  the bell rings twice, and twice again; the strings start to move; the horns hold
         the Thread (A-D-E-A) and the drums get up. Two lines are spoken over it
  A      both choruses in D. The choir has the tune and the horns are under it, with the whole
         band from its first beat: that beat is where the player has the battle back.
  names  a roll call, a bar each, in each lord's own tune (stingers/_lords.py): Edric, Kira,
         Voss, Rowan, Astrid, Cael, then Sera's Thread with Emrys's sign, his old theme's
         falling notes without their shadow a tritone away. Each is set on a new chord, and
         the chords climb out of D into F, the key of the camp.
  B      both choruses in F with everybody: the band of the film, the choir on the tune, and
         above it the run's first battle theme (Ember Dusk), turned major at last. The last
         bar turns to A, so D comes round again.

The `last` mix is for the Sleeper's last third of health, on the same timeline: the second half
of the battle is long, so the song has somewhere left to go. The guitars play from the first
chorus on, the kick doubles, the men join the tune an octave down, Ember Dusk is heard over
both halves, and the kit keeps going under the names.

It shares its bar (1.765 s), its form (4 + 40 bars) and so its loop points with
boss_entity_finale: the game plays that score's hum stem under this one too, its level the
Sleeper's health, and the army's rally keeps its timing.
"""

from engine.patterns import Kit, chart, drums
from engine.score import Score

from scores._battle import Battle
from scores._opening_song import (CHORDS_1, CHORDS_2, CHORUS_1, CHORUS_2, THREAD_UNDER,
                                  THREAD_UNDER_2)

KEY = 'music_boss_entity_dawn'

UP = 3      # B is in F
CH_B1 = 'Bb C F A5 Dm Am Bb:2 C:2 F'
CH_B2 = 'Bb C F A5 Dm G C Bb:2 A:2'
# the tune's last note sits on B-flat, and the brass turn the corner onto A
TURN = 'rh C#5q E5q |'


def _short(text):
    """The line with its last bar cut to a half note, so the turn has the floor."""
    return ' |'.join(text.strip().split('|')[:7]) + '| D4h rh |'

# Ember Dusk's first phrase with a major third, and then let go
DESCANT_1 = """
A4q D5q E5e A5q.~ | A5h G5e F#5e E5q | F#5q. E5e D5q A4q | C#5h F#5h |
D5q. C#5e B4q F#5q | A5h. C#6q | B5h C#6h | D6q. A5e F#5h |
"""
DESCANT_2 = """
B4q D5q G5h | E5q A5q C#6h | D6h. C#6q | C#6q A5q F#5h |
B5h. D6q | E6h. B5q | C#6h A5h | B5h rh |
"""

COUNT = {'tom_lo': 'x.......x.......'}
COUNT_ON = {'tom_lo': 'x...x...x.x.x.x.', 'snare': '........x.x.xxxx'}
COUNT_IN = {'tom_lo': 'x.x.x.x.x.x.....', 'snare': 'xxxxxxxxXXXXXXXX', 'kick': 'x...x...x.x.x.x.'}
OPEN = {'kick': 'x.....x...x.....', 'snare': '....X.......X...', 'ride': 'x.x.x.x.x.x.x.x.'}
DRIVE = {'kick': 'x..x..x.x..x..x.', 'snare': '....X.......X...', 'hat': 'X.x.X.x.X.x.X.x.'}
LAST = {'kick': 'x.xx..x.x.xx..x.', 'snare': '....X.......X...', 'ride': 'X.x.X.x.X.x.X.x.'}
LAST_NAMES = {'kick': 'x.x.x.x.x.x.x.x.', 'snare': '....X.......X...', 'tom_lo': 'x.xx..x.x.xx..x.'}
ROLL = {'kick': 'x.x.x.x.x.x.x.x.', 'snare': '....X...xxxxXXXX', 'tom_lo': '............xx..'}
FILL = {'kick': 'x.....x.x.......', 'snare': '....X...xxxxXXXX', 'tom_lo': '............xx..'}


def build():
    s = Score('boss_entity_dawn', tonic='D', bpm=136, intro_bars=4, loop_bars=40,
              title='Everyone Made It Home', seed=1301)
    s.reverb = dict(rt60=2.5, predelay_ms=28, wet_db=-0.3)
    s.master = dict(lufs=-13.5, glue_ratio=1.6)
    b = Battle(s, full_lufs=-13.5, adaptive=False)
    b.section('intro', 1, chart('D5 D5 G A'))
    b.section('a1', 5, chart(CHORDS_1)).section('a2', 13, chart(CHORDS_2))
    b.section('names', 21, chart('D5 Bm Dm7 C F Bb:1.5 Ab:0.5 Bb:2 Csus4 C7'))
    b.section('b1', 29, chart(CH_B1)).section('b2', 37, chart(CH_B2))

    # ------------------------------------------------------------ the bell
    bell = b.part('bell', 'bells', role='accent', gain=2)
    high = b.part('bell_hi', 'glock', role='accent')
    for bar in (1, 2, 28):
        bell.at(bar).play('@f A4e A4e rq A4e A4e rq |')
        high.at(bar).play('@f A6e A6e rq A6e A6e rq |')
    for bar in (5, 13, 29, 37):
        bell.at(bar).play('@f D5w |' if bar < 29 else '@f F5w |')
        b.hit(bar)

    # bar 1, beat 1: everyone answers
    for name, inst, text in (('hit_tbn', 'trombones', '[D3 A3 D4]h. rq'),
                             ('hit_hn', 'horns', '[D4 F#4 A4]h. rq'),
                             ('hit_tpt', 'trumpets', '[F#4 A4 D5]h rh')):
        b.part(name, inst, role='section').at(1).play(f'@ff {text} |')
    b.part('tuba', 'tuba', role='low').at(1).play('@ff D2h. rq |')

    # ------------------------------------------------------------ the ground that moves
    for sec in ('a1', 'a2', 'names', 'b1', 'b2'):
        b.spic8(sec, 'celli', lo=38, hi=55)
        b.spic16(sec, 'violas', pattern='0 1 2 1', lo=53, hi=70, vel=0.5)
        b.low(sec, 'q')
        b.rbass(sec)
        b.sub(sec)
    for bar, c in ((2, 'D5'), (3, 'G'), (4, 'A')):
        b.section(f'i{bar}', bar, chart(c))
        b.spic16(f'i{bar}', 'violas', pattern='0 1 2 1', lo=53, hi=70, vel=0.5)
        b.low(f'i{bar}', 'q')
        b.spic8(f'i{bar}', 'celli', lo=38, hi=55)
    for sec in ('a1', 'a2', 'b1', 'b2'):
        b.brass_pad(sec, 'trombones', n=3, lo=45, hi=62, vel=0.6)
        b.spic16(sec, 'violins2', pattern='2 1 0 1', lo=62, hi=81, vel=0.46)

    # ------------------------------------------------------------ the song
    hn = b.part('hn', 'horns', role='lead2')
    hn.at(2).play('@f A3h D4h | E4h D4h | E4h A4h |')
    hn.at(5).play('@f' + CHORUS_1)
    hn.at(13).play('@f' + THREAD_UNDER_2)
    sung = b.part('sung', 'choir', role='lead')
    sung.at(5).play('@ff' + CHORUS_1)
    sung.at(13).play('@ff' + CHORUS_2)
    sung.at(29).play('@ff' + CHORUS_1, transpose=UP)
    sung.at(37).play('@fff' + _short(CHORUS_2), transpose=UP)
    vc = b.part('thread_vc', 'celli', role='counter', art='sus')
    vc.at(5).play('@f' + THREAD_UNDER)
    vn = b.part('tune', 'violins', role='lead', art='sus')
    vn.at(5).play('@ff' + CHORUS_1, transpose=12)
    vn.at(13).play('@ff' + CHORUS_2, transpose=12)
    vn.at(29).play('@ff' + CHORUS_1, transpose=12 + UP)
    vn.at(37).play('@fff' + _short(CHORUS_2), transpose=12 + UP)
    tp = b.part('tune_tpt', 'trumpets', role='lead2')
    tp.at(5).play('@f' + CHORUS_1)
    tp.at(13).play('@f' + CHORUS_2)
    tp.at(29).play('@ff' + CHORUS_1, transpose=UP)
    tp.at(37).play('@ff' + _short(CHORUS_2), transpose=UP)
    b.part('turn', 'trumpets', role='lead2').at(44).play('@ff ' + TURN)
    hn.at(29).play('@ff' + THREAD_UNDER, transpose=UP)
    hn.at(37).play('@ff' + _short(THREAD_UNDER_2), transpose=UP)
    for bar, text, dyn in ((29, DESCANT_1, 'ff'), (37, DESCANT_2, 'ff')):
        b.part('ember', 'solo_violin', role='lead2', gain=1).at(bar).play(f'@{dyn}' + text, transpose=UP)
        b.part('ember_fl', 'flute', role='counter').at(bar).play('@f' + text, transpose=UP)
        b.part('ember_ob', 'oboe', role='counter').at(bar).play('@f' + text, transpose=UP)

    # ------------------------------------------------------------ the names, a bar each
    hn.at(21).play('@ff D4e A4q G4e A4e D5q.~ | D5h rh |')                              # Edric
    b.part('n_tbn', 'trombones', role='lead2', gain=3).at(21).play(
        '@f D3e A3q G3e A3e [D3 A3]q.~ | [D3 A3]h rh |')
    run = '@ff F#4s A4s B4s D5s E5s F#5s A5s B5s [F#5 D6]h |'         # Kira
    b.part('n_mar', 'marimba', role='lead', gain=3).at(22).play(run)
    b.part('n_cel', 'celesta', role='lead2', gain=4).at(22).play(run, transpose=12)
    low = '@ff A3q. C4e A3e G3e D3q~ | D3h rh |'                                         # Voss
    b.part('n_vc', 'celli', role='lead', art='sus').at(23).play(low)
    b.part('n_cl', 'bassoon', role='lead2').at(23).play(low)
    b.part('n_tpt', 'trumpets', role='lead', gain=4).at(24).play(                                # Rowan
        '@ff C5s C5s C5e G4s G4s G4e C5e D5e G5q~ | G5h rh |')
    up = '@ff C5s F5s G5s C6s F6q. G6e C6q~ | C6h rh |'                                  # Astrid
    b.part('n_fl', 'flute', role='lead').at(25).play(up)
    b.part('n_gl', 'glock', role='accent').at(25).play('@f rq F6q. G6e C7q | rw |')
    b.part('n_cael', 'trombones', role='lead').at(26).play(                              # Cael
        '@ff [Bb2 F3]q. [Ab2 Eb3]e [Bb2 F3]h~ | [Bb2 F3]h rh |')
    b.part('n_cael_tu', 'tuba', role='lead2').at(26).play('@ff Bb1q. Ab1e Bb1h~ | Bb1h rh |')
    ser = b.part('n_sera', 'solo_violin', role='lead', gain=2)                           # Sera
    ser.at(27).play('@ff C5e F5e G5e C6q.~ C6q~ | C6w |')
    b.part('n_sera_vn', 'violins', role='lead2', art='sus').at(27).play(
        '@f C5e F5e G5e C6q.~ C6q~ | C6w |')
    b.part('n_emrys', 'clarinet', role='lead2').at(27).play(                             # Emrys
        '@ff rh C6e F5e E5e C5e~ | C5h E5h |')
    b.part('n_emrys_hn', 'horns', role='lead2').at(27).play('@f rh C5e F4e E4e C4e~ | C4h E4h |')
    swell = b.part('n_choir', 'choir', role='choir')
    b.choir('names', 'oohs', n=3, lo=57, hi=72, vel=0.5)
    swell.at(28).play('@ff [C4 E4 G4 Bb4]w |')

    # ------------------------------------------------------------ the band
    b.groove('a1', OPEN, FILL, every=8)
    b.groove('a2', DRIVE, FILL, every=8)
    for bar, beat in ((2, COUNT), (3, COUNT_ON), (4, COUNT_IN)):     # and the army gets up
        b.kit.play(bar, beat, vel=0.62 + 0.06 * (bar - 2))
    b.riser(3, beats=8, vel=0.5)
    b.groove('names', {'tom_lo': 'x.......x.......', 'kick': 'x.......x.......'}, crash=True)
    perc = b.part('perc', 'orch_perc', role='accent')
    drums(perc, 24, {'sn': 'X.xxX.xxX.X.X...'}, vel=0.7)
    drums(perc, 26, {'anvil': 'X.....x.X.......', 'bd': 'X.....x.X.......'}, vel=0.8)
    drums(perc, 28, {'sn': 'xxxxxxxxxxxxXXXX'}, vel=0.62, ramp=0.6)
    b.groove('b1', DRIVE, FILL, every=8)
    b.groove('b2', DRIVE, FILL, every=8)
    last = lambda name, inst, **kw: b.extra('last', name, inst, **kw)   # noqa: E731
    amp = dict(rig=True, gain_db=23, mid_hz=650, mid_db=1.5, bias=0.3, treble_db=0.5)
    for name, inst, pan in (('gtr_L', 'egtr', -0.9), ('gtr_R', 'egtr2', 0.9)):
        g = b.part(name, inst, role='section', pan=pan, width=0.0, amp=amp, reverb=0.06)
        g2 = last(f'last_{name}', inst, role='section', pan=pan, width=0.0, amp=amp, reverb=0.06)
        for sec in ('a1', 'a2', 'b1', 'b2'):
            t = s.bar(b.bar(sec))
            for c, beats in b.chart(sec):
                r = 40 + (c.root - 4) % 12
                r -= 12 if r > 47 else 0
                r += 12 if r < 38 else 0
                for p in (r, r + 7, r + 12):
                    for part in ((g, g2) if sec[0] == 'b' else (g2,)):
                        part.note(t, p, beats * 0.96, vel=0.76)
                t += beats
    b.extra_variant('last', mute=[*b.kit.names(), 'gtr_L', 'gtr_R'], lufs=-13.0)
    men = last('last_men', 'choir', role='lead2', gain=2, pan=-0.15)
    for bar, text, up in ((5, CHORUS_1, 0), (13, CHORUS_2, 0), (29, CHORUS_1, UP),
                          (37, _short(CHORUS_2), UP)):
        men.at(bar).play('@fff' + text, transpose=up - 12)
    for bar, text in ((5, DESCANT_1), (13, DESCANT_2)):
        last('last_ember', 'solo_violin', role='lead2', gain=1).at(bar).play('@ff' + text)
        last('last_ember_fl', 'flute', role='counter').at(bar).play('@f' + text)
    kit = Kit(s, 'last_kit')
    b.variant_only['last'].update(kit.names())
    for bar in range(5, 45):
        kit.play(bar, ROLL if bar in (12, 20, 28, 36, 44) else
                 LAST_NAMES if 21 <= bar < 28 else LAST, vel=0.76)
        if bar in (5, 9, 13, 17, 21, 25, 29, 33, 37, 41):
            kit.play(bar, {'crash': 'X'})
    b.timp('intro', '@ff D2h. rq | D2q rq D2q rq | G2q rq G2q rq | %roll A2w |')
    b.timp('a1', '%default @f D2q rq rq A2q | A2q rq rh | D2q rq rq A2q | F#2q rq rh |'
                 ' B2q rq rq B2q | F#2q rq rh | G2q rq A2q rq | D2q rq %roll D2h |')
    b.timp('names', '%default @ff D2q rq rh | B2q rq rh | D2q rq rh | C3q rq rh |'
                    ' F2q rq rh | Bb2q. Ab2e Bb2h | %roll C3w~ | C3w |')
    b.riser(27, beats=8)
    b.riser(11, beats=8, vel=0.5)
    return b.finish()
