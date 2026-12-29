# UI principles

The menus should be elegant: a player sees what matters now, can find the rest, and is never
nagged. Agreed on 2026-12-29, after a first redraw put an icon and a counter on
everything and looked like a gacha game. Use these when you add or change any screen, and
quote the number when you review one.

## 1. Core first

A row says what it is, what you get and what it costs. Everything else is a tap away.

- Yes: "Field Supplies · Start with a Poultice · 25", with the full rule on the detail page.
- No: the full rule, its limits and its flavour on every row.
- A word a new player cannot know yet ("worn", "Vision") gets an ⓘ beside it that explains it
  in one sentence. Something the prologue already teaches needs no note.

## 2. Say it once

One fact, one place, one form.

- Yes: two filled diamonds out of three.
- No: "Tier 2/3" beside the same diamonds, or a reward written on a banner and again below it.
- If a picture or a bar shows it, drop the words. Keep the words for screen readers
  (`re-visually-hidden`).

## 3. Words for places, pictures for things

People, items and money have art, so show it. Tabs, buttons and labels are words.

- Yes: a portrait, an item's icon, the Valor medal beside an amount.
- No: an icon on each tab, or an icon in front of each line of a list.
- Health is a bar. An amount is a number. A chance is a percentage.

## 4. Nothing asks for attention

- No counters or badges for what could be bought, no "new" dots, no pulsing.
- One solid gold button on a screen: the thing the player came to do.
- Gold means "yours": the current choice, or a price you can pay now. A price you can't pay is
  plain grey.
- A button that leaves the screen looks different from the screen's own choices, and sits
  first in the header.

## 5. Space before boxes

Separate things with room, a thin line and good type. Add a box only around something you can
press or pick up.

- Yes: rows with a hairline between them.
- No: a bordered panel holding bordered cards holding bordered chips.

## Checking a screen

1. Take a picture at 390x844 and one held sideways, with real data: long names, a full roster.
2. Count the words, the small icons and the solid gold buttons, before and after. Words and
   icons should go down. There should be one gold button.
3. Ask what a new player must know to make this choice. If it is missing, add it. If something
   else is on the screen, ask what it is for.
4. Show the project owner the picture before a visible redesign merges.

Two games worth studying: Into the Breach, whose makers would
[give up a cool idea for clarity every time](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-),
and The Battle of Polytopia, which
[cuts redundancy as a rule](https://mobidictum.com/christian-lovstedt-midjiwan-polytopia-minimalism/).

Layout traps (overflow, stacking, focus, motion) are in `CLAUDE.md`, "UI Polish Guidelines".
