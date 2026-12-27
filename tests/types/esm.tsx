// Type-level smoke test of the published entry points, resolved through the
// package's own "exports" (self-reference) exactly as an ESM consumer would.
import { createRef } from 'react';
import createFolderGallery, { FOLDER_PATHS, type FolderGalleryHandle, type FolderItem } from 'flipfolio';
import { defineFolderGallery, FolderGalleryElement } from 'flipfolio/element';
import { FolderGallery, type FolderGalleryRef } from 'flipfolio/react';
import { FolderGallery as VueFolderGallery, type FolderGalleryExpose } from 'flipfolio/vue';

const items: FolderItem[] = [{ label: 'One', color: '#2a3a3a', anything: 1 }];

const handle: FolderGalleryHandle = createFolderGallery(document.body, {
  items,
  mode: 'grid',
  grid: { columns: 3, gap: 12 },
  folderPath: FOLDER_PATHS.tray,
  onSelect: (item, index) => { item.label; index.toFixed(); },
  onActiveChange: (index, item) => { index.toFixed(); item.label; },
});
handle.setColor(0, '#fff');
// @ts-expect-error not a mode
handle.setMode('shelf');

const El: typeof FolderGalleryElement = defineFolderGallery();
const el = new El();
el.items = items;
el.onActiveChange = (index) => { index.toFixed(); };

const ref = createRef<FolderGalleryRef>();
export const react = (
  <FolderGallery
    ref={ref}
    items={items}
    grid={{ columns: 2 }}
    id="gallery"
    data-testid="g"
    aria-describedby="x"
    className="c"
    style={{ margin: 0 }}
    onSelect={(item, index) => { item.label; index.toFixed(); }}
    onActiveChange={(index) => { index.toFixed(); }}
  />
);
ref.current?.next();
// @ts-expect-error React owns the lifecycle
ref.current?.destroy();
// @ts-expect-error items is required
export const missing = <FolderGallery />;

export const vue: typeof VueFolderGallery = VueFolderGallery;
export const exposed = (x: FolderGalleryExpose) => x.getActiveIndex().toFixed();

// Vue: props and emits are checked when the component is rendered with h().
import { h } from 'vue';
export const vnode = h(VueFolderGallery, {
  items,
  grid: { columns: 2 },
  onSelect: (item, index) => { item.label; index.toFixed(); },
  onActiveChange: (index) => { index.toFixed(); },
});
// @ts-expect-error not a mode
export const badVnode = h(VueFolderGallery, { mode: 'shelf' });
