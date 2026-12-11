import { fitColWidthsToWidth, tablePixelWidth, MIN_COL_WIDTH, type WidgetTableAttrs } from './extensions/widgetTable/model';
import {
  Editor,
  type Extensions,
  type JSONContent,
} from '@tiptap/core';
import { DOMSerializer } from '@tiptap/pm/model';
import { Toolbar } from './Toolbar';
import { EditorContextMenu } from './EditorContextMenu';
import { createDocumentExtensions } from './extensions';
import { PagePagination } from './extensions/PagePagination';
import { mergePaginationTablesInJSON } from './extensions/tablePagination';
import { measurePageMetrics, resolvePageMetrics, DEFAULT_PAGE_GAP_PX, type PageMetrics } from './extensions/pageMetrics';
import { syncVirtualSheets } from './extensions/virtualPageLayout';
import { Ruler } from './Ruler';
import { HeaderFooterInlineEditor } from './utils/headerFooterInlineEditor';
import {
  findTextMatches,
  replaceAllTextMatches,
  replaceTextMatch,
  selectTextMatch,
  type DocumentSearchMatch,
} from './pages/findReplace';
import type {
  DocumentContent,
  DocumentEditorUpdatePayload,
  PageData,
  PageColumns,
  PageMargins,
  PageOrientation,
  PageSize,
  PaginationResult,
  DocumentRestrictions,
  PageConfig,
  HeaderFooterConfig,
} from './types';
import { EMPTY_DOC } from './types';
import './styles/document.css';
import './styles/toolbar.css';
import './styles/image-widget.css';
import {
  fileAltName,
  insertPreparedImages,
  prepareImage,
  prepareImageSource,
  type ImageInsertLimits,
  type PreparedImage,
} from './utils/imageInsert';
import { openLinkModal } from './utils/linkModal';

export type {
  DocumentContent,
  DocumentEditorUpdatePayload,
  PageData,
  PageSize,
  PageColumns,
  PageMargins,
  PageOrientation,
  PaginationResult,
  DocumentRestrictions,
  PageConfig,
} from './types';

export interface DocumentEditorOptions {
  /** Host element. Becomes `.cde-workspace`. */
  element: HTMLElement;
  initialContent?: DocumentContent;
  /** Physical page size. Defaults to US Letter. */
  pageSize?: PageSize;
  orientation?: PageOrientation;
  margins?: Partial<PageMargins>;
  columns?: PageColumns;
  lineNumbers?: boolean;
  editable?: boolean;
  /** Show the formatting toolbar. Defaults to true. */
  toolbar?: boolean;
  /** Custom right-click menu inside pages. Defaults to true. */
  contextMenu?: boolean;
  /** Title shown in the Word-style title bar. */
  documentTitle?: string;
  /**
   * Virtual page pagination with background sheets.
   * Defaults to true.
   */
  pagination?: boolean;
  restrictions?: DocumentRestrictions;
  /** Dual horizontal & vertical interactive margin rulers. Defaults to true. */
  ruler?: boolean;
  pageConfigs?: Record<number, PageConfig>;
  headerFooter?: Partial<HeaderFooterConfig>;
  placeholder?: string;
  extensions?: Extensions;
  onUpdate?: (data: DocumentEditorUpdatePayload) => void;
  onPaginated?: (result: PaginationResult) => void;
  /** Emitted when pagination does not converge within the pass limit. */
  onLayoutWarning?: (info: { passes: number; pageCount: number }) => void;
}

/**
 * Single-instance document editor with Google Docs-style continuous pagination.
 * A single TipTap/ProseMirror instance flows over mathematically calculated
 * background sheets with zero node splitting, native undo/redo, and continuous selection.
 */
export class DocumentEditor {
  private readonly workspaceElement: HTMLElement;
  private readonly stageElement: HTMLElement;
  private readonly virtualSheetsElement: HTMLElement;
  private readonly editorLayerElement: HTMLElement;
  private readonly editorMountElement: HTMLElement;

  public readonly editor: Editor;
  private toolbar: Toolbar | null = null;
  private contextMenu: EditorContextMenu | null = null;
  private ruler: Ruler | null = null;
  private headerFooterEditor: HeaderFooterInlineEditor | null = null;
  private restrictions: DocumentRestrictions;
  private pageConfigs: Map<number, PageConfig> = new Map();
  private headerFooterConfig: HeaderFooterConfig;

  private pageSize: PageSize;
  private orientation: PageOrientation;
  private margins: PageMargins;
  private columns: PageColumns;
  private lineNumbers: boolean;
  private paginationEnabled: boolean;
  private editable: boolean;
  private metrics: PageMetrics;
  private destroyed = false;
  private pageCount = 1;

  private readonly onUpdate?: (data: DocumentEditorUpdatePayload) => void;
  private readonly onPaginated?: (result: PaginationResult) => void;

  public get editorInstance(): Editor {
    return this.editor;
  }

  constructor(options: DocumentEditorOptions) {
    this.pageSize = options.pageSize ?? 'letter';
    this.orientation = options.orientation ?? 'portrait';
    const defaultMargin = this.pageSize === 'a4' ? 96 : 96;
    this.margins = { top: defaultMargin, right: defaultMargin, bottom: defaultMargin, left: defaultMargin, ...options.margins };
    this.columns = options.columns ?? 1;
    this.lineNumbers = options.lineNumbers ?? false;
    this.paginationEnabled = options.pagination ?? true;
    this.restrictions = {
      editable: options.editable ?? true,
      allowImages: true,
      allowTables: true,
      allowMarginEditing: true,
      allowPageSettings: true,
      allowFormatting: true,
      allowLinks: true,
      ...options.restrictions,
    };
    this.editable = this.restrictions.editable !== false;
    this.headerFooterConfig = {
      showHeader: false,
      headerLeft: '',
      headerCenter: '',
      headerRight: '',
      headerLine: false,
      showFooter: true,
      footerLeft: '',
      footerCenter: '',
      footerRight: '',
      footerLine: false,
      pageNumberFormat: 'page_x',
      pageNumberPosition: 'footer-right',
      differentFirstPage: false,
      ...options.headerFooter,
    };
    this.onUpdate = options.onUpdate;
    this.onPaginated = options.onPaginated;
    this.metrics = measurePageMetrics(this.pageSize, DEFAULT_PAGE_GAP_PX, this.orientation, this.margins);

    if (options.pageConfigs) {
      Object.entries(options.pageConfigs).forEach(([k, v]) => {
        this.pageConfigs.set(Number(k), v);
      });
    }

    this.workspaceElement = options.element;
    this.workspaceElement.classList.add('cde-workspace');
    this.workspaceElement.dataset.pageSize = this.pageSize;
    this.workspaceElement.dataset.pagination = this.paginationEnabled ? 'pages' : 'off';
    this.workspaceElement.dataset.orientation = this.orientation;
    this.workspaceElement.dataset.columns = String(this.columns);
    this.workspaceElement.dataset.lineNumbers = this.lineNumbers ? 'true' : 'false';

    // Build stage and layers
    this.stageElement = document.createElement('div');
    this.stageElement.className = `cde-document-stage cde-document-stage--${this.pageSize}`;
    this.stageElement.style.width = `${this.metrics.pageWidthPx}px`;

    this.virtualSheetsElement = document.createElement('div');
    this.virtualSheetsElement.className = 'cde-virtual-sheets';
    this.virtualSheetsElement.setAttribute('aria-hidden', 'true');
    this.stageElement.appendChild(this.virtualSheetsElement);

    this.editorLayerElement = document.createElement('div');
    this.editorLayerElement.className = 'cde-editor-layer';

    this.editorMountElement = document.createElement('div');
    this.editorMountElement.className = 'cde-editor-mount';
    this.editorLayerElement.appendChild(this.editorMountElement);

    this.stageElement.appendChild(this.editorLayerElement);
    this.workspaceElement.appendChild(this.stageElement);

    // Extensions setup
    const extensions: Extensions = [
      ...createDocumentExtensions({ placeholder: options.placeholder }),
      ...(options.extensions ?? []),
    ];

    extensions.push(
      PagePagination.configure({
        enabled: this.paginationEnabled,
        pageSize: this.pageSize,
        orientation: this.orientation,
        margins: this.margins,
        gapPx: DEFAULT_PAGE_GAP_PX,
        getPageConfig: (idx) => this.pageConfigs.get(idx),
        getHeaderFooter: () => this.headerFooterConfig,
        onLayoutWarning: (info) => options.onLayoutWarning?.(info),
        onPaginated: (result) => {
          this.pageCount = result.pageCount;
          this.workspaceElement.dataset.pageCount = String(result.pageCount);
          this.toolbar?.setPageCount(result.pageCount);
          this.ruler?.update();
          this.onPaginated?.(result);
          // Pagination is presentational: page-count changes must not serialize
          // the document or mark the consumer's form as dirty.
        },
      }),
    );

    const initialContent = options.initialContent ?? EMPTY_DOC;

    this.editor = new Editor({
      element: this.editorMountElement,
      extensions,
      content: initialContent,
      editable: this.editable,
      editorProps: {
        attributes: {
          class: 'cde-page-content ProseMirror',
          style: `padding: ${this.metrics.marginPx}px; min-height: ${this.metrics.pageHeightPx}px; width: ${this.metrics.pageWidthPx}px; box-sizing: border-box;`,
        },
                handlePaste: (_view, event) => {
          const items = event.clipboardData?.items;
          if (!items) return false;

          const imageFiles: File[] = [];
          for (let i = 0; i < items.length; i += 1) {
            if (items[i].type.startsWith('image/')) {
              const file = items[i].getAsFile();
              if (file) imageFiles.push(file);
            }
          }
          if (imageFiles.length === 0) return false;

          event.preventDefault();
          if (this.restrictions.allowImages === false) return true;

          const at = this.editor.state.selection.from;
          void this.insertImageFiles(imageFiles, at);
          return true;
        },
        handleDrop: (_view, event) => {
          const files = event.dataTransfer?.files;
          if (!files || files.length === 0) return false;

          const imageFiles: File[] = [];
          for (let i = 0; i < files.length; i += 1) {
            if (files[i].type.startsWith('image/')) imageFiles.push(files[i]);
          }
          if (imageFiles.length === 0) return false;

          event.preventDefault();
          if (this.restrictions.allowImages === false) return true;

          let at = this.editor.state.selection.from;
          const coords = this.editor.view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          if (coords) at = coords.pos;
          void this.insertImageFiles(imageFiles, at);
          return true;
        },
      },
      onUpdate: ({ transaction }) => {
        // Pagination decorations only move spacer widgets, and table chunking
        // is a layout artifact: neither may serialize/emit the document.
        if (
          transaction.getMeta('cdePagePagination') ||
          transaction.getMeta('cdeTablePagination')
        ) {
          return;
        }
        this.emitUpdate();
        this.syncToolbarStats();
      },
      onSelectionUpdate: () => {
        this.toolbar?.notifyEditorChanged();
        this.ruler?.update();
      },
    });

    this.applyLayoutStyles();

    if (options.toolbar ?? true) {
      this.toolbar = new Toolbar({
        container: this.workspaceElement,
        getEditor: () => this.editor,
        documentTitle: options.documentTitle ?? 'Documento',
        onPrint: () => this.print(),
        getRestrictions: () => this.getRestrictions(),
        setRestrictions: (restrictions) => this.setRestrictions(restrictions),
        insertImageFiles: (files, atPos) => this.insertImageFiles(files, atPos),
        insertImageSource: (src, alt) => this.insertImageSource(src, alt),
        pageLayout: {
          getPageSize: () => this.pageSize,
          setPageSize: (value) => this.setPageSize(value),
          getOrientation: () => this.orientation,
          setOrientation: (value) => this.setOrientation(value),
          setPageOrientation: (scope, orientation) => this.setPageOrientation(scope, orientation),
          getMargins: () => ({ ...this.margins }),
          setMargins: (value) => this.setMargins(value),
          setPageMargins: (scope, margins) => this.setPageMargins(scope, margins),
          getCurrentPageIndex: () => this.getActivePageIndex(),
          getColumns: () => this.columns,
          setColumns: (value) => this.setColumns(value),
          getLineNumbers: () => this.lineNumbers,
          toggleLineNumbers: () => this.setLineNumbers(!this.lineNumbers),
          insertPageBreak: () => this.insertPageBreak(),
          getRulerVisible: () => this.isRulerVisible(),
          toggleRuler: () => this.toggleRuler(),
          getPagination: () => this.paginationEnabled,
          setPagination: (value) => this.setPagination(value),
          getHeaderFooter: () => this.getHeaderFooter(),
          setHeaderFooter: (cfg) => this.setHeaderFooter(cfg),
          editHeaderFooter: (zone) => this.editHeaderFooter(zone),
          closeHeaderFooterEditor: () => this.closeHeaderFooterEditor(),
          isHeaderFooterEditing: () => this.isHeaderFooterEditing(),
          setHeaderFooterLocked: (locked) => this.setHeaderFooterLocked(locked),
        },
        documentSearch: {
          find: (term, caseSensitive) => this.findInDocument(term, caseSensitive),
          goTo: (match) => this.goToSearchMatch(match),
          replace: (match, replacement) => this.replaceSearchMatch(match, replacement),
          replaceAll: (term, replacement, caseSensitive) =>
            this.replaceAllInDocument(term, replacement, caseSensitive),
        },
      });
    }

    this.headerFooterEditor = new HeaderFooterInlineEditor({
      stage: this.stageElement,
      workspace: this.workspaceElement,
      getConfig: () => this.headerFooterConfig,
      draft: (patch) => {
        this.headerFooterConfig = { ...this.headerFooterConfig, ...patch };
      },
      commit: (patch) => this.setHeaderFooter(patch),
      canEdit: () =>
        this.editable &&
        this.restrictions.editable !== false &&
        this.restrictions.allowPageSettings !== false &&
        this.paginationEnabled &&
        this.headerFooterConfig.locked !== true,
      onModeChange: (editing) => this.setHeaderFooterEditingMode(editing),
      onLock: (locked) => this.setHeaderFooterLocked(locked),
      restoreFocus: () => this.editor.commands.focus(),
    });
    this.syncHeaderFooterCapability();

    if (options.ruler ?? true) {
      this.ruler = new Ruler({
        stageElement: this.stageElement,
        getMetrics: () => this.getPageMetrics(this.getActivePageIndexCached()),
        getRestrictions: () => this.restrictions,
        getActivePageOffset: () => {
          const sheets = Array.from(this.stageElement.querySelectorAll<HTMLElement>('.cde-virtual-sheet'));
          const activeIdx = this.getActivePageIndexCached();
          const sheet = sheets[activeIdx] ?? sheets[0];
          const top = sheet ? sheet.offsetTop + 24 : 24;
          return {
            top,
            width: this.metrics.pageWidthPx,
            height: this.metrics.pageHeightPx,
          };
        },
        onMarginsChange: (margins) => this.setMargins(margins),
      });
    }

    if (options.contextMenu ?? true) {
      this.contextMenu = new EditorContextMenu({
        container: this.workspaceElement,
        getEditor: () => this.editor,
        editable: () => this.editable && this.restrictions.editable !== false,
        getRestrictions: () => this.restrictions,
      });
    }

    this.syncToolbarStats();
    this.emitUpdate();

    this.updatePrintPageStyle();
    window.addEventListener('beforeprint', this.handleBeforePrint);
    window.addEventListener('afterprint', this.handleAfterPrint);
    window.addEventListener('keydown', this.handleKeyDown);
    this.editor.view.dom.addEventListener(
      'cde:active-page-changed',
      this.handleActivePageChanged,
    );
  }

  public getEditor(): Editor | null {
    return this.editor;
  }

  public getToolbar(): Toolbar | null {
    return this.toolbar;
  }

  /** Maximum printable box for an image on the active page. */
  public getImageInsertLimits(): ImageInsertLimits {
    const metrics = this.getPageMetrics(this.getActivePageIndex());
    return {
      maxWidth: Math.max(64, metrics.bodyWidthPx - 2),
      maxHeight: Math.max(64, metrics.bodyHeightPx - 16),
    };
  }

  /** Optimize, constrain and insert files at a document position. */
  public async insertImageFiles(files: File[], atPos?: number): Promise<boolean> {
    if (
      files.length === 0 ||
      this.restrictions.allowImages === false ||
      this.editable === false ||
      this.destroyed
    ) {
      return false;
    }
    const limits = this.getImageInsertLimits();
    const prepared = await Promise.all(
      files.map((file) =>
        prepareImage(file, limits, fileAltName(file)).catch(() => null),
      ),
    );
    const images = prepared.filter((image): image is PreparedImage => image !== null);
    if (images.length === 0) return false;
    return insertPreparedImages(this.editor, images, atPos);
  }

  /** Insert an image URL / data URI, constrained to the page body. */
  public async insertImageSource(src: string, alt = ''): Promise<boolean> {
    if (
      !src ||
      this.restrictions.allowImages === false ||
      this.editable === false ||
      this.destroyed
    ) {
      return false;
    }
    const image = await prepareImageSource(src, this.getImageInsertLimits(), alt);
    return insertPreparedImages(this.editor, [image]);
  }

  public getPageCount(): number {
    return this.pageCount;
  }

  public getCharacterCount(): number {
    return this.editor.getText().length;
  }

  public getWordCount(): number {
    const text = this.editor.getText().trim();
    return text ? text.split(/\s+/).length : 0;
  }

  public isEmpty(): boolean {
    return this.editor.isEmpty;
  }

  public focus(position?: 'start' | 'end' | number): void {
    if (typeof position === 'number') {
      this.editor.commands.focus(position);
      return;
    }
    this.editor.commands.focus(position ?? 'start');
  }

  public refreshPagination(): void {
    const storage = this.editor.storage.pagePagination as
      | { scheduleRefresh?: (() => void) | null }
      | undefined;
    storage?.scheduleRefresh?.();
  }

  public getPages(): readonly PageData[] {
    const json = this.getJSON();
    const html = this.getHTML();
    return [
      {
        id: 'page-1',
        content: json,
        htmlCache: html,
      },
    ];
  }

  public findInDocument(
    term: string,
    caseSensitive = false,
  ): DocumentSearchMatch[] {
    if (!this.editor) return [];
    const matches = findTextMatches(this.editor, term, caseSensitive);
    return matches.map((m) => ({
      ...m,
      pageId: 'page-1',
      pageIndex: 0,
    }));
  }

  public goToSearchMatch(match: DocumentSearchMatch): void {
    if (!this.editor) return;
    selectTextMatch(this.editor, match);
  }

  public replaceSearchMatch(
    match: DocumentSearchMatch,
    replacement: string,
  ): void {
    if (!this.editor) return;
    replaceTextMatch(this.editor, match, replacement);
  }

  public replaceAllInDocument(
    term: string,
    replacement: string,
    caseSensitive = false,
  ): number {
    if (!this.editor) return 0;
    return replaceAllTextMatches(this.editor, term, replacement, caseSensitive);
  }

  public fitTablesToMargins(targetWidth?: number): void {
    const width = targetWidth ?? this.metrics.bodyWidthPx;
    if (!width || width <= 0) return;
    const { doc, tr } = this.editor.state;
    let modified = false;

    doc.descendants((node, pos) => {
      if (node.type.name === 'table') {
        const attrs = node.attrs as WidgetTableAttrs;
        const isWrapped = attrs.wrap === 'left' || attrs.wrap === 'right';
        const mr = isWrapped ? (attrs.marginRight ?? 16) : 0;
        const maxAllowed = Math.max(MIN_COL_WIDTH * (attrs.colWidths?.length || 1), width - mr);
        const currentW = tablePixelWidth(attrs);
        if (currentW > maxAllowed) {
          const next = fitColWidthsToWidth(attrs, maxAllowed);
          tr.setNodeMarkup(pos, undefined, next);
          modified = true;
        }
      }
    });

    if (modified) {
      this.editor.view.dispatch(tr);
    }
  }

  public setPageSize(pageSize: PageSize): void {
    if (this.pageSize === pageSize) return;
    this.pageSize = pageSize;
    this.metrics = measurePageMetrics(pageSize, DEFAULT_PAGE_GAP_PX, this.orientation, this.margins);
    this.workspaceElement.dataset.pageSize = pageSize;
    this.stageElement.className = `cde-document-stage cde-document-stage--${pageSize}`;
    this.stageElement.style.width = `${this.metrics.pageWidthPx}px`;

    const pm = this.editorMountElement.querySelector('.ProseMirror') as HTMLElement | null;
    if (pm) {
      pm.style.padding = `${this.metrics.marginPx}px`;
      pm.style.minHeight = `${this.metrics.pageHeightPx}px`;
      pm.style.width = `${this.metrics.pageWidthPx}px`;
      this.applyLayoutStyles();
    }

    const ext = this.editor.extensionManager.extensions.find(
      (e) => e.name === 'pagePagination',
    );
    if (ext) {
      ext.options.pageSize = pageSize;
      ext.options.orientation = this.orientation;
      ext.options.margins = this.margins;
      const storage = ext.storage as { metrics?: PageMetrics | null; scheduleRefresh?: (() => void) | null };
      storage.metrics = this.metrics;
      storage.scheduleRefresh?.();
    }
    this.updatePrintPageStyle();
  }

  public getOrientation(): PageOrientation {
    return this.orientation;
  }

  public getPageSize(): PageSize {
    return this.pageSize;
  }

  public getMargins(): PageMargins {
    return { ...this.margins };
  }

  public setOrientation(orientation: PageOrientation): void {
    if (this.orientation === orientation) return;
    this.orientation = orientation;
    this.metrics = measurePageMetrics(this.pageSize, DEFAULT_PAGE_GAP_PX, orientation, this.margins);
    this.stageElement.style.width = `${this.metrics.pageWidthPx}px`;
    this.workspaceElement.dataset.orientation = orientation;
    this.applyLayoutStyles();
    this.refreshPaginationMetrics();
    this.updatePrintPageStyle();
  }

  public setMargins(margins: Partial<PageMargins>): void {
    this.margins = { ...this.margins, ...margins };
    this.metrics = measurePageMetrics(this.pageSize, DEFAULT_PAGE_GAP_PX, this.orientation, this.margins);
    this.applyLayoutStyles();
    this.refreshPaginationMetrics();
    this.updateRuler();
  }

  public setColumns(columns: PageColumns): void {
    this.columns = columns;
    this.workspaceElement.dataset.columns = String(columns);
    this.applyLayoutStyles();
    this.refreshPaginationMetrics();
  }

  public setLineNumbers(enabled: boolean): void {
    this.lineNumbers = enabled;
    this.workspaceElement.dataset.lineNumbers = enabled ? 'true' : 'false';
    this.applyLayoutStyles();
  }

  public setRulerVisible(visible: boolean): void {
    this.ruler?.setVisible(visible);
  }

  public isRulerVisible(): boolean {
    return this.ruler?.isVisible() ?? false;
  }

  public toggleRuler(): void {
    this.ruler?.toggle();
  }

  public getHeaderFooter(): HeaderFooterConfig {
    return { ...this.headerFooterConfig };
  }

  public setHeaderFooter(config: Partial<HeaderFooterConfig>): void {
    // A locked header/footer only accepts the unlock operation.
    if (this.headerFooterConfig.locked && config.locked !== false) return;
    if (this.headerFooterEditor?.isEditing()) this.headerFooterEditor.exit(false, false);

    this.headerFooterConfig = { ...this.headerFooterConfig, ...config };
    this.syncHeaderFooterCapability();
    syncVirtualSheets(
      this.stageElement,
      (idx) => this.getPageMetrics(idx),
      this.pageCount,
      24,
      this.headerFooterConfig,
    );
    const storage = this.editor.storage.pagePagination as any;
    storage?.scheduleRefresh?.();
    this.toolbar?.notifyEditorChanged();
    this.emitUpdate();
  }

  /** Opens the Word-like in-place editor for the header or the footer. */
  public editHeaderFooter(zone: 'header' | 'footer' = 'header'): void {
    this.headerFooterEditor?.enter(
      zone,
      this.headerFooterConfig.differentFirstPage ? 1 : 0,
    );
  }

  public closeHeaderFooterEditor(): void {
    this.headerFooterEditor?.exit(true);
  }

  public isHeaderFooterEditing(): boolean {
    return this.headerFooterEditor?.isEditing() ?? false;
  }

  public isHeaderFooterLocked(): boolean {
    return this.headerFooterConfig.locked === true;
  }

  /** Locks/unlocks in-sheet header and footer editing. */
  public setHeaderFooterLocked(locked: boolean): void {
    if (this.headerFooterConfig.locked === locked) return;
    if (locked) this.headerFooterEditor?.exit(true);
    this.setHeaderFooter({ locked });
  }

  private setHeaderFooterEditingMode(editing: boolean): void {
    this.workspaceElement.classList.toggle('cde-hf-editing', editing);
    this.workspaceElement.dataset.hfEditing = editing ? 'true' : 'false';
    this.editor.setEditable(!editing && this.editable && this.restrictions.editable !== false);
  }

  private syncHeaderFooterCapability(): void {
    const interactive =
      this.editable &&
      this.restrictions.editable !== false &&
      this.restrictions.allowPageSettings !== false &&
      this.paginationEnabled;
    const canEdit = interactive && this.headerFooterConfig.locked !== true;
    this.stageElement.dataset.hfInteractive = interactive ? 'true' : 'false';
    this.stageElement.dataset.hfEditable = canEdit ? 'true' : 'false';
    this.stageElement.dataset.hfLocked = this.headerFooterConfig.locked ? 'true' : 'false';
  }

  private applyLayoutStyles(): void {
    const pm = this.editorMountElement.querySelector('.ProseMirror') as HTMLElement | null;
    if (pm) {
      pm.style.padding = `${this.margins.top}px ${this.margins.right}px ${this.margins.bottom}px ${this.margins.left}px`;
      pm.style.minHeight = `${this.metrics.pageHeightPx}px`;
      pm.style.width = `${this.metrics.pageWidthPx}px`;
      pm.style.columnCount = String(this.columns);
      pm.style.columnGap = '2rem';
    }
    this.stageElement.style.setProperty('--cde-page-height', `${this.metrics.pageHeightPx}px`);
    this.stageElement.style.setProperty('--cde-body-height', `${this.metrics.bodyHeightPx}px`);
    this.stageElement.style.setProperty('--cde-body-width', `${this.metrics.bodyWidthPx}px`);
    this.stageElement.dataset.orientation = this.orientation;
    this.stageElement.dataset.columns = String(this.columns);
    this.notifyMetricsChanged();
    this.updateRuler();
  }

  private notifyMetricsChanged(): void {
    // Scoped to this editor: images of other instances must not re-measure.
    this.editor.view.dom.dispatchEvent(
      new CustomEvent('cde:page-metrics-changed', { bubbles: true }),
    );
  }

  private updateRuler(): void {
    this.ruler?.update();
  }

  private refreshPaginationMetrics(): void {
    const ext = this.editor.extensionManager.extensions.find((e) => e.name === 'pagePagination');
    if (ext) {
      ext.options.pageSize = this.pageSize;
      ext.options.orientation = this.orientation;
      ext.options.margins = this.margins;
      const storage = ext.storage as {
        metrics?: PageMetrics | null;
        invalidateLayout?: (() => void) | null;
        scheduleRefresh?: (() => void) | null;
      };
      // Drop cached metrics and previously failed table splits: they were
      // computed against the old page geometry.
      storage.metrics = null;
      (storage.invalidateLayout ?? storage.scheduleRefresh)?.();
    }
  }

  private insertPageBreak(): void {
    (this.editor.chain().focus() as any).insertPageBreak().run();
  }

  public setPagination(enabled: boolean): void {
    if (this.paginationEnabled === enabled) return;
    if (!enabled) this.headerFooterEditor?.exit(true);
    this.paginationEnabled = enabled;
    this.workspaceElement.dataset.pagination = enabled ? 'pages' : 'off';
    this.syncHeaderFooterCapability();
    const storage = this.editor.storage.pagePagination as
      | { setEnabled?: (value: boolean) => void; scheduleRefresh?: () => void }
      | undefined;
    if (!enabled) {
      this.virtualSheetsElement.replaceChildren();
      storage?.setEnabled?.(false);
    } else {
      storage?.setEnabled?.(true);
      storage?.scheduleRefresh?.();
    }
  }

  public setEditable(editable: boolean): void {
    if (!editable) this.headerFooterEditor?.exit(true, false);
    this.editable = editable;
    this.editor.setEditable(editable && !this.headerFooterEditor?.isEditing());
    this.syncHeaderFooterCapability();
  }

  /**
   * Rendered HTML of the document. Table continuation chunks produced by the
   * pagination engine are merged back, so consumers never persist a layout
   * artifact as content.
   */
  public getHTML(): string {
    if (!this.hasPaginationChunks()) return this.editor.getHTML();

    const schema = this.editor.schema;
    const node = schema.nodeFromJSON(this.getJSON());
    const fragment = DOMSerializer.fromSchema(schema).serializeFragment(node.content);
    const container = document.createElement('div');
    container.appendChild(fragment);
    return container.innerHTML;
  }

  /** Logical document JSON (pagination chunks merged). */
  public getJSON(): JSONContent {
    return this.getSourceJSON();
  }

  /**
   * Same as {@link getJSON}: the document without pagination artifacts.
   * Explicit alias for integrations that want to make that contract obvious.
   */
  public getSourceJSON(): JSONContent {
    const json = this.editor.getJSON();
    if (!this.hasPaginationChunks()) return json;
    return {
      ...json,
      content: mergePaginationTablesInJSON(json.content ?? []),
    };
  }

  private hasPaginationChunks(): boolean {
    let found = false;
    this.editor.state.doc.descendants((node) => {
      if (found) return false;
      if (
        node.type.name === 'table' &&
        Boolean((node.attrs as { isContinuation?: boolean }).isContinuation)
      ) {
        found = true;
        return false;
      }
      return true;
    });
    return found;
  }

  public setContent(content: DocumentContent, emitUpdate = true): void {
    this.editor.commands.setContent(content, emitUpdate);
    if (emitUpdate) {
      this.emitUpdate();
      this.syncToolbarStats();
    }
  }

  private emitUpdate(): void {
    if (this.destroyed) return;
    const json = this.getJSON();
    const html = this.getHTML();
    this.onUpdate?.({
      html,
      json,
      pages: [{ id: 'page-1', content: json, htmlCache: html }],
      pageCount: this.pageCount,
    });
  }

  private syncToolbarStats(): void {
    const text = this.editor.getText();
    const characters = text.length;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    this.toolbar?.setDocumentStats({ characters, words });
    this.toolbar?.setPageCount(this.pageCount);
  }

  public getRestrictions(): Readonly<DocumentRestrictions> {
    return { ...this.restrictions };
  }

  public setRestrictions(restrictions: Partial<DocumentRestrictions>): void {
    this.restrictions = { ...this.restrictions, ...restrictions };
    if (this.restrictions.editable != null) {
      this.setEditable(this.restrictions.editable);
    }
    this.workspaceElement.classList.toggle('cde-readonly', this.restrictions.editable === false);
    this.workspaceElement.dataset.allowImages = String(this.restrictions.allowImages !== false);
    this.workspaceElement.dataset.allowTables = String(this.restrictions.allowTables !== false);
    this.workspaceElement.dataset.allowMarginEditing = String(this.restrictions.allowMarginEditing !== false);
    this.syncHeaderFooterCapability();
    this.ruler?.update();
    this.toolbar?.notifyEditorChanged();
  }

  public getCurrentPageIndex(): number {
    return this.getActivePageIndex();
  }

  /** Cheap active-page lookup for ruler updates (avoids re-measuring the doc). */
  private getActivePageIndexCached(): number {
    const storage = this.editor.storage.pagePagination as
      | { activePage?: number }
      | undefined;
    return typeof storage?.activePage === 'number'
      ? storage.activePage
      : this.getActivePageIndex();
  }

  public getActivePageIndex(): number {
    // Table cells are separate contenteditable roots. While one is focused,
    // the pagination storage is the authoritative page (the ProseMirror
    // selection may still be at the top of the document).
    const storage = this.editor.storage.pagePagination as
      | { activePage?: number }
      | undefined;
    const active = document.activeElement;
    const focusInThisEditor =
      active instanceof Element &&
      this.editor.view.dom.contains(active) &&
      Boolean(active.closest('.cde-wt'));
    if (focusInThisEditor && typeof storage?.activePage === 'number') {
      return storage.activePage;
    }
    try {
      const { selection } = this.editor.state;
      const coords = this.editor.view.coordsAtPos(selection.from);
      // Query the stage, not the cached container: the pagination engine may
      // have recreated the sheets layer after a disable/enable cycle.
      const sheets = Array.from(this.stageElement.querySelectorAll('.cde-virtual-sheet'));
      for (let i = 0; i < sheets.length; i++) {
        const rect = sheets[i].getBoundingClientRect();
        if (coords.top >= rect.top && coords.top <= rect.bottom) {
          return i;
        }
      }
    } catch {
      // fallback
    }
    return 0;
  }

  public getPageConfig(pageIndex: number): PageConfig {
    return {
      pageSize: this.pageSize,
      orientation: this.orientation,
      margins: { ...this.margins },
      ...(this.pageConfigs.get(pageIndex) || {}),
    };
  }

  public setPageConfig(pageIndex: number, config: Partial<PageConfig>): void {
    const existing = this.getPageConfig(pageIndex);
    this.pageConfigs.set(pageIndex, {
      ...existing,
      ...config,
      margins: {
        ...existing.margins,
        ...(config.margins || {}),
      },
    });
    this.refreshPaginationMetrics();
    this.ruler?.update();
  }

  public setPageOrientation(pageIndexOrScope: number | 'all', orientation: PageOrientation): void {
    if (pageIndexOrScope === 'all') {
      this.setOrientation(orientation);
      this.pageConfigs.forEach((cfg, idx) => {
        cfg.orientation = orientation;
        this.pageConfigs.set(idx, cfg);
      });
      this.refreshPaginationMetrics();
      this.ruler?.update();
      return;
    }
    this.setPageConfig(pageIndexOrScope, { orientation });
  }

  public setPageMargins(pageIndexOrScope: number | 'all', margins: Partial<PageMargins>): void {
    if (pageIndexOrScope === 'all') {
      this.setMargins(margins);
      this.pageConfigs.forEach((cfg, idx) => {
        cfg.margins = { ...cfg.margins, ...margins };
        this.pageConfigs.set(idx, cfg);
      });
      this.refreshPaginationMetrics();
      this.ruler?.update();
      return;
    }
    this.setPageConfig(pageIndexOrScope, { margins });
  }

  public getPageMetrics(pageIndex = 0): PageMetrics {
    const config = this.pageConfigs.get(pageIndex);
    return resolvePageMetrics(this.metrics, config, 24);
  }

  private updatePrintPageStyle(): void {
    let styleEl = document.getElementById('cde-print-page-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'cde-print-page-style';
      document.head.appendChild(styleEl);
    }
    const size = this.pageSize === 'a4' ? 'A4' : 'letter';
    const orient = this.orientation === 'landscape' ? 'landscape' : 'portrait';
    styleEl.textContent = `
      @page {
        size: ${size} ${orient};
        margin: 0 !important;
      }
      @media print {
        .cde-document-stage {
          width: ${this.metrics.pageWidthPx}px !important;
        }
      }
    `;
  }

  private handleActivePageChanged = (): void => {
    this.ruler?.update();
  };

  private handleBeforePrint = (): void => {
    this.headerFooterEditor?.exit(true);
    this.updatePrintPageStyle();    const ext = this.editor?.extensionManager?.extensions.find(
      (e) => e.name === 'pagePagination',
    );
    if (ext) {
      const storage = ext.storage as { setGapPx?: (gap: number) => void };
      storage.setGapPx?.(0);
    }
  };

  private handleAfterPrint = (): void => {
    const ext = this.editor?.extensionManager?.extensions.find(
      (e) => e.name === 'pagePagination',
    );
    if (ext) {
      const storage = ext.storage as { setGapPx?: (gap: number) => void };
      storage.setGapPx?.(24);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const insideEditor =
      this.workspaceElement.contains(document.activeElement) ||
      document.activeElement === document.body;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
      if (insideEditor) {
        e.preventDefault();
        this.print();
      }
      return;
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      (e.key === 'k' || e.key === 'K') &&
      insideEditor &&
      this.restrictions.allowLinks !== false &&
      this.editable &&
      !this.isHeaderFooterEditing()
    ) {
      e.preventDefault();
      openLinkModal({ editor: this.editor });
    }
  };

  public print(): void {
    this.handleBeforePrint();
    window.print();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('beforeprint', this.handleBeforePrint);
    window.removeEventListener('afterprint', this.handleAfterPrint);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.editor.view.dom.removeEventListener(
      'cde:active-page-changed',
      this.handleActivePageChanged,
    );
    document.getElementById('cde-print-page-style')?.remove();
    this.headerFooterEditor?.destroy();
    this.ruler?.destroy();
    this.toolbar?.destroy();
    this.contextMenu?.destroy();
    this.editor.destroy();
    this.stageElement.remove();
  }
}
