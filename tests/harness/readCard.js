// What a player reads off an item card, turned into the fight it promises.
//
// `readWeaponCard` splits the words on a card into the weapon's own and each art's, and turns
// each into a claim ("+8 Attack", "x3 vs Armored"). `promise` works out one fight from the claims
// and the formulas in CLAUDE.md, and `aftermath` what the fight leaves behind, the way a player
// with a pencil would: neither asks the engine. Words no claim explains come back as `unread`,
// so a new rule has to be read here before its card counts as checked.

const floor = Math.floor;
const num = (s) => Number(String(s).replace(/[−–]/g, '-').replace('+', ''));
const clamp = (n) => Math.min(100, Math.max(0, n));
const STATS = 'Attack|Hit|Crit|Avoid|Defense|Resistance|Speed|range';
const list = (s) => s.split(/, | and |\/| or /).map((w) => w.trim().toLowerCase());

/** Every text on the element, in reading order. */
export function textsOf(node, out = []) {
  if (node.children?.length) for (const child of node.children) textsOf(child, out);
  else if (node.textContent?.trim()) out.push(node.textContent.trim());
  return out;
}

// "+15 Hit and +5 Atk", "+4 DEF, +4 RES", "+2 Atk, DEF, RES and Attack Speed": bonuses by stat.
const STAT_WORDS = {
  atk: 'Attack',
  str: 'Attack',
  hit: 'Hit',
  crit: 'Crit',
  avoid: 'Avoid',
  def: 'Defense',
  res: 'Resistance',
  spd: 'Speed',
  'attack speed': 'Speed',
};
function bonuses(words) {
  const found = {};
  let value = null;
  for (const part of words.split(/, | and |\/(?=[A-Z])/)) {
    const m = /^([+−-]\d+)? ?(Attack Speed|Atk|STR|Hit|Crit|Avoid|DEF|RES|SPD)$/i.exec(part.trim());
    if (!m) return null;
    value = m[1] ? num(m[1]) : value;
    found[STAT_WORDS[m[2].toLowerCase()]] = value;
  }
  return found;
}
const BONUS =
  '((?:[+−-]\\d+ [A-Za-z]+(?:, | and |\\/|$)?|(?:DEF|RES|Attack Speed|Avoid)(?:, | and |$)?)+)';
const half = (f) => f.user.now * 2 <= f.user.HP;
const still = (f) => !f.moved;

// [words, claims]: a claim holds in every fight, or in those its `when` names. `per` scales it.
// Tags on a card are short for the sentence below them, so what a tag says twice counts once.
const WEAPON_CLAIMS = [
  [/^x(\d) vs (.+)$/, (m) => ({ effective: num(m[1]), against: list(m[2]) })],
  [
    /^x3 against dragons and the undead \(.+\); x2 against the Entity$/,
    () => [
      { effective: 3, against: ['dragons', 'undead'] },
      { effective: 2, against: ['the entity'] },
    ],
  ],
  [/^Strikes twice$|^Each of its attacks strikes twice in a row/, () => ({ twice: true })],
  [/^Uses MAG$|^Strikes with MAG against RES/, () => ({ magic: true })],
  [/^Halves DEF$/, () => ({ halvesDefense: true })],
  [/^Drains HP$|^Heals the wielder for damage dealt\.$/, () => ({ drain: 1 })],
  [/^Beats \w+$|^Reverses the weapon triangle/, () => ({ reversesTriangle: true })],
  [/^No triangle penalty$/, () => ({ noTrianglePenalty: true })],
  [/^\+(\d+) STR on counter$/, (m) => ({ Attack: num(m[1]), when: (f) => f.defending })],
  [
    /^\+15 Avoid against a foe wielding a (.+)$/,
    (m) => ({
      Avoid: 15,
      when: (f) => list(m[1]).includes(f.foe.weapon.type.toLowerCase()),
    }),
  ],
  [
    new RegExp(`^${BONUS} while the wielder hasn't moved this turn$`),
    (m) => ({ ...bonuses(m[1]), when: still }),
  ],
  [
    new RegExp(`^From a forest tile: ${BONUS}$`),
    (m) => ({ ...bonuses(m[1]), when: (f) => f.forest }),
  ],
  [
    /^(.+) for each adjacent ally \(up to (\d)\)$/,
    (m) => ({ ...bonuses(m[1]), per: (f) => Math.min(f.beside, num(m[2])) }),
  ],
  [
    new RegExp(`^${BONUS} if no adjacent allies$`),
    (m) => ({ ...bonuses(m[1]), when: (f) => !f.beside }),
  ],
  [/^Alone: (.+)$/, (m) => ({ ...bonuses(m[1]), when: (f) => !f.beside })],
  [
    /^Its Might is the foe's weapon Might \(at least (\d)\)$/,
    (m) => ({
      might: (f) => Math.max(num(m[1]), f.foe.weapon.might),
    }),
  ],
  [
    /^(.+) while the wielder is at half HP or below; (.+)$/,
    (m) => [{ ...bonuses(m[1]), when: half }, bonuses(m[2])],
  ],
  [
    /^(.+) against a foe at full HP; (.+) when it is attacked$/,
    (m) => [
      { ...bonuses(m[1]), when: (f) => f.foe.now === f.foe.HP },
      { ...bonuses(m[2]), when: (f) => f.defending },
    ],
  ],
  [
    /^Attacked without having moved this turn: (.+)\. After moving: (.+)$/,
    (m) => [
      { ...bonuses(m[1]), when: (f) => f.defending && still(f) },
      { ...bonuses(m[2]), when: (f) => f.moved },
    ],
  ],
  [
    /^(\+\d+ Atk) for each kill this battle \(up to \+9\)/,
    (m) => ({
      ...bonuses(m[1]),
      per: (f) => Math.min(3, f.kills),
    }),
  ],
  [/^(.+); costs 200 gold each victory/, (m) => bonuses(m[1])],
  [
    /^At full HP, strikes first when attacked/,
    () => ({
      first: true,
      when: (f) => f.defending && f.user.now === f.user.HP,
    }),
  ],
  [
    /^Poison (\d+)$|^After combat, if it landed a hit, the target loses (\d+) HP\.$/,
    (m) => ({
      foeLoses: num(m[1] || m[2]),
    }),
  ],
  [
    /^After a hit in a combat it starts, pushes the foe (\d) tile away$/,
    (m) => ({
      push: num(m[1]),
      ifHit: true,
    }),
  ],
  [
    /^After a hit in a combat it starts from range, pulls the foe (\d) tile closer$/,
    (m) => ({
      pull: num(m[1]),
      ifHit: true,
    }),
  ],
  [
    /^After a combat in which it hit, the wielder recovers (\d+) HP$/,
    (m) => ({
      userHeals: num(m[1]),
    }),
  ],
  [
    /^A hit Silences the foe for a phase; the wielder loses (\d+) HP after each combat it starts$/,
    (m) => [{ status: 'silence', phases: 1 }, { userLoses: num(m[1]) }],
  ],
  [
    /^If it hits, the foe has (\d) less Move on its next turn$/,
    (m) => ({
      foeStat: ['MOV', -num(m[1])],
    }),
  ],
];
// The same thing in fewer words, said again in full or in a number further down the card.
const SHORT_FOR_MORE =
  /^(Crit \d+|Range [\d–-]+|Unmoved: .+|Forest: .+|Parries blades|Per ally: .+|Foe's Might|Low HP: .+|Fresh foe: .+|Attacked: .+|Held: .+|Moved: .+|Per kill: .+|Sold future|Full HP: Forestall|Pushes|Pulls|Heals 3 on hit|Silences|-3 HP a combat|−1 Move on hit)$/;
// Rules a single fight cannot show; tests/EpicWeapons*.test.js play the battle or the run.
const OUTSIDE_A_FIGHT =
  /^(\+150 gold a kill|Each kill with it pays|6 a battle|Siege magic: strikes from range|Canto 2|After a fight, may move|Foes beside|Locked in hand|−200 G a win|Tally \d+ kills|Every 4 kills|Hungers|Each turn the wielder did not kill|\+1 shadow|Each battle it is used in|\+2 vision|Marks its foe|\+2 fog vision)/;
// Names, places and buttons.
const NO_RULE =
  /^(i|E|Equipped|One per run|Weapon arts|Thrown|Wind gust|Close range|Lightest magic|Swings loose a gust of wind that strikes at range 1-2\.|(Iron|Steel|Silver|Legend|Epic|Rare)( .+)?|Sword|Lance|Axe|Bow|Tome|Light Tome|.* \(\d+\))$/;

const ART_CLAIMS = [
  [
    new RegExp(`^([+−-]\\d+) (${STATS})$`),
    (m) => ({ [m[2] === 'range' ? 'reach' : m[2]]: num(m[1]) }),
  ],
  [/^×(\d+) damage$/, (m) => ({ times: num(m[1]) })],
  [/^(\d+) strikes at (\d+)%$/, (m) => ({ strikes: num(m[1]), share: num(m[2]) / 100 })],
  [
    /^×(\d) weapon might against (.+?)( \(with the weapon's own\))?$/,
    (m) => ({ effective: num(m[1]), against: list(m[2]), whole: true }),
  ],
  [/^Range (\d+)[–-](\d+)$/, (m) => ({ range: [num(m[1]), num(m[2])] })],
  [/^Adds (\w+) ÷ (\d+) to Attack$/, (m) => ({ adds: (f) => floor(f.user[m[1]] / m[2]) })],
  [
    /^Adds (\d+)% of the foe's Defense to damage$/,
    (m) => ({ damage: (f, defense) => floor((defense * m[1]) / 100) }),
  ],
  [
    /^Adds (\d+)% of the foe's max HP to damage$/,
    (m) => ({ damage: (f) => floor((f.foe.HP * m[1]) / 100) }),
  ],
  [/^Adds your missing HP to damage$/, () => ({ adds: (f) => f.user.HP - f.user.now })],
  [/^Heals (\d+)% of damage dealt$/, (m) => ({ drain: m[1] / 100 })],
  [/^No counterattack$/, () => ({ noCounter: true })],
  [/^Ignores Resistance$/, () => ({ ignoresResistance: true })],
  [/^Targets Resistance$/, () => ({ targetsResistance: true })],
  [/^Ignores terrain Avoid$/, () => ({ ignoresTerrain: true })],
  [/^Ignores weapon triangle$/, () => ({ noTriangle: true })],
  [/^Halves physical damage taken$/, () => ({ halvesTaken: true })],
  [/^being faster adds no extra strike$/, () => ({ noFollowUp: true })],
  [/^(?:Costs |−)?(\d+) HP$/, (m) => ({ cost: num(m[1]) })],
  [/^(\d+) per battle$/, (m) => ({ perBattle: num(m[1]) })],
  [/^(\d+) per turn$/, (m) => ({ perTurn: num(m[1]) })],

  [/^step back (\d) tile$/, (m) => ({ user: -num(m[1]), nextTo: true })],
  [
    /^step (\d) tile toward the target \(into its place only if it fell\)$/,
    (m) => ({
      user: num(m[1]),
      ifFalls: true,
    }),
  ],
  [/^swap places with the target$/, () => ({ swap: true, nextTo: true })],
  [
    /^pass (\d) tile through the target$/,
    (m) => ({
      user: 1 + num(m[1]),
      nextTo: true,
      ifStands: true,
    }),
  ],
  [
    /^dash on through the target, landing on the tile behind it \(only when next to it\)$/,
    () => ({
      user: 2,
      nextTo: true,
    }),
  ],
  [
    /^dash on through .+, landing as far as (\d) tiles past it \(only when next to it\)$/,
    (m) => ({
      user: 1 + num(m[1]),
      nextTo: true,
    }),
  ],
  [
    /^ram the target back up to (\d) tiles \(only when next to it\); if blocked, it and any foe it hits take (\d)$/,
    (m) => ({
      push: num(m[1]),
      crash: num(m[2]),
      nextTo: true,
    }),
  ],
  [
    /^push the target and each foe the line hit back (\d) tile \(only when next to the target\)$/,
    (m) => ({
      push: num(m[1]),
      pushLine: num(m[1]),
      nextTo: true,
    }),
  ],
  [
    /^the target takes (\d+) more damage after combat \(cannot kill\)$/,
    (m) => ({
      foeLoses: num(m[1]),
    }),
  ],
  [/^target (\w+) (-\d+) for the battle$/, (m) => ({ foeStat: [m[1], num(m[2])] })],
  [
    /^(root|silence) the target for (\d) phases? \(.+\)$/,
    (m) => ({
      status: m[1],
      phases: num(m[2]),
    }),
  ],
  [
    /^allies within (\d) tiles? get (.+) for 1 phase$/,
    (m) => ({
      allies: num(m[1]),
      gain: gains(m[2]),
    }),
  ],
  [/^you get (.+) until the end of your next turn$/, (m) => ({ userGain: gains(m[1]) })],
  [
    /^allies within (\d) tiles? of you heal (\d+)% of the damage you dealt$/,
    (m) => ({
      healAllies: num(m[1]),
      healShare: num(m[2]) / 100,
    }),
  ],
  [/^your HP becomes (\d+), hit or miss$/, (m) => ({ userHpBecomes: num(m[1]) })],
  [/^you lose (\d+) HP per missed strike \(cannot kill\)$/, (m) => ({ perMiss: num(m[1]) })],
  [/^you can move and act again$/, () => ({ actsAgainOnKill: true })],

  // Area rows. `tiles(col, row)` is from the target, with the user `away` tiles to its left.
  [
    /^an? (\d+)% blow to each enemy up to (\d) tiles? behind the target(, per hit)?$/,
    (m) => ({
      share2: num(m[1]) / 100,
      area: (c, r) => r === 0 && c > 0 && c <= m[2],
      perHit: Boolean(m[3]),
      line: num(m[2]),
      lineOnly: true,
    }),
  ],
  [
    /^(?:an? (\d+)% blow|(\d+) damage) to each other enemy within (\d) tiles? of the target(?:; heals you (\d+)% of the area damage)?$/,
    (m) => ({
      share2: num(m[1] || 0) / 100,
      fixed: num(m[2] || 0),
      area: (c, r) => Math.abs(c) + Math.abs(r) <= m[3],
      areaDrain: num(m[4] || 0) / 100,
    }),
  ],
  [
    /^an? (\d+)% blow to the most wounded other enemy within (\d) tile of the target$/,
    (m) => ({
      share2: num(m[1]) / 100,
      area: (c, r) => Math.abs(c) + Math.abs(r) <= m[2],
      onlyWeakest: true,
    }),
  ],
  [
    /^an? (\d+)% blow to each other enemy within (\d) tiles? of you$/,
    (m) => ({
      share2: num(m[1]) / 100,
      area: (c, r, away) => Math.abs(c + away) + Math.abs(r) <= m[2],
    }),
  ],
  [
    /^an? (\d+)% blow to each enemy up to (\d) tile either side of the target, as far from you as it is$/,
    (m) => ({
      share2: num(m[1]) / 100,
      area: (c, r, away) =>
        Math.abs(c + away) + Math.abs(r) === away && Math.max(Math.abs(c), Math.abs(r)) <= m[2],
    }),
  ],
  [
    /^the blow spreads behind the target: (\d) tiles behind it take (\d+)%, (\d) tiles past those take (\d+)%$/,
    (m) => ({
      area: (c, r) =>
        (c === 1 && Math.abs(r) * 2 < m[1] && num(m[2]) / 100) ||
        (c === 2 && Math.abs(r) * 2 < m[3] && num(m[4]) / 100),
      lineOnly: true,
    }),
  ],
  [
    /^pick any tile (?:(\d)-(\d) tiles away|within your weapon range): an? (\d+)% blow to each enemy within (\d) tile of it; no counter$/,
    (m) => ({
      aim: m[1] ? [num(m[1]), num(m[2])] : 'weapon',
      share2: num(m[3]) / 100,
      area: (c, r) => Math.abs(c) + Math.abs(r) <= m[4],
      noCounter: true,
    }),
  ],
  [
    /^jump to a free tile (\d)-(\d) away, over units: an? (\d+)% blow to each enemy next to where you land; no counter$/,
    (m) => ({
      aim: [num(m[1]), num(m[2])],
      leap: true,
      share2: num(m[3]) / 100,
      area: (c, r) => Math.abs(c) + Math.abs(r) === 1,
      noCounter: true,
    }),
  ],
  [
    /^pick any tile within your weapon range: rolls to hit the foe on it, and each foe beside it at −50 Hit; no counter$/,
    () => ({
      aim: 'weapon',
      area: (c, r) => Math.abs(c) + Math.abs(r) <= 1,
      noCounter: true,
    }),
  ],
  [
    /^MAG ÷ (\d) damage no defense lowers, now and as each held phase begins \(cannot kill\)$/,
    (m) => ({
      burn: num(m[1]),
    }),
  ],
  [/^root for (\d) phase \(it cannot move\)$/, (m) => ({ areaStatus: 'root', phases: num(m[1]) })],
];
const gains = (s) =>
  Object.fromEntries(
    s
      .split(', ')
      .map((w) => /^\+(\d+) (\w+)$/.exec(w))
      .map((m) => [m[2], num(m[1])]),
  );
const ART_NO_RULE =
  /^(Cost|Effect|Strike|On hit|Area|Speed|Needs|Aim|Leap|After combat|On miss|On kill|Master rank|Proficient|How weapon arts work|[A-Z]\w+( \/ [A-Z]\w+)*)$/;

function readWords(words, table, ignored) {
  const read = { claims: [], unread: [] };
  const told = new Set();
  for (const said of words) {
    if (!said || ignored.some((pattern) => pattern.test(said))) continue;
    const match = table.map(([pattern, make]) => [pattern.exec(said), make]).find(([m]) => m);
    // A bare bonus ("+5 DEF", "-10 Avoid") is a rule of its own; "+3 on hit" is not.
    const claims = match ? [match[1](match[0])].flat() : [bonuses(said)].filter(Boolean);
    if (!claims.length) read.unread.push(said);
    for (const claim of claims) {
      const same = JSON.stringify(Object.entries(claim).filter(([, v]) => typeof v !== 'function'));
      if (!told.has(same)) read.claims.push(claim);
      told.add(same);
    }
  }
  return read;
}

/** `{ numbers, claims, unread, arts: [{ name, claims, unread }] }` for an item card. */
export function readWeaponCard(card, { lore = [] } = {}) {
  const text = textsOf(card)
    .filter((said) => !lore.includes(said))
    .join(' | ')
    .replace(/\b(Might|Hit|Crit|Weight|Range|Uses) \| (?=\d)/g, '$1 ')
    .replace(new RegExp(`([+−-]\\d+) \\| (${STATS})\\b`, 'g'), '$1 $2')
    .split(
      / \| (?:About this item|Compare with your roster|Trade…|Leaves .+ unarmed\.)(?: \||$)/,
    )[0];
  // An art opens with its name, then its price: on its folded line, and again inside.
  const [own, ...arts] = text
    .replace(/(?: \| )?([^|]+) \| ((?:−\d+ HP \| )?Costs \d)/g, '\n$1 | $2')
    .replaceAll('Weapon art: ', '')
    .split('\n');
  const parts = (s) => s.split(/ \| | · /).map((w) => w.trim());
  const numbers = {};
  const words = parts(own).filter((said) => {
    const stat = /^(Might|Hit|Crit|Weight|Range|Uses) (\d[\d/-]*)$/.exec(said);
    // "Crit 30" is a tag as well as a number: the last one said is the number.
    if (stat) numbers[stat[1]] = /^\d+$/.test(stat[2]) ? num(stat[2]) : stat[2];
    return !stat;
  });
  return {
    numbers,
    ...readWords(words, WEAPON_CLAIMS, [SHORT_FOR_MORE, OUTSIDE_A_FIGHT, NO_RULE]),
    arts: arts.map((section) => {
      const [name, ...rest] = parts(section);
      return { name, ...readWords(rest, ART_CLAIMS, [ART_NO_RULE]) };
    }),
  };
}

const BEATS = { Sword: 'Axe', Axe: 'Lance', Lance: 'Sword' };
const triangleOf = (mine, theirs) => (BEATS[mine] === theirs ? 1 : BEATS[theirs] === mine ? -1 : 0);

/** The claims that hold in `fight`, the weapon's and the art's. */
export const claimsIn = (card, art, fight) =>
  [...card.claims, ...(art?.claims || [])].filter((c) => !c.when || c.when(fight));

/** `[nearest, farthest]` a blow (or an art's) reaches, by the card. */
export function reachOf(card, art) {
  const [min, max = min] = String(card.numbers.Range).split('-').map(Number);
  const own = art?.claims.find((c) => c.range)?.range;
  const more = (art?.claims || []).reduce((total, c) => total + (c.reach || 0), 0);
  return own || [min, max + more];
}

/**
 * The fight the card promises. Damage is one landed strike, not a critical.
 *
 * `fight`: `{ user, foe, defending, beside, forest, moved, kills }`; a side is its stats by name,
 * `now` (its HP), `weapon` (type, might, hit, crit, weight, magic) and `kinds` (what an
 * effectiveness may name). The user is a master of its weapon, the foe is not.
 */
export function promise(card, art, fight) {
  const { user, foe } = fight;
  const { numbers, type } = card;
  const active = claimsIn(card, art, fight);
  const sum = (key) =>
    active.reduce((total, c) => total + (c[key] || 0) * (c.per ? c.per(fight) : 1), 0);
  const has = (key) => active.some((c) => c[key]);
  const isMagic = card.magic || has('magic');

  let edge = triangleOf(type, foe.weapon.type);
  if (has('reversesTriangle')) edge = -edge;
  const foeEdge = has('noTriangle') ? 0 : -edge * 10;
  const flat = has('noTriangle') || (edge < 0 && has('noTrianglePenalty'));
  const [edgeHit, edgeDamage] = flat ? [0, 0] : { 1: [15, 2], 0: [0, 0], '-1': [-5, -1] }[edge];

  // An art that names a multiplier for this foe gives the whole one, the weapon's own included.
  const names = (c) => c.effective && c.against.some((kind) => foe.kinds.includes(kind));
  // Rules of the weapon's kind, as the triangle is: Help tells them, no card does.
  const ofItsKind =
    (type === 'Bow' && foe.kinds.includes('flying')) ||
    (type === 'Light' && foe.kinds.includes('zombie'))
      ? 3
      : 1;
  const effective = Math.max(
    ofItsKind,
    (active.find((c) => c.whole && names(c)) || active.find(names))?.effective || 1,
  );

  const onResistance = has('targetsResistance') || isMagic;
  const cover = (side) => (fight.forest && !side.kinds.includes('flying') ? 1 : 0);
  let defense = onResistance ? foe.RES : foe.DEF;
  if (onResistance && has('ignoresResistance')) defense = 0;
  if (!onResistance && has('halvesDefense')) defense = floor(defense / 2);
  defense += cover(foe); // a forest's Defense stops a spell as it stops a blade
  const mirrored = active.find((c) => c.might);
  const attack =
    (isMagic ? user.MAG : user.STR) +
    numbers.Might * effective +
    (mirrored?.might(fight) || 0) +
    sum('Attack') +
    edgeDamage +
    active.reduce((total, c) => total + (c.adds?.(fight) || 0), 0);
  let damage = Math.max(0, attack - defense);
  damage += active.reduce((total, c) => total + (c.damage?.(fight, defense) || 0), 0);
  damage = floor(damage * (active.find((c) => c.times)?.times || 1));
  const several = active.find((c) => c.strikes);
  if (several) damage = Math.max(1, floor(damage * several.share));

  const hides = (side) => (cover(side) ? 20 : 0);
  const speedOf = (side, weight) => side.SPD - Math.max(0, weight - floor(side.STR / 5));
  const speed = speedOf(user, numbers.Weight) + sum('Speed');
  const foeSpeed = speedOf(foe, foe.weapon.weight);
  const once = has('twice') ? 2 : 1;
  const follows = art ? speed >= foeSpeed + 10 && !has('noFollowUp') : speed >= foeSpeed + 5;

  const taken =
    (foe.weapon.magic ? foe.MAG : foe.STR) +
    foe.weapon.might +
    Math.sign(foeEdge) -
    cover(user) -
    (foe.weapon.magic ? user.RES + sum('Resistance') : user.DEF + sum('Defense'));
  return {
    damage,
    // A rate is held to 0-100 before a card's bonus and again after: "−15 Hit" on a sure blow
    // leaves 85, however sure it was.
    hit: clamp(
      clamp(
        numbers.Hit +
          user.SKL * 2 +
          user.LCK -
          (foe.SPD * 2 + foe.LCK) -
          (has('ignoresTerrain') ? 0 : hides(foe)) +
          edgeHit,
      ) + sum('Hit'),
    ),
    crit: clamp(clamp(floor(user.SKL / 2) + numbers.Crit - foe.LCK) + sum('Crit')),
    strikes: (several ? several.strikes : once) + (follows ? once : 0),
    counters: !has('noCounter'),
    taken: Math.max(0, has('halvesTaken') && !foe.weapon.magic ? floor(taken / 2) : taken),
    foeHit: clamp(
      clamp(
        foe.weapon.hit + foe.SKL * 2 + foe.LCK - (user.SPD * 2 + user.LCK) - hides(user) + foeEdge,
      ) - sum('Avoid'),
    ),
    foeStrikes: foeSpeed >= speed + 5 ? 2 : 1,
    first: has('first'),
  };
}

/**
 * What the card says is left when that fight is over and every blow landed: each unit's HP, tile,
 * stat changes and conditions, by name. `before` is the same picture from before the fight; the
 * target stands `distance` tiles along the row, and `aim` is the tile an area art was cast on.
 */
export function aftermath(card, art, fight, { before, distance, aim }) {
  const after = Object.fromEntries(
    Object.entries(before).map(([name, was]) => [
      name,
      { hp: was.hp, at: [...was.at], stats: {}, held: [] },
    ]),
  );
  const { Reader: user, Foe: foe } = after;
  const active = claimsIn(card, art, fight);
  const all = (key) => active.filter((c) => c[key]);
  const first = (key) => all(key)[0]?.[key];
  // The art's HP is paid before the first blow.
  const paid = { ...fight, user: { ...fight.user, now: fight.user.now - (first('cost') || 0) } };
  const due = promise(card, art, paid);
  const lose = (side, amount, floorAt = 0) => {
    if (side.hp > floorAt) side.hp = Math.max(floorAt, side.hp - amount);
  };
  let dealt = 0;
  let landed = 0;
  const strike = (side, amount) => {
    const had = side.hp;
    lose(side, amount);
    dealt += had - side.hp;
    return had - side.hp;
  };
  const mend = (side, amount, most) =>
    (side.hp = Math.min(most, side.hp + Math.max(1, floor(amount))));

  lose(user, first('cost') || 0);
  const cast = first('aim');
  if (!cast) {
    // The user's blows, then the foe's answer, while both stand.
    for (let i = 0; i < due.strikes && foe.hp > 0; i++) {
      landed++;
      const hurt = strike(foe, due.damage);
      if (first('drain')) mend(user, hurt * first('drain'), fight.user.HP);
    }
    if (foe.hp > 0 && due.counters) lose(user, due.taken * due.foeStrikes);
  }

  // Blows beside the fight.
  const line = [];
  for (const claim of all('area')) {
    const [col, row] = [aim.col, aim.row];
    let struck = Object.values(after).filter((side) => {
      if (side === user || side === after.Ally || (side === foe && !cast)) return false;
      return claim.area(side.at[0] - col, side.at[1] - row, distance);
    });
    if (claim.onlyWeakest) struck = struck.sort((a, b) => a.hp - b.hp).slice(0, 1);
    if (claim.line) line.push(...struck);
    let won = 0;
    for (const side of struck) {
      const share = claim.area(side.at[0] - col, side.at[1] - row, distance);
      const portion = typeof share === 'number' ? share : claim.share2;
      const blow = claim.fixed || (portion ? floor(due.damage * portion) : 0);
      for (let i = 0; i < (claim.perHit ? landed : 1); i++) won += strike(side, blow);
      if (first('burn')) lose(side, floor(fight.user.MAG / first('burn')), 1);
      if (first('areaStatus') && side.hp > 0) side.held.push(first('areaStatus'));
    }
    if (claim.areaDrain) mend(user, won * claim.areaDrain, fight.user.HP);
    if (claim.leap) user.at = [col, row];
  }
  if (cast) return after;

  const stands = foe.hp > 0;
  for (const { foeLoses } of all('foeLoses')) lose(foe, foeLoses, 1);
  if (first('userHeals')) mend(user, first('userHeals'), fight.user.HP);
  if (first('userLoses')) lose(user, first('userLoses'), 1);
  if (first('userHpBecomes')) user.hp = first('userHpBecomes');
  for (const { allies, gain } of all('allies'))
    if (allies >= 1) Object.assign(after.Ally.stats, gain);
  for (const { healAllies, healShare } of all('healAllies'))
    if (healAllies >= 1)
      after.Ally.hp = Math.min(fight.user.HP, after.Ally.hp + floor(dealt * healShare));
  for (const { userGain } of all('userGain')) Object.assign(user.stats, userGain);
  if (stands) {
    for (const { foeStat } of all('foeStat')) foe.stats[foeStat[0]] = foeStat[1];
    for (const { status } of all('status')) foe.held.push(status);
  }

  for (const side of all('pushLine').length && distance === 1 ? line : [])
    side.at = [side.at[0] + first('pushLine'), side.at[1]];
  for (const claim of active) {
    if (claim.nextTo && distance > 1) continue;
    if (claim.swap && stands) [user.at, foe.at] = [foe.at, user.at];
    if (claim.push && stands) foe.at = [foe.at[0] + claim.push, foe.at[1]];
    if (claim.pull && stands && distance > 1) foe.at = [foe.at[0] - claim.pull, foe.at[1]];
    if (claim.user && !(claim.ifFalls && stands && distance === 1) && !(claim.ifStands && !stands))
      user.at = [user.at[0] + claim.user, user.at[1]];
  }
  return after;
}
