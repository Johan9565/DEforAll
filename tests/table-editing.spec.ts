import { expect, test, type Page } from '@playwright/test';

type TableWindow = Window & { documentEditor: any };

async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as TableWindow;
    const editor = w.documentEditor;
    if (!editor) return false;
    const pages = editor.getPageCount();
    if (pages !== document.querySelectorAll('.cde-virtual-sheet').length) return false;
    const stable = (w as any).__cdeSettle === pages;
    (w as any).__cdeSettle = pages;
    return stable;
  }, null, { timeout: 30_000, polling: 400 });
}

async function openDocument(page: Page): Promise<void> {
  await page.goto('/?doc=oficio-stress');
  await page.waitForFunction(
    () => Boolean((window as unknown as TableWindow).documentEditor),
    null,
    { timeout: 30_000 },
  );
  await settle(page);
}

async function tableState(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as TableWindow).documentEditor;
    const chunks = editor
      .getEditor()
      .state.doc.content.content.filter(
        (node: any) => node.type.name === 'table' && node.attrs.tableId,
      );
    const content = document.querySelector('.cde-page-content') as HTMLElement;
    const bottomMargin = parseFloat(getComputedStyle(content).paddingBottom);
    const sheets = [...document.querySelectorAll('.cde-virtual-sheet')].map((sheet) =>
      sheet.getBoundingClientRect(),
    );
    const overflow = [...document.querySelectorAll('.cde-wt[data-table-id]')]
      .map((table) => {
        const rect = table.getBoundingClientRect();
        const sheet = sheets.find(
          (candidate) => rect.top >= candidate.top - 2 && rect.top <= candidate.bottom,
        );
        return sheet ? Math.round(rect.bottom - (sheet.bottom - bottomMargin)) : 0;
      })
      .filter((value) => value > 1);

    return {
      pages: editor.getPageCount(),
      rows: chunks.map((chunk: any) => chunk.attrs.cells.length),
      logicalRows: chunks.reduce(
        (sum: number, chunk: any) =>
          sum + chunk.attrs.cells.length - (chunk.attrs.isContinuation ? 1 : 0),
        0,
      ),
      widths: chunks.map((chunk: any) => chunk.attrs.colWidths),
      overflow,
      canUndo: editor.getEditor().can().undo(),
      text: chunks
        .flatMap((chunk: any) =>
          chunk.attrs.cells.flatMap((row: any[]) =>
            row.map((cell) => String(cell.contentHtml).replace(/<[^>]+>/g, '')),
          ),
        )
        .join(' '),
    };
  });
}

test('cell edits persist on blur and can be undone', async ({ page }) => {
  await openDocument(page);
  const cell = page
    .locator('.cde-wt[data-table-id]')
    .first()
    .locator('.cde-wt__cell[data-row="2"][data-col="1"]');
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  await page.mouse.click(box!.x + 6, box!.y + box!.height / 2);
  await page.keyboard.press('Home');
  await page.keyboard.type('ZTEST');
  await page.mouse.click(60, 300);
  await page.waitForTimeout(1200);

  let state = await tableState(page);
  expect(state.text).toContain('ZTEST');
  expect(state.canUndo).toBe(true);

  await page.evaluate(() =>
    (window as unknown as TableWindow).documentEditor.getEditor().commands.undo(),
  );
  await page.waitForTimeout(1500);

  state = await tableState(page);
  expect(state.text).not.toContain('ZTEST');
  expect(state.pages).toBe(4);
});

test('a cell that overflows is split on blur and undo reverts edit and split together', async ({
  page,
}) => {
  await openDocument(page);
  const baseline = await tableState(page);

  const cell = page
    .locator('.cde-wt[data-table-id]')
    .nth(1)
    .locator('.cde-wt__cell[data-row="28"][data-col="1"]');
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  await page.mouse.click(box!.x + 6, box!.y + box!.height / 2);
  await page.keyboard.press('End');
  for (let i = 0; i < 12; i += 1) await page.keyboard.press('Enter');
  await page.keyboard.type('BIGTEXT');
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3000);

  let state = await tableState(page);
  expect(state.text).toContain('BIGTEXT');
  // The chunk boundaries were recomputed because the row no longer fits.
  expect(state.rows.join(',')).not.toBe(baseline.rows.join(','));
  expect(state.overflow).toEqual([]);
  expect(state.canUndo).toBe(true);

  await page.evaluate(() =>
    (window as unknown as TableWindow).documentEditor.getEditor().commands.undo(),
  );
  await page.waitForTimeout(2500);

  state = await tableState(page);
  expect(state.text).not.toContain('BIGTEXT');
  expect(state.pages).toBe(baseline.pages);
  expect(state.rows).toEqual(baseline.rows);
  expect(state.logicalRows).toBe(61);
});

test('editing the repeated header on any page updates every chunk', async ({ page }) => {
  await openDocument(page);

  const headers = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.cde-wt[data-table-id]')].map(
        (table) =>
          table.querySelector('.cde-wt__cell[data-row="0"][data-col="1"]')?.textContent?.slice(0, 12) ??
          '',
      ),
    );

  const before = await headers();
  const header = page
    .locator('.cde-wt[data-table-continuation="true"]')
    .first()
    .locator('.cde-wt__cell[data-row="0"][data-col="1"]');
  await header.scrollIntoViewIfNeeded();
  const box = await header.boundingBox();
  await page.mouse.click(box!.x + 6, box!.y + box!.height / 2);
  await page.keyboard.press('Home');
  await page.keyboard.type('HDR');
  await page.mouse.click(60, 300);
  await page.waitForTimeout(1200);

  const edited = await headers();
  expect(edited).toHaveLength(before.length);
  edited.forEach((text) => expect(text.startsWith('HDR')).toBe(true));

  await page.evaluate(() =>
    (window as unknown as TableWindow).documentEditor.getEditor().commands.undo(),
  );
  await page.waitForTimeout(1500);
  expect(await headers()).toEqual(before);
});

test('resizing a column keeps every chunk aligned and can be undone', async ({ page }) => {
  await openDocument(page);

  const table = page.locator('.cde-wt[data-table-id]').first();
  await table.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await table.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 200);
  await page.waitForTimeout(300);

  const handle = table.locator('.cde-wt__col-handle').nth(1);
  const handleBox = await handle.boundingBox();
  const target = await page.evaluate(
    ({ x, from, to }) => {
      for (let y = from; y <= to; y += 4) {
        const element = document.elementFromPoint(x, y);
        if (element?.classList?.contains('cde-wt__col-handle')) return { y };
      }
      return null;
    },
    { x: handleBox!.x + handleBox!.width / 2, from: handleBox!.y + 30, to: handleBox!.y + 500 },
  );
  expect(target).not.toBeNull();

  const before = await tableState(page);
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, target!.y);
  await page.mouse.down();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 + 55, target!.y, { steps: 10 });
  await page.mouse.up();
  await page.mouse.click(60, 300);
  await page.waitForTimeout(2500);

  const after = await tableState(page);
  expect(after.widths.length).toBeGreaterThan(1);
  after.widths.forEach((widths: number[]) => expect(widths).toEqual(after.widths[0]));
  expect(after.logicalRows).toBe(61);

  await page.evaluate(() =>
    (window as unknown as TableWindow).documentEditor.getEditor().commands.undo(),
  );
  await page.waitForTimeout(2500);
  const restored = await tableState(page);
  expect(restored.widths[0]).toEqual(before.widths[0]);
  expect(restored.pages).toBe(before.pages);
});
