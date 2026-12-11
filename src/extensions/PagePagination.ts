import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { HeaderFooterConfig, PageConfig, PageMargins, PageOrientation, PageSize, PaginationResult } from '../types';
import { measurePageMetrics, resolvePageMetrics, DEFAULT_PAGE_GAP_PX, type PageMetrics } from './pageMetrics';
import { syncVirtualSheets } from './virtualPageLayout';
import {
  collectPageUnits,
  computePageBreaks,
  createGeometryResolver,
  createSpacerWidget,
  pageSignature,
  type PageBreakSpec,
} from './paginationEngine';
import { splitTableAtPosition } from './tablePagination';

export interface PagePaginationOptions {
  enabled?: boolean;
  pageSize: PageSize;
  orientation?: PageOrientation;
  margins?: PageMargins;
  gapPx?: number;
  getPageConfig?: (pageIndex: number) => PageConfig | undefined;
  getHeaderFooter?: () => HeaderFooterConfig | undefined;
  onPaginated?: (result: PaginationResult) => void;
  /** Called when the layout did not converge within the pass limit. */
  onLayoutWarning?: (info: { passes: number; pageCount: number }) => void;
}

export type PagePaginationStorage = {
  pageCount: number;
  metrics: PageMetrics | null;
  scheduleRefresh: (() => void) | null;
  requestRefresh: (() => void) | null;
  applyLayoutSync: (() => void) | null;
  /** Forget caches and retry failed table splits after metrics change. */
  invalidateLayout: (() => void) | null;
  setActivePage: ((pageIndex: number) => void) | null;
  setEnabled: ((enabled: boolean) => void) | null;
  /** Last computed page index under the caret. */
  activePage: number;
  enabled: boolean;
};

const MAX_LAYOUT_PASSES = 5;

export const pagePaginationPluginKey = new PluginKey<DecorationSet>('cdePagePagination');
const paginationMetaKey = 'cdePagePagination';

function selectionPageIndex(view: import('@tiptap/pm/view').EditorView, lastKnown: number): number {
  try {
    const sheets = Array.from(
      view.dom
        .closest('.cde-document-stage')
        ?.querySelectorAll<HTMLElement>('.cde-virtual-sheet') ?? [],
    );
    if (sheets.length === 0) return 0;
    const coords = view.coordsAtPos(view.state.selection.from);
    const y = coords.top;
    for (let i = 0; i < sheets.length; i += 1) {
      const r = sheets[i]!.getBoundingClientRect();
      if (y >= r.top && y <= r.bottom) return i;
    }
    // Between sheets (bottom margin / gap): choose nearest previous sheet.
    for (let i = sheets.length - 1; i >= 0; i -= 1) {
      if (y >= sheets[i]!.getBoundingClientRect().top) return i;
    }
    return lastKnown;
  } catch {
    return lastKnown;
  }
}

export const PagePagination = Extension.create<
  PagePaginationOptions,
  PagePaginationStorage
>({
  name: 'pagePagination',

  addOptions() {
    return {
      enabled: true,
      pageSize: 'letter',
      orientation: 'portrait',
      margins: undefined,
      gapPx: DEFAULT_PAGE_GAP_PX,
      onPaginated: undefined,
      onLayoutWarning: undefined,
    };
  },

  addStorage() {
    return {
      pageCount: 1,
      metrics: null,
      scheduleRefresh: null,
      requestRefresh: null,
      applyLayoutSync: null,
      invalidateLayout: null,
      setActivePage: null,
      setEnabled: null,
      activePage: 0,
      enabled: this.options.enabled ?? true,
    };
  },

  addProseMirrorPlugins() {
    const extension = this;

    return [
      new Plugin({
        key: pagePaginationPluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const meta = tr.getMeta(pagePaginationPluginKey) as
              | { decorations: DecorationSet }
              | undefined;
            if (meta?.decorations) return meta.decorations;
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return pagePaginationPluginKey.getState(state);
          },
        },
        view(view) {
          let raf = 0;
          let lastSignature = '';
          let lastReportedSignature = '';
          let isApplying = false;
          let ro: ResizeObserver | null = null;
          let layoutTimer: ReturnType<typeof setTimeout> | null = null;
          let layoutPasses = 0;
          let failedTableSplits = new Set<number>();

          const stageEl = () =>
            view.dom.closest<HTMLElement>('.cde-document-stage') ||
            view.dom.closest<HTMLElement>('.cde-workspace');

          const gapPx = extension.options.gapPx ?? DEFAULT_PAGE_GAP_PX;

          const getBaseMetrics = (): PageMetrics => {
            if (!extension.storage.metrics) {
              extension.storage.metrics = measurePageMetrics(
                extension.options.pageSize,
                gapPx,
                extension.options.orientation,
                extension.options.margins,
              );
            }
            return extension.storage.metrics;
          };

          // Resolved metrics are memoized per pass: with per-page configs the
          // page box used to be re-measured on every geometry probe.
          let pageMetricsCache = new Map<number, PageMetrics>();
          const getPageMetrics = (pageIndex: number): PageMetrics => {
            const cached = pageMetricsCache.get(pageIndex);
            if (cached) return cached;
            const base = getBaseMetrics();
            const config = extension.options.getPageConfig?.(pageIndex);
            const resolved = config ? resolvePageMetrics(base, config, gapPx) : base;
            pageMetricsCache.set(pageIndex, resolved);
            return resolved;
          };

          let geometry = createGeometryResolver(getPageMetrics, gapPx);
          const resetGeometry = (): void => {
            pageMetricsCache = new Map<number, PageMetrics>();
            geometry = createGeometryResolver(getPageMetrics, gapPx);
          };

          /** True only when the focused element belongs to this editor. */
          const focusInTable = (): boolean => {
            const active = document.activeElement;
            return (
              active instanceof Element &&
              view.dom.contains(active) &&
              Boolean(active.closest('.cde-wt, .cde-wt__cell'))
            );
          };

          const markActiveSheet = (pageIndex: number) => {
            extension.storage.activePage = pageIndex;
            const container = stageEl();
            if (!container) return;
            const sheets = container.querySelectorAll<HTMLElement>('.cde-virtual-sheet');
            sheets.forEach((sheet, index) => {
              const active = index === pageIndex;
              sheet.classList.toggle('is-active', active);
              if (active) sheet.dataset.active = 'true';
              else delete sheet.dataset.active;
            });
            container.dataset.activePage = String(pageIndex + 1);
          };

          const focusedTablePage = (): number | null => {
            if (!focusInTable()) return null;
            return typeof extension.storage.activePage === 'number'
              ? extension.storage.activePage
              : null;
          };

          // A focused table cell is its own contenteditable root, so the
          // ProseMirror selection (and `selectionPageIndex`) can still point to
          // the previous page. Preserve the page reported by the table view.
          const layoutActivePage = (): number =>
            focusedTablePage() ?? selectionPageIndex(view, extension.storage.activePage);

          const applyLayout = () => {
            if (isApplying || !view.dom || view.isDestroyed) return;
            // Editing a table cell is its own contenteditable island. Running
            // pagination while it has focus made the page count jump (e.g. a
            // phantom page 5) because table splits and line measurements are
            // temporarily inconsistent. Defer until the cell loses focus.
            if (focusInTable()) {
              return;
            }
            isApplying = true;
            try {
              resetGeometry();
              if (!extension.storage.enabled) {
                if (lastSignature !== 'disabled') {
                  lastSignature = 'disabled';
                  const tr = view.state.tr
                    .setMeta(pagePaginationPluginKey, { decorations: DecorationSet.empty })
                    .setMeta(paginationMetaKey, true)
                    .setMeta('addToHistory', false);
                  view.dispatch(tr);
                }
                const container = stageEl();
                if (container) {
                  // Keep the layers mounted: the host keeps a reference to the
                  // sheets container and removing it left `getActivePageIndex`
                  // reading a detached node. Clearing children is enough.
                  container
                    .querySelectorAll('.cde-virtual-sheets, .cde-virtual-hf-overlay')
                    .forEach((el) => el.replaceChildren());
                  delete container.dataset.virtualSheetsSignature;
                  container.dataset.pageCount = '1';
                  container.style.minHeight = '';
                }
                extension.storage.pageCount = 1;
                extension.options.onPaginated?.({ pageCount: 1 });
                return;
              }

              const baseBodyHeight = getBaseMetrics().bodyHeightPx;

              const { units, forcedBreaks } = collectPageUnits(view, baseBodyHeight);
              const { breaks, pageCount, tableSplit } = computePageBreaks(units, forcedBreaks, {
                geometry,
                gapPx,
                canSplitTable: (pos) => !failedTableSplits.has(pos),
              });
              const signature = pageSignature(breaks, pageCount);

              if (tableSplit) {
                const split = splitTableAtPosition(
                  view,
                  tableSplit.pos,
                  tableSplit.maxHeight,
                );
                if (split) {
                  schedule();
                  return;
                }
                failedTableSplits.add(tableSplit.pos);
                schedule();
                return;
              }

              extension.storage.pageCount = pageCount;

              const currentDecorations =
                pagePaginationPluginKey.getState(view.state)?.find() ?? [];
              const decorationsIntact =
                currentDecorations.length === breaks.length &&
                breaks.every((b, i) => currentDecorations[i]?.from === b.pos);

              if (signature !== lastSignature || !decorationsIntact) {
                lastSignature = signature;
                const decorations = DecorationSet.create(
                  view.state.doc,
                  breaks.map((b: PageBreakSpec) =>
                    Decoration.widget(
                      b.pos,
                      () => createSpacerWidget(b.height, b.inline),
                      {
                        side: -1,
                        key: `cde-pb-${b.pos}-${b.height}-${b.inline ? 'i' : 'b'}`,
                      },
                    ),
                  ),
                );

                const tr = view.state.tr
                  .setMeta(pagePaginationPluginKey, { decorations })
                  .setMeta(paginationMetaKey, true)
                  .setMeta('addToHistory', false);
                view.dispatch(tr);

                // The new spacer DOM changes line wrapping. Re-measure once the
                // browser has laid it out, so inline paragraph breaks converge.
                layoutPasses += 1;
                if (layoutPasses < MAX_LAYOUT_PASSES) {
                  schedule();
                } else {
                  // Stop silently accepting a layout that keeps moving.
                  extension.options.onLayoutWarning?.({ passes: layoutPasses, pageCount });
                }
              } else {
                layoutPasses = 0;
              }

              const container = stageEl();
              if (container) {
                syncVirtualSheets(
                  container,
                  getPageMetrics,
                  pageCount,
                  gapPx,
                  extension.options.getHeaderFooter?.(),
                );
                container.dataset.pageCount = String(pageCount);
              }

              const active = layoutActivePage();
              markActiveSheet(active);

              // Table chunks are only created by the page breaker, which splits
              // at row boundaries against the space actually available. Rows are
              // never moved between chunks afterwards: rebalancing was a
              // document mutation outside the undo history, so undoing an edit
              // could duplicate rows or leave a row stranded on the wrong page.
              // The trade-off is a few unused pixels at the bottom of a page,
              // never incorrect content.

              // Emitting on every pass serialized the entire document several
              // times and amplified the pagination loop into a visible freeze.
              if (signature !== lastReportedSignature) {
                lastReportedSignature = signature;
                extension.options.onPaginated?.({ pageCount });
              }
            } finally {
              isApplying = false;
            }
          };

          const schedule = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => applyLayout());
          };

          const scheduleSoon = () => {
            if (layoutTimer) clearTimeout(layoutTimer);
            layoutTimer = setTimeout(() => {
              layoutTimer = null;
              schedule();
            }, 40);
          };

          const resetLayoutState = (): void => {
            extension.storage.metrics = null;
            lastSignature = '';
            lastReportedSignature = '';
            layoutPasses = 0;
            failedTableSplits = new Set<number>();
            resetGeometry();
          };

          extension.storage.scheduleRefresh = schedule;
          extension.storage.requestRefresh = schedule;
          extension.storage.applyLayoutSync = () => {
            resetLayoutState();
            applyLayout();
          };
          extension.storage.invalidateLayout = () => {
            // Margins, page size and orientation changed: cached metrics and
            // previously failed table splits are no longer valid.
            resetLayoutState();
            schedule();
          };
          extension.storage.setActivePage = markActiveSheet;
          extension.storage.setEnabled = (enabled: boolean) => {
            if (extension.storage.enabled === enabled) return;
            extension.storage.enabled = enabled;
            resetLayoutState();
            if (enabled) schedule();
            else applyLayout();
          };

          if (typeof ResizeObserver !== 'undefined' && view.dom) {
            ro = new ResizeObserver(() => scheduleSoon());
            ro.observe(view.dom);
          }

          if (typeof document !== 'undefined' && document.fonts?.ready) {
            document.fonts.ready.then(() => schedule()).catch(() => undefined);
          }

          // Images can change the flow after layout has already run.
          if (typeof document !== 'undefined') {
            view.dom.addEventListener('load', schedule, true);
            view.dom.addEventListener('transitionend', scheduleSoon, true);
          }

          const requestLayout = () => scheduleSoon();
          // Scoped to this editor: a global event made every instance repaginate
          // when one table changed.
          view.dom.addEventListener('cde:request-layout', requestLayout);

          requestAnimationFrame(() => applyLayout());

          return {
            update(v, prevState) {
              if (v.state.doc !== prevState.doc) {
                layoutPasses = 0;
                failedTableSplits = new Set<number>();
                schedule();
              } else if (v.state.selection !== prevState.selection) {
                const active = layoutActivePage();
                markActiveSheet(active);
              }
            },
            destroy() {
              cancelAnimationFrame(raf);
              if (layoutTimer) clearTimeout(layoutTimer);
              ro?.disconnect();
              ro = null;
              if (typeof document !== 'undefined') {
                view.dom.removeEventListener('load', schedule, true);
                view.dom.removeEventListener('transitionend', scheduleSoon, true);
              }
              view.dom.removeEventListener('cde:request-layout', requestLayout);
              extension.storage.scheduleRefresh = null;
              extension.storage.requestRefresh = null;
              extension.storage.applyLayoutSync = null;
              extension.storage.invalidateLayout = null;
              extension.storage.setActivePage = null;
              extension.storage.setEnabled = null;
            },
          };
        },
      }),
    ];
  },
});
