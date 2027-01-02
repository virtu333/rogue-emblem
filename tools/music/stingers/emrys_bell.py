"""The handbell: twice, and then twice again.

Sera rings it in the silent half of the true ending's last battle, a boy's bell in a very
large dark room. It is the first sound in the fight, so nothing else plays with it. The
finale's own first bars ring it again.
"""

from stingers._common import cue

KEYED = False
TONIC = 'D'


def build(transpose=0):
    s = cue('emrys_bell', bpm=92, bars=1, title='Twice, Then Twice Again', transpose=transpose,
            seed=225, lufs=-20.0, rt60=4.5)
    ring = 'e e rq e e rq |'.split()
    small = ' '.join('A6e' if x == 'e' else x for x in ring)
    s.part('hand', 'glock', role='lead').at(1).play('@f ' + small)
    s.part('body', 'bells', role='lead2', gain=-4).at(1).play('@mf ' + small.replace('A6', 'A5'))
    return s
