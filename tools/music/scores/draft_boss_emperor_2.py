"""The Emperor: "What I Was Holding Back".

A sarabande, the slow court dance that leans on its second beat, on a ground of eight chords
that never gets home: B-flat minor, F, B-flat minor, A-flat, D-flat, A-flat, and then his own
flat second, C-flat, falling to F. It is the oldest way there is to sound like a dynasty (the
folia of the Spanish court), and he believes the ground is what holds the world up. He is half
right.

  intro   the ground alone: organ, a bell, and the step on the second beat.
  I       his tune over it, on horns and trombones.
  II      the same again with the court in motion: violins take the tune, the band enters.
  III     the anthem of the Empire, which the old theme had in four, in three and in B-flat
          major, with his choir. Its cadence sinks a flat second, as his card's does.
  IV      the ground stops. For the only time the thing under the throne is heard: the
          Entity's hum, D against E-flat, in a piece in B-flat minor, and its heart. One
          bassoon goes on counting the dance over it. Then he puts the ground back.
  V       everything at once, and over it the Thread, on your violins, which fits his ground
          without his noticing.

3/4, 138 bpm. Form (bars): intro 1-8 | I 9-24 | II 25-40 | III 41-56 | IV 57-72 | V 73-88.
Loop 9-88: 80 bars, 104 s.
"""

from engine.patterns import Kit, chart, drums, pad
from engine.score import Score

from scores import _enrage
from scores._battle import Battle

KEY = 'music_boss_emperor'
DRAFT = True

GROUND = 'Bbm:3 F:3 Bbm:3 Ab:3 Db:3 Ab:3 Cb:3 F7:3'
ANTHEM_CH = 'Bb:3 Eb:3 F:3 Bb:3 Bb:3 Eb:3 F:3 Bb:3'
ANTHEM_END = 'Bb:3 Eb:3 F:3 Gm:3 Eb:3 C7:3 F7:3 Cb:3'

# I: every bar steps and then leans
TUNE_1 = """
Bb4q Db5q. Cb5e | A4h F4q | Bb4q Db5q. Eb5e | Eb5q C5h |
F5q F5q. Gb5e | Eb5h C5q | Eb5q Gb5q. Eb5e | C5q A4h |
"""
TUNE_2 = """
Bb4q Db5q. Cb5e | A4h C5q | Db5q F5q. Gb5e | Eb5q Ab5h |
F5q Ab5q. Gb5e | Eb5q C5q Ab4q | Cb5q Gb5q. Eb5e | F5h. |
"""
ANTHEM_1 = """
Bb4q. C5e D5q | Eb5h D5q | C5q. Bb4e A4q | Bb4h F4q |
Bb4q. C5e D5q | G5h F5e Eb5e | D5q C5q. Bb4e | Bb4h F4q |
"""
ANTHEM_2 = """
Bb4q. C5e D5q | G5h F5e Eb5e | F5q. Eb5e C5q | D5h Bb4q |
Eb5q. F5e G5q | Bb5h G5q | A5q. G5e Eb5q | Cb5h. |
"""
THREAD = """
F5h. | C6h A5q | Db6h F6q | Eb6h C6q | Ab5h Db6q | C6h Eb6q | Gb6h Eb6q | C6h. |
F5q Bb5q C6q | F6h. | F6q. Eb6e Db6q | C6h Eb6q | F6q. Gb6e Ab6q | Eb6h C6q |
Eb6h Gb6q | F6h. |
"""
# what the bassoon still remembers of it, with nobody under him
ALONE = """
Bb2h. | rh. | Bb3q Db4q. Cb4e | A3h. | rh. | Bb3q Db4q. Eb4e | Eb4q C4h | rh. |
F4q F4q. Gb4e | Eb4h. | rh. | Eb4q Gb4q. Eb4e |
"""

STEP = {'kick': 'x...........', 'rim': '....X.......', 'tom_lo': '....x.....x.'}
DRIVE = {'kick': 'x.x.....x.x.', 'snare': '....X.......', 'hat': 'x.x.x.x.x.x.'}
DRIVE_FILL = {'kick': 'x.x.........', 'snare': '....X...xxXX', 'tom_lo': '......xx....'}
POMP = {'kick': 'x.......x...', 'snare': '....x.xxx.x.'}
FULL = {'kick': 'x.xx....x.xx', 'snare': '....X.....x.', 'ride': 'x...x...x...'}


def build():
    s = Score('draft_boss_emperor_2', tonic='Bb', bpm=138, meter=(3, 4), intro_bars=8,
              loop_bars=80, title='What I Was Holding Back', seed=1303)
    s.reverb = dict(rt60=3.0, predelay_ms=32, wet_db=0.3)
    s.palette = {k: 'legacy' for k in ('violins', 'violins2', 'violas', 'celli', 'basses',
                                       'horns', 'trumpets', 'trombones', 'choir')}
    s.master = dict(lufs=-13.5, glue_ratio=1.6)
    b = Battle(s, full_lufs=-13.5, adaptive=False)
    g = chart(GROUND)
    for name, bar, ch in (('intro', 1, g), ('I', 9, g * 2), ('II', 25, g * 2),
                          ('III', 41, chart(ANTHEM_CH) + chart(ANTHEM_END)),
                          ('back', 69, chart('Gb:3 Ab:3 Cb:3 F7:3')), ('V', 73, g * 2)):
        b.section(name, bar, ch)

    # ------------------------------------------------------------ the ground
    low = '@ff Bb1q Bb1h | F1q F1h | Bb1q Bb1h | Ab1q Ab1h | Db2q Db2h | Ab1q Ab1h | Cb2q Cb2h | F1q F1h |'
    tuba = b.part('ground_tuba', 'tuba', role='low')
    cb = b.part('ground_cb', 'basses', role='low')
    for bar in (1, 9, 17, 25, 33, 73, 81):
        tuba.at(bar).play(low)
        cb.at(bar).play(low)
    anthem_low = ('@f Bb1h F2q | Eb2h Bb1q | F1h F2q | Bb1h. | Bb1h F2q | Eb2h C2q | F1h F2q | Bb1h. |'
                  ' Bb1h F2q | Eb2h Bb1q | F1h F2q | G1h. | Eb2h Bb1q | C2h G1q | F1h F2q | Cb2h. |')
    tuba.at(41).play(anthem_low)
    cb.at(41).play(anthem_low)
    for p in (tuba, cb):
        p.at(69).play('@ff Gb1q Gb1h | Ab1q Ab1h | Cb2q Cb2h | F1q F1q F1q |')
    for sec in ('I', 'II', 'III', 'back', 'V'):
        b.sub(sec)
    org = b.part('organ', 'organ', role='pad', fader=[(1, -3)])
    for sec in ('intro', 'V', 'back'):
        pad(org, b.bar(sec), b.chart(sec), n=4, lo=46, hi=72, vel=0.6, art='loud')
    pad(org, 9, g, n=3, lo=46, hi=65, vel=0.45)
    bells = b.part('bells', 'bells', role='accent')
    for bar in (1, 9, 73):
        bells.at(bar).play('@f Bb4h. |')
    for bar in (5, 41, 81):
        bells.at(bar).play('@f F4h. |')

    # ------------------------------------------------------------ I, II
    for sec, dyn in (('I', 'f'), ('II', 'ff')):
        b.lead(sec, TUNE_1 + TUNE_2, inst='horns', name='tune_hn', transpose=-12, dyn=dyn, gain=3)
        b.lead(sec, TUNE_1 + TUNE_2, inst='trombones', name='tune_tbn', transpose=-12, dyn=dyn,
               role='lead2', gain=3)
    b.lead('II', TUNE_1 + TUNE_2, inst='violins', name='tune_vn', transpose=12, dyn='ff', art='sus',
           gain=2)
    b.lead('II', TUNE_1 + TUNE_2, inst='violas', name='tune_va', dyn='ff', role='lead2', art='sus')
    for sec in ('I', 'II', 'V'):
        b.spic8(sec, 'celli', degrees='b b b b b b', lo=39, hi=55, accents='> - > - - -')
    b.pads('I', 'violins2', n=2, lo=62, hi=77, art='trem')
    b.pads('I', 'violas', n=2, lo=53, hi=67, art='trem')
    for sec in ('II', 'V'):
        b.spic16(sec, 'violins2', pattern='0 1 2 3 2 1', lo=62, hi=86, vel=0.56)
    # the court answers on the second beat
    stab = b.part('court', 'trumpets', role='accent', art='stac')
    for bar, (c, _) in zip(range(25, 41), g * 2):
        tones = [p for p in c.tones_in_range(60, 76)][:3]
        for p in tones:
            stab.note(s.bar(bar) + 1, p, 0.5, vel=0.7)
            stab.note(s.bar(bar) + 1.5, p, 0.5, vel=0.55)
    b.choir('II', 'choir', n=3, lo=53, hi=70, vel=0.6)

    # ------------------------------------------------------------ III: the anthem
    anthem = ANTHEM_1 + ANTHEM_2
    b.lead('III', anthem, inst='trumpets', name='anthem', dyn='ff')
    b.lead('III', anthem, inst='choir', name='anthem_choir', transpose=-12, dyn='ff')
    b.lead('III', anthem, inst='horns', name='anthem_hn', transpose=-12, dyn='ff', role='lead2')
    b.lead('III', anthem, inst='violins', name='anthem_vn', transpose=12, dyn='f', role='lead2', art='sus')
    b.brass_pad('III', 'trombones', n=3, lo=43, hi=62, vel=0.62)
    b.spic16('III', 'violins2', pattern='0 1 2 1', lo=62, hi=81)
    b.spic8('III', 'celli', degrees='b b b b b b', lo=39, hi=55, accents='> - - - > -')
    # the last chord is the flat second, struck and struck again
    for name, inst, text in (('rot_tb', 'trombones', '[Cb3 Gb3 Cb4]q [Cb3 Gb3 Cb4]h'),
                             ('rot_hn', 'horns', '[Eb4 Gb4]q [Eb4 Gb4]h')):
        b.part(name, inst, role='section').at(56).play(f'@fff {text} |')

    # ------------------------------------------------------------ IV: what is under it
    hum = b.part('hum', 'drone', role='fx', gain=3)
    hum.at(57).play('@f ' + 'D1h.~ | ' * 11 + 'D1h. |')
    cl = b.part('cluster', 'basses', role='low', art='trem')
    for bar in range(57, 69, 2):
        cl.at(bar).play('@mf [D2 Eb2]h.~ | [D2 Eb2]h. |')
    hi = b.part('cluster_hi', 'violins2', role='pad', art='trem')
    hi.at(61).play('@p ' + '[D6 Eb6]h.~ | ' * 7 + '[D6 Eb6]h. |')
    hi.expr((61, 0.2), (68.9, 1.0))
    cl.expr((57, 0.5), (68.9, 1.0))
    heart = Kit(s, 'heart', gains={'kick': 0})
    for bar in range(57, 69):
        heart.play(bar, {'kick': 'x..x........'} if (bar - 57) % 4 != 3 else {'kick': 'x...........'}, vel=0.7)
    b.part('alone', 'bassoon', role='lead', gain=5).at(57).play('@mf' + ALONE)
    b.part('glass', 'celesta', role='accent').at(58).play(
        '@mf rq A5q E5q | rh. | rh. | rh. | rq A5q E5q | rh. | rh. | rh. | rq A5q E5q |')
    b.part('perc', 'orch_perc', role='accent')
    drums(s.parts['perc'], 57, {'gong': 'x'}, vel=0.6)
    b.brass_pad('back', 'trombones', n=3, lo=43, hi=62, vel=0.66)
    b.brass_pad('back', 'horns', n=3, lo=53, hi=69, vel=0.66)
    b.lead('back', 'Bb4q Db5q. Gb5e | C5q Eb5h | Gb5q Eb5q. Cb6e | A5q C6q Eb6q |', inst='violins',
           name='back_vn', dyn='ff', art='sus')

    # ------------------------------------------------------------ V
    b.lead('V', TUNE_1 + TUNE_2, inst='trumpets', name='tune_tpt', dyn='ff')
    b.lead('V', TUNE_1 + TUNE_2, inst='horns', name='tune_hn', transpose=-12, dyn='ff')
    b.lead('V', TUNE_1 + TUNE_2, inst='trombones', name='tune_tbn', transpose=-12, dyn='ff', role='lead2')
    b.lead('V', TUNE_1 + TUNE_2, inst='choir', name='tune_choir', transpose=-12, dyn='ff', role='lead2')
    b.lead('V', THREAD, inst='violins', name='thread', dyn='ff', art='sus', gain=2)
    b.lead('V', THREAD, inst='solo_violin', name='thread_solo', dyn='ff', role='lead2', gain=2)

    # ------------------------------------------------------------ the step
    b.groove('intro', {'tom_lo': '....x.......'}, crash=False)
    b.groove('I', STEP)
    b.groove('II', DRIVE, DRIVE_FILL, every=8)
    b.groove('III', POMP, DRIVE_FILL, every=8)
    b.groove('back', {'kick': 'x...x...x...', 'snare': 'x.x.x.xxxxxx'}, crash=False)
    b.groove('V', FULL, DRIVE_FILL, every=8)
    taiko = b.part('taiko', 'taiko', role='drums')
    for bar in [*range(1, 41), *range(69, 89)]:
        taiko.at(bar).play('@f rq Bb1h |')
    for sec in ('II', 'III', 'back', 'V'):
        b.rbass(sec, rhythm='e e e e e e', notes='r r r r 8 r', accents='> - > - - -')
    b.timp('intro', '@f rq Bb2h | rq F2h | rq Bb2h | rq Ab2h | rq Db3h | rq Ab2h | rq Cb3h | F2q F2h |')
    for sec in ('I', 'V'):
        b.timp(sec, ('@ff rq Bb2h | rq F2h | rq Bb2h | rq Ab2h | rq Db3h | rq Ab2h | rq Cb3h | F2q F2h |') * 2)
    b.timp('III', '@ff Bb2q rq F2q | Eb3q rh | F2q rq F2q | Bb2q rh |' * 2)
    b.timp('back', '%roll @f Gb2h. | Ab2h. | Cb3h. | F2h. |')
    for bar in (9, 25, 41, 73):
        b.hit(bar, pieces=('crash', 'bd', 'gong') if bar in (41, 73) else ('crash', 'bd'))
    b.hit(56, pieces=('bd', 'gong'))
    b.riser(70, beats=9)
    # when he is enraged the chords rot under everything but the silence
    _enrage.emperor(b, [b.sections[k] for k in ('I', 'II', 'III', 'back', 'V')])
    return b.finish()
