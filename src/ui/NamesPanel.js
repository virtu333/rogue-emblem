// NamesPanel.js - the Home Base Names tab (docs/specs/remembered-names.md): who the next run
// meets, act by act, and the recruits remembered. Presentation only: the words are
// rememberedModel.js and every change is a meta command, saved there.
import { CALLED_NAMES_UPGRADE } from '../engine/RememberedNames.js';
import { element } from './MenuSurface.js';
import { menuGlyph } from './menuGlyphs.js';
import { personFace, personHead, personTraits } from './personPlate.js';
import { REMEMBER_TITLE, namesBlockText, namesPageModel } from './rememberedModel.js';
import { showRememberMenu } from './RememberMenu.js';

const heading = (label, count) => {
  const h = element('h3', label, 'nm-heading');
  h.append(element('span', count));
  return h;
};

export class NamesPanel {
  /** @param {import('./MobileHomeBase.js').MobileHomeBase} home */
  constructor(home) {
    this.home = home;
    this.meta = home.meta;
    this.open = null; // the name whose page is open
    this.confirmBuy = false; // the next call's price awaits its second tap
  }

  /** What the last press began is off: the tab was left, or something else was pressed. */
  hush() {
    this.confirmBuy = false;
  }

  button(label, action, { pressed = null, focus, cls = '', disabled = false } = {}) {
    const b = this.home.button(label, action, pressed);
    b.className = cls;
    b.dataset.focus = focus;
    b.disabled = disabled;
    return b;
  }

  /** After a change: what was refused, or (to a screen reader) what was done, and the tab anew. */
  change(result, said, focus) {
    if (result?.ok) this.home.sayQuietly(said);
    else this.home.message = namesBlockText(result?.reason);
    this.home.render(focus);
  }

  show(name, focus) {
    this.open = name;
    this.hush();
    this.home.hush();
    this.home.render(focus);
  }

  /** Fill the tab's list and detail. */
  render(list, copy) {
    const page = namesPageModel(this.meta, this.home.scene.gameData, this.open);
    this.open = page.open?.name || null;
    list.classList.add('is-names');
    if (page.pending) list.append(this.rememberDoor());
    if (!page.people.length) {
      copy.append(
        element('p', 'Those you remember wait here, to be called into a later run.', 'nm-help'),
      );
      return;
    }
    list.append(heading('Next run', `${page.used} of ${page.limit} called`), this.acts(page));
    if (page.offer) list.append(this.offer(page.offer));
    list.append(heading('Remembered', `${page.people.length} of ${page.size}`), this.book(page));
    this.renderPerson(copy, page);
  }

  /** The last run's choice, still to be made. */
  rememberDoor() {
    const door = this.button(
      REMEMBER_TITLE,
      () =>
        showRememberMenu(this.home.scene, this.meta, {
          onClose: (name) => this.show(name || this.open, name ? `nm-${name}` : 'nm-remember'),
        }),
      { focus: 'nm-remember', cls: 'nm-door' },
    );
    return door;
  }

  acts(page) {
    const row = element('div', null, 'nm-acts');
    for (const { act, label, person } of page.acts) {
      if (!person) {
        const empty = element('div', null, 'nm-act is-empty');
        empty.append(element('small', label), element('span', 'Nobody called'));
        row.append(empty);
        continue;
      }
      const b = this.button('', () => this.show(person.name, `nm-act-${act}`), {
        pressed: person === page.open,
        focus: `nm-act-${act}`,
        cls: 'nm-act',
      });
      b.append(
        element('small', label),
        personFace(this.home.scene, person),
        element('strong', person.name),
      );
      row.append(b);
    }
    return row;
  }

  book(page) {
    const row = element('div', null, 'nm-picks');
    for (const person of page.people) {
      const b = this.button('', () => this.show(person.name, `nm-${person.name}`), {
        pressed: person === page.open,
        focus: `nm-${person.name}`,
        cls: 'nm-pick',
      });
      b.append(
        personFace(this.home.scene, person),
        element('strong', person.name),
        element('small', person.className),
      );
      row.append(b);
    }
    return row;
  }

  /** One more name a run can call, bought here (the Long Memory upgrade): two taps. */
  offer(offer) {
    const b = this.button(
      '',
      () => {
        if (!this.confirmBuy) {
          this.confirmBuy = true;
          this.home.hush();
          this.home.render('nm-offer');
          return;
        }
        this.hush();
        this.change(this.meta.buyUpgrade(CALLED_NAMES_UPGRADE), 'Bought.', 'nm-offer');
      },
      { focus: 'nm-offer', cls: 'nm-offer', disabled: !offer.affordable },
    );
    const price = element('span', null, 'nm-price');
    const glyph = menuGlyph('supply');
    if (glyph) price.append(glyph);
    price.append(offer.cost);
    b.append(
      element('strong', this.confirmBuy ? `Spend ${offer.cost}?` : offer.label),
      ...(this.confirmBuy ? [] : [price]),
    );
    return b;
  }

  renderPerson(copy, { open: person, choices }) {
    copy.append(
      personHead(
        this.home.scene,
        person,
        [person.className, person.weapons, person.marched].filter(Boolean).join(' · '),
      ),
      personTraits(person),
    );
    const row = element('div', null, 'nm-choices');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', `Where to meet ${person.name}`);
    for (const choice of choices) {
      const focus = `nm-call-${choice.act || 'none'}`;
      const b = this.button(
        choice.label,
        () => {
          this.hush();
          const said = choice.act
            ? `${person.name} called to ${choice.label}.`
            : `${person.name} not called.`;
          this.change(this.meta.setNameCall(person.name, choice.act), said, focus);
        },
        { pressed: choice.on, focus, disabled: choice.off },
      );
      if (choice.replaces) {
        b.append(element('small', choice.replaces));
        b.setAttribute('aria-label', `${choice.label}, replaces ${choice.replaces}`);
      }
      row.append(b);
    }
    copy.append(
      row,
      element(
        'p',
        'Waits at that act’s recruit stops, or joins the choice after its boss.',
        'nm-help',
      ),
    );
  }
}
