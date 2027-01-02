// review.js — the review links' own pages (utils/devLastThread.js): the list of parts, and the
// parts that are a scene and not a stop on the road. Loaded only by a dev route.

import { lastThreadConfig } from '../../engine/LastThread.js';
import { el } from '../ceremonyDom.js';
import { tell } from './FilmStage.js';
import { entriesOf, runTokens } from './lines.js';
import './review.css';

const PARTS = [
  ['camp', 'The cloth at camp', 'Five lords to choose from, three of them in the cloth.'],
  ['camp&lords=7', 'The same, all seven lords', 'Every length woven but the middle.'],
  [
    'captain&act=1',
    'The first captain',
    'His line before the fight. The fight is won for you, then what he was carrying.',
  ],
  ['captain&act=2', 'The second captain', 'The reed boat.'],
  ['captain&act=3', 'The third captain', 'The sleeve.'],
  ['captain&act=4', 'The fourth captain', 'The page.'],
  ['talks', 'The talks between acts', 'All four, one after another.'],
  ['landing', 'The night before', 'The Landing, with all four keepsakes.'],
  ['gate', 'His door', 'Walk Sera up to him and choose Talk.'],
  ['gate&keepsakes=3', 'His door, one keepsake short', 'Talk, and the battle goes on.'],
  ['stair', 'The last stair', 'Hagen, before the Ruins open.'],
  ['door', 'The last door', 'Four rewinds, one tap each.'],
  ['fight', 'The last battle', 'From its first turn.'],
  ['bell', 'The last battle, first bar nearly empty', 'Strike the Sleeper once, then choose Ring with Sera.'], // prettier-ignore
  ['blow', 'The last battle, one hit from the end', 'Strike the Sleeper once.'],
  ['ending', 'The ending', 'From the last blow to Fin, then the results.'],
  ['ending&from=give', 'The ending: the names', 'Tap the commander’s plate.'],
  ['ending&from=cloth', 'The ending: the cloth', 'The cutscene, seven shots.'],
  ['ending&from=under', 'The ending: the water', 'On the map, then the FALLEN screen.'],
  ['ending&from=rescue', 'The ending: under the lake', 'The second cutscene.'],
  ['ending&from=dawn', 'The ending: the morning', 'The talk at the lake and the last picture.'],
  ['ending&from=fin', 'The ending: the last picture', 'Fin.'],
];
const SWITCHES = [
  ['copies', 'Copies of the people you rewound', [['', '4 (script)'], ['0', 'None'], ['6', '6']]], // prettier-ignore
  ['hp', 'The second bar', [['', '150 (script)'], ['126', '126'], ['180', '180']]], // prettier-ignore
  ['cost', 'A rewind costs Sera', [['', '1 HP'], ['max', '1 max HP'], ['none', 'Nothing']]], // prettier-ignore
  ['seen', 'A save that has seen the ending', [['', 'No'], ['1', 'Yes: short scenes']]], // prettier-ignore
];

/** NodeMapScene is ready on a review link: go to what was asked for. */
export async function playReviewedPart(scene) {
  const { registry } = scene;
  const review = registry.get('lastThreadReview');
  registry.set('lastThreadReview', null);
  if (!review) return;
  const { part } = review;
  if (part === 'talks') {
    await talks(scene);
    showReviewPage();
  } else if (['landing', 'stair', 'door'].includes(part)) {
    const [node] = scene.runManager.getAvailableNodes();
    if (node) scene.onNodeClick(node);
  } else showReviewPage();
}

async function talks(scene) {
  const { betweenActs } = lastThreadConfig(scene.gameData);
  const acts = { act1_to_act2: 'After Act I', act2_to_act3: 'After Act II', act3_to_act4: 'After Act III', act4_to_finalBoss: 'After the Emperor' }; // prettier-ignore
  for (const [key, { base }] of Object.entries(betweenActs)) {
    const entries = entriesOf(scene, base, { tokens: runTokens(scene) });
    await tell(scene, [
      { speaker: null, line: `${acts[key] || key}.`, portrait: null },
      ...entries,
    ]);
  }
}

/** The list: a link to each part, and the choices still open. */
export function showReviewPage() {
  const page = el('main', 'lt-review');
  const chosen = new URLSearchParams();
  const href = (part) => `?devScene=lastthread&part=${part}${chosen.size ? `&${chosen}` : ''}`;
  const list = el('ol', 'lt-review-list');
  const links = PARTS.map(([part, title, about]) => {
    const link = el('a', 'lt-review-link');
    link.append(el('strong', '', title), el('span', '', about));
    const item = el('li');
    item.append(link);
    list.append(item);
    return { link, part };
  });
  const refresh = () => {
    for (const { link, part } of links) link.href = href(part);
  };
  const switches = el('fieldset', 'lt-review-switches');
  switches.append(el('legend', '', 'Try it another way'));
  for (const [key, label, options] of SWITCHES) {
    const row = el('label');
    const select = el('select');
    for (const [value, text] of options) {
      const option = el('option', '', text);
      option.value = value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (select.value) chosen.set(key, select.value);
      else chosen.delete(key);
      refresh();
    });
    row.append(el('span', '', label), select);
    switches.append(row);
  }
  refresh();
  page.append(
    el('h1', '', 'The last thread'),
    el('p', '', 'Each link starts right at its part, with an army that has made it this far. Nothing here touches your own saves.'), // prettier-ignore
    list,
    switches,
  );
  document.body.append(page);
  page.querySelector('a')?.focus({ preventScroll: true });
}
