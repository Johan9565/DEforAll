import type { EditorView } from '@tiptap/pm/view';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { JSONContent } from '@tiptap/core';
import {
  canJoinTables,
  joinTableAttrs,
  normalizeAttrs,
  splitAttrsAtRow,
  type WidgetCell,
  type WidgetTableAttrs,
} from './widgetTable/model';

interface TableCandidate {
  pos: number;
  node: ProseMirrorNode;
  dom: HTMLElement | null;
  attrs: WidgetTableAttrs;
  /** Measured height of every rendered row, including a repeated header. */
  rowHeights: number[];
}

interface TableReplacement {
  from: number;
  to: number;
  nodes: ProseMirrorNode[];
}

function tableDom(view: EditorView, pos: number): HTMLElement | null {
  try {
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement) return dom;
  } catch {
    // Node is inside a replacing step.
  }
  return null;
}

/**
 * True when a table of *this* editor is focused or selected. The previous
 * document-wide queries let a focused cell in another editor block table
 * repacking here.
 */
function tableHasFocus(view: EditorView): boolean {
  const active = document.activeElement;
  const focusedInside =
    active instanceof Element &&
    view.dom.contains(active) &&
    Boolean(active.closest('.cde-wt, .cde-wt__cell'));
  if (focusedInside) return true;
  return Boolean(view.dom.querySelector('.cde-wt.is-selected, .cde-wt__cell:focus'));
}

function measureRowHeights(dom: HTMLElement): number[] {
  const grid = dom.querySelector<HTMLTableElement>('table.cde-wt__grid') ?? dom.querySelector('table');
  const rows = grid ? Array.from(grid.querySelectorAll<HTMLTableRowElement>('tr')) : [];
  return rows.map((row) => Math.max(1, row.getBoundingClientRect().height));
}

function collectTableGroups(view: EditorView): TableCandidate[][] {
  const groups: TableCandidate[][] = [];
  let current: TableCandidate[] = [];

  const { doc } = view.state;
  let pos = 0;
  for (let i = 0; i < doc.childCount; i += 1) {
    const node = doc.child(i);
    if (node.type.name !== 'table') {
      if (current.length > 0) groups.push(current);
      current = [];
      pos += node.nodeSize;
      continue;
    }

    const attrs = normalizeAttrs(node.attrs as Partial<WidgetTableAttrs>);
    const dom = tableDom(view, pos);
    const candidate: TableCandidate = {
      pos,
      node,
      dom,
      attrs,
      rowHeights: dom ? measureRowHeights(dom) : [],
    };

    const previous = current[current.length - 1];
    const joinable =
      previous !== undefined &&
      previous.attrs.wrap === 'none' &&
      attrs.wrap === 'none' &&
      previous.attrs.colWidths.length === attrs.colWidths.length &&
      canJoinTables(previous.attrs, attrs);

    if (joinable) {
      current.push(candidate);
    } else {
      if (current.length > 0) groups.push(current);
      current = [candidate];
    }
    pos += node.nodeSize;
  }

  if (current.length > 0) groups.push(current);
  return groups;
}

function rowspanCrosses(attrs: WidgetTableAttrs, splitIndex: number): boolean {
  for (let row = 0; row < splitIndex; row += 1) {
    for (const cell of attrs.cells[row] ?? []) {
      const span = cell.rowspan ?? 1;
      if (span > 1 && row + span > splitIndex) return true;
    }
  }
  return false;
}

function chooseSplitIndex(candidate: TableCandidate, maxHeight: number): number {
  const attrs = candidate.attrs;
  const headerCount = attrs.withHeaderRow ? 1 : 0;
  const heights = candidate.rowHeights;
  if (heights.length <= headerCount + 1) return -1;

  let used = 0;
  // First chunk always includes the original header row.
  for (let i = 0; i < heights.length; i += 1) {
    const next = used + heights[i]!;
    if (i >= headerCount + 1 && next > maxHeight) {
      // Never cut through a vertical merge; advance to a safe row boundary.
      let safe = i;
      while (safe < heights.length - 1 && rowspanCrosses(attrs, safe)) safe += 1;
      return safe <= heights.length - 1 ? safe : -1;
    }
    used = next;
  }
  return -1;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Split one cell's HTML into N roughly equal text chunks (plain text safety net). */
function splitHtmlIntoParts(html: string, parts: number): string[] {
  if (!html) return Array.from({ length: parts }, () => '');
  const container = document.createElement('div');
  container.innerHTML = html;
  const text = (container.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return Array.from({ length: parts }, () => '');
  const words = text.split(' ').filter(Boolean);
  const perPart = Math.max(1, Math.ceil(words.length / parts));
  const result: string[] = [];
  for (let i = 0; i < parts; i += 1) {
    const chunk = words.slice(i * perPart, (i + 1) * perPart).join(' ');
    result.push(chunk ? `<p>${escapeHtml(chunk)}</p>` : '');
  }
  return result;
}

/**
 * A single row taller than the page cannot be cut by row boundaries. Expand
 * its cell contents into several rows, keeping a matching height for each of
 * the resulting rows so pagination stays measurable.
 */
function expandGiantRows(
  attrs: WidgetTableAttrs,
  rowHeights: number[],
  maxRowHeight: number,
): { attrs: WidgetTableAttrs; rowHeights: number[] } {
  const cells: WidgetCell[][] = [];
  const heights: number[] = [];
  let changed = false;

  attrs.cells.forEach((row, r) => {
    const height = rowHeights[r] ?? 36;
    const isHeader = Boolean(attrs.withHeaderRow) && r === 0;
    const hasSpan = row.some((cell) => (cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1);
    if (!isHeader && !hasSpan && maxRowHeight > 80 && height > maxRowHeight) {
      const parts = Math.min(
        16,
        Math.max(2, Math.ceil(height / Math.max(120, maxRowHeight * 0.8))),
      );
      const segments = row.map((cell) => splitHtmlIntoParts(cell.contentHtml || '', parts));
      const partHeight = Math.max(24, height / parts);
      for (let p = 0; p < parts; p += 1) {
        cells.push(
          row.map((cell, c) => ({
            ...cell,
            contentHtml: segments[c]?.[p] ?? '',
          })),
        );
        heights.push(partHeight);
      }
      changed = true;
    } else {
      cells.push(row.map((cell) => ({ ...cell })));
      heights.push(height);
    }
  });

  if (!changed) return { attrs, rowHeights };
  return {
    attrs: normalizeAttrs({
      ...attrs,
      cells,
      rowHeights: heights.map((height) => Math.max(1, Math.round(height))),
    }),
    rowHeights: heights,
  };
}

function measuredChunkHeights(chunk: TableCandidate): number[] {
  return chunk.rowHeights.length > 0
    ? chunk.rowHeights
    : chunk.attrs.rowHeights.map((height) => height ?? 36);
}

/** Split continuation rows into full-page chunks, repeating the header. */
function chunkContinuationRows(
  attrs: WidgetTableAttrs,
  rowHeights: number[],
  bodyCapacity: number,
): WidgetTableAttrs[] {
  const chunksOut: WidgetTableAttrs[] = [];
  let remaining = normalizeAttrs(attrs);
  let heights = [...rowHeights];
  const headerCount = remaining.withHeaderRow ? 1 : 0;

  for (let guard = 0; guard < 120; guard += 1) {
    const capacity = Math.max(headerCount > 0 ? 48 : 32, bodyCapacity);
    let used = 0;
    let splitIndex = -1;

    for (let i = 0; i < remaining.cells.length; i += 1) {
      const rowHeight = heights[i] ?? 36;
      if (i >= headerCount + 1 && used + rowHeight > capacity) {
        splitIndex = i;
        break;
      }
      used += rowHeight;
    }

    if (splitIndex <= 0) {
      chunksOut.push(remaining);
      break;
    }

    // Never cut through a vertical merge.
    while (splitIndex < remaining.cells.length - 1 && rowspanCrosses(remaining, splitIndex)) {
      splitIndex += 1;
    }

    const repeatedHeader = remaining.withHeaderRow;
    const { first, second } = splitAttrsAtRow(remaining, splitIndex, true);
    if (!first || !second) {
      chunksOut.push(remaining);
      break;
    }
    chunksOut.push(first);
    remaining = normalizeAttrs(second);
    heights = repeatedHeader
      ? [heights[0] ?? 36, ...heights.slice(splitIndex)]
      : heights.slice(splitIndex);
  }

  return chunksOut;
}

/**
 * Space from the first chunk's top to the bottom of the body on its page.
 * A table in a top margin or page gap gets the full body: pagination will
 * place it at the next body top.
 */
function firstPageAvailable(
  view: EditorView,
  first: TableCandidate,
  geometry: (pageIndex: number) => { contentTop: number; contentBottom: number },
  bodyCapacity: number,
): number {
  if (!first.dom) return 0;
  const pmTop = view.dom.getBoundingClientRect().top;
  const top = first.dom.getBoundingClientRect().top - pmTop;

  let geo = geometry(0);
  for (let page = 0; page < 500; page += 1) {
    geo = geometry(page);
    if (top <= geo.contentBottom + 1) break;
  }
  if (top < geo.contentTop - 1) return bodyCapacity;
  return Math.max(0, Math.min(bodyCapacity, geo.contentBottom - top));
}

/**
 * Rebuild one table from its logical rows. The whole table collapses into a
 * single chunk when it fits one page. Otherwise the first chunk may only
 * *grow* to use the space left on its page; it never shrinks here (the page
 * breaker already cut it at the real available space). Continuations are
 * rebalanced against a full page body. Growth is bounded by the current page,
 * so it cannot oscillate with the breaks above the table.
 */
function rebuildTableChunks(
  chunks: TableCandidate[],
  bodyCapacity: number,
  available: number,
): WidgetTableAttrs[] {
  let logical = normalizeAttrs(chunks[0]!.attrs);
  for (let i = 1; i < chunks.length; i += 1) {
    const next = normalizeAttrs(chunks[i]!.attrs);
    logical = joinTableAttrs(logical, {
      ...next,
      hasRepeatedHeader: next.hasRepeatedHeader || next.withHeaderRow,
    });
  }

  const heights: number[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i]!;
    const measured = measuredChunkHeights(chunk);
    const headerRows =
      i > 0 && chunk.attrs.withHeaderRow && measured.length > 1 && chunk.attrs.cells.length > 1
        ? 1
        : 0;
    heights.push(...measured.slice(headerRows));
  }
  if (heights.length !== logical.cells.length) {
    heights.splice(
      0,
      heights.length,
      ...logical.cells.map((_, index) => {
        const height = logical.rowHeights[index];
        return typeof height === 'number' && height > 0 ? height : 36;
      }),
    );
  }

  const total = heights.reduce((sum, height) => sum + height, 0);
  if (total <= bodyCapacity - 8) return [logical];

  const currentFirstRows = chunks[0]!.attrs.cells.length;
  let firstRows = currentFirstRows;
  let used = heights.slice(0, currentFirstRows).reduce((sum, height) => sum + height, 0);

  // Grow only while there is real room left, so a table that already fills
  // its page is never moved by a repack pass.
  if (available > used + 16) {
    for (let i = currentFirstRows; i < logical.cells.length; i += 1) {
      const rowHeight = heights[i] ?? 36;
      if (used + rowHeight > available - 6) break;
      used += rowHeight;
      if (!rowspanCrosses(logical, i + 1)) firstRows = i + 1;
    }
  }

  const { first, second } = splitAttrsAtRow(logical, firstRows, true);
  if (!first || !second) return [logical];

  const remainderHeights = logical.withHeaderRow
    ? [heights[0] ?? 36, ...heights.slice(firstRows)]
    : heights.slice(firstRows);
  const expanded = expandGiantRows(second, remainderHeights, bodyCapacity);
  return [
    first,
    ...chunkContinuationRows(expanded.attrs, expanded.rowHeights, bodyCapacity),
  ];
}

function attrsSignature(attrs: WidgetTableAttrs): string {
  return JSON.stringify({
    cells: attrs.cells,
    rowHeights: attrs.rowHeights,
    withHeaderRow: attrs.withHeaderRow,
    wrap: attrs.wrap,
    marginRight: attrs.marginRight,
    tableId: attrs.tableId ?? null,
    isContinuation: Boolean(attrs.isContinuation),
    hasRepeatedHeader: Boolean(attrs.hasRepeatedHeader),
  });
}

function groupSignature(group: TableCandidate[]): string {
  return group.map((chunk) => attrsSignature(chunk.attrs)).join('\n');
}

function chunksSignature(chunks: WidgetTableAttrs[]): string {
  return chunks.map((chunk) => attrsSignature(chunk)).join('\n');
}

/**
 * Normalize the continuation chunks of every split table. The first chunk is
 * preserved exactly as the page breaker cut it; only merges (when the whole
 * table fits one page) and continuation rebalances are applied.
 */
export function repackPaginationTables(
  view: EditorView,
  geometry: (pageIndex: number) => { contentTop: number; contentBottom: number },
  bodyCapacity: number,
): boolean {
  if (bodyCapacity <= 80) return false;
  if (tableHasFocus(view)) {
    return false;
  }

  const groups = collectTableGroups(view);
  if (groups.length === 0) return false;

  const replacements: TableReplacement[] = [];
  const { schema } = view.state;

  for (const group of groups) {
    const first = group[0]!;
    if (!first.dom || group.length < 2) continue;

    const available = firstPageAvailable(view, first, geometry, bodyCapacity);
    const chunks = rebuildTableChunks(group, bodyCapacity, available);
    if (chunks.length === 0) continue;

    let finalChunks = chunks;
    if (chunks.length > 1 && (first.attrs.wrap !== 'none' || chunks.some((chunk) => chunk.wrap !== 'none'))) {
      finalChunks = chunks.map((chunk) => ({
        ...chunk,
        wrap: 'none' as const,
        marginRight: 0,
      }));
    }

    if (chunksSignature(finalChunks) === groupSignature(group)) continue;

    replacements.push({
      from: first.pos,
      to: group[group.length - 1]!.pos + group[group.length - 1]!.node.nodeSize,
      nodes: finalChunks.map((chunk) =>
        schema.nodes.table.create(chunk as unknown as Record<string, unknown>),
      ),
    });
  }

  if (replacements.length === 0) return false;

  const { tr } = view.state;
  for (const replacement of replacements.sort((a, b) => b.from - a.from)) {
    tr.replaceWith(replacement.from, replacement.to, replacement.nodes);
  }
  tr.setMeta('addToHistory', false);
  tr.setMeta('cdeTablePagination', true);
  view.dispatch(tr);
  return true;
}

export interface TableSplitPlan {
  from: number;
  to: number;
  nodes: ProseMirrorNode[];
  splitIndex: number;
}

export function planTableSplit(
  view: EditorView,
  pos: number,
  maxHeight: number,
  attrsOverride?: WidgetTableAttrs,
): TableSplitPlan | null {
  if (maxHeight <= 80) return null;

  const doc = view.state.doc;
  let candidatePos = 0;
  let candidateNode: ProseMirrorNode | null = null;
  let candidateDom: HTMLElement | null = null;

  for (let i = 0; i < doc.childCount; i += 1) {
    const node = doc.child(i);
    if (node.type.name === 'table' && candidatePos === pos) {
      candidateNode = node;
      candidateDom = tableDom(view, pos);
      break;
    }
    candidatePos += node.nodeSize;
  }
  if (!candidateNode || !candidateDom) return null;

  const candidate: TableCandidate = {
    pos: candidatePos,
    node: candidateNode,
    dom: candidateDom,
    attrs: attrsOverride
      ? normalizeAttrs(attrsOverride)
      : normalizeAttrs(candidateNode.attrs as Partial<WidgetTableAttrs>),
    rowHeights: measureRowHeights(candidateDom),
  };
  if (candidateDom.getBoundingClientRect().height <= maxHeight + 1) return null;

  const splitIndex = chooseSplitIndex(candidate, maxHeight - 6);
  if (splitIndex <= 0) return null;

  const { first, second } = splitAttrsAtRow(candidate.attrs, splitIndex, true);
  if (!first || !second) return null;

  const blockWrap = candidate.attrs.wrap !== 'none';
  const firstFinal = blockWrap ? { ...first, wrap: 'none' as const, marginRight: 0 } : first;
  const secondFinal = blockWrap ? { ...second, wrap: 'none' as const, marginRight: 0 } : second;

  const { schema } = view.state;
  return {
    from: candidate.pos,
    to: candidate.pos + candidate.node.nodeSize,
    splitIndex,
    nodes: [
      schema.nodes.table.create(firstFinal as unknown as Record<string, unknown>),
      schema.nodes.table.create(secondFinal as unknown as Record<string, unknown>),
    ],
  };
}

/**
 * After splitting one chunk, fold the following continuations of the same
 * table into the remainder and re-chunk it to full pages. This avoids leaving a
 * 2-row stub on its own page when the next chunk would have fit below it.
 */
export function mergeSplitTail(
  view: EditorView,
  plan: TableSplitPlan,
  capacity: number,
): TableSplitPlan | null {
  if (capacity <= 80) return null;
  const secondAttrs = normalizeAttrs(plan.nodes[1]?.attrs as Partial<WidgetTableAttrs>);
  const tableId = secondAttrs.tableId;
  if (!tableId) return null;

  const { doc } = view.state;
  let pos = plan.to;
  const following: Array<{ pos: number; node: ProseMirrorNode }> = [];
  while (pos < doc.content.size) {
    const node = doc.nodeAt(pos);
    if (!node || node.type.name !== 'table') break;
    if ((node.attrs as Partial<WidgetTableAttrs>).tableId !== tableId) break;
    following.push({ pos, node });
    pos += node.nodeSize;
  }
  if (following.length === 0) return null;

  let logical = secondAttrs;
  for (const entry of following) {
    logical = joinTableAttrs(
      logical,
      normalizeAttrs(entry.node.attrs as Partial<WidgetTableAttrs>),
    );
  }

  const currentDom = tableDom(view, plan.from);
  const currentHeights = currentDom ? measureRowHeights(currentDom) : [];
  const heights: number[] = [];
  const headerHeight = currentHeights[0] ?? logical.rowHeights[0] ?? 36;
  heights.push(headerHeight);
  heights.push(
    ...(currentHeights.length > plan.splitIndex
      ? currentHeights.slice(plan.splitIndex)
      : logical.rowHeights.slice(1).map((height) => height ?? 36)),
  );
  for (const entry of following) {
    const dom = tableDom(view, entry.pos);
    const measured = dom ? measureRowHeights(dom) : [];
    const dataRows =
      measured.length > 1 &&
      Boolean((entry.node.attrs as Partial<WidgetTableAttrs>).withHeaderRow)
        ? measured.slice(1)
        : measured;
    heights.push(...dataRows);
  }

  const rowHeights = logical.rowHeights.slice();
  heights.forEach((height, index) => {
    rowHeights[index] = Math.max(1, Math.round(height));
  });
  logical = normalizeAttrs({ ...logical, rowHeights });

  const chunks = chunkContinuationRows(logical, heights, capacity);
  if (chunks.length === 0) return null;

  const last = following[following.length - 1]!;
  return {
    from: plan.from,
    to: last.pos + last.node.nodeSize,
    splitIndex: plan.splitIndex,
    nodes: [
      plan.nodes[0]!,
      ...chunks.map((chunk) =>
        view.state.schema.nodes.table.create(chunk as unknown as Record<string, unknown>),
      ),
    ],
  };
}

export function splitTableAtPosition(
  view: EditorView,
  pos: number,
  maxHeight: number,
): boolean {
  if (tableHasFocus(view)) return false;

  const plan = planTableSplit(view, pos, maxHeight);
  if (!plan) return false;

  const { tr } = view.state;
  tr.replaceWith(plan.from, plan.to, plan.nodes);
  tr.setMeta('addToHistory', false);
  tr.setMeta('cdeTablePagination', true);
  view.dispatch(tr);
  return true;
}

/**
 * Pagination splits a table into continuation chunks that live in the
 * document (so they can be measured and printed). Those chunks are a rendering
 * artifact: persistence, undo snapshots and `onUpdate` payloads must expose
 * the logical table instead. This merges every joinable group back into a
 * single table node, leaving tables that were never split untouched.
 */
export function mergePaginationTablesInJSON(content: JSONContent[]): JSONContent[] {
  const merged: JSONContent[] = [];

  for (const node of content) {
    if (node.type !== 'table') {
      merged.push(node);
      continue;
    }

    const previous = merged[merged.length - 1];
    const attrs = normalizeAttrs(node.attrs as Partial<WidgetTableAttrs> | undefined);

    if (previous?.type === 'table' && joinableJsonTables(previous, node)) {
      const combined = joinTableAttrs(
        normalizeAttrs(previous.attrs as Partial<WidgetTableAttrs> | undefined),
        attrs,
      );
      previous.attrs = cleanPaginationAttrs(combined) as unknown as Record<string, unknown>;
      continue;
    }

    merged.push({
      ...node,
      attrs: cleanPaginationAttrs(attrs) as unknown as Record<string, unknown>,
    });
  }

  return merged;
}

function joinableJsonTables(previous: JSONContent, next: JSONContent): boolean {
  const a = normalizeAttrs(previous.attrs as Partial<WidgetTableAttrs> | undefined);
  const b = normalizeAttrs(next.attrs as Partial<WidgetTableAttrs> | undefined);
  if (a.wrap !== 'none' || b.wrap !== 'none') return false;
  if (a.colWidths.length !== b.colWidths.length) return false;
  return canJoinTables(a, b);
}

function cleanPaginationAttrs(attrs: WidgetTableAttrs): WidgetTableAttrs {
  const tableId = attrs.tableId?.startsWith('table-continuation-')
    ? null
    : attrs.tableId;
  return {
    ...attrs,
    tableId,
    isContinuation: false,
    hasRepeatedHeader: false,
  };
}
