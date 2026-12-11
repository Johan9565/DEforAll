import type { Editor } from '@tiptap/core';
import { optimizeImage } from './imageOptimizer';

export interface ImageInsertLimits {
  maxWidth: number;
  maxHeight: number;
}

export interface PreparedImage {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export interface ImageInsertAttrs {
  src: string;
  alt?: string;
  width?: number;
  height?: number;
  alignment?: 'left' | 'center' | 'right';
  wrap?: 'none' | 'left' | 'right';
}

const MIN_DIMENSION = 32;

function measureImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (width: number, height: number) => {
      if (done) return;
      done = true;
      resolve({
        width: Number.isFinite(width) && width > 0 ? width : 600,
        height: Number.isFinite(height) && height > 0 ? height : 400,
      });
    };
    img.onload = () => finish(img.naturalWidth, img.naturalHeight);
    img.onerror = () => finish(600, 400);
    window.setTimeout(() => finish(img.naturalWidth, img.naturalHeight), 8000);
    img.src = src;
  });
}

function clampToPage(
  width: number,
  height: number,
  limits: ImageInsertLimits,
): { width: number; height: number } {
  const maxWidth = Math.max(MIN_DIMENSION, Math.floor(limits.maxWidth));
  const maxHeight = Math.max(MIN_DIMENSION, Math.floor(limits.maxHeight));
  const naturalWidth = Math.max(MIN_DIMENSION, width);
  const naturalHeight = Math.max(MIN_DIMENSION, height);
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(MIN_DIMENSION, Math.round(naturalWidth * scale)),
    height: Math.max(MIN_DIMENSION, Math.round(naturalHeight * scale)),
  };
}

/** Optimize an image and constrain it to the printable page body. */
export async function prepareImage(
  source: File | Blob | string,
  limits: ImageInsertLimits,
  alt = '',
): Promise<PreparedImage> {
  const optimized = await optimizeImage(source, {
    maxWidth: Math.max(1600, Math.ceil(limits.maxWidth * 2)),
    maxHeight: Math.max(1600, Math.ceil(limits.maxHeight * 2)),
  });
  const natural = await measureImage(optimized.dataUrl);
  const size = clampToPage(natural.width, natural.height, limits);
  return {
    src: optimized.dataUrl,
    width: size.width,
    height: size.height,
    alt,
  };
}

/** Constrain an already-inserted image source (URL, data URI, editor output). */
export async function prepareImageSource(
  src: string,
  limits: ImageInsertLimits,
  alt = '',
): Promise<PreparedImage> {
  const natural = await measureImage(src);
  const size = clampToPage(natural.width, natural.height, limits);
  return { src, width: size.width, height: size.height, alt };
}

export function fileAltName(file: File): string {
  return file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
}

/** Insert one or more prepared images as block nodes in a single transaction. */
export function insertPreparedImages(
  editor: Editor,
  images: Array<PreparedImage & { alignment?: 'left' | 'center' | 'right'; wrap?: 'none' | 'left' | 'right' }>,
  atPos?: number,
): boolean {
  if (images.length === 0 || editor.isDestroyed) return false;
  const nodes = images.map((image) => ({
    type: 'image',
    attrs: {
      src: image.src,
      alt: image.alt,
      width: image.width,
      height: image.height,
      alignment: image.alignment ?? 'center',
      wrap: image.wrap ?? 'none',
    },
  }));
  const pos =
    typeof atPos === 'number'
      ? atPos
      : editor.state.selection.from;
  const inserted = editor
    .chain()
    .focus()
    .insertContentAt(pos, nodes)
    .run();
  if (inserted) {
    try {
      editor.commands.setNodeSelection(Math.min(pos, editor.state.doc.content.size));
    } catch {
      // Multiple images: leave the caret after the inserted block.
    }
  }
  return inserted;
}

/** JSON nodes without touching the current selection (for toolbar commands). */
export function preparedImageNode(image: PreparedImage, attrs: Partial<ImageInsertAttrs> = {}) {
  return {
    type: 'image',
    attrs: {
      src: image.src,
      alt: image.alt,
      width: image.width,
      height: image.height,
      alignment: 'center',
      wrap: 'none',
      ...attrs,
    },
  };
}
