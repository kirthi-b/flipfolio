/* ============================================================================
 * flipfolio - a framework-agnostic 3D folder gallery (core)
 *
 *   import { createFolderGallery } from 'flipfolio';
 *   import 'flipfolio/styles.css';
 *
 *   const gallery = createFolderGallery(rootEl, {
 *     items: [{ label, color, src }, ...],   // or { content: Node | html }
 *     mode: 'stack',                          // 'stack' | 'grid' | 'carousel'
 *     onSelect: (item, index) => { ... },
 *     onActiveChange: (index, item) => { ... },
 *   });
 *   gallery.next(); gallery.setMode('grid'); gallery.destroy();
 *
 * Ported from a hand-built portfolio engine. No framework, no dependencies.
 * Owns its own DOM and removes every listener on destroy().
 * ========================================================================== */

const SVG_NS = 'http://www.w3.org/2000/svg';

/* Default manila-folder-with-tab silhouette (viewBox 0 0 480 342). */
const DEFAULT_FOLDER_PATH =
  'M 0 22 C 0 10 10 0 22 0 L 155 0 C 168 0 172 6 176 14 C 180 24 188 32 204 32 ' +
  'L 458 32 C 470 32 480 42 480 54 L 480 320 C 480 332 470 342 458 342 ' +
  'L 22 342 C 10 342 0 332 0 320 Z';

/* A right-side tab is the default mirrored across the viewBox midline; a tabless
 * tray drops the tab notch entirely. Consumers pass one as `folderPath` instead
 * of hand-authoring an SVG path. The default (left tab) stays FOLDER_PATHS.left. */
export const FOLDER_PATHS = {
  left: DEFAULT_FOLDER_PATH,
  right:
    'M 480 22 C 480 10 470 0 458 0 L 325 0 C 312 0 308 6 304 14 C 300 24 292 32 276 32 ' +
    'L 22 32 C 10 32 0 42 0 54 L 0 320 C 0 332 10 342 22 342 ' +
    'L 458 342 C 470 342 480 332 480 320 Z',
  tray:
    'M 0 22 C 0 10 10 0 22 0 L 458 0 C 470 0 480 10 480 22 L 480 320 ' +
    'C 480 332 470 342 458 342 L 22 342 C 10 342 0 332 0 320 Z',
};

const DEFAULTS = {
  mode: 'stack',           // 'stack' | 'grid' | 'carousel'
  folderPath: DEFAULT_FOLDER_PATH,
  loop: true,
  scrollNav: true,
  reducedMotion: 'auto',   // 'auto' | 'off' | 'force'
  peek: 'hover',           // 'hover' | 'always' | 'off'
  drag: 'fling',           // 'fling' | 'off' - grab the active folder and throw it (stack mode)
  defaultActiveIndex: 0,
  label: 'Folder gallery',
};

const PEEK_MODES = new Set(['hover', 'always', 'off']);
const DRAG_MODES = new Set(['fling', 'off']);

/* Track the live instance per root so re-initializing the same element tears the
 * previous one down first (its window/document listeners are otherwise
 * unreachable and would leak, plus its DOM would be duplicated). */
const INSTANCES = new WeakMap();

const MODE_WIDTHS = { stack: 480, grid: 720, carousel: 720 };

/* Controls a consumer may render inside a folder. They keep their own keys and
 * pointer gestures: the gallery must not navigate on an arrow typed in a text
 * field, fire onSelect for Enter on an inner button, or start a drag (pointer
 * capture retargets the click) from a link. */
const INTERACTIVE = 'a[href],button,input,select,textarea,summary,audio[controls],video[controls],[contenteditable]:not([contenteditable="false"])';
const TEXT_ENTRY = 'input,select,textarea,[contenteditable]:not([contenteditable="false"])';
const within = (target, selector) => !!(target && target.closest && target.closest(selector));
const SCROLL_THRESHOLD = 30;
const SCROLL_COOLDOWN = { stack: 450, carousel: 300 };

/* Parse #rgb or #rrggbb (with or without the hash) to [r,g,b]. Returns null for
 * anything else so callers can no-op instead of painting rgb(NaN,...) surfaces. */
function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/* Derive the folder's three surfaces from one base color (same offsets as the
 * original engine): back/tab −30, frosted front +40 at 0.55, solid front +35.
 * The solid variant is what keeps NON-active cards fully opaque - only the
 * active card gets the translucent frosted treatment. Also picks a label
 * color (white or ink) by the frontSolid surface's YIQ brightness, so a
 * dark folder color doesn't leave the label unreadable regardless of theme. */
function folderColors(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const dn = (v) => Math.max(v - 30, 0);
  const up = (v, o) => Math.min(v + o, 255);
  const fr = up(r, 35);
  const fg = up(g, 35);
  const fb = up(b, 35);
  const yiq = (fr * 299 + fg * 587 + fb * 114) / 1000;
  return {
    back: `rgb(${dn(r)},${dn(g)},${dn(b)})`,
    front: `rgba(${up(r, 40)},${up(g, 40)},${up(b, 40)},0.55)`,
    frontSolid: `rgb(${fr},${fg},${fb})`,
    label: yiq >= 128 ? '#1c1c1a' : '#ffffff',
  };
}

/* Paint a folder's whole palette from a single hex: the SVG back, the frosted
 * and solid front surfaces, and the auto-contrast label color. Shared by the
 * build-time pass and the runtime setColor() handle method so both derive the
 * palette identically. */
function paintFolder(card, hex) {
  const c = folderColors(hex);
  if (!c) return; // ignore a malformed color rather than paint rgb(NaN,...)
  // hexToRgb accepts a hash-less hex; the custom property needs the hash to be
  // a valid CSS color (and getColor() reads it back).
  card.style.setProperty('--fg-folder-bg', '#' + String(hex).trim().replace(/^#/, ''));
  card.style.setProperty('--fg-front', c.front);
  card.style.setProperty('--fg-front-solid', c.frontSolid);
  card.style.setProperty('--fg-label-on-color', c.label);
  const path = card.querySelector('.fg-folder path');
  if (path) path.setAttribute('fill', c.back);
}

/* Paint a CSS gradient across the folder's front panel, beneath the label and
 * any peek contents. A falsy gradient clears it. */
function paintGradient(card, gradient) {
  const front = card.querySelector('.fg-front');
  if (!front) return;
  let layer = front.querySelector('.fg-gradient');
  if (!gradient) {
    if (layer) layer.remove();
    card.classList.remove('fg-card--gradient');
    return;
  }
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'fg-gradient';
    layer.setAttribute('aria-hidden', 'true');
    front.insertBefore(layer, front.firstChild);
  }
  layer.style.background = gradient;
  card.classList.add('fg-card--gradient');
}

/* Built-in default content renderer. Accepts item.content (a Node or HTML
 * string) or item.src (an image). Consumers pass their own contentRenderer
 * (card, item, index) to hold arbitrary content - that's the whole point. */
function defaultContentRenderer(card, item /* , index */) {
  const wrap = document.createElement('div');
  wrap.className = 'fg-content';
  // Duck-type DOM nodes (nodeType) rather than `instanceof Node` - `Node`
  // isn't a global in every embedding (SSR shims, minimal DOM harnesses).
  if (item.content && typeof item.content === 'object' && typeof item.content.nodeType === 'number') {
    wrap.appendChild(item.content);
  } else if (typeof item.content === 'string') {
    wrap.innerHTML = item.content;
  } else if (item.src) {
    const img = document.createElement('img');
    img.className = 'fg-image';
    img.src = item.src;
    img.alt = item.label || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    wrap.appendChild(img);
  }
  card.appendChild(wrap);
}

export function createFolderGallery(root, options = {}) {
  if (!root || root.nodeType !== 1) throw new Error('createFolderGallery: a root element is required');

  // Re-init on the same root: tear the old instance down so it can't leak.
  const prior = INSTANCES.get(root);
  if (prior) prior();

  // Drop undefined values before merging: a wrapper passing an unset prop
  // (loop, scrollNav, ...) as `undefined` must NOT clobber the real default.
  const provided = {};
  for (const k in options) if (options[k] !== undefined) provided[k] = options[k];
  const opts = { ...DEFAULTS, ...provided };
  const items = Array.isArray(opts.items) ? opts.items : [];
  const n = items.length;
  const renderContent =
    typeof opts.contentRenderer === 'function' ? opts.contentRenderer : defaultContentRenderer;

  const reducedQuery =
    opts.reducedMotion === 'auto' && typeof matchMedia === 'function'
      ? matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  // `let` so an OS reduced-motion toggle after init re-syncs the JS motion
  // branches (fling short-circuit, stack tilt) with the CSS, which updates live.
  let reduced = opts.reducedMotion === 'force' || (reducedQuery ? reducedQuery.matches : false);

  let mode = MODE_WIDTHS[opts.mode] ? opts.mode : 'stack';
  let active = Math.min(Math.max(opts.defaultActiveIndex | 0, 0), Math.max(n - 1, 0));
  let scrollCooldown = false;
  let scrollAccum = 0;

  /* ── Listener bookkeeping for destroy() ── */
  const cleanups = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); cleanups.push(() => el.removeEventListener(ev, fn, o)); };
  const emit = (name, detail) => root.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
  let destroyed = false;

  // Tracked timers/frames so teardown() can cancel anything the fling
  // choreography or the resize debounce has in flight (they mutate layout).
  const timers = new Set();
  const rafs = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const frame = (fn) => { const id = requestAnimationFrame(() => { rafs.delete(id); fn(); }); rafs.add(id); return id; };

  /* ── Build own DOM (no page scaffold assumed) ── */
  root.classList.add('fg-root');
  root.setAttribute('data-fg-mode', mode);
  root.setAttribute('data-fg-peek', PEEK_MODES.has(opts.peek) ? opts.peek : 'hover');
  root.setAttribute('data-fg-drag', DRAG_MODES.has(opts.drag) ? opts.drag : 'fling');
  // Carry an explicit reducedMotion choice to the stylesheet, which otherwise
  // only knows the OS setting: 'force' shortens transitions regardless of it,
  // 'off' keeps them regardless of it. 'auto' leaves the media query in charge.
  if (opts.reducedMotion === 'force') root.setAttribute('data-fg-motion', 'reduce');
  else if (opts.reducedMotion === 'off') root.setAttribute('data-fg-motion', 'full');
  const scene = document.createElement('div');
  scene.className = 'fg-scene';
  scene.setAttribute('role', 'listbox');
  scene.setAttribute('aria-label', opts.label);
  scene.setAttribute('aria-roledescription', 'folder gallery');
  const dotsEl = document.createElement('div');
  dotsEl.className = 'fg-dots';
  dotsEl.setAttribute('role', 'tablist');
  const live = document.createElement('div');
  live.className = 'fg-sr-only';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  root.append(scene, dotsEl, live);

  function teardown() {
    if (destroyed) return;
    destroyed = true;
    timers.forEach(clearTimeout); timers.clear();
    rafs.forEach(cancelAnimationFrame); rafs.clear();
    cleanups.forEach((fn) => fn());
    cleanups.length = 0;
    root.replaceChildren();
    root.classList.remove('fg-root');
    root.removeAttribute('data-fg-mode');
    root.removeAttribute('data-fg-peek');
    root.removeAttribute('data-fg-drag');
    root.removeAttribute('data-fg-motion');
    INSTANCES.delete(root);
  }

  // A throw while building (a bad item, a failing contentRenderer) must not
  // strand a half-built root with its classes and children but no teardown.
  const guardBuild = (fn) => { try { return fn(); } catch (err) { teardown(); throw err; } };

  if (n === 0) {
    // Full no-op surface so an empty gallery matches the handle type: calling
    // any method (setColor, getItems, ...) is safe rather than a TypeError.
    const noop = () => {};
    INSTANCES.set(root, teardown);
    return {
      next: noop, prev: noop, goTo: noop, setMode: noop, setPeek: noop,
      setColor: noop, setGradient: noop,
      getActiveIndex: () => -1, getMode: () => mode,
      getPeek: () => root.getAttribute('data-fg-peek'),
      getColor: () => undefined, getGradient: () => undefined, getItems: () => [],
      destroy: teardown,
    };
  }

  /* ── Normalized transform - identical function list for every mode ── */
  function setCardTransform(card, { x, y, z, rx, ry, s, zIndex, opacity, isActive }) {
    /* A card mid-throw owns its own motion: layout updates its role
       (selection, stacking) but leaves transform and opacity to the fling,
       so the pile can shuffle immediately while the thrown folder finishes
       its flight. The fling handler relayouts it once it has faded out. */
    if (!card.classList.contains('fg-card--flung')) {
      card.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${s})`;
      card.style.opacity = String(opacity);
    }
    // transform-origin: center bottom is set once in CSS on .fg-card.
    card.style.zIndex = String(zIndex);
    card.setAttribute('aria-selected', isActive ? 'true' : 'false');
    card.classList.toggle('is-active', isActive);
  }

  /* ── Build cards ── */
  const cardEls = guardBuild(() => items.map((item, i) => {
    const card = document.createElement('div');
    card.className = 'fg-card';
    card.tabIndex = i === active ? 0 : -1; // roving tabindex
    card.setAttribute('role', 'option');
    card.setAttribute('aria-label', item.label || `Item ${i + 1}`);
    card.setAttribute('aria-setsize', String(n));
    card.setAttribute('aria-posinset', String(i + 1));
    card.setAttribute('data-fg-index', String(i)); // lets consumers target one folder in CSS/JS

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'fg-folder');
    svg.setAttribute('viewBox', '0 0 480 342');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', opts.folderPath);
    path.setAttribute('fill', 'var(--fg-folder-bg)');
    svg.appendChild(path);

    card.appendChild(svg);

    renderContent(card, item, i);

    const front = document.createElement('div');
    front.className = 'fg-front';
    /* Decal: the photo prints on the folder's FRONT PANEL. The back and tab
       keep their color, so the folder stays a folder: colored tabs in the
       stack, a real material boundary at the front's lip. */
    if (item.decal) {
      card.classList.add('fg-card--decal');
      const photo = document.createElement('img');
      photo.className = 'fg-decal';
      photo.src = item.decal;
      photo.alt = '';
      photo.loading = 'lazy';
      photo.decoding = 'async';
      front.appendChild(photo);
    }
    if (item.label) {
      const label = document.createElement('div');
      label.className = 'fg-label';
      label.textContent = item.label;
      front.appendChild(label);
    }
    card.appendChild(front);

    // Palette + optional gradient front (both derive from item; paintFolder
    // needs the SVG path in place, so it runs after the folder is assembled).
    if (item.color) paintFolder(card, item.color);
    if (item.gradient) paintGradient(card, item.gradient);

    scene.appendChild(card);
    return card;
  }));

  /* ── Dots ── */
  const dots = cardEls.map((_, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'fg-dot';
    dot.setAttribute('role', 'tab');
    dot.setAttribute('aria-label', items[i].label || `Go to ${i + 1}`);
    on(dot, 'click', () => goTo(i));
    dotsEl.appendChild(dot);
    return dot;
  });

  /* ── Layouts ── */
  // Grid renders each folder at its true cell width (not a full-scene card
  // scaled down), so absolute-unit content stays crisp and legible. Stack and
  // carousel use the full scene width, so they clear any grid width first.
  const clearGridWidth = (card) => { if (card.style.width) card.style.width = ''; };

  function layoutStack() {
    scene.style.height = '';
    cardEls.forEach((card, i) => {
      clearGridWidth(card);
      const behind = (i - active + n) % n;
      if (behind === 0) {
        setCardTransform(card, { x: 0, y: 100, z: 20, rx: 0, ry: 0, s: 1, zIndex: n + 1, opacity: 1, isActive: true });
        return;
      }
      const safeN = Math.max(n - 1, 1);
      const tz = -behind * 25 - behind * behind * 3;
      const rx = reduced ? 0 : -behind * 3;
      const ty = 100 - behind * 28 - behind * behind * 2;
      const sc = 1 - behind * 0.06 - (behind / safeN) * (behind / safeN) * 0.04;
      setCardTransform(card, { x: 0, y: ty, z: tz, rx, ry: 0, s: Math.max(sc, 0.5), zIndex: n - behind, opacity: 1 - behind * 0.08, isActive: false });
    });
  }
  function layoutGrid() {
    const sceneW = scene.clientWidth || MODE_WIDTHS.grid;
    const gap = Number.isFinite(opts.grid && opts.grid.gap) ? opts.grid.gap : 16;
    // A pinned column count wins; otherwise two columns on narrow scenes (so
    // folders stay tappable) or for small sets, three otherwise.
    // A non-finite pin (NaN, Infinity, a non-numeric string) would make every
    // cell width NaN, so it falls back to the heuristic like an unset value.
    const pinned = Number(opts.grid && opts.grid.columns);
    const cols = Math.max(1, Math.round(
      Number.isFinite(pinned) && pinned ? pinned : sceneW < 520 ? 2 : n <= 4 ? 2 : 3
    ));
    // Each card is sized to its cell and rendered at scale 1 (no shrink-to-blur),
    // so the folder art and any content inside read at their true size.
    const cellW = (sceneW - (cols - 1) * gap) / cols;
    const cellH = cellW * (2 / 3);
    const rows = Math.ceil(n / cols);
    cardEls.forEach((card, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const itemsInRow = Math.min(cols, n - row * cols);
      const rowW = itemsInRow * cellW + (itemsInRow - 1) * gap;
      const rowStartX = (sceneW - rowW) / 2;
      const x = rowStartX + col * (cellW + gap);
      const y = row * (cellH + gap);
      card.style.width = cellW + 'px';
      setCardTransform(card, { x, y, z: 0, rx: 0, ry: 0, s: 1, zIndex: i === active ? 2 : 1, opacity: 1, isActive: i === active });
    });
    scene.style.height = rows * cellH + (rows - 1) * gap + 'px';
  }
  function layoutCarousel() {
    const sceneW = scene.clientWidth || MODE_WIDTHS.carousel;
    const cardW = sceneW;
    const cardH = cardW * (2 / 3);
    cardEls.forEach(clearGridWidth);
    const activeSc = 0.62;
    const activeW = cardW * activeSc;
    const sceneH = Math.max(cardH * activeSc + 40, 180);
    scene.style.height = sceneH + 'px';
    const offsetStep = Math.min(130, (sceneW - activeW) / 4);
    cardEls.forEach((card, i) => {
      let offset = i - active;
      if (n > 2 && offset > Math.floor(n / 2)) offset -= n;
      if (n > 2 && offset < -Math.floor(n / 2)) offset += n;
      const sc = Math.max(activeSc - Math.abs(offset) * 0.06, 0.28);
      const z = -Math.abs(offset) * 50;
      const op = Math.max(1 - Math.abs(offset) * 0.25, 0.15);
      const tx = sceneW / 2 + offset * offsetStep - cardW / 2;
      const ty = sceneH - 20 - cardH;
      setCardTransform(card, { x: tx, y: ty, z, rx: 0, ry: 0, s: sc, zIndex: n - Math.abs(offset), opacity: op, isActive: offset === 0 });
    });
  }
  // Scene width tracks the active mode so the layout math (which assumes the
  // mode's logical width) matches the actually-rendered card width. Layouts
  // then read scene.clientWidth, so everything stays self-consistent at any
  // size (the stylesheet also caps the scene at its container's width).
  function sizeScene() {
    scene.style.width = `min(${MODE_WIDTHS[mode]}px, 92vw)`;
  }
  let laidOutWidth = -1; // scene width the current layout was computed for
  function applyLayout() {
    sizeScene();
    (mode === 'grid' ? layoutGrid : mode === 'carousel' ? layoutCarousel : layoutStack)();
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === active);
      d.setAttribute('aria-selected', i === active ? 'true' : 'false');
    });
    cardEls.forEach((c, i) => { c.tabIndex = i === active ? 0 : -1; });
    const cur = items[active];
    live.textContent = cur && cur.label ? `${active + 1} of ${n}: ${cur.label}` : `${active + 1} of ${n}`;
    // Read last, on purpose: measuring before the transforms are written would
    // flush the cards' untransformed first style and make them animate in from
    // a flat pile on creation.
    laidOutWidth = scene.clientWidth;
  }

  /* ── Navigation ── */
  function goTo(i) {
    if (destroyed) return;
    // Coerce first: an unvalidated NaN/undefined would set active to NaN and
    // blank every card (translate3d(NaNpx,...)) plus emit index: NaN.
    const t = Number.isFinite(+i) ? Math.trunc(+i) : active;
    const next = opts.loop ? ((t % n) + n) % n : Math.min(Math.max(t, 0), n - 1);
    if (next === active) return;
    active = next;
    applyLayout();
    emit('fg-activechange', { index: active, item: items[active] });
    if (typeof opts.onActiveChange === 'function') opts.onActiveChange(active, items[active]);
  }
  function select(i) {
    if (destroyed) return;
    emit('fg-select', { index: i, item: items[i] });
    if (typeof opts.onSelect === 'function') opts.onSelect(items[i], i);
  }
  function setMode(m) {
    if (destroyed || m === mode || !MODE_WIDTHS[m]) return;
    mode = m;
    root.setAttribute('data-fg-mode', mode);
    applyLayout();
    emit('fg-modechange', { mode });
  }
  function setPeek(p) {
    if (destroyed || !PEEK_MODES.has(p) || p === root.getAttribute('data-fg-peek')) return;
    root.setAttribute('data-fg-peek', p);
    emit('fg-peekchange', { peek: p });
  }

  /* ── Interaction ── */
  const dragEnabled = opts.drag !== 'off';
  let suppressClick = false; // a real drag eats the click that follows pointerup

  cardEls.forEach((card, i) => {
    on(card, 'click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      // A click on a link/button inside the folder is that control's click
      // (keyboard activation arrives here as a click too), not a selection.
      if (within(e.target, INTERACTIVE)) return;
      i === active ? select(i) : goTo(i);
    });
    on(card, 'keydown', (e) => {
      // Only keys pressed on the card itself: Enter/Space on a button or link
      // inside the folder belongs to that control.
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); }
    });
  });
  /* Arrow keys work two ways, matching the reference implementation:
     1. Focus already inside the gallery (Tab to a card/dot) - bubbles here
        and re-focuses the new active card, standard roving-tabindex UX.
     2. Mouse hovering the gallery, focus anywhere else on the page - a
        document-level listener picks it up. Without this route, arrow
        keys only work AFTER a click puts focus on a card - and a click is
        also what fires onSelect, which in real use is often a link. Making
        keyboard nav depend on that first click means the only way to
        "activate" arrows is to risk navigating away. Hover is enough. */
  function handleArrowKeys(e) {
    // Already handled (the scene listener ran, and the same event is now
    // bubbling to the document listener): one key press is one step.
    if (e.defaultPrevented) return false;
    // Modified arrows are browser/OS shortcuts (Alt+Left is Back).
    if (e.altKey || e.ctrlKey || e.metaKey) return false;
    // Caret movement inside a text field in a folder stays in the field.
    if (within(e.target, TEXT_ENTRY)) return false;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); goTo(active + 1); return true; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goTo(active - 1); return true; }
    if (e.key === 'Home') { e.preventDefault(); goTo(0); return true; }
    if (e.key === 'End') { e.preventDefault(); goTo(n - 1); return true; }
    return false;
  }
  on(scene, 'keydown', (e) => { if (handleArrowKeys(e)) cardEls[active].focus(); });
  on(dotsEl, 'keydown', (e) => { if (handleArrowKeys(e)) cardEls[active].focus(); });

  let hovered = false;
  on(root, 'mouseenter', () => { hovered = true; });
  on(root, 'mouseleave', () => { hovered = false; });
  on(document, 'keydown', (e) => {
    if (!hovered) return;
    // Don't hijack arrows if focus is on an interactive control outside
    // the gallery (nav link, a form field elsewhere on the page).
    const ae = document.activeElement;
    if (ae && ae !== document.body && !root.contains(ae)) return;
    handleArrowKeys(e); // no forced focus - the user hasn't tabbed in
  });

  if (opts.scrollNav) {
    /* Bound to root, not just the scene box: root is the widget's full
       footprint (scene + dots), so wheel events over the dots row or any
       gap the consumer's own layout leaves around the gallery still cycle
       it, instead of requiring the pointer over the exact folder art. */
    on(root, 'wheel', (e) => {
      if (mode === 'grid') return;
      if (e.ctrlKey) return; // pinch-zoom on a trackpad arrives as ctrl+wheel
      const atStart = !opts.loop && active === 0 && e.deltaY < 0;
      const atEnd = !opts.loop && active === n - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      if (scrollCooldown) return;
      scrollAccum += e.deltaY;
      if (Math.abs(scrollAccum) >= SCROLL_THRESHOLD) {
        const dir = scrollAccum > 0 ? 1 : -1;
        scrollAccum = 0;
        scrollCooldown = true;
        goTo(active + dir);
        later(() => { scrollCooldown = false; scrollAccum = 0; }, SCROLL_COOLDOWN[mode] || 300);
      }
    }, { passive: false });
  }

  /* Dominant-axis swipe: up or left advances, down or right goes back.
     Horizontal is the natural phone gesture in carousel; vertical matches
     the wheel direction on the stack. Both work everywhere. */
  let touchStartX = 0;
  let touchStartY = 0;
  on(scene, 'touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  on(scene, 'touchend', (e) => {
    // In stack mode the pointer-based drag below owns the gesture; letting
    // both fire would advance twice per swipe.
    if (dragEnabled && mode === 'stack') return;
    // Grid has no "next" to swipe to: a swipe over it is the page scrolling,
    // and must not silently move the selection (the wheel skips grid too).
    if (mode === 'grid') return;
    const dx = touchStartX - e.changedTouches[0].clientX;
    const dy = touchStartY - e.changedTouches[0].clientY;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 40) return;
    const dir = ax > ay ? (dx > 0 ? 1 : -1) : (dy > 0 ? 1 : -1);
    goTo(active + dir);
  }, { passive: true });

  /* ── Drag: grab the active folder and throw it (stack mode) ──
     Pointer Events give one code path for mouse, touch, and pen. The
     gesture constants come from the folder-deck prototype this feature is
     ported from: rotation follows the drag at 0.04deg/px, a release past
     90px of travel (or a genuine throw, over 0.5px/ms) flings the folder
     off along the dominant axis and advances; anything shorter springs
     back into the pile on the card's own transition. Direction keeps the
     swipe semantics: left or up is next, right or down is previous. */
  if (dragEnabled) {
    const DRAG_ROT = 0.04;
    const FLING_DIST = 90;
    const FLING_VEL = 0.5;
    const TAP_SLOP = 6;
    let dragCard = null;
    let dragPointer;
    let dragBase = '';
    let startPX = 0, startPY = 0, dragDX = 0, dragDY = 0;
    let lastX = 0, lastY = 0, lastT = 0, velX = 0, velY = 0;

    on(scene, 'pointerdown', (e) => {
      if (mode !== 'stack') return;
      if (dragCard) return; // a second finger must not restart the gesture
      if (e.button !== undefined && e.button !== 0) return;
      const card = e.target && e.target.closest ? e.target.closest('.fg-card') : null;
      if (!card || !card.classList.contains('is-active')) return;
      if (within(e.target, INTERACTIVE)) return; // links/buttons in the folder stay clickable
      dragCard = card;
      dragPointer = e.pointerId;
      dragBase = card.style.transform;
      startPX = e.clientX; startPY = e.clientY;
      dragDX = 0; dragDY = 0;
      lastX = e.clientX; lastY = e.clientY;
      lastT = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      velX = 0; velY = 0;
      card.classList.add('fg-card--dragging');
      if (card.setPointerCapture && e.pointerId !== undefined) {
        try { card.setPointerCapture(e.pointerId); } catch (_) { /* jsdom / detached */ }
      }
    });
    // Only the pointer that grabbed the folder moves or releases it.
    const otherPointer = (e) => dragPointer !== undefined && e.pointerId !== undefined && e.pointerId !== dragPointer;
    on(window, 'pointermove', (e) => {
      if (!dragCard || otherPointer(e)) return;
      dragDX = e.clientX - startPX;
      dragDY = e.clientY - startPY;
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const dt = Math.max(now - lastT, 1);
      velX = (e.clientX - lastX) / dt;
      velY = (e.clientY - lastY) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      // translateZ lifts the grabbed folder clear of every plane in the
      // pile (tilted tops can poke past the active card's resting depth)
      // and reads as physically picking it up.
      dragCard.style.transform = `${dragBase} translate3d(${dragDX}px, ${dragDY}px, 40px) rotate(${(dragDX * DRAG_ROT).toFixed(2)}deg)`;
    });
    const endDrag = (e) => {
      if (!dragCard || otherPointer(e)) return;
      const card = dragCard;
      dragCard = null;
      card.classList.remove('fg-card--dragging');
      const dist = Math.hypot(dragDX, dragDY);
      if (dist < TAP_SLOP) { card.style.transform = dragBase; return; } // a tap: the click handler owns it
      suppressClick = true;
      const horizontal = Math.abs(dragDX) >= Math.abs(dragDY);
      const flung = dist > FLING_DIST || Math.hypot(velX, velY) > FLING_VEL;
      const dir = horizontal ? (dragDX > 0 ? -1 : 1) : (dragDY > 0 ? -1 : 1);
      const target = active + dir;
      const blocked = !opts.loop && (target < 0 || target > n - 1);
      if (!flung || blocked) { card.style.transform = dragBase; return; } // spring back into the pile
      const semantic = dir > 0 ? 'next' : 'prev';
      emit('fg-flingstart', { index: active, direction: semantic });
      if (reduced) { goTo(target); emit('fg-flingend', { index: target, direction: semantic }); return; }
      const offX = horizontal ? Math.sign(dragDX) * Math.max(window.innerWidth * 0.7, 480) : dragDX * 3;
      const offY = horizontal ? dragDY * 3 : Math.sign(dragDY) * Math.max(window.innerHeight * 0.7, 480);
      /* Choreography: the pile answers the throw IMMEDIATELY (goTo below;
         layout skips the flung card), while the thrown folder finishes its
         own flight - a longer, momentum-eased sail that fades over 340ms.
         Once it is fully invisible, it re-enters by DROPPING IN from above
         its new slot: never straight from off-screen, which would cross
         the other folders' 3D planes and slice them visibly. */
      card.classList.add('fg-card--flung');
      card.style.transform = `${dragBase} translate3d(${offX}px, ${offY}px, 40px) rotate(${Math.sign(dragDX || 1) * 18}deg)`;
      card.style.opacity = '0';
      goTo(target); // shuffle starts now; the flung card is exempt from this relayout
      later(() => {
        card.classList.add('fg-card--snap');
        card.classList.remove('fg-card--flung');
        applyLayout(); // now it takes its slot transform (invisible, transitions off)
        const slot = card.style.transform;
        const slotOpacity = card.style.opacity;
        card.style.transform = `${slot} translate3d(0, -90px, 0)`;
        card.style.opacity = '0';
        /* Phase boundary via double rAF, NOT a synchronous reflow flush:
           WebKit does not treat forced reflows as transition boundaries and
           will compute the transition from the last PAINTED state (the
           fling-off position), which flashes the card across the pile.
           Painting one real frame at the staging point (invisible,
           transitions off) gives every engine the same before-state. */
        frame(() => frame(() => {
          card.classList.remove('fg-card--snap');
          card.classList.add('fg-card--entering'); // quicker settle curve for the drop
          card.style.transform = slot;             // descend into the pile
          card.style.opacity = slotOpacity;
          later(() => {
            card.classList.remove('fg-card--entering');
            emit('fg-flingend', { index: target, direction: semantic });
          }, 700);
        }));
      }, 400); // after the 340ms flung fade, with margin: never snap a visible card
    };
    on(window, 'pointerup', endDrag);
    on(window, 'pointercancel', endDrag);
  }

  /* Relayout when the scene's width changes. The scene is capped by its
     container (max-width: 100% in the stylesheet), so that is not only a
     viewport resize: a sidebar opening, a tab becoming visible, or a parent
     animating all change it. ResizeObserver sees every case; the debounced
     window listener is the fallback where it does not exist. The relayout is
     deferred a frame because it writes the scene's height, and resizing the
     observed element inside its own callback trips the observer's loop guard. */
  if (typeof ResizeObserver === 'function') {
    let pending = false;
    const ro = new ResizeObserver(() => {
      if (pending || scene.clientWidth === laidOutWidth) return;
      pending = true;
      frame(() => { pending = false; if (scene.clientWidth !== laidOutWidth) applyLayout(); });
    });
    ro.observe(scene);
    cleanups.push(() => ro.disconnect());
  } else {
    let resizeTimer;
    on(window, 'resize', () => { clearTimeout(resizeTimer); timers.delete(resizeTimer); resizeTimer = later(applyLayout, 150); });
  }

  // Keep `reduced` in sync if the OS setting changes while mounted (the CSS
  // updates live; this re-runs the JS motion branches to match).
  if (reducedQuery && reducedQuery.addEventListener) {
    on(reducedQuery, 'change', (e) => { if (!destroyed) { reduced = e.matches; applyLayout(); } });
  }

  applyLayout();

  /* ── Public handle ── */
  const handle = {
    next: () => goTo(active + 1),
    prev: () => goTo(active - 1),
    goTo,
    setMode,
    setPeek,
    setColor: (i, hex) => { const card = cardEls[i]; if (card && !destroyed) paintFolder(card, hex); },
    setGradient: (i, gradient) => { const card = cardEls[i]; if (card && !destroyed) paintGradient(card, gradient); },
    getActiveIndex: () => active,
    getMode: () => mode,
    getPeek: () => root.getAttribute('data-fg-peek'),
    getColor: (i) => { const card = cardEls[i]; return card ? card.style.getPropertyValue('--fg-folder-bg') || undefined : undefined; },
    getGradient: (i) => {
      const layer = cardEls[i] && cardEls[i].querySelector('.fg-gradient');
      return layer ? layer.style.background || undefined : undefined;
    },
    getItems: () => items.slice(),
    destroy: teardown,
  };
  INSTANCES.set(root, teardown);
  return handle;
}

export default createFolderGallery;
