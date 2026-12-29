// Battle details: what the battle panel has no room for, and none of what it already shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMenuDom } from './helpers/menuDom.js';
import { appendBattleDetails, battleDetailsModel, turnFacts } from '../src/ui/battleDetails.js';
import { DANGER_HELP } from '../src/ui/helpTopics.js';
import { helpBlockText } from '../src/ui/ContextHelp.js';

const PRESSURE = 'XP x0.90 Gold x0.80';
const edric = (more = {}) => ({
  name: 'Edric',
  className: 'Lord',
  faction: 'player',
  level: 3,
  xp: 40,
  currentHP: 14,
  mov: 5,
  stats: { HP: 20, MOV: 5 },
  weapon: { name: 'Iron Sword' },
  ...more,
});
const battle = (more = {}) => ({
  gameData: { mapTemplates: { rout: [{ id: 'camps', name: 'Two Camps', lore: 'Two warbands.' }] } },
  battleConfig: { templateId: 'camps' },
  battleParams: { act: 'act1' },
  battleState: 'PLAYER_IDLE',
  turnManager: { currentPhase: 'player' },
  turnCounterText: { text: 'Turn: 9 / Par: 7 (B)' },
  objectiveText: { text: 'Rout: 5 enemies remaining' },
  infoText: { text: 'Plain | Move: 1\nThreat: No foe can reach\nEdric Lv3 Lord | HP 14/20' },
  getVisionChargesRemaining: () => 2,
  ...more,
});
const values = (tiles) => Object.fromEntries(tiles.map((t) => [t.label, t.value]));
const texts = (facts) => Object.fromEntries(facts.map((f) => [f.id, f.text]));

describe('turnFacts', () => {
  it('reads the turn with and without a par, and the pressure past par', () => {
    expect(turnFacts('Turn: 1 / Par: 7 (S)')).toEqual({
      turn: '1',
      par: '7',
      rating: 'S',
      pressure: '',
    });
    expect(turnFacts('Turn: 4')).toEqual({ turn: '4', par: '', rating: '', pressure: '' });
    expect(turnFacts(`Turn: 11 / Par: 7 (C) | Pressure: ${PRESSURE} | Boss enraged`).pressure).toBe(
      PRESSURE,
    );
  });
});

describe('battleDetailsModel', () => {
  it('lists the turn and goal only while the panel’s header is away', () => {
    const shown = battleDetailsModel(battle(), edric());
    expect(shown.battle).toEqual([]);
    expect(shown.facts).toEqual([]);
    const away = battleDetailsModel(battle(), edric(), { headerHidden: true });
    expect(values(away.battle)).toEqual({ Turn: '9', Par: '7', Rating: 'B', Vision: '2' });
    expect(texts(away.facts)).toEqual({ goal: 'Rout · 5 enemies remain' });
  });

  it('shows no empty Par box in a chapter without one', () => {
    const model = battleDetailsModel(battle({ turnCounterText: { text: 'Turn: 2' } }), null, {
      headerHidden: true,
    });
    expect(values(model.battle)).toEqual({ Turn: '2', Vision: '2' });
  });

  it('keeps what the panel never says: pressure, the boss, the contract', () => {
    const model = battleDetailsModel(
      battle({
        turnCounterText: { text: `Turn: 11 / Par: 7 (C) | Pressure: ${PRESSURE}` },
        _bossPresence: { summaryLine: () => 'Iron Captain · 30/30 HP' },
        _contractHud: { model: () => ({ title: 'Contract · Under par. Win by turn 7.' }) },
      }),
      edric(),
    );
    expect(texts(model.facts)).toEqual({
      pressure: PRESSURE,
      boss: 'Iron Captain · 30/30 HP',
      contract: 'Contract · Under par. Win by turn 7.',
    });
  });

  it('says what a unit carries, by name, and nothing for one that carries nothing', () => {
    const foe = edric({ name: 'Thief', faction: 'enemy', carriedItem: { name: 'Elixir' } });
    expect(battleDetailsModel(battle(), foe).facts).toEqual([
      { id: 'unit', label: 'Thief', text: 'Carrying: Elixir' },
    ]);
    expect(battleDetailsModel(battle(), edric()).facts).toEqual([]);
  });

  it('offers no Danger control while Danger can’t be used', () => {
    expect(battleDetailsModel(battle(), null).danger).toMatchObject({ pinned: false });
    expect(
      battleDetailsModel(battle({ turnManager: { currentPhase: 'enemy' } }), null).danger,
    ).toBeNull();
  });
});

describe('the panel', () => {
  beforeEach(() => installMenuDom(vi));
  afterEach(() => vi.unstubAllGlobals());

  const draw = (scene, unit) => {
    const panel = document.createElement('div');
    const actions = {
      button: (label, action) => {
        const node = document.createElement('button');
        node.textContent = label;
        node.addEventListener('click', action);
        return node;
      },
      togglePin: vi.fn(),
      openHelp: vi.fn(),
    };
    appendBattleDetails(panel, battleDetailsModel(scene, unit), actions);
    return { panel, actions };
  };

  it('repeats neither the terrain, the threat nor the unit’s own numbers', () => {
    const text = draw(battle(), edric()).panel.textContent;
    expect(text).toContain('Two Camps');
    for (const repeated of [
      'Plain',
      'Threat',
      'HP',
      'Iron Sword',
      'Tap Danger',
      'Level',
      'EXP',
      'Move',
      'Edric',
    ])
      expect(text).not.toContain(repeated);
  });

  it('keeps how Danger works behind its ⓘ, and pins from one button', () => {
    const { panel, actions } = draw(battle(), edric());
    const buttons = panel.querySelectorAll('button');
    buttons.find((b) => b.className.includes('re-info-btn')).click();
    expect(actions.openHelp).toHaveBeenCalledWith('Danger', DANGER_HELP);
    const help = DANGER_HELP.map(helpBlockText).join(' ');
    for (const word of ['outline', 'Hold', 'Darker red', 'Purple', 'Dashed'])
      expect(help).toContain(word);
    buttons.find((b) => b.textContent === 'Pin Danger').click();
    expect(actions.togglePin).toHaveBeenCalledTimes(1);
    const pinned = draw(battle({ keepDangerVisible: true }), null).panel;
    expect(pinned.textContent).toContain('Unpin Danger');
  });
});
