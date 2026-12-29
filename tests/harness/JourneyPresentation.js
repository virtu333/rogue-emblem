// Rendering-only substitutes. Production menus still create their real action
// callbacks; this is NOT a DOM/input/layout emulator (headed tests own those).
// The words a node (or a string) reads as, children included.
export const wordsOf = (node) =>
  typeof node === 'string'
    ? node
    : node && typeof node === 'object'
      ? (node.textContent || '') + (node.children || []).map(wordsOf).join('')
      : '';
export class PresentationNode {
  constructor(tag = 'div', text = '', classes = '') {
    this.tag = tag;
    // A node given as the text (a coloured comparison line) is kept whole as a child and
    // read as its words, as the browser's textContent reads it.
    const wrapped = text && typeof text === 'object';
    this.textContent = wrapped ? wordsOf(text) : text || '';
    this.children = wrapped ? [text] : [];
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.className = classes;
    const names = () => (this.className || '').split(/\s+/).filter(Boolean);
    const set = (list) => (this.className = list.join(' '));
    this.classList = {
      add: (...c) => set([...new Set([...names(), ...c])]),
      remove: (...c) => set(names().filter((n) => !c.includes(n))),
      toggle: (c, on = !names().includes(c)) =>
        on ? this.classList.add(c) : this.classList.remove(c),
      contains: (c) => names().includes(c),
    };
    this.scrollTop = 0;
  }
  append(...nodes) {
    for (const node of nodes) {
      node?.remove?.();
      if (node && typeof node === 'object') node.parent = this;
      this.children.push(node);
    }
  }
  prepend(...nodes) {
    for (const node of nodes) {
      node?.remove?.();
      if (node && typeof node === 'object') node.parent = this;
    }
    this.children.unshift(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = nodes;
  }
  insertBefore(node) {
    this.prepend(node);
  }
  setAttribute(key, value) {
    this.attributes[key] = value;
  }
  focus() {}
  addEventListener() {}
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
    this.parent = null;
  }
  get lastChild() {
    return this.children.at(-1);
  }
  all() {
    return [this, ...this.children.flatMap((n) => n?.all?.() || [])];
  }
  querySelector(selector) {
    if (selector === 'button') return this.all().find((n) => n.tag === 'button') || null;
    if (selector === '.shop-tabs [aria-pressed="true"]')
      return (
        this.all().find((n) => n.tag === 'button' && n.attributes['aria-pressed'] === 'true') ||
        null
      );
    return null;
  }
  querySelectorAll() {
    return [];
  }
}
export const element = (tag, text, classes) => new PresentationNode(tag, text, classes);
export function button(text, action, classes) {
  const node = element('button', text, classes);
  node.onclick = action;
  return node;
}
export class MenuSurface {
  constructor(scene, title, onClose) {
    scene._journeySurface = this;
    this.title = title;
    this.onClose = onClose;
    this.root = element('section');
    this.header = element('header');
    this.header.append(button('Close', onClose));
    this.body = element('main');
    this.root.append(this.header, this.body);
  }
  focusContent() {}
  destroy() {
    this.destroyed = true;
  }
}
export class ChoicePicker {
  constructor(options) {
    this.options = options;
  }
  destroy() {
    this.destroyed = true;
  }
  close() {
    this.destroy();
    this.options.onClose?.();
  }
}
// The promotion path chooser exposes the same picker contract to the driver:
// choices (its targets), blocked, apply; close() reports the applied class
// to the menu (which then plays — or, headless, skips — the rite).
export class PromotionPathChooser {
  constructor(options) {
    this.applied = null;
    const apply = options.apply;
    this.options = {
      ...options,
      choices: options.targets || [],
      apply: (choice) => {
        const result = apply ? apply(choice) : { ok: true };
        if (result?.ok !== false) this.applied = choice;
        return result;
      },
    };
  }
  destroy() {
    this.destroyed = true;
  }
  close() {
    this.destroy();
    this.options.onClose?.(this.applied);
  }
}
export class PauseOverlay {
  constructor(scene, options) {
    this.options = options;
  }
  show() {
    this.visible = true;
  }
}
