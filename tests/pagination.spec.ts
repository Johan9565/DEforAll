import { expect, test, type Page } from '@playwright/test';

/**
 * Pagination regression suite.
 *
 * These four scenarios are the ones that broke in production:
 * - a text block taller than one page (must split by lines, never overflow);
 * - an explicit page break at the end of the document (must leave a sheet);
 * - toggling pagination off/on (active page must survive);
 * - table chunks and page-count changes (must not leak into persistence).
 */

type EditorWindow = Window & {
  documentEditor: any;
  __cdeSettle?: number;
};

async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as EditorWindow;
    const editor = w.documentEditor;
    if (!editor) return false;
    const pages = editor.getPageCount();
    const sheets = document.querySelectorAll('.cde-virtual-sheet').length;
    if (pages !== sheets) return false;
    // Require the same value twice in a row: the engine runs several passes.
    const stable = w.__cdeSettle === pages;
    w.__cdeSettle = pages;
    return stable;
  }, null, { timeout: 30_000, polling: 400 });
}

async function openDocument(page: Page, doc: string): Promise<void> {
  await page.goto(`/?doc=${doc}`);
  await page.waitForFunction(
    () => Boolean((window as unknown as EditorWindow).documentEditor),
    null,
    { timeout: 30_000 },
  );
  await settle(page);
}

async function setCaretAtEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor.getEditor();
    editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  });
}

test('tables are split for layout but merged for persistence', async ({ page }) => {
  await openDocument(page, 'oficio-stress');

  const info = await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    const json = editor.getJSON();
    const tables = (json.content ?? []).filter((node: any) => node.type === 'table');
    const annex = tables.find((table: any) => (table.attrs?.cells?.length ?? 0) > 20);
    return {
      pages: editor.getPageCount(),
      sheets: document.querySelectorAll('.cde-virtual-sheet').length,
      continuations: tables.filter((table: any) => table.attrs?.isContinuation).length,
      syntheticIds: tables.filter((table: any) =>
        String(table.attrs?.tableId ?? '').startsWith('table-continuation-'),
      ).length,
      annexRows: annex?.attrs?.cells?.length ?? 0,
    };
  });

  expect(info.pages).toBe(4);
  expect(info.sheets).toBe(4);
  expect(info.continuations).toBe(0);
  expect(info.syntheticIds).toBe(0);
  // 60 data rows plus the header row.
  expect(info.annexRows).toBeGreaterThanOrEqual(60);
});

test('a paragraph taller than a page splits instead of overflowing', async ({ page }) => {
  await openDocument(page, 'oficio');

  const result = await page.evaluate(async () => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    const words = 'palabra '.repeat(1800);
    editor.getEditor().chain().focus('end').insertContent(`<p>${words}</p>`).run();
    await new Promise((resolve) => setTimeout(resolve, 4000));

    const content = document.querySelector('.cde-page-content') as HTMLElement;
    const style = getComputedStyle(content);
    const padTop = parseFloat(style.paddingTop);
    const padBottom = parseFloat(style.paddingBottom);
    const bands = [...document.querySelectorAll('.cde-virtual-sheet')].map((sheet) => {
      const rect = sheet.getBoundingClientRect();
      return {
        top: rect.top + padTop,
        bottom: rect.bottom - padBottom,
      };
    });

    const offenders: { text: string; top: number; bottom: number }[] = [];
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.nodeValue?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        const inside = bands.some(
          (band) => rect.top >= band.top - 2 && rect.bottom <= band.bottom + 2,
        );
        if (!inside) {
          offenders.push({
            text: node.nodeValue.slice(0, 24),
            top: Math.round(rect.top),
            bottom: Math.round(rect.bottom),
          });
        }
      }
    }

    return {
      pages: editor.getPageCount(),
      offenderCount: offenders.length,
      offenders: offenders.slice(0, 5),
    };
  });

  expect(result.pages).toBeGreaterThan(3);
  expect(result.offenders).toEqual([]);
});

test('a page break at the end of the document keeps a blank sheet', async ({ page }) => {
  await openDocument(page, 'oficio-stress');

  const result = await page.evaluate(async () => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    const before = editor.getPageCount();
    editor.getEditor().chain().focus('end').insertPageBreak().run();
    await new Promise((resolve) => setTimeout(resolve, 3500));
    return {
      before,
      after: editor.getPageCount(),
      sheets: document.querySelectorAll('.cde-virtual-sheet').length,
    };
  });

  expect(result.after).toBe(result.before + 1);
  expect(result.sheets).toBe(result.after);
});

test('active page survives a pagination disable/enable cycle', async ({ page }) => {
  await openDocument(page, 'oficio-stress');
  await setCaretAtEnd(page);

  const before = await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    return { pages: editor.getPageCount(), active: editor.getActivePageIndex() };
  });
  expect(before.active).toBe(before.pages - 1);

  await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    editor.setPagination(false);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    editor.setPagination(true);
  });
  await settle(page);
  await setCaretAtEnd(page);
  await page.waitForTimeout(800);

  const after = await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    return { pages: editor.getPageCount(), active: editor.getActivePageIndex() };
  });

  expect(after.pages).toBe(before.pages);
  expect(after.active).toBe(after.pages - 1);
});

test('layout passes do not emit document updates', async ({ page }) => {  await openDocument(page, 'oficio-stress');

  const result = await page.evaluate(async () => {
    const source = (window as unknown as EditorWindow).documentEditor;
    const Ctor = source.constructor;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;';
    document.body.appendChild(host);

    const payloads: any[] = [];
    const second = new Ctor({
      element: host,
      initialContent: source.getJSON(),
      toolbar: false,
      ruler: false,
      contextMenu: false,
      onUpdate: (payload: any) => payloads.push(payload),
    });

    // The constructor emits one initial payload on purpose.
    const atConstruction = payloads.length;
    await new Promise((resolve) => setTimeout(resolve, 4000));
    const afterLoad = payloads.length;

    second.getEditor().chain().focus('end').insertContent('<p>edición real</p>').run();
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const last = payloads[payloads.length - 1];
    const tables = (last?.json?.content ?? []).filter((node: any) => node.type === 'table');

    return {
      atConstruction,
      afterLoad,
      total: payloads.length,
      continuations: tables.filter((table: any) => table.attrs?.isContinuation).length,
    };
  });

  expect(result.atConstruction).toBe(1);
  expect(result.afterLoad).toBe(result.atConstruction);
  expect(result.total).toBeGreaterThan(result.afterLoad);
  expect(result.continuations).toBe(0);
});

test('page metrics are measured once and reused across layout passes', async ({ page }) => {
  await openDocument(page, 'oficio-stress');

  await page.evaluate(() => {
    const editor = (window as unknown as EditorWindow).documentEditor;
    editor.setPageConfig(1, { margins: { top: 110 } });
  });
  await page.waitForTimeout(2500);

  const probes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement && node.classList.contains('cde-measure')) {
            count += 1;
          }
        });
      }
    });
    observer.observe(document.body, { childList: true });

    const editor = (window as unknown as EditorWindow).documentEditor;
    editor.refreshPagination();
    await new Promise((resolve) => setTimeout(resolve, 1200));

    observer.disconnect();
    return count;
  });

  expect(probes).toBe(0);
});

test('a focused table in one editor does not freeze another editor', async ({ page }) => {
  await openDocument(page, 'oficio-stress');

  const result = await page.evaluate(async () => {
    const source = (window as unknown as EditorWindow).documentEditor;
    const Ctor = source.constructor;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;';
    document.body.appendChild(host);

    const copy = new Ctor({
      element: host,
      initialContent: '<p>hola</p>',
      toolbar: false,
      ruler: false,
      contextMenu: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const before = copy.getPageCount();

    const cell = source.editor.view.dom.querySelector<HTMLElement>(
      '.cde-wt__cell[contenteditable="true"]',
    );
    cell?.focus();
    const focusedInTable = Boolean(document.activeElement?.closest('.cde-wt'));

    const words = 'texto '.repeat(1800);
    const end = copy.getEditor().state.doc.content.size - 1;
    copy.getEditor().commands.insertContentAt(end, `<p>${words}</p>`);
    await new Promise((resolve) => setTimeout(resolve, 5000));

    return { before, after: copy.getPageCount(), focusedInTable };
  });

  expect(result.focusedInTable).toBe(true);
  expect(result.after).toBeGreaterThan(result.before);
});
