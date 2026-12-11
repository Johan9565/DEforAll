import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';

/**
 * Line-aware pagination primitives.
 *
 * The editor keeps a single continuous ProseMirror document. Page breaks are
 * rendered as non-editable spacer widgets (block or inline). A page break
 * inserted *inside* a text block uses an inline spacer so paragraphs, list
 * items and quotes can continue on the next page without splitting the model.
 */

export interface PageUnit {
  /** Document position where a break must be inserted. */
  pos: number;
  /** Natural (spacer-free) top relative to the ProseMirror content box. */
  top: number;
  /** Visual height of the unit in the current rendering. */
  height: number;
  /** Inline spacers are required inside text blocks. */
  inline: boolean;
  /** Keep at least one following line on the same page (headings). */
  keepWithNext?: boolean;
  /** A table continuation must start at the top of a page. */
  forcePageStart?: boolean;
  /** Diagnostic label. */
  kind: string;
}

export interface PageBreakSpec {
  pos: number;
  height: number;
  inline: boolean;
  pageIndex: number;
}

export interface SheetGeometry {
  pageIndex: number;
  sheetTop: number;
  contentTop: number;
  contentBottom: number;
  sheetBottom: number;
  nextSheetTop: number;
}

interface LineBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const EPS = 0.75;
const SPACER_SELECTOR = '.cde-page-break';
/**
 * Line-level splitting maps the first character of every visual line back to a
 * ProseMirror position through `posAtDOM`, which is independent of the
 * viewport/scroll position. `posAtCoords` must not be used here: it resolves
 * relative to the visible area and produced phantom spacers while scrolling.
 */
const ENABLE_INLINE_LINE_BREAKS = true;

function isSpacer(el: Element | null): el is HTMLElement {
  return el instanceof HTMLElement && el.classList.contains('cde-page-break');
}

/** Collect every spacer currently in the flow, in visual order. */
export function collectSpacers(dom: HTMLElement): HTMLElement[] {
  return Array.from(dom.querySelectorAll<HTMLElement>(SPACER_SELECTOR))
    .filter((el) => el.getClientRects().length > 0 || el.offsetHeight > 0)
    .sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return ar.top - br.top || ar.left - br.left;
    });
}

/** Sum of spacer heights fully above `absTop`. */
export function spacerHeightAbove(spacers: HTMLElement[], absTop: number): number {
  let total = 0;
  for (const el of spacers) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom <= absTop + EPS) total += rect.height;
    else if (rect.top >= absTop - EPS) break;
  }
  return total;
}

/** Text nodes that participate in the flow (spacer widgets excluded). */
function textNodesOf(root: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || node.nodeValue.trim().length === 0) {
        return NodeFilter.FILTER_REJECT;
      }
      let parent: Node | null = node.parentNode;
      while (parent && parent !== root) {
        if (isSpacer(parent as Element)) return NodeFilter.FILTER_REJECT;
        parent = parent.parentNode;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

/**
 * Visible text line boxes for a block, ignoring pagination spacer widgets.
 * Range line boxes are far cheaper and more accurate than per-character
 * `coordsAtPos` scans for long paragraphs.
 */
function textLineBoxes(dom: HTMLElement): LineBox[] {
  const boxes: LineBox[] = [];

  for (const text of textNodesOf(dom)) {
    const range = document.createRange();
    try {
      range.selectNodeContents(text);
    } catch {
      continue;
    }
    const rects = range.getClientRects();
    for (let i = 0; i < rects.length; i += 1) {
      const r = rects[i]!;
      if (r.width < 0.5 || r.height < 0.5) continue;
      boxes.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
  }

  // Merge boxes that belong to the same visual line (marked text can emit
  // several rects with slightly different tops, e.g. superscripts).
  boxes.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: LineBox[] = [];
  for (const box of boxes) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(box.top - last.top) <= 3.5) {
      last.top = Math.min(last.top, box.top);
      last.bottom = Math.max(last.bottom, box.bottom);
      last.left = Math.min(last.left, box.left);
      last.right = Math.max(last.right, box.right);
    } else {
      lines.push({ ...box });
    }
  }
  return lines;
}

function charRect(node: Text, index: number): DOMRect | null {
  try {
    const length = node.nodeValue?.length ?? 0;
    if (index < 0 || index >= length) return null;
    const range = document.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const rect = range.getBoundingClientRect();
    return rect.height > 0 ? rect : null;
  } catch {
    return null;
  }
}

/**
 * Index of the first character of `node` that belongs to the visual line at
 * `lineTop`. Character tops are non-decreasing in document order, so a binary
 * search over the text node is enough.
 */
function firstCharOnLine(node: Text, lineTop: number): number | null {
  const length = node.nodeValue?.length ?? 0;
  if (length === 0) return null;
  let low = 0;
  let high = length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const rect = charRect(node, mid);
    if (!rect) return null;
    if (rect.top >= lineTop - 3.5) {
      found = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return found >= 0 ? found : null;
}

/**
 * Map the first character of a visual line to a ProseMirror position without
 * relying on viewport coordinates. Returns `null` when the line cannot be
 * mapped reliably (inline atoms, marks with shifted boxes); callers then keep
 * the whole block together instead of splitting it incorrectly.
 */
function lineStartPosition(
  view: EditorView,
  dom: HTMLElement,
  line: LineBox,
  blockStart: number,
  blockEnd: number,
): number | null {
  for (const node of textNodesOf(dom)) {
    const offset = firstCharOnLine(node, line.top);
    if (offset === null) continue;

    let pos: number;
    try {
      pos = view.posAtDOM(node, offset);
    } catch {
      continue;
    }
    if (pos <= blockStart || pos >= blockEnd) continue;

    let top: number;
    try {
      top = view.coordsAtPos(pos, 1).top;
    } catch {
      continue;
    }
    if (top >= line.top - 4 && top <= line.bottom + 4) return pos;
  }
  return null;
}

function naturalTop(
  pmTop: number,
  spacers: HTMLElement[],
  absTop: number,
): number {
  return Math.round((absTop - pmTop - spacerHeightAbove(spacers, absTop)) * 100) / 100;
}

function domFor(view: EditorView, pos: number): HTMLElement | null {
  try {
    const dom = view.nodeDOM(pos);
    return dom instanceof HTMLElement ? dom : null;
  } catch {
    return null;
  }
}

function blockUnit(
  pmTop: number,
  spacers: HTMLElement[],
  dom: HTMLElement,
  breakPos: number,
  kind: string,
  keepWithNext = false,
): PageUnit {
  const rect = dom.getBoundingClientRect();
  return {
    pos: breakPos,
    top: naturalTop(pmTop, spacers, rect.top),
    height: Math.max(rect.height, 1),
    inline: false,
    keepWithNext,
    kind,
  };
}

interface WalkOptions {
  view: EditorView;
  pmTop: number;
  spacers: HTMLElement[];
  units: PageUnit[];
  forcedBreaks: number[];
  maxBlockHeight: number;
}

/**
 * Walk a text block and emit one unit per visual line. The first line uses
 * the caller supplied break position (before the block/list item); the rest
 * receive inline break positions at the start of each following line.
 */
function walkTextblock(
  node: ProseMirrorNode,
  pos: number,
  firstBreakPos: number,
  firstInline: boolean,
  ctx: WalkOptions,
): void {
  const dom = domFor(ctx.view, pos);
  if (!dom) return;
  const rect = dom.getBoundingClientRect();
  const blockStart = pos;
  const blockEnd = pos + node.nodeSize;

  // Headings, code blocks and any non-paragraph block stay together.
  if (node.type.name !== 'paragraph') {
    ctx.units.push(
      blockUnit(
        ctx.pmTop,
        ctx.spacers,
        dom,
        firstBreakPos,
        node.type.name,
        node.type.name === 'heading',
      ),
    );
    return;
  }

  if (!ENABLE_INLINE_LINE_BREAKS) {
    ctx.units.push(
      blockUnit(ctx.pmTop, ctx.spacers, dom, firstBreakPos, 'paragraph'),
    );
    return;
  }

  // Inline splitting maps visual lines to document positions without reading
  // viewport coordinates, so it is deterministic at any scroll offset.
  const lines = textLineBoxes(dom);
  if (lines.length <= 1) {
    ctx.units.push(
      blockUnit(ctx.pmTop, ctx.spacers, dom, firstBreakPos, 'paragraph'),
    );
    return;
  }

  let previousPos = -1;
  const pending: PageUnit[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const next = lines[i + 1];
    const topAbs = i === 0 ? Math.min(rect.top, line.top) : line.top;
    const bottomAbs = i === lines.length - 1 ? Math.max(rect.bottom, line.bottom) : (next?.top ?? line.bottom);
    let height = bottomAbs - topAbs;
    if (!Number.isFinite(height) || height <= 0) height = Math.max(line.bottom - line.top, 10);

    let breakPos: number;
    if (i === 0) {
      breakPos = firstBreakPos;
    } else {
      const found = lineStartPosition(
        ctx.view,
        dom,
        line,
        blockStart,
        blockEnd,
      );
      breakPos = found ?? -1;
      if (breakPos <= previousPos || breakPos <= blockStart) {
        // A reliable inline position was not available. Keep the whole block
        // together instead of registering only the lines measured so far (that
        // silently dropped the rest of the paragraph from pagination).
        ctx.units.push(
          blockUnit(ctx.pmTop, ctx.spacers, dom, firstBreakPos, 'paragraph'),
        );
        return;
      }
    }

    previousPos = breakPos;
    pending.push({
      pos: breakPos,
      top: naturalTop(ctx.pmTop, ctx.spacers, topAbs),
      height: Math.max(height, 1),
      inline: i === 0 ? firstInline : true,
      kind: 'line',
    });
  }

  ctx.units.push(...pending);
}

function walkList(node: ProseMirrorNode, pos: number, ctx: WalkOptions): void {
  let itemPos = pos + 1;
  for (let i = 0; i < node.childCount; i += 1) {
    const item = node.child(i);
    if (item.type.name === 'listItem' || item.type.name === 'taskItem') {
      let childPos = itemPos + 1;
      for (let j = 0; j < item.childCount; j += 1) {
        const child = item.child(j);
        walkNode(
          child,
          childPos,
          j === 0 ? itemPos : childPos,
          false,
          ctx,
        );
        childPos += child.nodeSize;
      }
    } else {
      walkNode(item, itemPos, itemPos, false, ctx);
    }
    itemPos += item.nodeSize;
  }
}

function walkBlockquote(node: ProseMirrorNode, pos: number, ctx: WalkOptions): void {
  let childPos = pos + 1;
  for (let i = 0; i < node.childCount; i += 1) {
    const child = node.child(i);
    walkNode(child, childPos, i === 0 ? pos : childPos, false, ctx);
    childPos += child.nodeSize;
  }
}

function walkNode(
  node: ProseMirrorNode,
  pos: number,
  firstBreakPos: number,
  firstInline: boolean,
  ctx: WalkOptions,
): void {
  const type = node.type.name;

  if (type === 'pageBreak') {
    ctx.forcedBreaks.push(pos + node.nodeSize);
    return;
  }

  if (type === 'bulletList' || type === 'orderedList' || type === 'taskList') {
    walkList(node, pos, ctx);
    return;
  }

  if (type === 'blockquote') {
    walkBlockquote(node, pos, ctx);
    return;
  }

  if (node.isTextblock) {
    walkTextblock(node, pos, firstBreakPos, firstInline, ctx);
    return;
  }

  // Images, widget tables and other atoms are indivisible blocks.
  const dom = domFor(ctx.view, pos);
  if (dom) {
    const unit = blockUnit(ctx.pmTop, ctx.spacers, dom, firstBreakPos, type);
    if (type === 'table') {
      unit.forcePageStart = Boolean(
        (node.attrs as { isContinuation?: boolean }).isContinuation,
      );
    }
    ctx.units.push(unit);
  } else {
    ctx.forcedBreaks.push(firstBreakPos);
  }
}

/** Collect line-level pageable units for a whole document. */
export function collectPageUnits(view: EditorView, maxBlockHeight = Number.POSITIVE_INFINITY): {
  units: PageUnit[];
  forcedBreaks: number[];
} {
  const spacers = collectSpacers(view.dom);
  const ctx: WalkOptions = {
    view,
    pmTop: 0,
    spacers,
    units: [],
    forcedBreaks: [],
    maxBlockHeight,
  };

  // Measure the *natural* flow: hide every spacer so previous pagination
  // passes can never feed their own heights back into the measurement.
  // The browser does not paint while this synchronous block runs.
  spacers.forEach((el) => el.classList.add('is-measuring'));
  try {
    // Read the ProseMirror origin *after* the spacers are hidden. At the
    // bottom of a scrolled document, hiding them changes the document height
    // and the browser adjusts the scroll position; a top captured before the
    // reflow made every natural top depend on scroll and alternate layouts.
    void view.dom.offsetHeight;
    ctx.pmTop = view.dom.getBoundingClientRect().top;
    const doc = view.state.doc;
    let pos = 0;
    for (let i = 0; i < doc.childCount; i += 1) {
      const child = doc.child(i);
      walkNode(child, pos, pos, false, ctx);
      pos += child.nodeSize;
    }
  } finally {
    spacers.forEach((el) => el.classList.remove('is-measuring'));
    void view.dom.offsetHeight;
  }

  ctx.forcedBreaks.sort((a, b) => a - b);
  return { units: ctx.units, forcedBreaks: ctx.forcedBreaks };
}

export function getSheetGeometry(
  pageIndex: number,
  metrics: (index: number) => { pageHeightPx: number; margins: { top: number; bottom: number }; bodyHeightPx: number },
  gapPx: number,
): SheetGeometry {
  let sheetTop = 0;
  for (let i = 0; i < pageIndex; i += 1) {
    const m = metrics(i);
    sheetTop += m.pageHeightPx + gapPx;
  }
  const m = metrics(pageIndex);
  const contentTop = sheetTop + m.margins.top;
  const contentBottom = contentTop + m.bodyHeightPx;
  const sheetBottom = sheetTop + m.pageHeightPx;
  return {
    pageIndex,
    sheetTop,
    contentTop,
    contentBottom,
    sheetBottom,
    nextSheetTop: sheetBottom + gapPx,
  };
}

/**
 * Memoized geometry for a single layout pass. `getSheetGeometry` re-sums every
 * previous page height, which turns page probing into O(n²). The resolver
 * keeps the cumulative sheet tops and grows them on demand.
 */
export function createGeometryResolver(
  metrics: (index: number) => { pageHeightPx: number; margins: { top: number; bottom: number }; bodyHeightPx: number },
  gapPx: number,
): (pageIndex: number) => SheetGeometry {
  const sheetTops: number[] = [0];

  const ensure = (index: number): void => {
    while (sheetTops.length <= index) {
      const previous = sheetTops.length - 1;
      sheetTops.push(sheetTops[previous]! + metrics(previous).pageHeightPx + gapPx);
    }
  };

  return (pageIndex) => {
    ensure(pageIndex);
    const sheetTop = sheetTops[pageIndex]!;
    const m = metrics(pageIndex);
    const contentTop = sheetTop + m.margins.top;
    const contentBottom = contentTop + m.bodyHeightPx;
    const sheetBottom = sheetTop + m.pageHeightPx;
    return {
      pageIndex,
      sheetTop,
      contentTop,
      contentBottom,
      sheetBottom,
      nextSheetTop: sheetBottom + gapPx,
    };
  };
}

export interface ComputeLayoutOptions {
  geometry: (pageIndex: number) => SheetGeometry;
  gapPx: number;
  canSplitTable?: (pos: number) => boolean;
}

export interface TableSplitRequest {
  pos: number;
  maxHeight: number;
}

/**
 * Decide where the spacer widgets must go. Returns page count + break specs.
 */
export function computePageBreaks(
  units: PageUnit[],
  forcedBreaks: number[],
  options: ComputeLayoutOptions,
): { breaks: PageBreakSpec[]; pageCount: number; tableSplit: TableSplitRequest | null } {
  const { geometry } = options;
  const breaksByPos = new Map<number, PageBreakSpec>();
  const order: PageBreakSpec[] = [];
  let shift = 0;
  let pageIndex = 0;
  let maxPage = 0;
  let forcedIndex = 0;

  const addBreak = (
    pos: number,
    height: number,
    inline: boolean,
    targetPage: number,
  ): number => {
    const rounded = Math.max(1, Math.round(height));
    const existing = breaksByPos.get(pos);
    if (existing) {
      const delta = rounded - existing.height;
      if (delta !== 0) {
        existing.height = rounded;
        existing.inline = inline;
        existing.pageIndex = targetPage;
        shift += delta;
      }
      return existing.height;
    }
    const spec: PageBreakSpec = { pos, height: rounded, inline, pageIndex: targetPage };
    breaksByPos.set(pos, spec);
    order.push(spec);
    shift += rounded;
    return rounded;
  };

  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const unit = units[unitIndex]!;
    // Consume explicit page breaks that occur before this unit.
    while (forcedIndex < forcedBreaks.length && forcedBreaks[forcedIndex]! <= unit.pos) {
      forcedIndex += 1;
      const top = unit.top + shift;
      const geo = geometry(pageIndex);
      if (top > geo.contentTop + 2) {
        const next = geometry(pageIndex + 1);
        const height = next.contentTop - top;
        if (height > 0) {
          addBreak(unit.pos, height, unit.inline, pageIndex + 1);
          pageIndex += 1;
        }
      }
    }

    let top = unit.top + shift;
    let geo = geometry(pageIndex);

    // Content that naturally falls in the bottom margin / inter-page gap is
    // pushed to the top of the next page.
    while (top > geo.contentBottom + EPS && pageIndex < 10000) {
      pageIndex += 1;
      geo = geometry(pageIndex);
      if (top < geo.contentTop - EPS) {
        const height = geo.contentTop - top;
        addBreak(unit.pos, height, unit.inline, pageIndex);
        top = unit.top + shift;
        geo = geometry(pageIndex);
      }
    }

    // A continuation chunk belongs to a new page by definition. Without this
    // it can share the page with the end of the previous chunk, get split
    // again by the table logic and make the chunks visibly join/split.
    if (unit.forcePageStart && top > geo.contentTop + 1.5) {
      pageIndex += 1;
      const next = geometry(pageIndex);
      const height = next.contentTop - top;
      if (height > 0) {
        addBreak(unit.pos, height, false, pageIndex);
        top = unit.top + shift;
      }
      geo = next;
    }

    // Headings must not be orphaned at the bottom of a page. Require the
    // following unit to fit too (an image/chart after a heading is common).
    const nextUnit = units[unitIndex + 1];
    const keepWith = unit.keepWithNext && nextUnit
      ? Math.min(nextUnit.height + 8, Math.max(geo.contentBottom - geo.contentTop - unit.height, 0))
      : 0;

    // A table that is taller than the space left on this page is split at a
    // whole-row boundary instead of overflowing the margin.
    if (unit.kind === 'table') {
      const availableRaw = geo.contentBottom - Math.max(top, geo.contentTop);
      const available = availableRaw - 6;
      if (
        available >= 120 &&
        unit.height > availableRaw - 2 &&
        (options.canSplitTable?.(unit.pos) ?? true)
      ) {
        return {
          breaks: order,
          pageCount: Math.max(1, Math.min(maxPage + 1, order.length + 1)),
          tableSplit: { pos: unit.pos, maxHeight: available },
        };
      }
    }

    // A normal block that does not fit moves to the next page. If it is taller
    // than a page it must overflow (images/tables are clamped elsewhere).
    const needed = unit.height + keepWith;
    if (top > geo.contentTop + 1.5 && top + needed > geo.contentBottom + EPS) {
      pageIndex += 1;
      const next = geometry(pageIndex);
      const height = next.contentTop - top;
      if (height > 0) {
        addBreak(unit.pos, height, unit.inline, pageIndex);
        top = unit.top + shift;
        geo = next;
      }
    }

    // Account for pages spanned by an indivisible unit.
    let probe = pageIndex;
    const bottom = top + unit.height;
    while (bottom > geometry(probe).contentBottom + EPS && probe < pageIndex + 200) {
      probe += 1;
    }
    maxPage = Math.max(maxPage, probe);
  }

  // A page break at the very end should leave a trailing blank page.
  const trailingBreaks = Math.max(0, forcedBreaks.length - forcedIndex);
  if (trailingBreaks > 0) {
    maxPage = Math.max(maxPage, pageIndex + trailingBreaks);
  }

  return {
    breaks: order,
    // A page is only real if a page break (or the first page) delimits it.
    // `maxPage` can over-count by one when a final unit is measured a few
    // pixels past the body; that used to create an empty page 5 on the
    // municipal annex and break page 4. Never report more pages than there
    // are actual breaks, but do count trailing breaks: they legitimately
    // delimit blank pages that have no unit (and therefore no spacer).
    pageCount: Math.max(
      1,
      Math.min(maxPage + 1, order.length + 1 + trailingBreaks),
    ),
    tableSplit: null,
  };
}

/** Build a spacer element for a decoration. */
export function createSpacerWidget(height: number, inline: boolean): HTMLElement {
  const el = document.createElement(inline ? 'span' : 'div');
  el.className = `cde-page-break${inline ? ' cde-page-break--inline' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('contenteditable', 'false');
  el.style.cssText = [
    'display:block',
    'margin:0',
    'padding:0',
    'border:0',
    'width:100%',
    'max-width:100%',
    `height:${Math.max(1, Math.round(height))}px`,
    'pointer-events:none',
    'user-select:none',
    '-webkit-user-select:none',
    'line-height:0',
    'font-size:0',
    'vertical-align:top',
  ].join(';');
  if (inline) {
    el.style.breakInside = 'avoid';
  }
  return el;
}

export function pageSignature(breaks: PageBreakSpec[], pageCount: number): string {
  return `${pageCount}|${breaks
    .map((b) => `${b.pos}:${b.height}:${b.inline ? 1 : 0}`)
    .join(',')}`;
}
