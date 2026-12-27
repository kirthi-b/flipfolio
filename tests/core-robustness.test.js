import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFolderGallery } from '../src/folder-gallery.js';

const ITEMS = [
  { label: 'One', color: '#2a3a3a' },
  { label: 'Two', color: '#3d2e42' },
  { label: 'Three', color: '#2a2d3e' },
];

let root;
beforeEach(() => {
  document.body.innerHTML = '';
  root = document.createElement('div');
  document.body.appendChild(root);
});

describe('grid.columns with a non-finite value', () => {
  it.each([['abc'], [Infinity], [-Infinity], [{}]])('columns: %s falls back to the default heuristic', (columns) => {
    createFolderGallery(root, { items: [...ITEMS, ...ITEMS], mode: 'grid', grid: { columns } });
    root.querySelectorAll('.fg-card').forEach((c) => {
      // jsdom drops invalid values, so assert a well-formed value is present
      expect(c.style.transform).toMatch(/^translate3d\(-?[\d.]+(?:e[+-]?\d+)?px,/);
      expect(c.style.width).toMatch(/^[\d.]+px$/);
    });
    expect(root.querySelector('.fg-scene').style.height).toMatch(/^[\d.]+px$/);
  });
});

describe('a build that throws leaves the root untouched', () => {
  it('a throwing contentRenderer: root is clean and reusable', () => {
    const boom = () => { throw new Error('render failed'); };
    expect(() => createFolderGallery(root, { items: ITEMS, contentRenderer: boom })).toThrow('render failed');
    expect(root.classList.contains('fg-root')).toBe(false);
    expect(root.hasAttribute('data-fg-mode')).toBe(false);
    expect(root.childNodes.length).toBe(0);
    // a retry on the same root works and yields exactly one gallery
    const h = createFolderGallery(root, { items: ITEMS });
    expect(root.querySelectorAll('.fg-scene').length).toBe(1);
    expect(h.getActiveIndex()).toBe(0);
    h.destroy();
  });

  it('a null entry in items: root is clean', () => {
    expect(() => createFolderGallery(root, { items: [ITEMS[0], null] })).toThrow();
    expect(root.classList.contains('fg-root')).toBe(false);
    expect(root.childNodes.length).toBe(0);
  });

  it('a failed re-init on a live root tears the old gallery down too', () => {
    createFolderGallery(root, { items: ITEMS });
    expect(() => createFolderGallery(root, { items: [null] })).toThrow();
    expect(root.childNodes.length).toBe(0);
    expect(root.classList.contains('fg-root')).toBe(false);
  });
});

describe('container resize', () => {
  let observers;
  beforeEach(() => {
    observers = [];
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; this.targets = []; this.disconnected = false; observers.push(this); }
      observe(el) { this.targets.push(el); }
      disconnect() { this.disconnected = true; }
    };
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'] });
  });
  afterEach(() => { vi.useRealTimers(); delete globalThis.ResizeObserver; });

  it('relayouts the grid when the scene width changes, and disconnects on destroy', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const h = createFolderGallery(root, {
      items: [{ label: 'A' }, { label: 'B' }, { label: 'C' }],
      mode: 'grid',
      grid: { columns: 1, gap: 0 },
    });
    const scene = root.querySelector('.fg-scene');
    const card = root.querySelector('.fg-card');
    expect(observers.length).toBe(1);
    expect(observers[0].targets).toEqual([scene]);
    expect(card.style.width).toBe('720px'); // jsdom has no layout: the mode's logical width

    Object.defineProperty(scene, 'clientWidth', { configurable: true, value: 300 });
    observers[0].cb([]);
    expect(card.style.width).toBe('720px'); // deferred a frame
    vi.advanceTimersToNextFrame();
    expect(card.style.width).toBe('300px');

    h.destroy();
    expect(observers[0].disconnected).toBe(true);
  });
});
