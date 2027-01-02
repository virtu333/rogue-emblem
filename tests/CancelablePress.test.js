import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindCancelablePress } from '../src/utils/cancelablePress.js';
function setup() {
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
  const b = new EventTarget();
  Object.assign(b, {
    isConnected: true,
    closest: () => null,
    getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 50 }),
  });
  const tap = vi.fn();
  const dispose = bindCancelablePress(b, tap);
  const send = (name, data = {}) => {
    const e = new Event(name, { cancelable: true });
    Object.assign(e, { pointerId: 1, clientX: 20, clientY: 20, detail: 1, ...data });
    b.dispatchEvent(e);
  };
  return { b, tap, dispose, send };
}
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('a press that can be taken back', () => {
  it('activates on a tap, however long it is held, and from the keyboard', () => {
    const { send, tap } = setup();
    send('pointerdown');
    send('pointerup');
    send('click');
    expect(tap).toHaveBeenCalledTimes(1);
    send('click', { detail: 0 });
    expect(tap).toHaveBeenCalledTimes(2);
  });
  it.each(['pointercancel', 'pointerleave', 'pointermove'])('does nothing after %s', (event) => {
    const { send, tap } = setup();
    send('pointerdown');
    send(event, { clientX: 90 });
    send('pointerup');
    send('click');
    expect(tap).not.toHaveBeenCalled();
  });
  it('does not activate after disposal or removal', () => {
    const { send, dispose, tap, b } = setup();
    send('pointerdown');
    b.isConnected = false;
    send('pointerup');
    send('click');
    b.isConnected = true;
    send('pointerdown');
    dispose();
    send('pointerup');
    send('click');
    expect(tap).not.toHaveBeenCalled();
  });
});
