# Remembered names

A save keeps up to five recruits and can call them back into later runs, so a player can build
around someone they liked. Rules in `engine/RememberedNames.js` (the save) and
`engine/CalledRecruits.js` (the run); the words and states of the screens in
`ui/rememberedModel.js`.

## Remembering

At the end of a run, won or lost, the player may pick one recruit who fought at least three of its
battles, living or fallen. Lords never count. The book holds five names; a sixth takes the place of
one the player chooses. The choice waits on the run-end screen and in the Names tab until it is made
or the next run with someone to remember ends.

| Comes back | Stays behind |
|---|---|
| Name, face, class line, traits, title | Levels, stats, growths, learned skills, items, forges, Marks |

A called recruit arrives at the level and with the kit any recruit of that stop would have. Falling
in battle does not take a name out of the book.

## Calling

Before a run, each called name is given an act, from the first act whose recruits include their
class line. One name can be called for free; the **Long Memory** upgrade makes it two (300 Supply)
and three (600). Calls stand from run to run until they are changed.

In that act the name waits at **every** open recruit stop: its card offers "Meet Ilse instead", which
replaces the recruit the stop holds and can be taken back. A name met at no stop is in the draft of
three after that act's boss. Nobody has to leave the road they wanted to walk.

- It is never an extra recruit: a stop still gives one, and the draft still shows three.
- A called name declined or left behind is not offered again that run.
- No other recruit, hire or event joiner of the run takes a name that is in the book.
- A run without Home Base upgrades calls nobody, and the prologue neither calls nor remembers.
- In New Game+, someone riding from the Barracks is not also called.

The Barracks stays the stronger one: it brings back the unit as they were.

## Saved

- The meta key `rememberedNames`: `{ v, book, calls, pending }`. A record is the person, never a
  unit. Every change goes through `MetaProgressionManager`.
- The run key `calledNames`: `{ v, acts, book }`, fixed when the run starts, or null when nobody is
  remembered. Whether a name has been met is read off the run, never stored.
- On a recruit stop, `node.recruitAside` is the recruit the called name stands in for.

Seeds are untouched: a called name rolls on a stream of its own, and a save with an empty book plays
every seed as it always did.

## Later

Two things wait until the first step has been played: a called name who keeps a skill (a dear Supply
upgrade), and loot that leans a little toward what the called names use.
