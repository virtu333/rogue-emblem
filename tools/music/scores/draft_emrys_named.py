"""Page Nine: one violin, for when Sera says the Lieutenant's name at the last door.

His theme's sign (A-D-C-A) has always had a shadow a tritone away and a beat behind. Here it
has none. The violin plays it slowly, tries his own rising tune and slips at the top as it
always did, and then finds that the sign and Sera's Thread are the same notes read from either
end: C turns to C-sharp, and the line climbs A-D-E-A and stays there. The second voice is the
same violin's open strings.

4/4, 69 bpm, D. Intro 1 bar, loop 14 bars (49 s): it plays under a talk, so it can come round.
"""

from engine.score import Score

KEY = 'music_emrys_named'
DRAFT = True

LINE = """
A5h D5q C5q | A4h. rq | A5h D5q C5q | A4h rq A4e C5e |
D5q. E5e F5q E5e D5e | E5h C5h | D5q. E5e G5q F5e E5e | Eb5h~ Eb5q D5q |
A5h D5q C#5q | A4h. rq | A4h D5q E5q | F#5h E5q D5q | A4q D5q E5h | A5h.~ A5q |
"""
STRINGS = """
rh D4h | rh [D4 A4]h | rh D4h | rw |
Bb3h. rq | A3h. rq | Bb3h. rq | rw |
rh D4h | rh [D4 A4]h | D4h. rq | G3h. A3q | rw | rh [D4 F#4]h |
"""


def build():
    s = Score('draft_emrys_named', tonic='D', bpm=69, intro_bars=1, loop_bars=14,
              title='Page Nine', seed=1304)
    s.reverb = dict(rt60=4.2, predelay_ms=36, wet_db=2.0, damp=0.45)
    s.master = dict(lufs=-20.0, glue_ratio=1.1, lead_duck=0)
    s.variant('full', {}, lufs=-20.0)
    vn = s.part('vn', 'solo_violin', role='lead')
    vn.at(1).play('@mp rh A4q C5q |')
    vn.at(2).play('@mf' + LINE)
    vn.expr((1, 0.6), (2, 0.8), (6, 0.7), (9, 1.0), (10, 0.7), (12, 0.8), (15.9, 1.0))
    low = s.part('open', 'solo_violin', role='pad', gain=-2)
    low.at(2).play('@p' + STRINGS)
    return s
