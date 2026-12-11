export {
  DocumentEditor,
  type DocumentContent,
  type DocumentEditorOptions,
  type DocumentEditorUpdatePayload,
  type PageSize,
  type PageColumns,
  type PageMargins,
  type PageOrientation,
  type PaginationResult,
  type DocumentRestrictions,
  type PageConfig,
} from './DocumentEditor';
export { Ruler, type RulerOptions } from './Ruler';

export type { PageData, ActivePageFocus, HeaderFooterConfig } from './types';

export { Toolbar, type ToolbarOptions } from './Toolbar';
export {
  EditorContextMenu,
  type EditorContextMenuOptions,
} from './EditorContextMenu';
export { PrintPreview, type PrintPreviewOptions } from './Pagination';
export { PageStore, createEmptyPage } from './store/PageStore';

export { PagePagination, type PagePaginationOptions } from './extensions/PagePagination';
export { syncVirtualSheets } from './extensions/virtualPageLayout';
export { measurePageMetrics, resolvePageMetrics, resetPageMetricsCache, DEFAULT_PAGE_GAP_PX, type PageMetrics } from './extensions/pageMetrics';
export { createDocumentExtensions } from './extensions';
export {
  WidgetTable,
} from './extensions/widgetTable/WidgetTable';
export {
  canJoinTables,
  joinTableAttrs,
  splitAttrsAtRow,
  createWidgetTableAttrs,
  type WidgetTableAttrs,
} from './extensions/widgetTable/model';

export {
  openFilerobotModal,
  type FilerobotModalOptions,
} from './utils/filerobotEditor';

export type { Editor, JSONContent, Extensions } from '@tiptap/core';
