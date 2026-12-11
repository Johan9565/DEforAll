import type { PageConfig, PageMargins, PageOrientation, PageSize } from '../types';

/** Single source of truth for the visual gap between virtual sheets. */
export const DEFAULT_PAGE_GAP_PX = 24;

export interface PageMetrics {
  pageSize: PageSize;
  pageWidthPx: number;
  pageHeightPx: number;
  marginPx: number;
  bodyHeightPx: number;
  bodyWidthPx: number;
  gapPx: number;
  marginJump: number;
  orientation: PageOrientation;
  margins: PageMargins;
}

interface PageBox {
  width: number;
  height: number;
  marginPx: number;
}

const pageBoxCache = new Map<string, PageBox>();

/**
 * Page box dimensions for a size/orientation pair. The CSS probe runs once per
 * pair: measurement used to append a `.cde-measure` node on every call, which
 * forced a synchronous reflow inside the pagination loop.
 */
function measurePageBox(pageSize: PageSize, orientation: PageOrientation): PageBox {
  const key = `${pageSize}|${orientation}`;
  const cached = pageBoxCache.get(key);
  if (cached) return cached;

  let width = pageSize === 'a4' ? 794 : 816;
  let height = pageSize === 'a4' ? 1123 : 1056;
  let marginPx = 96;
  let measured = false;

  if (typeof document !== 'undefined' && document.body) {
    const probe = document.createElement('div');
    probe.className = `cde-measure cde-measure--${pageSize}`;
    probe.innerHTML =
      '<div class="cde-measure__page"><div class="cde-measure__margin"></div></div>';
    probe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(probe);

    const pageBox = probe.querySelector<HTMLElement>('.cde-measure__page');
    const marginBox = probe.querySelector<HTMLElement>('.cde-measure__margin');

    if (pageBox && pageBox.offsetWidth > 0) {
      width = pageBox.offsetWidth;
      measured = true;
    }
    if (pageBox && pageBox.offsetHeight > 0) height = pageBox.offsetHeight;
    if (marginBox && marginBox.offsetHeight > 0) marginPx = marginBox.offsetHeight;

    probe.remove();
  }

  if (orientation === 'landscape') [width, height] = [height, width];

  const box = { width, height, marginPx };
  // Never cache the fallback: if the page CSS loads after this call the next
  // measurement must be able to pick it up.
  if (measured) pageBoxCache.set(key, box);
  return box;
}

/** Drop cached page measurements (e.g. after changing the host's page CSS). */
export function resetPageMetricsCache(): void {
  pageBoxCache.clear();
}

export function measurePageMetrics(
  pageSize: PageSize,
  gapPx = DEFAULT_PAGE_GAP_PX,
  orientation: PageOrientation = 'portrait',
  margins?: PageMargins,
): PageMetrics {
  const box = measurePageBox(pageSize, orientation);
  const resolvedMargins = margins ?? {
    top: box.marginPx,
    right: box.marginPx,
    bottom: box.marginPx,
    left: box.marginPx,
  };
  const bodyHeightPx = Math.max(1, box.height - resolvedMargins.top - resolvedMargins.bottom);
  const bodyWidthPx = Math.max(1, box.width - resolvedMargins.left - resolvedMargins.right);

  return {
    pageSize,
    pageWidthPx: box.width,
    pageHeightPx: box.height,
    marginPx: resolvedMargins.top,
    bodyHeightPx,
    bodyWidthPx,
    gapPx,
    marginJump: resolvedMargins.top + resolvedMargins.bottom + gapPx,
    orientation,
    margins: resolvedMargins,
  };
}

export function resolvePageMetrics(
  baseMetrics: PageMetrics,
  config?: PageConfig,
  gapPx = DEFAULT_PAGE_GAP_PX,
): PageMetrics {
  if (!config) return baseMetrics;
  const pageSize = config.pageSize ?? baseMetrics.pageSize;
  const orientation = config.orientation ?? baseMetrics.orientation;
  const margins: PageMargins = {
    top: config.margins?.top ?? baseMetrics.margins.top,
    right: config.margins?.right ?? baseMetrics.margins.right,
    bottom: config.margins?.bottom ?? baseMetrics.margins.bottom,
    left: config.margins?.left ?? baseMetrics.margins.left,
  };
  return measurePageMetrics(pageSize, gapPx, orientation, margins);
}
