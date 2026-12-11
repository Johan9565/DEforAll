import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/core';
import type { NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import { NodeSelection } from '@tiptap/pm/state';
import { getFilterCss, IMAGE_FILTERS } from '../../utils/imageEffects';
import { openFilerobotModal } from '../../utils/filerobotEditor';
import { optimizeImage } from '../../utils/imageOptimizer';
import type { PageMetrics } from '../pageMetrics';
import {
  lucideSvg,
  Crop,
  Sliders,
  Palette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  WrapText,
  Sparkles,
  Trash2,
  Check,
  type IconNode,
} from '../../icons';

interface ImageLimits {
  maxWidth: number;
  maxHeight: number;
}

const MIN_SIZE = 40;

export class CustomImageView implements NodeView {
  public dom: HTMLElement;
  private box: HTMLElement;
  private img: HTMLImageElement;
  private quickBar: HTMLElement | null = null;
  private handles: HTMLElement[] = [];
  private badge: HTMLElement | null = null;
  private closePopover: (() => void) | null = null;

  private node: ProseMirrorNode;
  private editor: Editor;
  private getPos: () => number | undefined;
  /** ProseMirror root of the owning editor; scopes global-ish events. */
  private readonly eventRoot: HTMLElement;

  private readonly onImageLoad = () => {
    this.renderSize();
  };

  private readonly onLayoutChange = () => {
    this.renderSize();
  };

  constructor(node: ProseMirrorNode, editor: Editor, getPos: () => number | undefined) {
    this.node = node;
    this.editor = editor;
    this.getPos = getPos;

    this.dom = document.createElement('div');
    this.dom.contentEditable = 'false';
    this.box = document.createElement('div');
    this.box.className = 'cde-image-box';
    this.img = document.createElement('img');
    this.img.className = 'cde-image';
    this.img.draggable = false;
    this.img.decoding = 'async';
    this.img.addEventListener('load', this.onImageLoad);
    this.img.addEventListener('error', () => {
      this.dom.classList.add('has-error');
    });

    this.box.appendChild(this.img);
    this.dom.appendChild(this.box);

    this.renderAttributes();

    this.box.addEventListener('click', (event) => {
      event.stopPropagation();
      this.dispatchNodeSelection();
    });

    this.box.addEventListener('contextmenu', () => {
      this.dispatchNodeSelection();
    });

    this.box.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      event.preventDefault();
      this.openAdvancedEditor();
    });

    this.eventRoot = editor.view.dom;
    this.eventRoot.addEventListener('cde:page-metrics-changed', this.onLayoutChange);
  }

  public dispatchNodeSelection(): void {
    const pos = this.getPos();
    if (typeof pos !== 'number' || this.editor.isDestroyed) return;
    try {
      const tr = this.editor.state.tr.setSelection(
        NodeSelection.create(this.editor.state.doc, pos),
      );
      this.editor.view.dispatch(tr);
    } catch {
      // Cursor may be inside a non-editable wrapper in odd selections.
    }
  }

  public stopEvent(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        '.cde-img-handle, .cde-img-quick-bar, .cde-img-menu, .cde-img-filter-popover',
      )
    ) {
      return true;
    }
    return false;
  }

  public ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type === 'attributes' || mutation.type === 'selection';
  }

  private getLimits(): ImageLimits {
    const extension = this.editor.extensionManager.extensions.find(
      (ext) => ext.name === 'pagePagination',
    );
    const metrics = (extension?.storage as { metrics?: PageMetrics | null } | undefined)?.metrics;
    if (metrics && metrics.bodyWidthPx > 0 && metrics.bodyHeightPx > 0) {
      return {
        maxWidth: Math.max(MIN_SIZE, metrics.bodyWidthPx - 2),
        maxHeight: Math.max(MIN_SIZE, metrics.bodyHeightPx - 16),
      };
    }
    const pm = this.editor.view.dom;
    const style = window.getComputedStyle(pm);
    const width =
      pm.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    return {
      maxWidth: Math.max(MIN_SIZE, width - 2),
      maxHeight: Math.max(MIN_SIZE, pm.clientHeight - 40),
    };
  }

  private parseDimension(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    if (typeof value === 'string') {
      const parsed = Number.parseFloat(value);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return null;
  }

  private renderAttributes(): void {
    const attrs = this.node.attrs;
    const align = attrs.alignment || 'center';
    const wrap = attrs.wrap || 'none';

    this.dom.className = `cde-image-container cde-image-container--${align} cde-image-container--wrap-${wrap}`;
    this.dom.dataset.wrap = wrap;
    this.dom.dataset.align = align;

    if (this.img.getAttribute('src') !== (attrs.src || '')) {
      this.dom.classList.remove('has-error');
      this.img.src = attrs.src || '';
    }
    this.img.alt = attrs.alt || '';
    if (attrs.title) this.img.title = attrs.title;

    this.img.style.filter = getFilterCss(attrs.filter);
    this.renderSize();
  }

  /**
   * Apply a page-safe size. Explicit attributes win, but both dimensions are
   * scaled down together when they exceed the printable body.
   */
  private renderSize(): void {
    const attrs = this.node.attrs;
    const limits = this.getLimits();
    const naturalW = this.img.naturalWidth;
    const naturalH = this.img.naturalHeight;
    let width = this.parseDimension(attrs.width);
    let height = this.parseDimension(attrs.height);

    if (width === null && height !== null && naturalW > 0 && naturalH > 0) {
      width = Math.round((height * naturalW) / naturalH);
    }
    if (height === null && width !== null && naturalW > 0 && naturalH > 0) {
      height = Math.round((width * naturalH) / naturalW);
    }
    if (width === null && height === null && naturalW > 0 && naturalH > 0) {
      width = naturalW;
      height = naturalH;
    }

    if (width !== null && height !== null) {
      const scale = Math.min(
        1,
        limits.maxWidth / Math.max(width, 1),
        limits.maxHeight / Math.max(height, 1),
      );
      const finalW = Math.max(MIN_SIZE, Math.round(width * scale));
      const finalH = Math.max(MIN_SIZE, Math.round(height * scale));
      this.img.style.width = `${finalW}px`;
      this.img.style.height = `${finalH}px`;
    } else {
      this.img.style.width = '';
      this.img.style.height = '';
    }

    this.img.style.maxWidth = `${limits.maxWidth}px`;
    this.img.style.maxHeight = `${limits.maxHeight}px`;
    this.box.style.maxWidth = `${limits.maxWidth}px`;
    this.box.dataset.displayWidth = String(this.img.offsetWidth || '');
    this.box.dataset.displayHeight = String(this.img.offsetHeight || '');
  }

  public selectNode(): void {
    this.box.classList.add('is-selected');
    this.attachHandles();
    this.attachQuickBar();
  }

  public deselectNode(): void {
    this.box.classList.remove('is-selected');
    this.removeHandles();
    this.removeQuickBar();
    this.removeBadge();
    this.closePopover?.();
  }

  private attachHandles(): void {
    this.removeHandles();
    if (!this.editor.isEditable) return;
    const dirs = ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'];
    dirs.forEach((dir) => {
      const handle = document.createElement('div');
      handle.className = `cde-img-handle cde-img-handle--${dir}`;
      handle.dataset.dir = dir;
      handle.setAttribute('role', 'slider');
      handle.setAttribute('aria-label', `Redimensionar imagen (${dir})`);
      handle.addEventListener('pointerdown', (event) => this.startResize(event, dir));
      this.box.appendChild(handle);
      this.handles.push(handle);
    });
  }

  private removeHandles(): void {
    this.handles.forEach((handle) => handle.remove());
    this.handles = [];
  }

  private attachQuickBar(): void {
    this.removeQuickBar();
    if (!this.editor.isEditable) return;

    const bar = document.createElement('div');
    bar.className = 'cde-img-quick-bar';
    bar.tabIndex = -1;
    bar.addEventListener('pointerdown', (event) => event.stopPropagation());

    const editBtn = this.createQuickBtn(
      `${lucideSvg(Sliders, 13)}<span>Editar</span>`,
      'Editar imagen con Filerobot (recortar, filtros, anotar)',
      () => this.openAdvancedEditor(),
    );

    const cropBtn = this.createQuickBtn(
      `${lucideSvg(Crop, 13)}<span>Recortar</span>`,
      'Recortar imagen',
      () =>
        openFilerobotModal({
          src: this.node.attrs.src,
          defaultTab: 'Adjust',
          defaultTool: 'Crop',
          onSave: (croppedSrc) => this.updateAttrs({ src: croppedSrc, width: null, height: null }),
        }),
    );

    const filterBtn = this.createQuickBtn(
      `${lucideSvg(Palette, 13)}<span>Filtros</span>`,
      'Aplicar efectos y filtros',
      () => this.showFilterDropdown(filterBtn),
    );

    const alignment = this.node.attrs.alignment || 'center';
    const alignIcon =
      alignment === 'left' ? AlignLeft : alignment === 'right' ? AlignRight : AlignCenter;
    const alignBtn = this.createQuickBtn(
      `${lucideSvg(alignIcon, 13)}<span>Alinear</span>`,
      'Alineación y ajuste con el texto',
      () => this.showAlignMenu(alignBtn),
    );

    const optBtn = this.createQuickBtn(
      `${lucideSvg(Sparkles, 13)}<span>Optimizar</span>`,
      'Reducir el peso del documento sin perder calidad',
      async () => {
        optBtn.innerHTML = `${lucideSvg(Sparkles, 13)}<span>...</span>`;
        const result = await optimizeImage(this.node.attrs.src);
        this.updateAttrs({ src: result.dataUrl });
        optBtn.innerHTML = `${lucideSvg(Sparkles, 13)}<span>-${result.savedPercent}%</span>`;
        window.setTimeout(() => {
          optBtn.innerHTML = `${lucideSvg(Sparkles, 13)}<span>Optimizar</span>`;
        }, 1800);
      },
    );

    const delBtn = this.createQuickBtn(
      lucideSvg(Trash2, 13),
      'Eliminar imagen',
      () => {
        const pos = this.getPos();
        if (typeof pos === 'number') {
          this.editor.commands.deleteRange({ from: pos, to: pos + this.node.nodeSize });
        }
      },
      true,
    );

    bar.append(
      editBtn,
      cropBtn,
      filterBtn,
      this.createSep(),
      alignBtn,
      this.createSep(),
      optBtn,
      delBtn,
    );

    this.box.appendChild(bar);
    this.quickBar = bar;
  }

  private createQuickBtn(
    contentHtml: string,
    title: string,
    onClick: (event: MouseEvent) => void,
    isDanger = false,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cde-img-quick-btn${isDanger ? ' is-danger' : ''}`;
    btn.innerHTML = contentHtml;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();
      onClick(event);
    });
    return btn;
  }

  private createSep(): HTMLElement {
    const sep = document.createElement('div');
    sep.className = 'cde-img-quick-sep';
    return sep;
  }

  private openAdvancedEditor(): void {
    if (!this.editor.isEditable) return;
    openFilerobotModal({
      src: this.node.attrs.src,
      onSave: (savedSrc) => {
        this.updateAttrs({ src: savedSrc, width: null, height: null });
      },
    });
  }

  private positionPopover(popover: HTMLElement, anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const width = popover.offsetWidth || 220;
    const height = popover.offsetHeight || 240;
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - 8,
    );
    const below = rect.bottom + 8;
    const top = below + height <= window.innerHeight ? below : Math.max(8, rect.top - height - 8);
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  }

  private openPopover(popover: HTMLElement, anchor: HTMLElement): void {
    this.closePopover?.();
    popover.classList.add('cde-img-menu');
    popover.style.position = 'fixed';
    popover.style.zIndex = '13000';
    document.body.appendChild(popover);
    this.positionPopover(popover, anchor);

    const close = (event: MouseEvent) => {
      if (!popover.contains(event.target as Node)) {
        popover.remove();
        document.removeEventListener('mousedown', close, true);
        this.closePopover = null;
      }
    };
    window.setTimeout(() => {
      document.addEventListener('mousedown', close, true);
    }, 10);
    this.closePopover = () => {
      popover.remove();
      document.removeEventListener('mousedown', close, true);
      this.closePopover = null;
    };
  }

  private showFilterDropdown(anchor: HTMLElement): void {
    const popover = document.createElement('div');
    popover.className = 'cde-img-filter-popover cde-ctx-menu';
    popover.setAttribute('role', 'menu');

    IMAGE_FILTERS.forEach((filter) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'cde-ctx-menu__item';
      const active = (this.node.attrs.filter || 'none') === filter.id;
      item.innerHTML = `<span class="cde-ctx-menu__lead"><span class="cde-ctx-menu__icon">${lucideSvg(
        Palette,
        14,
      )}</span><span class="cde-ctx-menu__label">${filter.label}</span>${
        active ? `<span class="cde-img-menu__check">${lucideSvg(Check, 13)}</span>` : ''
      }</span>`;
      item.addEventListener('click', () => {
        this.updateAttrs({ filter: filter.id });
        this.closePopover?.();
      });
      popover.appendChild(item);
    });

    this.openPopover(popover, anchor);
  }

  private showAlignMenu(anchor: HTMLElement): void {
    const popover = document.createElement('div');
    popover.className = 'cde-img-filter-popover cde-ctx-menu cde-img-align-menu';
    popover.setAttribute('role', 'menu');

    const heading = (text: string) => {
      const el = document.createElement('div');
      el.className = 'cde-img-menu__heading';
      el.textContent = text;
      popover.appendChild(el);
    };

    const option = (
      label: string,
      icon: IconNode,
      active: boolean,
      run: () => void,
    ) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'cde-ctx-menu__item';
      item.innerHTML = `<span class="cde-ctx-menu__lead"><span class="cde-ctx-menu__icon">${lucideSvg(
        icon,
        14,
      )}</span><span class="cde-ctx-menu__label">${label}</span>${
        active ? `<span class="cde-img-menu__check">${lucideSvg(Check, 13)}</span>` : ''
      }</span>`;
      item.addEventListener('click', () => {
        run();
        this.closePopover?.();
      });
      popover.appendChild(item);
    };

    const align = this.node.attrs.alignment || 'center';
    const wrap = this.node.attrs.wrap || 'none';

    heading('Alineación');
    option('Izquierda', AlignLeft, align === 'left' && wrap === 'none', () =>
      this.updateAttrs({ alignment: 'left', wrap: 'none' }),
    );
    option('Centro', AlignCenter, align === 'center' && wrap === 'none', () =>
      this.updateAttrs({ alignment: 'center', wrap: 'none' }),
    );
    option('Derecha', AlignRight, align === 'right' && wrap === 'none', () =>
      this.updateAttrs({ alignment: 'right', wrap: 'none' }),
    );

    heading('Ajuste con el texto');
    option('En línea (bloque)', WrapText, wrap === 'none', () =>
      this.updateAttrs({ wrap: 'none' }),
    );
    option('Flotar a la izquierda', WrapText, wrap === 'left', () =>
      this.updateAttrs({ wrap: 'left', alignment: 'left' }),
    );
    option('Flotar a la derecha', WrapText, wrap === 'right', () =>
      this.updateAttrs({ wrap: 'right', alignment: 'right' }),
    );

    this.openPopover(popover, anchor);
  }

  private removeQuickBar(): void {
    if (this.quickBar) {
      this.quickBar.remove();
      this.quickBar = null;
    }
  }

  private startResize(event: PointerEvent, dir: string): void {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startY = event.clientY;
    const startW = this.img.offsetWidth;
    const startH = this.img.offsetHeight;
    if (startW <= 0 || startH <= 0) return;

    const aspect = startW / startH;
    const limits = this.getLimits();
    const body = document.body;
    body.classList.add('cde-image-resizing');
    this.removeBadge();

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      let width = startW;
      let height = startH;

      const horizontal = dir.includes('e') ? dx : dir.includes('w') ? -dx : 0;
      const vertical = dir.includes('s') ? dy : dir.includes('n') ? -dy : 0;

      if (dir === 'e' || dir === 'w') {
        width = startW + horizontal;
        height = width / aspect;
      } else if (dir === 'n' || dir === 's') {
        height = startH + vertical;
        width = height * aspect;
      } else {
        width = startW + (horizontal || vertical * aspect);
        height = width / aspect;
      }

      const scale = Math.min(
        1,
        limits.maxWidth / Math.max(width, 1),
        limits.maxHeight / Math.max(height, 1),
      );
      width = Math.max(MIN_SIZE, Math.round(width * scale));
      height = Math.max(MIN_SIZE, Math.round(height * scale));

      this.img.style.width = `${width}px`;
      this.img.style.height = `${height}px`;
      this.showBadge(`${width} × ${height} px`);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      body.classList.remove('cde-image-resizing');
      this.removeBadge();
      const finalW = Math.round(this.img.offsetWidth);
      const finalH = Math.round(this.img.offsetHeight);
      if (finalW > 0 && finalH > 0) {
        this.updateAttrs({ width: finalW, height: finalH });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  private showBadge(text: string): void {
    if (!this.badge) {
      this.badge = document.createElement('div');
      this.badge.className = 'cde-img-badge';
      this.box.appendChild(this.badge);
    }
    this.badge.textContent = text;
  }

  private removeBadge(): void {
    if (this.badge) {
      this.badge.remove();
      this.badge = null;
    }
  }

  private updateAttrs(attrs: Record<string, unknown>): void {
    const pos = this.getPos();
    if (typeof pos !== 'number' || this.editor.isDestroyed) return;
    this.editor.view.dispatch(
      this.editor.state.tr.setNodeMarkup(pos, undefined, {
        ...this.node.attrs,
        ...attrs,
      }),
    );
  }

  public update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.renderAttributes();
    if (this.box.classList.contains('is-selected') && this.editor.isEditable) {
      this.attachQuickBar();
    }
    return true;
  }

  public destroy(): void {
    this.removeHandles();
    this.removeQuickBar();
    this.removeBadge();
    this.closePopover?.();
    this.img.removeEventListener('load', this.onImageLoad);
    this.eventRoot.removeEventListener('cde:page-metrics-changed', this.onLayoutChange);
    document.body.classList.remove('cde-image-resizing');
  }
}
