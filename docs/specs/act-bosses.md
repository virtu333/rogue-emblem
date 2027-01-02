# Act bosses: who waits, where, and with whom

Each of the nine bosses of Acts I to IV has a map he usually holds and a kind of soldier he keeps
more of, and the route map names him from the act's first stop. It is a light touch on purpose:
no boss's stats, no map, no foe count, no rule and no gear odds change for it.

| Boss | His map | His kind |
|---|---|---|
| Iron Captain (Act I) | Castle Assault | Soldiers, and a few more Archers |
| Warchief (Act I) | Hilltop Fortress | Fighters, and a few more Cavaliers and Archers |
| Knight Commander (Act II) | Three Roads Keep | Cavaliers |
| Archmage (Act II) | Great Hall | Mages, and some more Archers |
| Dark Rider (Act II) | Two Gates | Cavaliers and Thieves |
| Blade Lord (Act III) | Great Hall or Dark Champion Keep | Myrmidons and Swordmasters |
| Iron Wall (Act III) | The Long Road | Knights and Generals |
| Berserker King (Act III) | Hilltop Fortress | Fighters and Berserkers |
| The Emperor (Act IV) | Eruption Point, Emperor's Bastion or Glacier Fortress, always | the act's own mix |

## What the player sees

- **His name under his stop** on the route map from the act's first stop (`loomModel.loomBossName`),
  also where a tight loom leaves the other labels out. The stop's card says "Boss · Iron Wall ·
  General". A screen reader hears "Boss battle, Iron Wall".
- **His map three times in four**; the fourth time it is another of the act's seize maps, in the
  proportions the road already drew them in.
- **His kind is about a third of the garrison** (31% to 39% by boss and rung, where it was 7% to
  21% before), and a quarter of it at least in every fight. Everything else the act fields still
  turns up.

## Rules

- **Who** (`engine/ActBoss.js` `seatActBoss`): chosen as the act's route map is drawn
  (`RunManager._buildActNodeMap`), from the bosses the rung allows, on the keyed stream
  `act-boss:<act>` of the run seed. He is stored as `battleParams.actBoss` on the boss stop and
  `SeatedBoss` seats him by that name; `bossName` (the Descent's) wins over it. No other stop of
  the road changes. Never the prologue, the Descent or the finale.
- **Where**: `enemies.json` `bosses.<act>[].usualMaps` and `usualMapChance`. The validator holds
  each to a seize map the act draws.
- **With whom** (`engine/BossSoldiers.js`): `soldierWeights`, by class name, multiply the map's own
  class weights when a slot's class is drawn. His kind is the class or classes weighted highest;
  while the slots left are only as many as he is short of a quarter, a slot's class is swapped for
  his of the same tier. Neither makes a draw, so the head count, the levels and the gear rolls are
  the plain fight's. Reinforcements are the act's own.
- **What follows from his map or his kind**: the Long Road always fields one soldier more than the
  other maps. Dark Champion Keep brings its own four reinforcements on every rung, where the other
  maps bring none on First Light and ten on Black Sun: that is why the Blade Lord shares it with the
  Great Hall, which keeps his reinforcements near what they were. Swords can be poisoned, so the
  Blade Lord's fight holds about 0.9 poisoned blades on Nightfall where it held 0.5.
- **Redraw road** keeps the boss stop, so the boss and his map stay.
- **Saves**: `actBoss` is `inert` in `RunFormat.js`. An older client draws one of the act's bosses
  when the battle is built. A road drawn before this names nobody and its fight is the plain one.

## Review

`?devScene=battle&boss=iron-wall&difficulty=hard&seed=3` opens a boss's fight on his map with the
act's full army (`utils/devBossReview.js`). Act I's two need `&preset=fresh`, the others
`&preset=battle_smoke`. `&template=` puts him on another map, `&army=N` sets the army's size.
`?devScene=nodemap&preset=fresh` shows the name on the road.

Tests: `tests/ActBoss.test.js`; the label in `tests/e2e/loom-route.spec.js`.
