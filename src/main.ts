import { DocumentEditor } from './DocumentEditor';
import { FIFTY_PAGE_DOCUMENT } from './fiftyPageDocument';
import { TEST_DOCUMENT_10_PAGES } from './testDocument';
import {
  OFICIO_DOCUMENT,
  OFICIO_STRESS_DOCUMENT,
  oficioLetterhead,
} from './oficioDocument';
import './styles/oficio-demo.css';

const container = document.querySelector<HTMLDivElement>('#app');

if (!container) {
  throw new Error('Sandbox mount point #app not found');
}

const params = new URLSearchParams(window.location.search);
const previewMode = params.get('view') === '1' || params.get('mobile') === '1';
const docParam = params.get('doc');
const tenPageDemo = docParam === '10';
const oficioDemo = docParam === 'oficio';
const oficioStressDemo = docParam === 'oficio-stress';
const isOficioDemo = oficioDemo || oficioStressDemo;
const initialContent = oficioStressDemo
  ? OFICIO_STRESS_DOCUMENT
  : oficioDemo
    ? OFICIO_DOCUMENT
    : tenPageDemo
      ? TEST_DOCUMENT_10_PAGES
      : FIFTY_PAGE_DOCUMENT;

if (previewMode) {
  document.body.classList.add('cde-preview-mode');
}

if (isOficioDemo) {
  document.body.classList.add('cde-oficio-demo');
}

let previewFitTimer = 0;
const fitPreview = (): void => {
  if (!previewMode) return;
  const stage = container.querySelector<HTMLElement>('.cde-document-stage');
  const shell = stage?.parentElement;
  if (!stage || !shell?.classList.contains('cde-mobile-preview-shell')) return;

  const available = Math.max(240, window.innerWidth - 16);
  const stageWidth = Math.max(1, parseFloat(stage.style.width) || stage.offsetWidth || 816);
  const scale = Math.min(1, available / stageWidth);
  stage.style.transform = `scale(${scale})`;
  stage.style.margin = '0';
  shell.style.height = `${Math.ceil(stage.offsetHeight * scale) + 28}px`;
};

const schedulePreviewFit = (): void => {
  if (!previewMode) return;
  window.clearTimeout(previewFitTimer);
  previewFitTimer = window.setTimeout(fitPreview, 80);
};

const editor = new DocumentEditor({
  element: container,
  pageSize: 'letter',
  pagination: true,
  margins: isOficioDemo ? { top: 96, right: 96, bottom: 72, left: 96 } : undefined,
  initialContent,
  documentTitle: oficioStressDemo
    ? 'Anexo de paginación · Oficio MBJ/21/03/93/2026 · v10'
    : oficioDemo
      ? 'Oficio MBJ/21/03/93/2026 · réplica v10'
      : tenPageDemo
        ? 'Documento de prueba · 10 páginas'
        : 'Documento maestro · 50 páginas',
  headerFooter: isOficioDemo
    ? {
        showHeader: true,
        headerImage: oficioLetterhead,
        headerImageAlt:
          'Membrete del Municipio de Benito Juárez — Contraloría Municipal',
        headerImageWidth: '100%',
        headerImageHeight: 'auto',
        headerImageAlign: 'left',
        headerLeft: '',
        headerCenter: '',
        headerRight: '',
        headerLine: false,
        showFooter: true,
        footerLeft: 'CCP. Archivo/Minutario\nHTGV / TFVC / acq',
        footerCenter: '',
        footerRight: '',
        footerLine: false,
        pageNumberPosition: 'footer-right',
        pageNumberFormat: 'hoja_x_of_y',
        differentFirstPage: false,
        locked: true,
      }
    : {
        showHeader: true,
        headerLeft: tenPageDemo ? 'DOCUMENTO DE PRUEBA' : 'DOCUMENTO MAESTRO',
        headerCenter: tenPageDemo
          ? '10 páginas · todas las herramientas'
          : '50 páginas · todas las herramientas',
        headerRight: '2026 · EDICIÓN INTEGRAL',
        headerLine: true,
        showFooter: true,
        footerLeft: 'DEforAll · Editor de documentos',
        footerCenter: tenPageDemo
          ? 'Demostración de paginación'
          : 'Header · Footer · Paginación verificada',
        footerRight: '',
        footerLine: true,
        pageNumberPosition: 'footer-right',
        pageNumberFormat: 'page_x_of_y',
        differentFirstPage: false,
      },
  toolbar: !previewMode,
  ruler: !previewMode && !isOficioDemo,
  contextMenu: !previewMode,
  editable: !previewMode,
  onUpdate: ({ html, pageCount }) => {
    if (!previewMode) {
      console.log(
        `Actualizado · ${pageCount} pág. ·`,
        html.slice(0, 100) + '…',
      );
    }
  },
  onPaginated: ({ pageCount }) => {
    if (previewMode) {
      schedulePreviewFit();
    } else {
      console.log('✅ Paginación completada — Páginas:', pageCount);
    }
  },
});

if (previewMode) {
  const stage = container.querySelector<HTMLElement>('.cde-document-stage');
  if (stage && stage.parentElement === container) {
    const shell = document.createElement('div');
    shell.className = 'cde-mobile-preview-shell';
    container.insertBefore(shell, stage);
    shell.appendChild(stage);
  }
  window.addEventListener('resize', schedulePreviewFit);
  window.addEventListener('orientationchange', schedulePreviewFit);
  window.setTimeout(schedulePreviewFit, 300);
}

// Temporary diagnostic panel for the fidelity demo. Open with &debug=1 to
// inspect page count, real breaks and table continuation chunks, and to copy
// the complete document JSON so a failing reflow can be reproduced exactly.
if (isOficioDemo && !previewMode && params.get('debug') === '1') {
  const panel = document.createElement('div');
  panel.id = 'cde-debug-panel';
  panel.style.cssText =
    'position:fixed;left:10px;bottom:10px;z-index:99999;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:8px;background:#0f172a;color:#e2e8f0;font:11px/1.4 ui-sans-serif,system-ui,sans-serif;box-shadow:0 10px 30px -12px rgba(0,0,0,.6);max-width:min(92vw,26rem);';
  const text = document.createElement('div');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Copiar diagnóstico';
  button.style.cssText =
    'align-self:flex-start;padding:3px 8px;border:1px solid #475569;border-radius:5px;background:#1e293b;color:#e2e8f0;font:11px ui-sans-serif,system-ui,sans-serif;cursor:pointer;';
  panel.append(text, button);
  document.body.appendChild(panel);

  const update = (): void => {
    const tables = [...document.querySelectorAll('.cde-wt')].filter((t) =>
      t.querySelector('th'),
    );
    const rows = tables
      .map((t) => t.querySelectorAll('tbody tr').length)
      .join('/');
    text.textContent = `v10 · ${editor.getPageCount()} hojas · ${
      document.querySelectorAll('.cde-page-break').length
    } saltos · tabla ${rows || '—'}`;
  };

  button.addEventListener('click', () => {
    const tables = [...document.querySelectorAll<HTMLElement>('.cde-wt')]
      .filter((t) => t.querySelector('th'))
      .map((t, index) => ({
        index,
        tableId: t.dataset.tableId ?? null,
        continuation: t.dataset.tableContinuation ?? null,
        repeatedHeader: t.dataset.tableRepeatedHeader ?? null,
        rows: t.querySelectorAll('tbody tr').length,
        height: Math.round(t.getBoundingClientRect().height),
      }));
    const breaks = [...document.querySelectorAll('.cde-page-break')].map(
      (el) => ({
        className: el.className,
        height: Math.round(el.getBoundingClientRect().height),
      }),
    );
    const data = {
      version: 'v10',
      url: window.location.href,
      pages: editor.getPageCount(),
      sheets: document.querySelectorAll('.cde-virtual-sheet').length,
      activePage: editor.getActivePageIndex(),
      tables,
      breaks,
      json: editor.getJSON(),
    };
    const payload = JSON.stringify(data, null, 2);
    navigator.clipboard
      ?.writeText(payload)
      .then(() => {
        button.textContent = 'Diagnóstico copiado';
      })
      .catch(() => {
        window.prompt('Copia el diagnóstico', payload);
      });
    window.setTimeout(() => {
      button.textContent = 'Copiar diagnóstico';
    }, 1800);
  });

  update();
  window.setInterval(update, 400);
}

(window as unknown as { documentEditor: DocumentEditor }).documentEditor =
  editor;
