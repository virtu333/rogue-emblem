"""A band for each act.

Every battle theme used to be written for one orchestra and one drum kit, so Act I and Act IV
were told apart by their tunes alone. Here a finished score is handed to its act's own players,
note for note: the tune, harmony, form, tempo and loop points do not change, only who plays.

    border    Act I    village players: fiddle, flute, reeds, accordion, guitar, hand drums
    march     Act II   the Empire's band: fifes, clarinets, brass, field drums; a piano indoors
    church    Act III  the rite: organ, choir, bells, solo winds, harp; no drum kit
    heavy     Act IV   low strings, low brass, electric bass, drum kit, anvils

Two voices belong to the player's army and stay in every band: the solo violin and the horns.

A score ends with `return border(b.finish())`. Each of its parts is sorted by what it does (a
tune, a moving figure, a pad, a stroke, the bass) and its notes go to the seat that does that
job in the band; several parts may share a seat. The full and calm mixes are seated apart.
`seats={'part': 'seat' or None}` overrides a part (`'='` keeps it exactly as written, and
`'=+seat'` also gives it to that seat), `army=[(a, b)]` names the bars (b not
included) where a violin tune is the army's own rather than the act's, and `hush=[(a, b)]` the
bars where the band falls silent behind whoever has the tune (Act II). `gains={'calm_oboe': 2}`
adds decibels to one of the new parts, over the band's own `lift`.
"""

from __future__ import annotations

from dataclasses import replace

from engine.instruments import INSTRUMENTS, ORCH_KEYS, VDRUM_KEYS

KIND = {'lead': 'tune', 'lead2': 'tune', 'counter': 'tune', 'ostinato': 'move', 'keys': 'move',
        'pad': 'pad', 'choir': 'pad', 'section': 'pad', 'accent': 'hit', 'low': 'bass',
        'bass': 'bass', 'timp': 'timp'}
RANK = ['lead', 'lead2', 'counter', 'ostinato', 'keys', 'accent', 'pad', 'choir', 'section', 'low',
        'bass', 'timp', 'sub', 'fx', 'snare']
SHORT = {'spic', 'stac', 'pizz'}
DRUM = {v: k for k, v in reversed(list(VDRUM_KEYS.items()))}
EPS = 1e-6


class Seat:
    """One player: an instrument, where it sits, and how parts that share it are joined.

    join: 'bar'  a later part plays only in bars the earlier ones leave empty (moving figures,
                 tunes), 'chord' notes are stacked up to `voices`, 'bass' as 'bar', and thinned
                 to the beats and the changes of pitch.
    """

    def __init__(self, inst, lo, hi, role=None, join='bar', voices=3, art=None, short=True,
                 gate=1.0, vel=1.0, **opts):
        self.inst, self.lo, self.hi, self.role = inst, lo, hi, role
        self.join, self.voices, self.art, self.short = join, voices, art, short
        self.gate, self.vel, self.opts = gate, vel, opts


def _fit(notes, lo, hi):
    """Move each phrase by whole octaves into [lo, hi]; fold single notes only if it is wider."""
    out, phrase = [], []

    def flush():
        if not phrase:
            return
        ps = [n.pitch for n in phrase]
        shift = min((12 * k for k in range(-5, 6)),
                    key=lambda d: (sum(max(0, lo - p - d, p + d - hi) for p in ps), abs(d)))
        for n in phrase:
            p = n.pitch + shift
            while p < lo:
                p += 12
            while p > hi:
                p -= 12
            out.append(replace(n, pitch=p))
        phrase.clear()

    end = None
    for n in sorted(notes, key=lambda n: (n.start, n.pitch)):
        if end is not None and n.start > end + 1.0 - EPS:
            flush()
        phrase.append(n)
        end = n.end if end is None else max(end, n.end)
    flush()
    return out


def _seat(s, name, seat, sources, layer):
    """Write `sources` [(part, gain)] to one new part; None if nothing is left for it."""
    arts = INSTRUMENTS[seat.inst].get('arts', {'default': None})
    have, taken = [], set()
    for src, _ in sources:
        new = []
        for n in _fit(src.notes, seat.lo, seat.hi):
            bar = s.bar_at(n.start + EPS)
            if seat.join != 'chord' and bar in taken:
                continue
            short = n.art in SHORT
            art = seat.art or ('stac' if short and seat.short and 'stac' in arts else 'default')
            n = replace(n, art=art, gate=n.gate * seat.gate, vel=min(1.0, n.vel * seat.vel),
                        staccato=n.staccato or (short and 'stac' not in arts and not seat.art))
            new.append(n)
        if seat.join == 'chord':
            for n in new:
                over = [m for m in have if m.start < n.end - EPS and m.end > n.start + EPS]
                # a pad moved into one hand's reach can close a wide seventh into a semitone
                for d in (0, 12, -12):
                    if seat.lo <= n.pitch + d <= seat.hi and not any(
                            abs(m.pitch - n.pitch - d) <= 1 for m in over):
                        n = replace(n, pitch=n.pitch + d)
                        break
                else:
                    continue
                if len(over) >= seat.voices:
                    continue
                have.append(n)
        else:
            taken |= {s.bar_at(n.start + EPS) for n in new}
            have += new
    if seat.join == 'bass':
        have = _thin(s, have)
    if not have:
        return None
    src, gain = sources[0]
    role = seat.role or min((x.opts.get('role', 'lead') for x, _ in sources), key=RANK.index)
    opts = dict(seat.opts)
    opts['gain'] = opts.get('gain', 0.0) + gain
    p = s.part(f'{layer}_{name}', seat.inst, role=role, **opts)
    p.notes = sorted(have, key=lambda n: (n.start, n.pitch))
    if KIND.get(src.opts.get('role')) == 'tune':
        p.expr_points = list(src.expr_points)
    return p


def _thin(s, notes):
    """A walking bass from a pumping one: the beats and every change of pitch, lowest note."""
    notes = sorted(notes, key=lambda n: (n.start, n.pitch))
    out = []
    for n in notes:
        if out and abs(n.start - out[-1].start) < EPS:
            continue
        on_beat = abs((n.start - s.bar(s.bar_at(n.start + EPS) + 1)) % 1.0) < EPS
        if out and not on_beat and n.pitch == out[-1].pitch and n.start - out[-1].start < 1.0:
            out[-1] = replace(out[-1], dur=max(out[-1].dur, min(1.0, n.end - out[-1].start)))
            continue
        out.append(n)
    return out


# ---------------------------------------------------------------- drums, band by band
def _strokes(parts):
    """Every stroke of the kit: (beat, piece, velocity)."""
    return sorted((n.start, DRUM.get(n.pitch, 'snare'), n.vel) for p in parts for n in p.notes)


def _orch(s, name, strokes, role='timp', **opts):
    if not strokes:
        return
    p = s.part(name, 'orch_perc', role=role, **opts)
    seen = set()
    for t, key, vel in sorted(strokes):
        if (round(t, 4), key) in seen:
            continue
        seen.add((round(t, 4), key))
        p.note(t, ORCH_KEYS[key], 0.25, vel=min(1.0, vel))


def _beat(s, t):
    """Position in the bar, in beats."""
    return t - s.bar(s.bar_at(t + EPS) + 1)


def _hand_drums(s, strokes, layer, gain=0.0, hush=()):
    skin, sticks = [], []
    for t, piece, vel in strokes:
        even = abs(_beat(s, t) * 2 % 1.0) < EPS
        if piece.startswith('kick'):
            skin.append((t, 50, vel * 0.95))
        elif piece.startswith('tom'):
            skin.append((t, 57 if piece in ('tom_hi', 'tom_mid') else 53, vel * 0.85))
        elif piece in ('snare', 'rim', 'xstick', 'flam', 'stick', 'snare_off', 'roll', 'buzz'):
            loud = vel > 0.5
            sticks.append((t, 'log_hi' if loud else 'log_lo', vel * (0.85 if loud else 0.7)))
            if loud and even:
                sticks.append((t, 'tamb', vel * 0.8))
        elif piece.startswith(('crash', 'china')):
            sticks.append((t, 'tamb', 0.85))
            skin.append((t, 45, 0.8))
        elif even:
            sticks.append((t, 'tamb', vel * 0.38))
    if skin:
        p = s.part(f'{layer}_hand_drum', 'taiko', role='timp', gain=gain)
        seen = set()
        for t, k, v in sorted(skin):
            if (round(t, 4), k) not in seen:
                seen.add((round(t, 4), k))
                p.note(t, k, 0.5, vel=min(1.0, v))
    _orch(s, f'{layer}_sticks', sticks, role='accent', gain=gain + 1.0)


def _field_drums(s, strokes, layer, gain=0.0, hush=()):
    line, big = [], []
    taps = [(s.bar(b) + k, 'sn_taps', 0.3 if k else 0.42) for b in hush
            for k in (0, 2) if k < s.bar_len(b)] if layer == 'full' else []
    strokes = [x for x in strokes if s.bar_at(x[0] + EPS) + 1 not in hush]
    for t, piece, vel in strokes:
        if piece.startswith('kick'):
            if abs(_beat(s, t) % 1.0) < EPS:
                big.append((t, 'bd', vel))
        elif piece.startswith(('crash', 'china')):
            big += [(t, 'crash', vel * 0.9), (t, 'bd', vel)]
        elif piece.startswith('tom') or piece in ('snare', 'rim', 'xstick', 'flam', 'stick',
                                                 'snare_off', 'roll', 'buzz'):
            line.append((t, 'sn', vel * (1.0 if vel > 0.5 else 1.3)))
    # between the written strokes the line keeps its feet moving
    hit = {round(t, 4) for t, _, _ in line}
    busy = {s.bar_at(t + EPS) for t, _, _ in line}
    if layer == 'full':
        for bar in busy:
            t0, n = s.bar(bar + 1), s.bar_len(bar + 1)
            for k in range(int(round(n / 0.25))):
                t = t0 + k * 0.25
                if round(t, 4) not in hit and k % 4 in (0, 2, 3):
                    line.append((t, 'sn_off', 0.5 if k % 4 == 0 else 0.3))
    else:
        line, big = [(t, 'sn_taps', 0.34) for t, _, _ in big], []
    _orch(s, f'{layer}_field', line, gain=gain + 1.5)
    _orch(s, f'{layer}_far_drum', taps, gain=-6.0)
    _orch(s, f'{layer}_big_drum', big, gain=gain + 2.5)


def _procession(s, strokes, layer, gain=0.0, hush=()):
    skin, air = [], []
    for t, piece, vel in strokes:
        pos = _beat(s, t)
        if piece.startswith('kick') and abs(pos % 1.0) < EPS:
            skin.append((t, 'bd', vel * (0.9 if pos < EPS else 0.6)))
        elif piece.startswith('tom') and abs(pos * 2 % 1.0) < EPS:
            skin.append((t, 'bd', vel * 0.55))
        elif piece.startswith(('crash', 'china')):
            air.append((t, 'crash', vel * 0.8))
        elif piece in ('ride', 'ride_bell') and abs(pos % 1.0) < EPS:
            air.append((t, 'tamb', vel * 0.5))
    _orch(s, f'{layer}_procession', skin, gain=gain)
    _orch(s, f'{layer}_censer', air, role='accent', gain=gain - 2.0)


def _anvils(s, strokes, layer, gain=0.0, hush=()):
    if layer != 'full':
        return
    backbeats = [(t, v) for t, piece, v in strokes if piece in ('snare', 'rim') and v > 0.7
                 and abs(_beat(s, t) % 1.0) < EPS]
    _orch(s, 'full_anvil', [(t, 'anvil', v * (0.85 if i % 2 else 0.65))
                            for i, (t, v) in enumerate(backbeats)], role='accent', gain=2.0)


# ---------------------------------------------------------------- the bands
ROUND = [('peak', 2900, 0.8, -2.0), ('highshelf', 5000, 0.7, -3.0)]

BORDER = dict(
    drums=_hand_drums, keep_kit=False, keep=('solo_violin',),
    seats=dict(
        fiddle=Seat('solo_violin', 62, 93),
        horn=Seat('horns', 50, 74),
        flute=Seat('flute', 69, 91, eq=ROUND),
        oboe=Seat('oboe', 62, 88),
        reed=Seat('clarinet', 57, 84),
        squeeze=Seat('accordion', 53, 79),
        low_reed=Seat('bassoon', 41, 69),
        guitar=Seat('nylon', 50, 77, role='ostinato', gain=2.5),
        wood=Seat('marimba', 48, 72, role='ostinato', gain=-1.0),
        bellows=Seat('accordion', 53, 69, role='pad', join='chord', voices=3, gain=1.0),
        strum=Seat('nylon', 50, 74, role='accent', join='chord', voices=4),
        bass=Seat('basses', 28, 47, role='bass', join='bass', art='pizz', gain=2.0),
        skin=Seat('taiko', 41, 55, role='timp', join='chord', voices=1),
        glock=Seat('glock', 72, 91, gain=-3.0),
    ),
    plan={
        ('violins', 'tune'): 'fiddle', ('solo_violin', 'tune'): 'fiddle',
        ('violins2', 'tune'): 'squeeze', ('violas', 'tune'): 'reed', ('celli', 'tune'): 'low_reed',
        ('horns', 'tune'): 'horn', ('trumpets', 'tune'): 'reed', ('trombones', 'tune'): 'squeeze',
        ('flute', 'tune'): 'flute', ('oboe', 'tune'): 'oboe', ('clarinet', 'tune'): 'reed',
        ('bassoon', 'tune'): 'low_reed', ('grand', 'tune'): 'guitar',
        ('violins2', 'move'): 'guitar', ('violas', 'move'): 'guitar', ('violins', 'move'): 'guitar',
        ('grand', 'move'): 'guitar', ('harp', 'move'): 'guitar', ('marimba', 'move'): 'wood',
        ('celli', 'move'): 'wood', ('harp', 'hit'): 'guitar', ('glock', 'hit'): 'glock',
        ('trumpets', 'hit'): 'strum', ('trombones', 'hit'): 'strum', ('horns', 'hit'): 'strum',
        ('*', 'pad'): 'bellows', ('*', 'bass'): 'bass', ('*', 'timp'): 'skin',
    },
    lift={'calm_fiddle': 4.0, 'calm_oboe': 2.0},
    order={'guitar': ('violas', 'violins2', 'violins', 'harp', 'grand'),
           'bass': ('rbass', 'basses', 'tuba', 'celli')})

MARCH = dict(
    drums=_field_drums, keep_kit=False,
    seats=dict(
        violin=Seat('solo_violin', 60, 92),
        horn=Seat('horns', 46, 74),
        fife=Seat('flute', 67, 84, eq=ROUND, gain=-3.0),
        fife_in=Seat('clarinet', 62, 84, role='lead2', gain=-1.0),
        oboe=Seat('oboe', 60, 86),
        reed=Seat('clarinet', 55, 84),
        trumpet=Seat('trumpets', 55, 80),
        bone=Seat('trombones', 41, 65),
        low_reed=Seat('bassoon', 38, 67),
        reeds=Seat('clarinet', 57, 77, role='ostinato', gain=-2.0),
        bassoons=Seat('bassoon', 38, 57, role='ostinato'),
        brass=Seat('trombones', 46, 62, role='pad', join='chord', voices=3),
        soft_reeds=Seat('clarinet', 53, 69, role='pad', join='chord', voices=2),
        piano=Seat('grand', 28, 90, gain=2.0),
        stab=Seat('trumpets', 58, 76, role='accent', join='chord', voices=3, art='stac'),
        tuba=Seat('tuba', 28, 46, role='bass', join='bass', gain=4.0),
        timp=Seat('timpani', 36, 55, role='timp', join='chord', voices=1, gain=-6.0),
        lyre=Seat('glock', 67, 84, role='accent', gain=-3.0),
    ),
    plan={
        ('violins', 'tune'): 'fife+fife_in', ('solo_violin', 'tune'): 'violin',
        ('violins2', 'tune'): 'reed', ('violas', 'tune'): 'reed', ('celli', 'tune'): 'low_reed',
        ('horns', 'tune'): 'horn', ('trumpets', 'tune'): 'trumpet', ('trombones', 'tune'): 'bone',
        ('flute', 'tune'): 'fife', ('oboe', 'tune'): 'oboe', ('clarinet', 'tune'): 'reed',
        ('bassoon', 'tune'): 'low_reed', ('grand', 'tune'): 'piano', ('choir', 'tune'): None,
        ('violins2', 'move'): 'reeds', ('violas', 'move'): 'reeds', ('violins', 'move'): 'reeds',
        ('celli', 'move'): 'bassoons', ('grand', 'move'): 'piano', ('harp', 'move'): None,
        ('glock', 'hit'): 'lyre', ('trumpets', 'hit'): 'stab', ('trombones', 'hit'): 'stab',
        ('horns', 'hit'): 'stab', ('choir', 'pad'): None, ('oohs', 'pad'): None,
        ('*', 'pad'): 'brass', ('*', 'bass'): 'tuba', ('*', 'timp'): None,
    },
    calm={('*', 'pad'): 'soft_reeds', ('*', 'timp'): 'timp'},
    army='violin',
    lift={'calm_violin': 2.5, 'calm_field': -3.0},
    order={'tuba': ('rbass', 'basses', 'tuba', 'celli')})

CHURCH = dict(
    drums=_procession, keep_kit=False,
    seats=dict(
        violin=Seat('solo_violin', 62, 92),
        horn=Seat('horns', 50, 74),
        flute=Seat('flute', 69, 91),
        oboe=Seat('oboe', 62, 88),
        clarinet=Seat('clarinet', 57, 86),
        people=Seat('choir', 55, 77),
        priests=Seat('choir', 43, 62),
        low_reed=Seat('bassoon', 41, 69),
        toccata=Seat('organ', 59, 79, role='ostinato', gate=0.8, gain=-5.0),
        harp=Seat('harp', 50, 88, role='keys'),
        celesta=Seat('celesta', 72, 96, role='keys'),
        stops=Seat('organ', 52, 71, role='pad', join='chord', voices=3),
        voices=Seat('oohs', 55, 72, role='choir', join='chord', voices=3),
        stab=Seat('organ', 57, 76, role='accent', join='chord', voices=3, art='loud'),
        pedal=Seat('organ', 36, 50, role='bass', join='bass', art='loud', gate=0.9, gain=2.0),
        pipe32=Seat('sub', 24, 37, role='sub', gain=2.0),
        timp=Seat('timpani', 36, 55, role='timp', join='chord', voices=2),
        bells=Seat('bells', 58, 79, role='accent'),
        glock=Seat('glock', 72, 101),
    ),
    plan={
        ('violins', 'tune'): 'violin', ('solo_violin', 'tune'): 'violin',
        ('violins2', 'tune'): 'people', ('violas', 'tune'): 'clarinet', ('celli', 'tune'): 'low_reed',
        ('horns', 'tune'): 'horn', ('trumpets', 'tune'): 'people', ('trombones', 'tune'): 'priests',
        ('choir', 'tune'): 'people', ('oohs', 'tune'): 'people', ('flute', 'tune'): 'flute',
        ('oboe', 'tune'): 'oboe', ('clarinet', 'tune'): 'clarinet', ('bassoon', 'tune'): 'low_reed',
        ('glock', 'tune'): 'glock', ('grand', 'tune'): 'celesta',
        ('violins2', 'move'): 'toccata', ('violas', 'move'): 'harp', ('violins', 'move'): 'toccata',
        ('celli', 'move'): None, ('grand', 'move'): 'harp', ('harp', 'move'): 'harp',
        ('celesta', 'move'): 'celesta', ('bells', 'hit'): 'bells', ('glock', 'hit'): 'glock',
        ('trumpets', 'hit'): 'stab', ('trombones', 'hit'): 'stab', ('horns', 'hit'): 'stab',
        ('choir', 'pad'): 'voices', ('oohs', 'pad'): 'voices', ('*', 'pad'): 'stops',
        ('*', 'bass'): 'pedal', ('*', 'timp'): 'timp', ('sub', 'sub'): 'pipe32',
    },
    lift={'calm_violin': 2.5},
    order={'pedal': ('rbass', 'basses', 'tuba', 'celli'), 'people': ('choir', 'oohs', 'trumpets')})

HEAVY = dict(
    drums=_anvils, keep_kit=True,
    seats=dict(
        violin=Seat('solo_violin', 62, 90, gain=2.0),
        horn=Seat('horns', 52, 74, gain=1.5),
        cello=Seat('celli', 43, 70),
        bone=Seat('trombones', 43, 65, gain=2.5),
        grind=Seat('celli', 45, 64, role='ostinato', art='spic'),
        chug=Seat('basses', 31, 50, role='ostinato', art='spic'),
        wall=Seat('trombones', 43, 60, role='pad', join='chord', voices=3),
        soft_low=Seat('celli', 45, 62, role='pad', join='chord', voices=2, art='soft'),
        stab=Seat('trombones', 45, 62, role='accent', join='chord', voices=3, art='stac'),
        ebass=Seat('rbass', 28, 52, role='bass'),
        floor=Seat('basses', 26, 50, role='low'),
        tuba=Seat('tuba', 28, 50, role='low'),
        piano=Seat('grand', 28, 84),
        keys=Seat('grand', 36, 84, role='keys'),
        timp=Seat('timpani', 36, 55, role='timp', join='chord', voices=2),
        bells=Seat('bells', 58, 79, role='accent'),
        sub=Seat('sub', 24, 40, role='sub'),
    ),
    plan={
        ('violins', 'tune'): 'violin+horn', ('solo_violin', 'tune'): 'violin',
        ('violins2', 'tune'): 'cello', ('violas', 'tune'): 'cello', ('celli', 'tune'): 'cello',
        ('horns', 'tune'): 'horn', ('trumpets', 'tune'): 'bone', ('trombones', 'tune'): 'bone',
        ('choir', 'tune'): 'bone', ('oohs', 'tune'): 'cello', ('bassoon', 'tune'): 'cello',
        ('grand', 'tune'): 'piano', ('clarinet', 'tune'): None, ('flute', 'tune'): None,
        ('oboe', 'tune'): None,
        ('violins2', 'move'): 'grind', ('violas', 'move'): 'grind', ('violins', 'move'): 'grind',
        ('celli', 'move'): 'chug', ('grand', 'move'): 'piano', ('bells', 'hit'): 'bells',
        ('trumpets', 'hit'): 'stab', ('trombones', 'hit'): 'stab', ('horns', 'hit'): 'stab',
        ('choir', 'pad'): None, ('oohs', 'pad'): None, ('*', 'pad'): 'wall',
        ('rbass', 'bass'): 'ebass', ('basses', 'bass'): 'floor', ('tuba', 'bass'): 'tuba',
        ('celli', 'bass'): 'floor', ('*', 'timp'): 'timp', ('sub', 'sub'): 'sub',
    },
    calm={('*', 'pad'): 'soft_low', ('harp', 'move'): 'keys', ('clarinet', 'tune'): 'cello', ('flute', 'tune'): 'horn',
          ('oboe', 'tune'): 'violin'},
    order={'horn': ('horns', 'flute', 'violins')})


def _recast(s, band, seats=None, army=(), hush=(), gains=None):
    """Hand score `s` to `band`, in place."""
    seats = dict(seats or {})
    hush = {b for a, z in hush for b in range(a, z)}
    old = dict(s.parts)
    variants = {v: dict(s.variants.get(v) or {}) for v in ('full', 'calm') if v in s.variants}
    for p in old.values():
        del s.parts[p.name]
    lift = {**band.get('lift', {}), **(gains or {})}
    layers = {}
    for layer, gains in variants.items():
        before = set(s.parts)
        seated, kit = {}, []
        solo = {s.bar_at(n.start + EPS) for p in old.values() for n in p.notes
                if p.opts.get('role') == 'lead' and p.inst not in ('violins', 'violins2') and variants.get('full', {}).get(p.name, 0) is None}
        for p in old.values():
            if gains.get(p.name, 0) is None or not p.notes:
                continue
            role = p.opts.get('role')
            if p.inst == 'kit':
                kit.append(p)
                continue
            kind = KIND.get(role, role)
            if p.name in seats:
                where = seats[p.name]
            else:
                where = None
                for table in ((band.get('calm') or {}) if layer == 'calm' else {}, band['plan']):
                    for key in ((p.inst, kind), ('*', kind)):
                        if key in table:
                            where = table[key]
                            break
                    else:
                        continue
                    break
            if p.inst == 'orch_perc' and p.name not in seats:
                where = '='
            if where is None:
                continue
            # a shared tune gives way, in the calm mix, to the solo voice that has it there
            if layer == 'calm' and kind == 'tune' and p.inst in ('violins', 'violins2'):
                p = replace(p, notes=[n for n in p.notes if s.bar_at(n.start + EPS) not in solo])
            # behind a voice left alone, the band has marched past
            if hush and layer == 'full' and (kind != 'tune' or role == 'lead2') and where != 'piano':
                p = replace(p, notes=[n for n in p.notes if s.bar_at(n.start + EPS) + 1 not in hush])
            for name in where.split('+'):
                src = p
                if army and band.get('army') and p.inst == 'violins' and kind == 'tune':
                    mine = [n for n in p.notes if any(
                        a <= s.bar_at(n.start + EPS) + 1 < b for a, b in army)]
                    rest = [n for n in p.notes if n not in mine]
                    if mine and name == where.split('+')[0]:
                        seated.setdefault(band['army'], []).append(
                            (replace(p, notes=mine), gains.get(p.name, 0) or 0))
                    src = replace(p, notes=rest)
                if src.notes:
                    seated.setdefault(name if name != '=' else '=' + p.name, []).append(
                        (src, gains.get(p.name, 0) or 0))
        for name, sources in seated.items():
            if name.startswith('='):                      # kept as it was
                src, gain = sources[0]
                q = s.part(f'{layer}_{src.name}', src.inst,
                           **{**src.opts, 'gain': src.opts.get('gain', 0.0) + gain})
                q.notes, q.expr_points = list(src.notes), list(src.expr_points)
                continue
            order = band['order'].get(name)
            if order:
                sources.sort(key=lambda x: order.index(x[0].inst) if x[0].inst in order else 99)
            _seat(s, name, band['seats'][name], sources, layer)
        if band['keep_kit']:
            for p in kit:
                q = s.part(f'{layer}_{p.name}', p.inst,
                           **{**p.opts, 'gain': p.opts.get('gain', 0.0) + (gains.get(p.name, 0) or 0)})
                q.notes = list(p.notes)
            for p in s.parts.values():
                if p.opts.get('duck') == 'kit_kick':
                    p.opts['duck'] = 'full_kit_kick'
        level = sum(gains.get(p.name, 0) or 0 for p in kit) / len(kit) if kit else 0.0
        band['drums'](s, _strokes(kit), layer, gain=level, hush=hush)
        layers[layer] = set(s.parts) - before
        for name in layers[layer] & set(lift):
            s.parts[name].opts['gain'] = s.parts[name].opts.get('gain', 0.0) + lift[name]
    for layer in variants:
        s.variants[layer] = {p: None for p in s.parts if p not in layers[layer]}
    return s


def border(s, **kw):
    s.palette = {**s.palette, 'solo_violin': 'legacy'}
    s.reverb = {**s.reverb, 'rt60': 1.4, 'predelay_ms': 16, 'wet_db': -2.5}      # a village square
    return _recast(s, BORDER, **kw)


def march(s, **kw):
    s.reverb = {**s.reverb, 'rt60': 1.7, 'predelay_ms': 24, 'wet_db': -1.5}      # a street
    return _recast(s, MARCH, **kw)


def church(s, **kw):
    s.reverb = {**s.reverb, 'rt60': 3.4, 'predelay_ms': 34, 'wet_db': 0.8}       # a nave
    return _recast(s, CHURCH, **kw)


def heavy(s, **kw):
    s.reverb = {**s.reverb, 'rt60': 1.9, 'predelay_ms': 20, 'wet_db': -2.0}      # open rock
    return _recast(s, HEAVY, **kw)
