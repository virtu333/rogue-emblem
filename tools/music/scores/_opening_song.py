"""The opening film's song, "Steal the Dawn", as notes the game's scores can use.

Transcribed from the vocal of steal-the-dawn-japanese-2-fast.mp3 (the record of how the
song was made is song-record.md, in the project's files). D major over B minor; in the
song a bar lasts 1.333 s (180 bpm). Each strain is eight bars of 4/4, and the Thread
(A-D-E-A) fits over the first two chords of each, one note to half a bar.
"""

from dataclasses import replace

from engine.score import Score

# "once more, to the morning / run into the light / however many times I fall / I won't
# let go of this hand"
CHORUS_1 = """
re A4e B4q. A4e G4e A4e~ | A4e rq E4e F#4q A4q | re E4e F#4q. A4q. |
B4e A4e F#4q G4e A4q. | re E4e F#4q F#4e C#5q. | D5e A4q E4e F#4e G4q D4e |
E4e F#4q G4q A4q. | B4e A4q G4e A4h |
"""
# "steal the dawn, steal the dawn / let's all go home together / to that morning"
CHORUS_2 = """
rq B4q B4e A4q F#4e~ | F#4e G4e F#4q. re A4q | rq B4q B4e A4q F#4e~ |
F#4e G4e A4q A4q A4q | rq E4e F#4q. C#5q | D5e G#4e A4q F#4e G#4q. |
E4q E4e C#4q D4q E4e | D4h. rq |
"""
# the line the singer opens with, alone: "somewhere, everyone made it home"
OPENING_LINE = """
D4q. F#4q A4q F#4e | rq re F#4q. A4q~ | A4e rq. re A3q D4e | E4e D4q C#4q B3e D4q |
"""
CHORDS_1 = 'G A D F#5 Bm F#m G:2 A:2 D'
CHORDS_2 = 'G A D F#5 Bm E A G:2 A:2'
# the Thread, a note to half a bar, over each strain's first two chords; then it answers
THREAD_UNDER = """
A3h D4h | E4h A4h | F#4h. D4q | C#4h. A3q | B3h D4h | C#4h A3h | B3h C#4h | D4h. rq |
"""
# under the second strain the sixth chord is E major, so the answer steps down with it
THREAD_UNDER_2 = """
A3h D4h | E4h A4h | F#4h. D4q | C#4h. A3q | B3h D4h | B3h G#3h | A3h C#4h | D4h. rq |
"""


def lilt(part, bar, text, transpose=0, dyn='mf'):
    """Play a 4/4 line of the song in 12/8: each quarter becomes a dotted quarter, and a pair of
    eighths becomes long and short."""
    def at(beat):
        whole = int(beat + 1e-6)
        return whole * 1.5 + 2 * (beat - whole)
    lines = Score('lilt', bpm=100).part('line', part.inst)
    lines.at(1).play(f'@{dyn} ' + text, transpose=transpose)
    t0 = part.score.bar(bar)
    for n in lines.notes:
        a, z = at(n.start), at(n.end)
        part.notes.append(replace(n, start=t0 + a, dur=z - a, art=part.opts.get('art', 'default')))
    return part
