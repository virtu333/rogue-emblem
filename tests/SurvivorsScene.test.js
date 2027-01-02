// Darkest Before Dawn as a place to enter and leave (src/scenes/SurvivorsScene.js): Phaser keeps
// one scene object for every visit, and its data comes over the network. The night's rules have
// their own tests (SurvivorsSim). The textures are drawing only and are left out.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
const { arrivals } = vi.hoisted(() => ({ arrivals: [] }));
vi.mock('../src/utils/SceneRouter.js', async () => ({
  ...(await vi.importActual('../src/utils/SceneRouter.js')),
  transitionToScene: vi.fn(async (_scene, key) => arrivals.push(key) > 0),
}));

import { SurvivorsScene } from '../src/scenes/SurvivorsScene.js';
import survivorsConfig from '../data/survivors.json';
import { buttonNames, installMenuDom, makeEmitter, press } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
let dom;
let opened;
beforeEach(() => {
  arrivals.length = 0;
  dom = installMenuDom(vi);
  vi.spyOn(SurvivorsScene.prototype, '_makeTextures').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  opened?.events.emit('shutdown'); // gives the keyboard back
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The scene object as Phaser keeps it, and a visit to it: init, then create. */
function makeScene(registry = {}) {
  const scene = (opened = new SurvivorsScene());
  const camera = { width: 640, height: 480 };
  for (const call of ['setBackgroundColor', 'setZoom', 'stopFollow', 'setSize'])
    camera[call] = () => camera;
  const keyboard = { on() {}, off() {}, addKeys: () => ({}) };
  Object.assign(scene, {
    registry: { get: (key) => registry[key] ?? null, set: (key, v) => (registry[key] = v) },
    events: makeEmitter(),
    cameras: { main: camera },
    input: { keyboard, on() {}, off() {} },
    game: { events: makeEmitter() },
    textures: { exists: () => false },
    scale: { width: 640, height: 480, setGameSize() {}, refresh() {}, getParentBounds() {} },
    sys: { isActive: () => true },
  });
  scene.scene = { restart: vi.fn((data) => visit(scene, data)) };
  return scene;
}
async function visit(scene, data = { gameData }) {
  scene.events.emit('shutdown');
  scene.init(data);
  await scene.create();
}
const panel = () => dom.doc.querySelector('.dbd-panel');

it('can be left on every visit, not the first alone', async () => {
  const scene = makeScene({ survivorsConfig });
  for (const visits of [1, 2]) {
    await visit(scene);
    press(panel(), 'Home Base');
    await vi.waitFor(() => expect(arrivals).toHaveLength(visits));
  }
  expect(arrivals).toEqual(['HomeBase', 'HomeBase']);
});

it('offers a way on and a way out when its data cannot be loaded', async () => {
  const offline = new TypeError('Failed to fetch');
  const answer = { ok: true, json: async () => survivorsConfig };
  const fetched = vi.fn().mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);
  vi.stubGlobal('fetch', fetched.mockResolvedValue(answer));
  const scene = makeScene();
  await visit(scene);
  expect(panel().textContent).toMatch(/Could not load the night/);
  press(panel(), 'Home Base');
  await vi.waitFor(() => expect(arrivals).toEqual(['HomeBase']));

  await visit(scene);
  press(panel(), 'Try again');
  await vi.waitFor(() => expect(buttonNames(panel())).toContain('Begin the night'));
});
