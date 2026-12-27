import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFolderGallery } from '../src/folder-gallery.js';

const ITEMS = [
  { label: 'One', color: '#2a3a3a' },
  { label: 'Two', color: '#3d2e42' },
  { label: 'Three', color: '#2a2d3e' },
  { label: 'Four', color: '#13303f' },
];

let root;
beforeEach(() => {
  document.body.innerHTML = '';
  root = document.createElement('div');
  document.body.appendChild(root);
});

const cards = () => [...root.querySelectorAll('.fg-card')];
const key = (target, k, init = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
};

describe('keyboard: one key press is one step', () => {
  it('advances exactly once when a card has focus and the pointer is also over the gallery', () => {
    const h = createFolderGallery(root, { items: ITEMS });
    root.dispatchEvent(new MouseEvent('mouseenter'));
    cards()[0].focus();
    key(cards()[0], 'ArrowRight'); // bubbles scene -> document
    expect(h.getActiveIndex()).toBe(1);
  });

  it('leaves modified arrows (Alt+Left is browser Back) alone', () => {
    const h = createFolderGallery(root, { items: ITEMS });
    cards()[0].focus();
    const ev = key(cards()[0], 'ArrowRight', { altKey: true });
    expect(h.getActiveIndex()).toBe(0);
    expect(ev.defaultPrevented).toBe(false);
  });
});

describe('keyboard: controls inside a folder keep their own keys', () => {
  const withControls = () => createFolderGallery(root, {
    items: [
      { label: 'One', content: '<button class="inner">Open</button><input class="field">' },
      { label: 'Two' },
      { label: 'Three' },
    ],
  });

  it('does not select or cancel Enter/Space pressed on a button inside the folder', () => {
    const onSelect = vi.fn();
    createFolderGallery(root, {
      items: [{ label: 'One', content: '<button class="inner">Open</button>' }, { label: 'Two' }],
      onSelect,
    });
    const btn = root.querySelector('.inner');
    const enter = key(btn, 'Enter');
    const space = key(btn, ' ');
    expect(onSelect).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
    expect(space.defaultPrevented).toBe(false);
  });

  it('does not select or navigate when a link or button inside a folder is clicked', () => {
    const onSelect = vi.fn();
    const h = createFolderGallery(root, {
      items: [
        { label: 'One', content: '<button class="inner">Open</button>' },
        { label: 'Two', content: '<button class="inner">Open</button>' },
      ],
      onSelect,
    });
    const [first, second] = root.querySelectorAll('.inner');
    first.click();  // inside the active folder: would have selected
    second.click(); // inside another folder: would have navigated
    expect(onSelect).not.toHaveBeenCalled();
    expect(h.getActiveIndex()).toBe(0);
  });

  it('does not navigate on arrows/Home/End typed in a text field inside the folder', () => {
    const h = withControls();
    const field = root.querySelector('.field');
    field.focus();
    root.dispatchEvent(new MouseEvent('mouseenter'));
    for (const k of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      const ev = key(field, k);
      expect(ev.defaultPrevented).toBe(false);
    }
    expect(h.getActiveIndex()).toBe(0);
  });

  it('still selects on Enter pressed on the card itself', () => {
    const onSelect = vi.fn();
    createFolderGallery(root, { items: ITEMS, onSelect });
    key(cards()[0], 'Enter');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('touch swipe', () => {
  const swipe = (scene, dx, dy) => {
    const mk = (type, x, y) => {
      const ev = new Event(type, { bubbles: true });
      ev.touches = [{ clientX: x, clientY: y }];
      ev.changedTouches = [{ clientX: x, clientY: y }];
      return ev;
    };
    scene.dispatchEvent(mk('touchstart', 200, 200));
    scene.dispatchEvent(mk('touchend', 200 + dx, 200 + dy));
  };

  it('does not change the active folder in grid mode (that swipe is the page scrolling)', () => {
    const h = createFolderGallery(root, { items: ITEMS, mode: 'grid' });
    swipe(root.querySelector('.fg-scene'), 0, -120);
    expect(h.getActiveIndex()).toBe(0);
  });

  it('still navigates in carousel mode', () => {
    const h = createFolderGallery(root, { items: ITEMS, mode: 'carousel' });
    swipe(root.querySelector('.fg-scene'), -120, 0);
    expect(h.getActiveIndex()).toBe(1);
  });
});

describe('wheel', () => {
  it('leaves ctrl+wheel (pinch zoom) to the browser', () => {
    const h = createFolderGallery(root, { items: ITEMS });
    const ev = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true });
    root.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(h.getActiveIndex()).toBe(0);
  });
});

describe('drag: stack mode', () => {
  const ptr = (target, type, x, y, init = {}) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init });
    if (init.pointerId !== undefined) Object.defineProperty(ev, 'pointerId', { value: init.pointerId });
    target.dispatchEvent(ev);
    return ev;
  };

  it('does not start a drag from a link or button inside the folder', () => {
    createFolderGallery(root, {
      items: [{ label: 'One', content: '<a class="inner" href="#x">Open</a>' }, { label: 'Two' }, { label: 'Three' }],
    });
    ptr(root.querySelector('.inner'), 'pointerdown', 100, 100);
    expect(cards()[0].classList.contains('fg-card--dragging')).toBe(false);
  });

  it('ignores a second finger: only the pointer that started the drag can end it', () => {
    const h = createFolderGallery(root, { items: ITEMS, reducedMotion: 'force' });
    const card = cards()[0];
    ptr(card, 'pointerdown', 100, 100, { pointerId: 1 });
    ptr(window, 'pointermove', 300, 100, { pointerId: 1 });
    ptr(window, 'pointerup', 300, 100, { pointerId: 2 }); // a different pointer lifts
    expect(card.classList.contains('fg-card--dragging')).toBe(true);
    expect(h.getActiveIndex()).toBe(0);
    ptr(window, 'pointerup', 300, 100, { pointerId: 1 });
    expect(card.classList.contains('fg-card--dragging')).toBe(false);
    expect(h.getActiveIndex()).toBe(3); // dragged right = previous, wraps
  });
});

describe('reducedMotion option reaches the stylesheet', () => {
  it("marks the root so CSS can honour 'force' and 'off', and clears it on destroy", () => {
    const h = createFolderGallery(root, { items: ITEMS, reducedMotion: 'force' });
    expect(root.getAttribute('data-fg-motion')).toBe('reduce');
    h.destroy();
    expect(root.hasAttribute('data-fg-motion')).toBe(false);
    createFolderGallery(root, { items: ITEMS, reducedMotion: 'off' });
    expect(root.getAttribute('data-fg-motion')).toBe('full');
    createFolderGallery(root, { items: ITEMS });
    expect(root.hasAttribute('data-fg-motion')).toBe(false);
  });
});

describe('setColor / getColor', () => {
  it('normalises a hash-less hex so the stored custom property is a valid color', () => {
    const h = createFolderGallery(root, { items: ITEMS });
    h.setColor(0, 'abc');
    expect(h.getColor(0)).toBe('#abc');
  });
});
