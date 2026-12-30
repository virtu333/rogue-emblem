# Lore, Flavor & Voice Style Guide (v3)

The first variety pass fixed sentence *shapes* but kept one *voice*: a terse,
literary chronicler who says "old kingdom", "the empire", "court circle" and
ends on a wry inversion. Read 20 entries in a row and it is one person talking.

v2 changes the question from "how is this sentence built?" to **"who in this
world wrote or said this?"** Every blurb is a found text: a merchant's tag, a
quartermaster's ledger, a scratch on the haft, a margin note, a folk rhyme, a
drill sergeant, a rumor. The chronicler is still one of the voices — just no
longer the only one.

v3 (December 2026) turns down the punchlines. Any one of them was fine; about a
third of the item, blessing, class, boss and deed lines ended on a twist or a
quip, and twenty in a row sounded like the same clever narrator. Rules 3 and 4
are new, and so are the three registers in Rule 1. It is a softening, not a
purge: a good joke with someone telling it stays.

Read Rules 1 to 4 as guidelines for a whole file. A single line that breaks one
and still works can stay. Only Rule 5 and the hard limits are strict.

Applies to `lore` everywhere, and to all spoken lines (`dialogue.json`, incl.
the `unitVoice` section). Pure stat-line descriptions (skills, metaUpgrades,
affixes, `blessings.description`) stay plain — clarity beats voice there.

## Rule 1 — Register tracks rarity

The grand, mythic voice is *earned*. Common gear is common.

| Tier / kind | Default registers |
|---|---|
| Iron, basic consumables | practical, worn, funny, soldier's-eye, shop tag |
| Steel, issue gear | military bureaucracy, ledger, drill yard, supply complaint |
| Silver, fine gear | craftsmanship, provenance, prestige, collector's placard |
| Killer / Brave / slayers | reputation, rumor, grim advice, tavern claim |
| Legendary / relic | myth, chronicle, awe — the old literary voice lives here |
| Scrolls (arts) | margin notes, drill manuals, instructor asides, banned-book notices |
| Staves / Light | liturgy, triage notes, prayer, a tired healer |
| Accessories | former owners, provenance, small personal stories |
| Blessings | pilgrim sayings, shrine rules, prayers, a warning from a priest |
| Consumables | apothecary label, recipe, folk remedy, dosage warnings |

**Who made it decides how it sounds.** Three registers sit over the table:

- **Old kingdom, relics, shrines** — plain, earnest chronicle. Short words, no
  irony. `Each name scratched inside it makes the clasp harder to close.`
- **The Empire: the Roll, the armories, the war colleges** — records,
  requisitions and tallies. The clerk is deadpan and never lets on that anything
  is funny. `Archers requested: 50. Bows sent: 200. Command's note: train faster.`
- **Border and common gear** — practical notes on wear, weather and material, and
  the soldiers' own jokes. `Drovers' work, mostly. The drovers say a man moves
  easier than a mule.`

## Rule 2 — The voice palette (rotate; no voice > ~20% of a file)

1. **Plain / sensory** — what it looks, weighs, smells like. `Heavier at the tip than it looks, and it looks heavy.`
2. **Merchant / shop tag** — `Hand axe, previously thrown. Some nicks.`
3. **Ledger / requisition** — `Issued: 400. Returned: 212. See casualty roll, col. 3.`
4. **Carved / scratched / stamped text** — `Scratched into the grip: KEEP SWINGING, TOM.`
5. **Drill sergeant / instructor** — `Pointy end at the horse. Yes. Every time.`
6. **Folk saying / rhyme / children's song** — `Iron for the levy, steel for the line, silver for the lord who gets there in time.`
7. **Overheard exchange** (single quotes) — `'Is it cursed?' 'Only for whoever's in front of it.'`
8. **Letter / diary fragment** — `Mother, they gave me a lance. It is taller than me.`
9. **Scholar / catalog placard** — `Varen forge, second century. Hilt replaced three times.`
10. **Rumor / tall tale** — `Supposedly it once killed a dragon. Supposedly.`
11. **Warning label / instructions** — `Apply to the wound, not the mouth.`
12. **Liturgy / prayer fragment** — `Lift them, and let me not be late again.`
13. **Chronicle / myth** — the old voice. Relics and legendaries only.
14. **Grim declarative** — one flat fact that lands hard. Sparingly.

## Rule 3 — A joke needs a teller

The world is dark; the people in it still joke, complain, and haggle. About one
entry in eight may be funny, and then someone in the world is being funny: a
sergeant, a healer, a shopkeeper, a letter home, a clerk who does not know it.
The narrator never winks at the player. No modern slang, no memes, no
fourth-wall "RNG" jokes. A Poultice can be funny. Gae Bolg should not be.

- Keep: `Dear Mam, they gave me a lance and a hat. The hat is the better fit.`
- Cut: `Do not lick the blade. Do not ask how we know.`

Use each stock joke once in the whole game: "lesson one", "the last owner",
"don't ask".

## Rule 4 — End on a fact

Say what the thing is made of, how it is worn or who kept it, then stop. If the
last sentence only comments on the one before it, cut it. Often that is the
whole fix:

- `The Iron Captain held one road for nine years. Relief never came.` ~~Neither did they.~~
- `Library copy. Every other word inked out by a censor,` ~~which rather proves the point.~~

Ration the rest:

- A twist, reversal or quip as the closer: **≤ 20%** of a file, and never on most
  of a set that is read side by side (boss trophies, the act boss's cards).
- "It does not X. It Y.": **avoid.** Say what it does.
  `The field folds like cloth, and whatever was far away is within its reach.`
- An abstraction with opinions (`Geometry declines to describe it`): **avoid.** The
  ground may remember; geometry may not.
- "old kingdom" / "the empire" / "court circle" / "seer(s)": **≤ 1 in 8 entries each.**
  The world can be implied by specifics (a place, a trade, a person) instead.
- Semicolon / em-dash antithesis ("not forgotten; it was spent"): **≤ 15%.**
- Opening on "A/An [noun]": **≤ 25%.**
- Cut decorative second clauses. One sentence is usually enough.

Then read twenty in a row. The opposite habit is just as dull: an object followed
by a quiet, sad fact, every time. Let some lines simply describe the thing.

## Rule 5 — Some lines are not reworded for style

A few lines hold canon in their exact words. Keep their facts and their odd
phrasing: the notes "in a second hand" (Drill Primer, Lunge Scroll, and the skills
Quickstep and Uncanny Blow), Lullaby
Staff, Endword, Canticle, Threadlight, Warding Charm, Darkened Dawn, Fatethread
Pendant. The rude margin notes should stand out against the quieter text around
them.

## Hard limits (enforced by tests)

- Item `lore` ≤ **85 chars**; class ≤ 160; boss ≤ 240; battlefield template ≤ 140.
- Skill `lore` ≤ **110 chars**, and only where it adds to the world: about half the
  skills have none, on purpose. It shows on a found skill's Compendium page, which
  never says whose skill it is, so a lord's line names the lord. `description` stays
  rules only.
- Single line, no `\n`. **No double quotes inside lore** (the UI wraps lore in
  quotes) — use single quotes for speech.
- A Tome's or Breath's spell effect can be read from its lore when its name has no
  element word (`src/art/combatFx/fxFamilies.js`): Sealed Orders casts dark because
  its lore says "The Dark Rider". Check the effect after rewording one.
- `lore` must not equal `description`. Every item/class/boss keeps a non-empty lore.
- Spoken voice lines (`unitVoice`): ≤ **90 chars**, one line, no double quotes.

## Canon ledger — preserve these facts

- **Varen's mark / standard** — the smith-stamp on iron weapons, two centuries running.
- **Old kingdom vs. the empire** — the empire supplanted an older realm; kept its
  tools and drills, dropped its oaths.
- **The court circle** — the mages running the ritual. **The ritual / the summoning**
  — the catastrophe. **The sacred ground** — consecrated to keep something asleep;
  the ritual overfed it. **The Entity** — what sleeps there.
- **The Lieutenant** — the emperor's seer, Sera's rival; sees futures.
- **The loop** — runs are threads Sera re-weaves. Bosses half-remember dying.
  Ordinary soldiers may feel déjà vu. Keep it faint and rare.
- **One faith; the goddess's name "was spent"** — Goddess Icon's line keeps it.
  The seer order and its liturgy are that faith's remnant.
- **Geography**: act1 border & quarries, act2 imperial provinces & roads,
  act3 the fens and sacred ground (corruption), act4 the capital, then below.
- **The mounted seal** covers horses AND fliers — say "mount", not "horse".
- **The berserk school**, **the dueling halls**, **the war colleges**, **the sky
  legions**, **the mountain clans** (wyverns), **border wardens** (rangers).

## Unit voices (level-up, promotion, last words)

Every recruit speaks with **class** (their trade), **traits** (their profile),
and a **temperament** derived per run (earnest, wry, grim, proud, nervous,
devout, mercenary, dreamer). Lords speak only in their own voices.

- Lines react to *what happened*: a perfect level, a blank level, a big stat
  jump, reaching Lv 10 or 20, learning a skill.
- Be truthful to the game: a Knight's speed jump is a miracle; a Mage gaining
  STR is suspicious; a Cleric does not fight.
- `{leader}` = the run's commander (recruit pools only). `{skill}` = the skill
  just learned. `{name}` = the speaker.
- The loop may surface as déjà vu ("I've felt this exact ache before."), rarely.

### Lord voice sheet

- **Edric** (Lord → Great Lord) — earnest banner-lord; counts his people; warm,
  plain, protective; never boastful; humor is gentle and self-deprecating.
- **Kira** (Tactician → Grandmaster) — chess and moves; dry, quick, confident,
  hates endings; treats growth as a better position.
- **Voss** (Ranger → Vanguard) — weary border warden; terse; "still standing";
  keeps a ledger of the dead; bleak humor.
- **Sera** (Light Sage → Light Priestess) — seer; threads and visions; gentle,
  a little eerie; rival of the Lieutenant; carries the loop's weight.
- **Rowan** (Chevalier → Holy Knight) — cocky rider who insists his luck is
  skill ("blessed lance — the aim's all me"); loves his mount; cheerful.
- **Astrid** (Sky Lancer → Seraph Knight) — loner of the sky legions; wind and
  distance; clipped; sees from above; quietly funny.
- **Cael** (Sentinel → Champion) — the wall; holds the line; deadpan; teases the
  back rank; stubborn as stone.
