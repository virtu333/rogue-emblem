"""A tune of a few notes for each lord, in the key of the music under it.

Heard with the lord's critical hit, and when the lord joins the army (stingers/lord_*.py). Like every keyed
cue: written in D, with no third, so it sits over a major or a minor track. About two
seconds, the length of a critical hit on the map.
"""

from engine.patterns import drums

from stingers._common import cue


def _cue(name, seed, transpose, bpm=140, bars=2):
    s = cue(f'lord_{name}', bpm=bpm, bars=bars, title=name.title(), seed=seed, transpose=transpose, lufs=-16.0,
               rt60=1.8)
    s.mp3_quality = 6          # seven tunes in nine keys: the loops' lighter encode
    return s


def _low(transpose, most):
    """An octave down for a brass line that the highest keys would push out of its range."""
    return -12 if transpose > most else 0


def edric(transpose=0):
    """His oath, the open-fourths horn call, answered upward for once."""
    s = _cue('edric', 61, transpose)
    s.part('hn', 'horns', role='lead').at(1).play('@ff D4e A4q G4e A4e D5q.~ | D5h rh |',
                                                transpose=_low(transpose, 3))
    s.part('tb', 'trombones', role='lead2').at(1).play('@f D3e A3q G3e A3e [D3 A3]q.~ | [D3 A3]h rh |')
    s.part('tm', 'timpani', role='timp').at(1).play('@f D3e re rq re D3q. | rw |')
    return s


def kira(transpose=0):
    """A sum worked at speed, and its answer."""
    s = _cue('kira', 62, transpose, bars=1)
    run = '@f A4s C5s D5s E5s G5s A5s C6s D6s [A5 E6]q. re | rw |'
    s.part('mr', 'marimba', role='lead').at(1).play(run)
    s.part('pz', 'violins', role='lead2', art='pizz').at(1).play(run.replace('[A5 E6]', 'E6'))
    s.part('ce', 'celesta', role='accent').at(1).play('@f rh [E6 A6]q. re | rw |')
    s.part('bs', 'basses', role='low', art='pizz').at(1).play('@f D2q rq D2q rq | rw |')
    return s


def voss(transpose=0):
    """A low line that goes down and stays down: clarinet, celli, a struck skin."""
    s = _cue('voss', 63, transpose)
    line = '@f A3q. C4e A3e G3e D3q~ | D3h. rq |'
    s.part('vc', 'celli', role='lead', art='sus').at(1).play(line)
    # the clarinet's lowest note is this one's D: below that, its neighbour
    s.part('cl', 'clarinet' if transpose >= 0 else 'bassoon', role='lead2').at(1).play(line)
    s.part('ny', 'nylon', role='keys').at(1).play('@f [D3 A3]q rq re G3e [D3 A3 D4]q | rw |')
    s.part('tk', 'taiko', role='timp').at(1).play('@f D2q rq rq D2q | rw |')
    return s


def sera(transpose=0):
    """The Thread: the game's own four notes, drawn tight."""
    s = _cue('sera', 64, transpose)
    s.part('vn', 'solo_violin', role='lead').at(1).play('@f A4e D5e E5e A5q.~ A5q | A5h rh |')
    s.part('hp', 'harp', role='keys').at(1).play('@f D3s A3s D4s E4s A4s D5s E5s A5s D6h | rw |')
    s.part('ce', 'celesta', role='accent').at(1).play('@mf rq. A6q. rq | rw |')
    s.part('oo', 'oohs', role='pad').at(1).play('@mf rq. [D4 A4]h~ [D4 A4]e~ | [D4 A4]h rh |')
    return s


def rowan(transpose=0):
    """Hooves, then a trumpet over them."""
    s = _cue('rowan', 65, transpose)
    s.part('tp', 'trumpets', role='lead').at(1).play('@f D5s D5s D5e A4s A4s A4e D5e E5e A5q~ | A5h rh |',
                                                  transpose=_low(transpose, 3))
    s.part('hn', 'horns', role='lead2').at(1).play('@f A4s A4s A4e D4s D4s D4e A4e A4e D5q~ | D5h rh |',
                                               transpose=_low(transpose, 3))
    op = s.part('op', 'orch_perc', role='accent')
    drums(op, 1, {'sn': 'X.xxX.xxX.X.X...', 'tamb': 'x.x.x.x.x.x.x...'}, vel=0.7)
    s.part('tm', 'timpani', role='timp').at(1).play('@f D3e D3e A2e A2e D3e D3e D3q | rw |')
    return s


def astrid(transpose=0):
    """Straight up, past where a tune would stop, and a glide back."""
    s = _cue('astrid', 66, transpose)
    up = '@f A4s D5s E5s A5s D6q. E6e A5q~ | A5h rh |'
    s.part('fl', 'flute', role='lead').at(1).play(up)
    s.part('pc', 'piccolo', role='lead2').at(1).play(up, transpose=12 + _low(transpose, 3))
    s.part('gl', 'glock', role='accent').at(1).play('@f rq D6q. E6e A6q | rw |')
    s.part('vn', 'violins2', role='pad', art='trem').at(1).play('@mf rq [D5 A5]h.~ | [D5 A5]h rh |')
    s.part('hn', 'horns', role='pad').at(1).play('@mf rq [D4 A4]h.~ | [D4 A4]h rh |')
    return s


def cael(transpose=0):
    """A gate. Iron, low brass, one step and back."""
    s = _cue('cael', 67, transpose)
    s.part('tb', 'trombones', role='lead').at(1).play('@ff [D3 A3]q. [C3 G3]e [D3 A3]h~ | [D3 A3]h rh |')
    s.part('tu', 'tuba', role='lead2').at(1).play('@ff D2q. C2e D2h~ | D2h rh |')
    op = s.part('op', 'orch_perc', role='accent', gain=2.0)
    drums(op, 1, {'anvil': 'X.......X.......', 'bd': 'X.....x.X.......'}, vel=0.8)
    s.part('tk', 'taiko', role='timp').at(1).play('@ff D2q. D2e D2h | rw |')
    return s


def double_turn(transpose=0):
    """The same bar twice: his sign, struck, and then exactly again (his double turn)."""
    s = cue('double_turn', bpm=126, bars=2, title='Double Turn', transpose=transpose, seed=68, lufs=-16.0, rt60=2.4)
    ce = s.part('ce', 'celesta', role='lead')
    hp = s.part('hp', 'harp', role='lead2')
    tp = s.part('tp', 'trumpets', role='lead2', art='stac')
    tb = s.part('tb', 'trombones', role='accent')
    op = s.part('op', 'orch_perc', role='accent', gain=2.0)
    for bar in (1, 2):
        ce.at(bar).play('@f A5e D5e C5e A4e rh |', transpose=12)
        hp.at(bar).play('@f A5e D5e C5e A4e rh |')
        tp.at(bar).play('@f A4e D4e C4e A3e rh |')
        tb.at(bar).play('@ff rh [D3 A3]q. re |')
        drums(op, bar, {'bd': '........X.......', 'anvil': '........X.......'}, vel=0.85)
    return s
