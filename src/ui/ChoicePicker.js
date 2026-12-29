import { inputHint } from '../utils/inputHint.js';
import { InputAction } from '../utils/InputActions.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { dressLeaveButton } from './leaveButton.js';
import './choiceSheet.css';

// Presentation shared by unit, class and item choices. Eligibility belongs to
// each operation and is checked again immediately before applying a choice.
//
// `content` draws the selected choice as a node instead of the confirmation's name and line.
// `sheet` is the quieter dress: a sheet from the screen's foot on an upright phone and a window
// sized to its content elsewhere, with Back beside the way on.
export class ChoicePicker {
  constructor({
    scene,
    title,
    choices,
    label,
    describe = () => '',
    blocked = () => '',
    apply,
    onClose,
    confirmation = false,
    initialChoice = null,
    sheet = false,
    closeLabel = sheet ? 'Back' : 'Close',
    confirmLabel = 'Confirm',
    preview = null,
    face = null,
    content = null,
  }) {
    Object.assign(this, {
      choices,
      confirmLabel,
      scene,
      label,
      describe,
      blocked,
      apply,
      onClose,
      confirmation,
      preview,
      face,
      content,
      sheet,
    });
    this.choices = Array.isArray(choices) ? choices : [];
    this.selected = this.choices.includes(initialChoice) ? initialChoice : this.choices[0];
    this.surface = new MenuSurface(scene, title, () => this.close(), { modal: true });
    this.surface.root.classList.add('re-choice-picker');
    this.closeButton = this.surface.header.querySelector('button');
    this.closeButton.textContent = closeLabel;
    if (sheet) {
      this.surface.root.classList.add('is-sheet');
      this.surface.root.classList.toggle('is-confirming', confirmation);
      dressLeaveButton(this.closeButton);
    }
    if (preview) {
      this.surface.root.classList.add('has-preview');
      const scrollDetail = (direction) => {
        const panel = this.surface.body.querySelector('.re-choice-preview');
        if (panel) panel.scrollTop += direction * Math.max(80, panel.clientHeight * 0.7);
      };
      this.surface.onKey = (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (!['PageUp', 'PageDown'].includes(event.key)) return false;
        scrollDetail(event.key === 'PageUp' ? -1 : 1);
        return true;
      };
      this.surface.onAction = (action) => {
        if (![InputAction.PREV_UNIT, InputAction.NEXT_UNIT].includes(action)) return false;
        scrollDetail(action === InputAction.PREV_UNIT ? -1 : 1);
        return true;
      };
    }
    this.render();
    const selectedRow = this.surface.body.querySelector('[aria-pressed="true"]');
    if (selectedRow) selectedRow.focus();
    else this.focusConfirm();
  }
  focusConfirm() {
    if (this.sheet && !this.confirmButton.disabled) this.confirmButton.focus();
    else this.surface.focusContent();
  }
  render(message = '') {
    const body = this.surface.body;
    const listScroll = body.querySelector('.re-choice-list')?.scrollTop || 0;
    body.replaceChildren();
    const list = element('div', null, 're-scroll re-choice-list');
    for (const choice of this.confirmation ? [] : this.choices) {
      const reason = this.blocked(choice);
      const row = button(
        null,
        () => {
          if (this.busy) return;
          this.selected = choice;
          this.render();
          this.surface.body.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
        },
        're-btn re-row',
      );
      row.append(
        element('strong', this.label(choice)),
        element('small', reason || this.describe(choice)),
      );
      // Unit choices show the unit's face (the deployment row layout).
      const face = this.face?.(choice);
      if (face) {
        row.prepend(face);
        row.classList.add('re-party-row');
      }
      row.setAttribute('aria-pressed', String(this.selected === choice));
      list.append(row);
    }
    if (this.confirmation && this.selected && this.content)
      list.append(this.content(this.selected));
    else if (this.confirmation && this.selected) {
      list.append(
        element('h3', this.label(this.selected)),
        element('p', this.describe(this.selected)),
      );
    }
    this.status = element('p', message || (this.choices.length ? '' : 'No available choices.'));
    this.status.setAttribute('role', 'status');
    const confirm = button(this.confirmLabel, () => this.confirm(), 're-btn re-btn--primary');
    this.confirmButton = confirm;
    confirm.disabled = !this.selected || !!this.blocked(this.selected) || this.busy;
    if (this.preview) {
      const content = element('div', null, 're-choice-content');
      const detail = element('section', null, 're-scroll re-choice-preview');
      detail.setAttribute('aria-label', 'Selected choice details');
      detail.append(
        element('p', this.selected ? this.preview(this.selected) : 'No available choices.'),
      );
      content.append(list, detail);
      body.append(content);
      const hint = inputHint(this.scene, 'Scroll details · Page Up/Down or controller L/R', null);
      if (hint) body.append(element('small', hint));
    } else body.append(list);
    if (this.sheet) {
      const foot = element('div', null, 're-choice-foot');
      foot.append(this.closeButton, confirm);
      body.append(this.status, foot);
    } else body.append(this.status, confirm);
    list.scrollTop = listScroll;
  }
  async confirm() {
    if (this.busy || this.closed || !this.selected) return;
    const reason = this.blocked(this.selected);
    if (reason) {
      this.render(reason);
      this.focusConfirm();
      return;
    }
    this.busy = true;
    this.surface.root.setAttribute('aria-busy', 'true');
    for (const button of this.surface.root.querySelectorAll('button')) button.disabled = true;
    try {
      const result = await this.apply(this.selected);
      if (this.closed) return;
      if (result?.ok === false) {
        this.busy = false;
        this.surface.root.removeAttribute('aria-busy');
        this.closeButton.disabled = false;
        this.render(result.reason);
        this.focusConfirm();
      } else {
        this.busy = false;
        this.close();
      }
    } catch (error) {
      this.busy = false;
      if (!this.closed) {
        this.surface.root.removeAttribute('aria-busy');
        this.closeButton.disabled = false;
        this.render('Could not apply this choice. Please try again.');
        this.focusConfirm();
      }
      console.error('Choice application failed', error);
    }
  }
  close() {
    if (this.busy || this.closed) return;
    this.destroy();
    this.onClose?.();
  }
  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.surface.destroy();
  }
}
