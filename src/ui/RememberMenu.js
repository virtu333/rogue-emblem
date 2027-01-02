// RememberMenu.js - "Who will you remember?" (docs/specs/remembered-names.md): one recruit of the
// last run joins the book, in place of another once it holds five. Opened from the run-end
// screen and from Home Base's Names tab, until it is answered. Presentation only: the words are
// rememberedModel.js and the change is MetaProgressionManager.rememberName.
import { MenuSurface, button, element } from './MenuSurface.js';
import { personFace, personHead, personTraits } from './personPlate.js';
import { REMEMBER_TITLE, namesBlockText, rememberChoiceModel } from './rememberedModel.js';

function faceButton(scene, person, { pressed, fallen = false, focus, onPick }) {
  const b = button(null, onPick, `nm-pick${fallen ? ' is-fallen' : ''}`);
  b.setAttribute('aria-pressed', String(pressed));
  b.dataset.focus = focus;
  b.append(
    personFace(scene, person),
    element('strong', person.name),
    element('small', person.className),
  );
  return b;
}

/**
 * Opens the choice and calls `onClose(name)` once it is gone: the name remembered, or null when
 * the player left it for later. Returns the menu, or null when no choice is waiting.
 */
export function showRememberMenu(scene, meta, { onClose = () => {} } = {}) {
  const model = rememberChoiceModel(meta, scene.gameData);
  if (!model) return null;
  let picked = model.people[0];
  let leaving = null; // who makes room in a full book
  let refused = '';
  const close = (name = null) => {
    if (menu.destroyed) return;
    menu.destroy();
    onClose(name);
  };
  const menu = new MenuSurface(scene, REMEMBER_TITLE, () => close());
  menu.root.classList.add('nm-remember');
  menu.header.querySelector('button').textContent = 'Later';

  const rerender = (focus) => {
    render();
    menu.body.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  };
  const grid = (label, people, options) => {
    const box = element('div', null, 'nm-picks');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    for (const person of people) box.append(faceButton(scene, person, options(person)));
    return box;
  };
  const render = () => {
    const rows = element('div', null, 'nm-rows');
    rows.append(
      grid('Who marched with you', model.people, (person) => ({
        pressed: person === picked,
        fallen: person.fallen,
        focus: `pick-${person.name}`,
        onPick: () => {
          picked = person;
          refused = '';
          rerender(`pick-${person.name}`);
        },
      })),
    );
    if (model.full)
      rows.append(
        element('h3', 'In place of', 'nm-sub'),
        grid('In place of', model.book, (person) => ({
          pressed: person === leaving,
          focus: `leave-${person.name}`,
          onPick: () => {
            leaving = person;
            refused = '';
            rerender(`leave-${person.name}`);
          },
        })),
      );
    const plate = element('section', null, 'nm-plate');
    plate.setAttribute('aria-label', picked.title);
    plate.append(
      personHead(
        scene,
        picked,
        [picked.className, picked.battles, picked.fallen ? 'Fell' : ''].filter(Boolean).join(' · '),
      ),
      personTraits(picked),
      element('p', picked.returns, 'nm-help'),
    );
    const commit = button(
      `Remember ${picked.name}`,
      () => {
        const result = meta.rememberName(picked.name, { replace: leaving?.name ?? null });
        if (result?.ok) return close(picked.name);
        refused = namesBlockText(result?.reason);
        return rerender('commit');
      },
      're-btn re-btn--primary',
    );
    commit.dataset.focus = 'commit';
    commit.disabled = model.full && !leaving;
    const status = element('p', refused, 'nm-status');
    status.setAttribute('role', 'status');
    plate.append(commit, status);
    menu.body.replaceChildren(rows, plate);
  };
  render();
  menu.focusContent();
  return menu;
}
