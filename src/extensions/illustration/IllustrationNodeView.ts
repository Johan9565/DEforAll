import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import { NodeSelection } from '@tiptap/pm/state';
import { lucideSvg, Sliders, Trash2 } from '../../icons';

/**
 * Generic NodeView for editable illustration nodes (charts, shapes, smartart).
 * Renders an SVG preview from node attrs and opens an editor modal on double-click.
 */
export class IllustrationNodeView implements NodeView {
  public dom: HTMLElement;
  private box: HTMLElement;
  private preview: HTMLElement;
  private badge: HTMLElement | null = null;

  protected node: ProseMirrorNode;
  protected editor: Editor;
  protected getPos: () => number | undefined;

  /** Returns SVG markup for the given attrs. */
  private renderSvg: (attrs: Record<string, any>) => string;
  /** Opens the editor modal; calls onUpdate with new attrs. */
  private openEditor: (attrs: Record<string, any>, onUpdate: (attrs: Record<string, any>) => void) => void;
  /** Label shown in the badge. */
  private label: string;

  constructor(
    node: ProseMirrorNode,
    editor: Editor,
    getPos: () => number | undefined,
    config: {
      renderSvg: (attrs: Record<string, any>) => string;
      openEditor: (attrs: Record<string, any>, onUpdate: (attrs: Record<string, any>) => void) => void;
      label: string;
    },
  ) {
    this.node = node;
    this.editor = editor;
    this.getPos = getPos;
    this.renderSvg = config.renderSvg;
    this.openEditor = config.openEditor;
    this.label = config.label;

    this.dom = document.createElement('div');
    this.dom.className = 'cde-illus-node';
    this.dom.contentEditable = 'false';

    this.box = document.createElement('div');
    this.box.className = 'cde-illus-box';

    this.preview = document.createElement('div');
    this.preview.className = 'cde-illus-preview';

    this.box.appendChild(this.preview);
    this.dom.appendChild(this.box);

    this.renderPreview();

    // Click → select node. Re-apply the selection on the next task because
    // ProseMirror may turn a second click into a text selection, which hides
    // the edit badge.
    this.box.addEventListener('click', (e) => {
      e.stopPropagation();
      window.setTimeout(() => this.dispatchNodeSelection(), 0);
    });

    this.box.addEventListener('contextmenu', () => {
      this.dispatchNodeSelection();
    });

    // Double-click → open editor
    this.box.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.openCurrentEditor();
    });
  }

  private openCurrentEditor(): void {
    if (!this.editor.isEditable || this.editor.isDestroyed) return;
    this.openEditor({ ...this.node.attrs }, (newAttrs) => {
      this.updateAttrs(newAttrs);
    });
  }

  public stopEvent(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.cde-illus-badge')) {
      return true;
    }
    if (event.type === 'dblclick') {
      return true;
    }
    return false;
  }

  private renderPreview(): void {
    const attrs = this.node.attrs as Record<string, any>;
    const width = Number(attrs.width) || 480;
    const height = Number(attrs.height) || 280;

    this.preview.innerHTML = this.renderSvg(attrs);
    this.preview.style.width = width + 'px';
    this.preview.style.height = 'auto';

    const svg = this.preview.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', String(width));
      svg.setAttribute('height', String(height));
      svg.style.maxWidth = '100%';
      svg.style.height = 'auto';
    }
  }

  public dispatchNodeSelection(): void {
    const pos = this.getPos();
    if (typeof pos !== 'number' || this.editor.isDestroyed) return;
    try {
      const tr = this.editor.state.tr.setSelection(NodeSelection.create(this.editor.state.doc, pos));
      this.editor.view.dispatch(tr);
    } catch {
      // ignore
    }
  }

  public selectNode(): void {
    this.box.classList.add('is-selected');
    this.showBadge();
  }

  public deselectNode(): void {
    this.box.classList.remove('is-selected');
    this.removeBadge();
  }

  private showBadge(): void {
    this.removeBadge();
    this.badge = document.createElement('div');
    this.badge.className = 'cde-illus-badge';
    this.badge.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.badge.addEventListener('mousedown', (e) => e.stopPropagation());

    const labelEl = document.createElement('span');
    labelEl.textContent = this.label;
    this.badge.appendChild(labelEl);

    if (this.editor.isEditable) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'cde-illus-badge-btn';
      editBtn.title = `Editar ${this.label}`;
      editBtn.setAttribute('aria-label', `Editar ${this.label}`);
      editBtn.innerHTML = `${lucideSvg(Sliders, 12)}<span>Editar</span>`;
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.openCurrentEditor();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'cde-illus-badge-btn cde-illus-badge-btn--danger';
      delBtn.title = `Eliminar ${this.label}`;
      delBtn.setAttribute('aria-label', `Eliminar ${this.label}`);
      delBtn.innerHTML = lucideSvg(Trash2, 12);
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const pos = this.getPos();
        if (typeof pos === 'number' && !this.editor.isDestroyed) {
          this.editor.commands.deleteRange({ from: pos, to: pos + this.node.nodeSize });
        }
      });

      this.badge.append(editBtn, delBtn);
    } else {
      const hintEl = document.createElement('span');
      hintEl.className = 'cde-illus-badge-hint';
      hintEl.textContent = 'Solo lectura';
      this.badge.appendChild(hintEl);
    }

    this.box.appendChild(this.badge);
  }

  private removeBadge(): void {
    this.badge?.remove();
    this.badge = null;
  }

  private updateAttrs(attrs: Record<string, any>): void {
    const pos = this.getPos();
    if (typeof pos !== 'number') return;
    const { state, view } = this.editor;
    const node = state.doc.nodeAt(pos);
    if (!node) return;
    view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
    // re-render happens via update()
  }

  public update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.renderPreview();
    return true;
  }

  public destroy(): void {
    this.removeBadge();
  }

  public ignoreMutation(): boolean {
    return true;
  }
}
