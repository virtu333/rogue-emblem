# Threadbind: Sera's gold threads

Asked for by the owner after the opening film, where Sera binds soldiers in gold thread:
"maybe it roots enemies in place and does damage over time based on mag?" On the first design:
"the 4 around it is probably a little bit too strong ... make the AOE effect less accurate.
Maybe even significantly less accurate."

## 1. The rule

An art innate on **Threadlight**, Sera's own Light tome. It needs Master rank in Light, which
only her promotion gives her.

- **Aim** any tile within the tome's range (1-2). It reaches the foe there and each foe on the
  four tiles beside it.
- **Hit**: the foe aimed at is rolled at her normal Hit. Each foe beside it is rolled on its own
  at **-50 Hit**. A miss is no hold and no burn. No crit, no counter.
- **Burn**: MAG / 3 (rounded down), which DEF and RES do not lower, at the cast and again as the
  foes' next phase begins. It never takes the last HP, so it never breaks a Revival Stone.
- **Hold**: rooted for that phase. A held foe can still strike what it reaches from its tile. It
  is still held on the army's next turn, and free as its own following phase begins.
- **Cost**: 6 HP, twice a battle.
- A foe whose accessory makes it immune to statuses is burned and not held. A warded Voice is
  neither. Bosses take it as anyone; the Entity never walks, so only the burn matters there.

## 2. Why -50

Over 60 simulated runs Sera lands about 98-100% with Threadlight on a typical foe (attacks roll
twice and average, so a high Hit reads higher still). Taken off that: -20 lands about 90%, -30
80%, -40 65%, -50 42-49%. Anything under -40 would not have been felt.

The two burns together are about 27-39% of a foe's HP, by act.

## 3. Getting it

`lords.json` `promotionGift: "Threadlight"`: Sera's promotion hands her the tome if the army has
none (her bag, else the convoy), and a Sera who joins already promoted carries it. The rule is
`SignatureWeapons.promotionGiftFor`; the validator holds the gift to a lord's own signature weapon.
The art is bound by weapon name (`legendaryWeaponIds`), so a Threadlight from an older save has it.
A Sera promoted before this shipped gets no tome.

## 4. The engine

- `weaponArts.json` `area` gains three keys, all for a `chosen_center` art: `damage.kind:
"stat_share"` (`stat`, `divisor`), `hitRoll: { besidePenalty }` and `binds: { phases }` (needs
  `nonLethal`). Normalized in `WeaponArtSystem.getWeaponArtArea`, checked by the schema and
  `tools/validateCrossReferences.js`.
- `AreaDamage.planAreaBlows` gives each victim its `hit`; `PostCombatEffects.areaDamage` takes
  every roll before the first blow, in area order.
- `engine/ThreadBind.js` holds and burns. The burn rides the root condition
  (`burn: { amount, turns }`), so it is saved, rewound and cured with it. The scene and the
  harness burn at the same place in a phase start: after recovery and acid.

## 5. What is seen

`ui/ThreadbindController.js` (shapes in `ui/threadbindModel.js`), attached with the board's
dressing.

- **Aiming**: each foe's chance at the foot of its tile, its burn at the top.
- **The cast**: strands run from her hand to every seen foe in the area. The caught are pulled
  taut and lifted, the missed strand falls, then her hand lets go.
- **The hold**: two loops of gold and two tethers to the ground. The foe hangs 5 px up until the
  hold ends. Each frame asks `threadsOn(unit)`, so resume, rewind, cure and death need no hook.
  The lift is applied only between the scene's `prerender` and `render`.
- **The burn**: the loops flare with the number, every held foe at once, one short wait.
- Reduce motion: the same shapes, still. Never `Math.random`; nothing is drawn of a foe the fog
  hides.
