import type { HeaderFooterConfig } from '../types';
import { lucideSvg, Lock, PanelBottom, PanelTop, X } from '../icons';

export type HeaderFooterZone = 'header' | 'footer';
type SlotName = 'left' | 'center' | 'right';

export interface HeaderFooterInlineEditorOptions {
  /** `.cde-document-stage` that owns the sheet + overlay DOM. */
  stage: HTMLElement;
  /** `.cde-workspace` used to host the contextual bar and toasts. */
  workspace: HTMLElement;
  getConfig: () => HeaderFooterConfig;
  /** Updates the live config without rebuilding the sheet overlays. */
  draft: (patch: Partial<HeaderFooterConfig>) => void;
  /** Persists the config and rebuilds the sheet overlays. */
  commit: (patch: Partial<HeaderFooterConfig>) => void;
  /** True when the document is editable and the header/footer is unlocked. */
  canEdit: () => boolean;
  onModeChange?: (editing: boolean) => void;
  onLock?: (locked: boolean) => void;
  /** Returns focus to the document body after closing with Esc/Enter/Cerrar. */
  restoreFocus?: () => void;
}

const FIELDS: Record<HeaderFooterZone, Record<SlotName, keyof HeaderFooterConfig>> = {
  header: { left: 'headerLeft', center: 'headerCenter', right: 'headerRight' },
  footer: { left: 'footerLeft', center: 'footerCenter', right: 'footerRight' },
};

const SLOT_NAMES: Record<SlotName, string> = {
  left: 'izquierda',
  center: 'centro',
  right: 'derecha',
};

const SUPPORTS_PLAINTEXT_ONLY = (() => {
  try {
    const probe = document.createElement('div');
    probe.setAttribute('contenteditable', 'plaintext-only');
    return probe.contentEditable === 'plaintext-only';
  } catch {
    return false;
  }
})();

function readSlotText(el: HTMLElement): string {
  const raw = (el.innerText ?? el.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u200b/g, '');
  return raw.replace(/\s*\n+\s*/g, ' ');
}

function placeCaretAtEnd(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function captureCaret(event: MouseEvent): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  try {
    const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (range) return { node: range.startContainer, offset: range.startOffset };
    const position = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
    if (position) return { node: position.offsetNode, offset: position.offset };
  } catch {
    // Not critical: focus falls back to the end of the slot.
  }
  return null;
}

/**
 * Word-like in-place header/footer editing.
 *
 * Double-click a header/footer (or a margin hot-zone when it is hidden) to
 * edit it directly on the sheet. The three slots mirror to every page while
 * typing; the generated page number stays read-only. Escape, Enter, the
 * "Cerrar" button or a click outside commit the change.
 */
export class HeaderFooterInlineEditor {
  private readonly options: HeaderFooterInlineEditorOptions;
  private active: { zone: HeaderFooterZone; pageIndex: number; slot: SlotName } | null = null;
  private banner: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;
  private savedCaret: { node: Node; offset: number } | null = null;

  constructor(options: HeaderFooterInlineEditorOptions) {
    this.options = options;
    this.attach();
  }

  public isEditing(): boolean {
    return this.active !== null;
  }

  /** Opens the editor, e.g. from the ribbon "Editar en la hoja" button. */
  public enter(zone: HeaderFooterZone = 'header', pageIndex = 0, slot: SlotName = 'left'): void {
    if (!this.options.canEdit()) {
      this.toastLocked();
      return;
    }
    if (pageIndex === 0 && this.options.getConfig().differentFirstPage) {
      this.toast(
        'La primera página está configurada como diferente. Desactiva esa opción en Encabezado y pie para editarla.',
      );
      return;
    }

    if (this.active) this.exit(true, false);

    const config = this.options.getConfig();
    if (zone === 'header' && !config.showHeader) {
      this.options.commit({ showHeader: true });
    } else if (zone === 'footer' && !config.showFooter) {
      this.options.commit({ showFooter: true });
    }

    this.active = { zone, pageIndex, slot };
    this.options.stage.dataset.hfEditing = zone;
    this.options.stage.classList.add('cde-hf-editing');
    this.getOverlay()?.setAttribute('aria-hidden', 'false');

    this.options.onModeChange?.(true);
    this.ensureEditable(zone);
    this.showBanner(zone);
    this.focusSlot(zone, pageIndex, slot);
  }

  /** Leaves the in-place editor. By default the current text is committed. */
  public exit(commit = true, restoreFocus = true): void {
    if (!this.active) return;
    const { zone, pageIndex } = this.active;
    const patch = commit ? this.collectValues(zone, pageIndex) : {};
    this.active = null;

    delete this.options.stage.dataset.hfEditing;
    this.options.stage.classList.remove('cde-hf-editing');
    this.clearEditable();
    this.hideBanner();
    this.savedCaret = null;
    this.options.onModeChange?.(false);

    if (commit) this.options.commit(patch);
    if (restoreFocus) this.options.restoreFocus?.();
  }

  public destroy(): void {
    this.exit(false, false);
    window.clearTimeout(this.toastTimer);
    this.options.stage.removeEventListener('mousedown', this.onStageMouseDown, true);
    this.options.stage.removeEventListener('dblclick', this.onStageDoubleClick, true);
    this.options.stage.removeEventListener('input', this.onInput, true);
    this.options.stage.removeEventListener('paste', this.onPaste, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('pointerdown', this.onDocPointerDown, true);
    this.banner?.remove();
    this.toastEl?.remove();
    this.banner = null;
    this.toastEl = null;
  }

  private attach(): void {
    this.options.stage.addEventListener('mousedown', this.onStageMouseDown, true);
    this.options.stage.addEventListener('dblclick', this.onStageDoubleClick, true);
    this.options.stage.addEventListener('input', this.onInput, true);
    this.options.stage.addEventListener('paste', this.onPaste, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('pointerdown', this.onDocPointerDown, true);
  }

  private getOverlay(): HTMLElement | null {
    return this.options.stage.querySelector<HTMLElement>('.cde-virtual-hf-overlay');
  }

  private onStageMouseDown = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target?.closest?.('[data-hf-zone], [data-hf-hotzone]')) return;
    // Single click should not steal the caret from the body; the double click
    // opens the editor. While editing we let the browser place the caret.
    if (!this.active) event.preventDefault();
  };

  private onStageDoubleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    const zoneEl = target?.closest?.<HTMLElement>('[data-hf-zone], [data-hf-hotzone]');
    if (!zoneEl) return;

    event.preventDefault();
    event.stopPropagation();

    if (!this.options.canEdit()) {
      this.toastLocked();
      return;
    }

    const zone = (zoneEl.dataset.hfZone || zoneEl.dataset.hfHotzone) as HeaderFooterZone;
    const pageIndex = Number(zoneEl.dataset.pageIndex ?? 0);
    if (pageIndex === 0 && this.options.getConfig().differentFirstPage) {
      this.toast(
        'La primera página está configurada como diferente. Desactiva esa opción en Encabezado y pie para editarla.',
      );
      return;
    }

    const slotEl = target!.closest<HTMLElement>('[data-hf-slot]');
    const slot = (slotEl?.dataset.hfSlot as SlotName) || 'left';
    if (slotEl?.dataset.hfStatic === 'page') {
      this.toast(
        'El número de página es automático. Usa «Núm. de pág.» para cambiar su formato o posición.',
      );
    }

    if (this.active) {
      if (this.active.zone === zone) {
        this.active.pageIndex = pageIndex;
        this.active.slot = slot;
        this.updateActiveZone();
        this.focusSlot(zone, pageIndex, slot);
        return;
      }
      this.exit(true, false);
    }

    this.savedCaret = captureCaret(event);
    this.enter(zone, pageIndex, slot);
  };

  private onInput = (event: Event): void => {
    const slotEl = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-hf-slot]');
    if (!slotEl || slotEl.dataset.hfStatic) return;
    this.commitSlotFromDom(slotEl);
  };

  private onPaste = (event: ClipboardEvent): void => {
    const slotEl = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-hf-slot]');
    if (!slotEl || slotEl.dataset.hfStatic) return;
    event.preventDefault();
    const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\r?\n+/g, ' ');
    if (!text) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    this.commitSlotFromDom(slotEl);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.exit(true);
      return;
    }
    const slotEl = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-hf-slot]');
    if (!slotEl) return;
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      this.exit(true);
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      this.moveFocus(event.shiftKey ? -1 : 1);
    }
  };

  private onDocPointerDown = (event: PointerEvent): void => {
    if (!this.active) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (this.getOverlay()?.contains(target)) return;
    if (this.banner?.contains(target)) return;
    if (target.closest('.cde-toolbar, .cde-hf-banner, .cde-modal-overlay, .cde-modal')) return;
    this.exit(true, false);
  };

  private ensureEditable(zone: HeaderFooterZone): void {
    const overlay = this.getOverlay();
    if (!overlay) return;
    overlay.querySelectorAll<HTMLElement>(`[data-hf-zone="${zone}"]`).forEach((zoneEl) => {
      const zoneName = zoneEl.dataset.hfZone as HeaderFooterZone;
      zoneEl.classList.add('is-hf-zone-editing');
      zoneEl.classList.toggle(
        'is-hf-active-zone',
        Number(zoneEl.dataset.pageIndex) === this.active?.pageIndex,
      );
      zoneEl.querySelectorAll<HTMLElement>('[data-hf-slot]').forEach((slotEl) => {
        if (slotEl.dataset.hfStatic) {
          slotEl.setAttribute('aria-label', 'Número de página generado automáticamente');
          return;
        }
        slotEl.setAttribute(
          'contenteditable',
          SUPPORTS_PLAINTEXT_ONLY ? 'plaintext-only' : 'true',
        );
        slotEl.spellcheck = false;
        slotEl.setAttribute('role', 'textbox');
        slotEl.setAttribute('aria-label', this.slotLabel(zoneName, slotEl.dataset.hfSlot as SlotName));
        slotEl.dataset.hfPlaceholder = this.placeholder(zoneName, slotEl.dataset.hfSlot as SlotName);
        this.updateEmpty(slotEl);
      });
    });
  }

  private clearEditable(): void {
    const overlay = this.getOverlay();
    overlay?.querySelectorAll<HTMLElement>('[data-hf-slot]').forEach((el) => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
      el.removeAttribute('data-hf-placeholder');
      delete el.dataset.hfEmpty;
    });
    overlay?.querySelectorAll<HTMLElement>('[data-hf-zone]').forEach((el) => {
      el.classList.remove('is-hf-zone-editing', 'is-hf-active-zone');
    });
    overlay?.setAttribute('aria-hidden', 'true');
  }

  private updateActiveZone(): void {
    const overlay = this.getOverlay();
    overlay?.querySelectorAll<HTMLElement>('[data-hf-zone]').forEach((zoneEl) => {
      zoneEl.classList.toggle(
        'is-hf-active-zone',
        zoneEl.dataset.hfZone === this.active?.zone &&
          Number(zoneEl.dataset.pageIndex) === this.active?.pageIndex,
      );
    });
  }

  private focusSlot(zone: HeaderFooterZone, pageIndex: number, slot: SlotName): void {
    const overlay = this.getOverlay();
    if (!overlay) return;
    const zones = Array.from(
      overlay.querySelectorAll<HTMLElement>(`[data-hf-zone="${zone}"]`),
    );
    const zoneEl =
      zones.find((el) => Number(el.dataset.pageIndex) === pageIndex) ?? zones[0] ?? null;
    if (!zoneEl) return;

    const slots = Array.from(
      zoneEl.querySelectorAll<HTMLElement>('[data-hf-slot]'),
    ).filter((el) => !el.dataset.hfStatic);
    let target = slots.find((el) => el.dataset.hfSlot === slot) ?? slots[0];
    if (!target) return;

    target.focus({ preventScroll: false });

    const caret = this.savedCaret;
    if (caret && target.contains(caret.node)) {
      try {
        const range = document.createRange();
        const maxOffset = (caret.node.textContent ?? '').length;
        range.setStart(caret.node, Math.min(caret.offset, maxOffset));
        range.collapse(true);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        this.savedCaret = null;
        this.updateEmpty(target);
        return;
      } catch {
        // Fall through to the end of the slot.
      }
    }

    this.savedCaret = null;
    placeCaretAtEnd(target);
    this.updateEmpty(target);
  }

  private moveFocus(direction: 1 | -1): void {
    if (!this.active) return;
    const overlay = this.getOverlay();
    if (!overlay) return;
    const zones = Array.from(
      overlay.querySelectorAll<HTMLElement>(`[data-hf-zone="${this.active.zone}"]`),
    );
    const zoneEl =
      zones.find((el) => Number(el.dataset.pageIndex) === this.active!.pageIndex) ??
      zones[0] ??
      null;
    if (!zoneEl) return;

    const slots = Array.from(
      zoneEl.querySelectorAll<HTMLElement>('[data-hf-slot]'),
    ).filter((el) => !el.dataset.hfStatic);
    const current = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(
      '[data-hf-slot]',
    );
    const index = current ? slots.indexOf(current) : -1;
    const next = slots[index + direction];
    if (!next) {
      this.exit(true);
      return;
    }
    next.focus();
    placeCaretAtEnd(next);
    this.active.slot = next.dataset.hfSlot as SlotName;
    this.updateEmpty(next);
  }

  private commitSlotFromDom(slotEl: HTMLElement): void {
    if (!this.active) return;
    const zoneEl = slotEl.closest<HTMLElement>('[data-hf-zone]');
    const zone = zoneEl?.dataset.hfZone as HeaderFooterZone | undefined;
    const slot = slotEl.dataset.hfSlot as SlotName | undefined;
    if (!zone || !slot || zone !== this.active.zone) return;

    this.updateEmpty(slotEl);
    const value = readSlotText(slotEl);
    this.options.draft({ [FIELDS[zone][slot]]: value } as Partial<HeaderFooterConfig>);

    const overlay = this.getOverlay();
    overlay?.querySelectorAll<HTMLElement>(`[data-hf-zone="${zone}"]`).forEach((otherZone) => {
      const target = otherZone.querySelector<HTMLElement>(`[data-hf-slot="${slot}"]`);
      if (!target || target === slotEl || target.dataset.hfStatic) return;
      target.textContent = value;
      this.updateEmpty(target);
    });
  }

  private collectValues(
    zone: HeaderFooterZone,
    pageIndex: number,
  ): Partial<HeaderFooterConfig> {
    const patch: Partial<HeaderFooterConfig> = {};
    const overlay = this.getOverlay();
    if (!overlay) return patch;
    const zones = Array.from(
      overlay.querySelectorAll<HTMLElement>(`[data-hf-zone="${zone}"]`),
    );
    const zoneEl =
      zones.find((el) => Number(el.dataset.pageIndex) === pageIndex) ?? zones[0] ?? null;
    if (!zoneEl) return patch;

    zoneEl.querySelectorAll<HTMLElement>('[data-hf-slot]').forEach((slotEl) => {
      if (slotEl.dataset.hfStatic) return;
      const slot = slotEl.dataset.hfSlot as SlotName;
      const field = FIELDS[zone][slot];
      if (!field) return;
      (patch as Record<string, unknown>)[field] = readSlotText(slotEl).trim();
    });
    return patch;
  }

  private updateEmpty(el: HTMLElement): void {
    const text = (el.textContent ?? '')
      .replace(/\u200b/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
    el.dataset.hfEmpty = text ? 'false' : 'true';
  }

  private slotLabel(zone: HeaderFooterZone, slot: SlotName): string {
    const prefix = zone === 'header' ? 'Encabezado' : 'Pie de página';
    return `${prefix}, ${SLOT_NAMES[slot] ?? 'texto'}`;
  }

  private placeholder(zone: HeaderFooterZone, slot: SlotName): string {
    const prefix = zone === 'header' ? 'Escribe el encabezado' : 'Escribe el pie de página';
    return `${prefix} (${SLOT_NAMES[slot] ?? 'texto'})`;
  }

  private showBanner(zone: HeaderFooterZone): void {
    if (!this.banner) {
      const banner = document.createElement('div');
      banner.className = 'cde-hf-banner';
      banner.setAttribute('role', 'region');
      banner.setAttribute('aria-label', 'Edición de encabezado y pie');
      banner.innerHTML = `
        <span class="cde-hf-banner__icon" data-hf-banner-icon></span>
        <div class="cde-hf-banner__copy">
          <span class="cde-hf-banner__title" data-hf-banner-title>Encabezado</span>
          <span class="cde-hf-banner__hint">Se aplica a todas las páginas. Pulsa Esc o haz clic fuera para salir.</span>
        </div>
        <div class="cde-hf-banner__actions">
          <button type="button" class="cde-hf-banner__btn" data-hf-banner-action="lock">
            ${lucideSvg(Lock, 13)}<span>Bloquear</span>
          </button>
          <button type="button" class="cde-hf-banner__btn cde-hf-banner__btn--primary" data-hf-banner-action="close">
            ${lucideSvg(X, 13)}<span>Cerrar</span>
          </button>
        </div>
      `;
      this.banner = banner;
      // The stage lives inside `.cde-editor-main-row` (a flex row that also
      // hosts the vertical ruler). Insert the bar before that row so it does
      // not become a flex sibling and shift the sheet to the right.
      const mainRow = this.options.stage.closest('.cde-editor-main-row');
      if (mainRow?.parentElement) {
        mainRow.parentElement.insertBefore(banner, mainRow);
      } else {
        this.options.stage.parentElement?.insertBefore(banner, this.options.stage);
      }

      banner.addEventListener('mousedown', (event) => {
        if ((event.target as HTMLElement).closest('button')) event.preventDefault();
      });
      banner.addEventListener('click', (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
          '[data-hf-banner-action]',
        );
        if (!button) return;
        if (button.dataset.hfBannerAction === 'lock') {
          this.exit(true);
          this.options.onLock?.(true);
          this.toast(
            'Encabezado y pie bloqueados. Desactívalo en Opciones → Encabezado y pie.',
          );
        } else {
          this.exit(true);
        }
      });
    }

    const icon = this.banner.querySelector<HTMLElement>('[data-hf-banner-icon]');
    const title = this.banner.querySelector<HTMLElement>('[data-hf-banner-title]');
    if (icon) icon.innerHTML = lucideSvg(zone === 'header' ? PanelTop : PanelBottom, 15);
    if (title) title.textContent = zone === 'header' ? 'Encabezado' : 'Pie de página';

    // Stick the bar right below the toolbar and the (optional) horizontal
    // ruler instead of covering the ruler while scrolling.
    const ruler = this.options.workspace.querySelector<HTMLElement>('.cde-ruler-top-bar');
    const rulerHeight =
      ruler && getComputedStyle(ruler).display !== 'none'
        ? ruler.getBoundingClientRect().height
        : 0;
    this.options.workspace.style.setProperty('--cde-hf-ruler-height', `${rulerHeight}px`);

    this.banner.classList.add('is-visible');
  }

  private hideBanner(): void {
    this.banner?.classList.remove('is-visible');
  }

  private toastLocked(): void {
    if (this.options.getConfig().locked) {
      this.toast(
        'Encabezado y pie bloqueados. Desactívalo en Opciones → Encabezado y pie.',
      );
    } else {
      this.toast('El encabezado y el pie no se pueden editar en este modo.');
    }
  }

  private toast(message: string): void {
    if (!this.toastEl) {
      const el = document.createElement('div');
      el.className = 'cde-hf-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      this.options.workspace.appendChild(el);
      this.toastEl = el;
    }
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.classList.remove('is-visible');
    }, 3200);
  }
}
