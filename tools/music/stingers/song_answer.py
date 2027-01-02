"""The names are back: the first line of the opening song, on one violin.

The hinge into the true ending's finale (boss_entity_dawn), as entity_answer is into the
ordinary one: after two seconds of silence one violin plays the line the film's singer opens
with, "somewhere, everyone made it home", at the finale's tempo, and holds its last A until
the whole army comes in on the downbeat HANDOFF_BARS bars later.
"""

from stingers._common import cue

KEYED = False
TONIC = 'D'
HANDOFF_BARS = 2


def build(transpose=0):
    s = cue('song_answer', bpm=136, bars=HANDOFF_BARS, title='Somewhere, Everyone',
            transpose=transpose, seed=224, lufs=-18.0, rt60=2.6)
    vn = s.part('solo', 'solo_violin', role='lead')
    vn.at(1).play('@mf D5q. F#5q A5q F#5e | rq re F#5q. A5q |')
    vn.expr((1, 0.7), (2, 0.85), (2.99, 1.0))
    return s
