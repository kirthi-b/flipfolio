import type { DefineComponent } from 'vue';
import type { FolderItem, GalleryMode, PeekMode, DragMode, FolderGalleryOptions, FolderGalleryHandle } from './index.js';

export interface FolderGalleryProps {
  items?: FolderItem[];
  mode?: GalleryMode;
  peek?: PeekMode;
  drag?: DragMode;
  contentRenderer?: FolderGalleryOptions['contentRenderer'];
  folderPath?: string;
  loop?: boolean | undefined;
  scrollNav?: boolean | undefined;
  reducedMotion?: 'auto' | 'off' | 'force';
  defaultActiveIndex?: number;
  label?: string;
  grid?: FolderGalleryOptions['grid'];
}

/** Event name -> listener signature. Keys are camelCase so Vue's types map
 *  them to `onActiveChange` etc.; templates use `@active-change` as usual. */
export type FolderGalleryEmits = {
  select: (item: FolderItem, index: number) => void;
  activeChange: (index: number, item: FolderItem) => void;
  modeChange: (mode: GalleryMode) => void;
  peekChange: (peek: PeekMode) => void;
  flingStart: (index: number, direction: 'next' | 'prev') => void;
  flingEnd: (index: number, direction: 'next' | 'prev') => void;
};

/** The methods exposed via a template ref (`ref="gallery"`). */
export type FolderGalleryExpose = Pick<
  FolderGalleryHandle,
  | 'next'
  | 'prev'
  | 'goTo'
  | 'setMode'
  | 'setPeek'
  | 'setColor'
  | 'setGradient'
  | 'getActiveIndex'
  | 'getMode'
  | 'getPeek'
  | 'getColor'
  | 'getGradient'
  | 'getItems'
>;

export declare const FolderGallery: DefineComponent<
  FolderGalleryProps,
  FolderGalleryExpose,
  {},
  {},
  {},
  {},
  {},
  FolderGalleryEmits
>;
export default FolderGallery;
