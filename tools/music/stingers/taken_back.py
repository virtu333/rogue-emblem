"""Taken back: the first bar of its health is empty, and the Sleeper undoes it.

The opening song's first line is played by the whole string section backwards, so it is
recognisable only as something being undone; it runs up to a blow that is the floor going out
(the army loses half its health there), and a low cluster is left sliding down under the hum.
`BLOW` is the second the blow falls: the shake and the army's damage belong on it.

4 bars at 100 bpm: the line is pulled back for two bars, the blow is on bar 3.
"""

from stingers._common import cue

KEYED = False
TONIC = 'D'
BLOW = 4.8


def build(transpose=0):
    s = cue('taken_back', bpm=100, bars=4, title='Taken Back', transpose=transpose, seed=226,
            lufs=-15.0, rt60=3.6)
    back = dict(reverse=[(1, 3)])
    line = '@ff D5q. F#5q A5q F#5e | rq re F#5q. A5q |'
    s.part('vn', 'violins', role='lead', art='sus', gain=-7, **back).at(1).play(line)
    s.part('vc', 'celli', role='lead2', art='sus', gain=-7, **back).at(1).play(line, transpose=-24)
    s.part('pno', 'grand', role='keys', gain=-5, **back).at(1).play(
        '@ff [D2 A2 D3]h [B1 F#2 B2]h | [G1 D2 G2]h [D2 A2 D3]h |')
    s.part('bell', 'bells', role='accent', gain=-5, **back).at(1).play('@ff D5w | A4w |')
    s.part('rise', 'riser', role='fx').at(1).play('@f rw | C4w |')
    s.part('boom', 'boom', role='fx', gain=7).at(3).play('@ff D1w |')
    s.part('tbn', 'trombones', role='section').at(3).play('@fff [D2 Eb2 A2]h. rq |')
    s.part('tuba', 'tuba', role='low').at(3).play('@fff D2h. rq |')
    s.part('pno_low', 'grand', role='lead2', gain=2).at(3).play('@fff [D1 Eb1 D2 Eb2]w |')
    s.part('tmp', 'timpani', role='timp').at(3).play('@fff D2q %roll D2h. |')
    cb = s.part('cb', 'basses', role='low', art='trem')
    cb.at(3).play('@f [D2 Eb2]w~ | [D2 Eb2]h rh |')
    cb.expr((3, 1.0), (4.5, 0.2))
    return s
