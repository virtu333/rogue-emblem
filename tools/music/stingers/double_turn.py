"""The Lieutenant's double turn: the same bar twice, in the key of his theme."""

from stingers import _lords

KEYED = False
TONIC = 'D'


def build(transpose=0):
    return _lords.double_turn(transpose)
