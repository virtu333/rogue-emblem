// Heroes and bosses talk during a battle (dialogue.json lordBanter, bossBarks) and lords have a
// biography (lords.json). Ways this breaks:
//   - a pair or a boss named wrongly, so its lines can never play
//   - two exchanges sharing an opener: the pick is by opener, so one answer would never be heard
//   - a line too long for its bubble on a phone
//   - a line shown for a boss the fog hides, or by the Entity, which never speaks
//   - lines that repeat every combat, pile on each other, or talk over the half-health beat
//   - an exchange carried on by a lord that has fallen, or after the battle ended
//   - a biography page naming a lord this save has not met
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  BANTER_RADIUS,
  banterPairKey,
  isBadlyHurt,
  lineHoldMs,
  planLordBanter,
} from '../src/engine/BattleBanter.js';
import { BattleBeatsController } from '../src/ui/BattleBeatsController.js';
import RevivalStoneController from '../src/ui/RevivalStoneController.js';
import { lordRemarkText } from '../src/ui/lordBio.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const { lordBanter, bossBarks, bossEncounters } = JSON.parse(
  readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf-8'),
);
const LORDS = data.lords.map((l) => l.name);
const BOSSES = Object.values(data.enemies.bosses)
  .flat()
  .map((b) => b.name);

function strings(node, out = []) {
  if (typeof node === 'string') out.push(node);
  else if (node && typeof node === 'object') for (const v of Object.values(node)) strings(v, out);
  return out;
}

describe('the written lines', () => {
  it('every pair of lords has something to say, whichever of the two did the deed', () => {
    const pairs = LORDS.flatMap((a, i) => LORDS.slice(i + 1).map((b) => banterPairKey(a, b)));
    expect(Object.keys(lordBanter).sort()).toEqual(pairs.sort());
    for (const [key, pair] of Object.entries(lordBanter)) {
      const names = key.split('+').sort();
      expect(Object.keys(pair).sort(), key).toEqual(['hurt', 'kill']);
      for (const kind of ['kill', 'hurt'])
        expect(Object.keys(pair[kind]).sort(), `${key} ${kind}`).toEqual(names);
      for (const name of names) expect(pair.kill[name].length, `${key} ${name}`).toBeGreaterThan(1);
    }
  });

  it('every exchange is an opener and an answer, and no pool repeats an opener', () => {
    for (const [key, pair] of Object.entries(lordBanter))
      for (const kind of ['kill', 'hurt'])
        for (const [name, list] of Object.entries(pair[kind])) {
          for (const lines of list) expect(lines, `${key} ${kind} ${name}`).toHaveLength(2);
          expect(new Set(list.map(([opener]) => opener)).size).toBe(list.length);
        }
  });

  it('every boss of the four acts and the Lieutenant has barks; the Entity never speaks', () => {
    const speaking = Object.keys(bossBarks);
    expect(speaking.sort()).toEqual(
      [...new Set(BOSSES)].filter((n) => bossEncounters[n] && n !== 'The Entity').sort(),
    );
    for (const [name, barks] of Object.entries(bossBarks)) {
      expect(Object.keys(barks).sort(), name).toEqual(
        // His double turn (LieutenantSight.js) is his alone.
        [...(name === 'The Lieutenant' ? ['again'] : []), 'clash', 'enrage', 'fells', 'stone'],
      );
      expect(barks.clash.Edric || barks.clash.Sera, name).toHaveLength(2);
      for (const [lord, lines] of Object.entries(barks.clash)) {
        expect(LORDS, name).toContain(lord);
        expect(lines, name).toHaveLength(2);
      }
    }
  });

  it('lines fit a bubble: short, one line, no straight double quotes or dashes', () => {
    for (const line of [...strings(lordBanter), ...strings(bossBarks)]) {
      expect(line.length, line).toBeLessThanOrEqual(64);
      expect(line, line).not.toMatch(/["\n\u2013\u2014{}]/);
      expect(line.trim(), line).toBe(line);
    }
    const all = [...strings(lordBanter), ...strings(bossBarks)];
    expect(all.filter((line, i) => all.indexOf(line) !== i)).toEqual([]);
  });

  it('every lord has a biography and a remark by somebody the player can know', () => {
    const speakers = [...LORDS, ...data.specialChars.map((c) => c.name)];
    for (const lord of data.lords) {
      expect(lord.bio.length, lord.name).toBeGreaterThan(100);
      expect(speakers, lord.name).toContain(lord.remark.by);
      expect(lord.remark.by).not.toBe(lord.name);
    }
  });
});

describe('a remark never names a lord the save has not met', () => {
  const by = (speaker) => ({ remark: { by: speaker, line: 'Hm.' } });
  it('hides an unmet speaker; the default pair and Gaspar always speak', () => {
    expect(lordRemarkText(by('Rowan'), data.lords)).toBe('');
    expect(lordRemarkText(by('Rowan'), data.lords, (n) => n === 'Rowan')).toBe('Rowan: “Hm.”');
    expect(lordRemarkText(by('Sera'), data.lords)).toBe('Sera: “Hm.”');
    expect(lordRemarkText(by('Gaspar'), data.lords)).toBe('Gaspar: “Hm.”');
    expect(lordRemarkText({}, data.lords)).toBe('');
  });
});

const lord = (name, col, extra = {}) => ({
  name,
  faction: 'player',
  isLord: true,
  currentHP: 20,
  stats: { HP: 20 },
  col,
  row: 5,
  ...extra,
});

describe('planLordBanter', () => {
  const pool = {
    'Edric+Sera': { kill: { Edric: [['S?', 'E.']] } },
    'Edric+Voss': { kill: { Edric: [['V?', 'E.']] } },
  };
  it('the nearest standing lord speaks; a pair speaks once', () => {
    const edric = lord('Edric', 0);
    const units = [edric, lord('Sera', 2), lord('Voss', 1)];
    expect(planLordBanter('kill', edric, units, pool).opener.name).toBe('Voss');
    expect(planLordBanter('kill', edric, units, pool, new Set(['Edric+Voss'])).pair).toBe(
      'Edric+Sera',
    );
    units[2].currentHP = 0;
    expect(planLordBanter('kill', edric, units, pool).opener.name).toBe('Sera');
  });
  it('nobody out of earshot, and no recruit, speaks', () => {
    const edric = lord('Edric', 0);
    const far = lord('Sera', BANTER_RADIUS + 1);
    const recruit = { ...lord('Voss', 1), isLord: false };
    expect(planLordBanter('kill', edric, [edric, far, recruit], pool)).toBe(null);
  });
  it('badly hurt is a third of max HP or less, and standing', () => {
    expect(isBadlyHurt(lord('Edric', 0, { stats: { HP: 21 }, currentHP: 7 }))).toBe(true);
    expect(isBadlyHurt(lord('Edric', 0, { stats: { HP: 21 }, currentHP: 8 }))).toBe(false);
    expect(isBadlyHurt(lord('Edric', 0, { currentHP: 0 }))).toBe(false);
  });
});

/** A scene with a clock: delayed calls run when `advance` passes their time. */
function stage({ playerUnits, boss = null, roll = 0, shown = [], seen = {}, scripted } = {}) {
  const timers = [];
  const keys = new Set(shown);
  const scene = {
    _battleSession: 1,
    isBoss: Boolean(boss),
    _bossName: boss?.name,
    _resolveBossDialogueName: (name) => name,
    playerUnits,
    enemyUnits: boss ? [boss] : [],
    battleParams: scripted ? { prologueChapter: 'p1_banner_at_dawn' } : {},
    gameData: { dialogue: { lordBanter, bossBarks, bossEncounters: {}, lordQuips: {} } },
    grid: null,
    dialogueOverlay: { show: vi.fn(async () => {}) },
    time: {
      now: 60_000,
      delayedCall(ms, fn) {
        const timer = { at: scene.time.now + ms, fn, remove: () => (timer.fn = null) };
        timers.push(timer);
        return timer;
      },
    },
    runManager: {
      narrativeSeen: seen,
      pickNarrativeLine: (pool) => pool[0],
      hasShownDialogue: (k) => keys.has(k),
      markDialogueShown: (k) => keys.add(k),
    },
  };
  const said = [];
  const beats = new BattleBeatsController(scene, () => roll);
  scene._battleBeats = beats;
  beats.speakOver = (unit, line) => {
    said.push([unit.name, line]);
    return null;
  };
  beats._showQuipText = (unit, line) => said.push([unit.name, line]);
  const advance = (ms) => {
    scene.time.now += ms;
    for (const timer of timers.splice(0))
      if (timer.at <= scene.time.now) timer.fn?.();
      else timers.push(timer);
  };
  return { scene, beats, said, advance };
}
const bossOf = (name, extra = {}) => ({
  name,
  isBoss: true,
  faction: 'enemy',
  currentHP: 30,
  stats: { HP: 30 },
  col: 1,
  row: 4,
  ...extra,
});

describe('lord banter in a battle', () => {
  const foe = { name: 'Soldier', currentHP: 0 };

  it('a kill beside a friend: the friend speaks, then the killer, once a battle', () => {
    const edric = lord('Edric', 0);
    const { beats, said, advance } = stage({ playerUnits: [edric, lord('Sera', 1)] });
    beats.onKill(foe, edric);
    const [opener, answer] = lordBanter['Edric+Sera'].kill.Edric[0];
    expect(said).toEqual([['Sera', opener]]);
    advance(lineHoldMs(opener) - 1);
    expect(said).toHaveLength(1); // never two bubbles over neighbours at once
    advance(1000);
    expect(said[1]).toEqual(['Edric', answer]);
    advance(60_000);
    beats.onKill(foe, edric);
    expect(said).toHaveLength(2);
  });

  it('at most three exchanges a battle, and none while the last quip is fresh', () => {
    const edric = lord('Edric', 0);
    const friends = ['Sera', 'Voss', 'Kira', 'Rowan'].map((n) => lord(n, 1));
    const { beats, said, advance } = stage({ playerUnits: [edric, ...friends] });
    beats.onKill(foe, edric);
    advance(5000);
    beats.onKill(foe, edric);
    expect(said).toHaveLength(2);
    for (let i = 0; i < 5; i++) {
      advance(60_000);
      beats.onKill(foe, edric);
      advance(5000);
    }
    expect(said).toHaveLength(6);
  });

  it('the answer is dropped when its speaker has fallen or the battle is over', () => {
    for (const spoil of [(s, e) => (e.currentHP = 0), (s) => (s.battleState = 'BATTLE_END')]) {
      const edric = lord('Edric', 0);
      const { scene, beats, said, advance } = stage({ playerUnits: [edric, lord('Sera', 1)] });
      beats.onKill(foe, edric);
      spoil(scene, edric);
      advance(5000);
      expect(said).toHaveLength(1);
    }
  });

  it('a lord left badly hurt hears it from the lord beside it', async () => {
    const voss = lord('Voss', 0, { currentHP: 5 });
    const { beats, said, advance } = stage({ playerUnits: [voss, lord('Rowan', 1)] });
    await beats.onCombatSettled({ name: 'Soldier', faction: 'enemy', currentHP: 5 }, voss);
    advance(5000);
    const [opener, answer] = lordBanter['Rowan+Voss'].hurt.Voss[0];
    expect(said).toEqual([
      ['Rowan', opener],
      ['Voss', answer],
    ]);
  });

  it('the prologue chapters stay silent', async () => {
    const edric = lord('Edric', 0, { currentHP: 2 });
    const boss = bossOf('Iron Captain');
    const { beats, said } = stage({ playerUnits: [edric, lord('Sera', 1)], boss, scripted: true });
    beats.onKill(foe, edric);
    await beats.onCombatSettled(edric, boss);
    beats.onBossEnrage(boss);
    expect(said).toEqual([]);
  });
});

describe('boss barks', () => {
  it('a boss and a lord it knows trade words after their first blows, once a run', async () => {
    const edric = lord('Edric', 0);
    const boss = bossOf('Warchief');
    const { beats, said, advance } = stage({ playerUnits: [edric], boss });
    await beats.onCombatSettled(edric, boss);
    advance(5000);
    const [line, answer] = bossBarks.Warchief.clash.Edric;
    expect(said).toEqual([
      ['Warchief', line],
      ['Edric', answer],
    ]);
    advance(60_000);
    await beats.onCombatSettled(boss, edric);
    expect(said).toHaveLength(2);
  });

  it('waits for a quip already up instead of talking over it', async () => {
    const edric = lord('Edric', 0);
    const boss = bossOf('Warchief');
    const { scene, beats, said, advance } = stage({ playerUnits: [edric], boss });
    scene.gameData.dialogue.lordQuips = { onCrit: { Edric: ['Stay down!'] } };
    delete beats._showQuipText; // the real one: it notes when the quip is done
    beats.onCritStrike(edric);
    await beats.onCombatSettled(edric, boss);
    expect(said).toEqual([]);
    advance(3000);
    expect(said).toEqual([['Warchief', bossBarks.Warchief.clash.Edric[0]]]);
  });

  it('a clash this save has heard comes back only half the time', async () => {
    const seen = { boss_clash_Warchief_Edric: 'x' };
    for (const [roll, count] of [
      [0.4, 1],
      [0.6, 0],
    ]) {
      const edric = lord('Edric', 0);
      const boss = bossOf('Warchief');
      const { beats, said } = stage({ playerUnits: [edric], boss, seen, roll });
      await beats.onCombatSettled(edric, boss);
      expect(said).toHaveLength(count);
    }
  });

  it('a boss that fells an ally speaks over it, then a lord mourns', () => {
    const boss = bossOf('Iron Wall');
    const { scene, beats, said, advance } = stage({ playerUnits: [lord('Edric', 0)], boss });
    scene.gameData.dialogue.lordQuips = { onAllyFall: { Edric: ['Not {fallen}.'] } };
    const fallen = { name: 'Galvin', faction: 'player', currentHP: 0, col: 1, row: 5 };
    beats.onAllyFall(fallen, boss);
    advance(5000);
    expect(said).toEqual([
      ['Iron Wall', bossBarks['Iron Wall'].fells[0]],
      ['Edric', 'Not Galvin.'],
    ]);
  });

  it('a broken bar and an enrage each have a line', async () => {
    const boss = bossOf('The Emperor');
    const { scene, beats, said, advance } = stage({ playerUnits: [lord('Edric', 9)], boss });
    new RevivalStoneController(scene).playBreak(boss);
    expect(said).toEqual([]); // the strikes are still being drawn
    await beats.onCombatSettled(null, boss);
    expect(said).toEqual([['The Emperor', bossBarks['The Emperor'].stone[0]]]);
    advance(60_000);
    beats.onBossEnrage(boss);
    expect(said[1]).toEqual(['The Emperor', bossBarks['The Emperor'].enrage[0]]);
  });

  it('the half-health dialogue is the only thing said when it is due', async () => {
    const edric = lord('Edric', 0);
    const boss = bossOf('Warchief', { currentHP: 10 });
    const { scene, beats, said } = stage({ playerUnits: [edric], boss });
    scene.gameData.dialogue.bossEncounters = {
      Warchief: { halfHealth: { base: [{ speaker: 'Warchief', portrait: 'p', line: 'Half.' }] } },
    };
    await beats.onCombatSettled(edric, boss);
    expect(scene.dialogueOverlay.show).toHaveBeenCalledOnce();
    expect(said).toEqual([]);
    await beats.onCombatSettled(edric, boss);
    expect(said).toHaveLength(1); // the clash was not spent
  });

  it('a boss in the fog, a fallen boss and the Entity say nothing', async () => {
    const hidden = { fogEnabled: true, isVisible: () => false };
    const cases = [
      [bossOf('Warchief'), hidden],
      [bossOf('Warchief', { currentHP: 0 }), null],
      [bossOf('The Entity', { isEntity: true }), null],
    ];
    for (const [boss, grid] of cases) {
      const edric = lord('Edric', 0);
      const { scene, beats, said } = stage({ playerUnits: [edric], boss });
      scene.grid = grid;
      beats.onStoneBreak(boss);
      await beats.onCombatSettled(edric, boss);
      beats.onBossEnrage(boss);
      expect(said, boss.name).toEqual([]);
    }
  });
});
