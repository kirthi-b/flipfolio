import type { ForwardRefExoticComponent, HTMLAttributes, RefAttributes } from 'react';
import type { FolderItem, GalleryMode, PeekMode, DragMode, FolderGalleryOptions, FolderGalleryHandle } from './index.js';

/** What a `ref` on `<FolderGallery>` exposes: the core handle minus
 *  `destroy()` (React owns the lifecycle). */
export type FolderGalleryRef = Omit<FolderGalleryHandle, 'destroy'>;

/** Gallery props, plus any attribute of the root `<div>` (`id`, `className`,
 *  `style`, `data-*`, `aria-*`, ...). */
export interface FolderGalleryProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onSelect'> {
  items: FolderItem[];
  mode?: GalleryMode;
  peek?: PeekMode;
  drag?: DragMode;
  contentRenderer?: FolderGalleryOptions['contentRenderer'];
  onSelect?: (item: FolderItem, index: number) => void;
  onActiveChange?: (index: number, item: FolderItem) => void;
  onModeChange?: (mode: GalleryMode) => void;
  onPeekChange?: (peek: PeekMode) => void;
  onFlingStart?: (index: number, direction: 'next' | 'prev') => void;
  onFlingEnd?: (index: number, direction: 'next' | 'prev') => void;
  folderPath?: string;
  loop?: boolean;
  scrollNav?: boolean;
  reducedMotion?: 'auto' | 'off' | 'force';
  defaultActiveIndex?: number;
  label?: string;
  grid?: FolderGalleryOptions['grid'];
}

export declare const FolderGallery: ForwardRefExoticComponent<FolderGalleryProps & RefAttributes<FolderGalleryRef>>;
export default FolderGallery;
