import { expect } from '@jupyterlab/galata';
import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import * as path from 'path';

/**
 * examples/htmlwidgets.ipynb, run as a user would, cell by cell. Cells are
 * found by how their source starts: keep those starts when editing the
 * notebook.
 */
export const NOTEBOOK = 'htmlwidgets.ipynb';

/**
 * Opens a copy of a notebook, on the xeus-r kernel: the example notebook,
 * or another, by its path.
 */
export async function openNotebook(
  page: IJupyterLabPageFixture,
  tmpPath: string,
  notebook = path.resolve(__dirname, '..', '..', 'examples', NOTEBOOK)
): Promise<void> {
  const name = path.basename(notebook);
  await page.goto();
  await page.contents.uploadFile(notebook, `${tmpPath}/${name}`);
  await page.notebook.openByPath(`${tmpPath}/${name}`);
  await page.notebook.activate(name);
  await idle(page);
}

/**
 * Reloads JupyterLab, which opens the notebook again, on the same kernel:
 * its outputs are rendered by a page that didn't see them made.
 */
export async function reload(page: IJupyterLabPageFixture): Promise<void> {
  await page.notebook.save();
  // galata's readiness check waits for the file browser of a fresh page.
  await page.reload({ waitForIsReady: false });
  await page
    .locator('.jp-NotebookPanel .jp-Cell')
    .first()
    .waitFor({ timeout: 60000 });
  await idle(page);
}

/** Waits until the notebook's kernel is idle. */
export async function idle(page: IJupyterLabPageFixture): Promise<void> {
  await page
    .locator('#jp-main-statusbar')
    .getByText('Idle')
    .waitFor({ timeout: 60000 });
}

/**
 * The index of a cell whose source starts with this text: the first, or
 * the nth (from 0) when several do.
 */
export async function cellIndex(
  page: IJupyterLabPageFixture,
  start: string,
  nth = 0
): Promise<number> {
  const sources: string[] = await page.evaluate(() =>
    (window as any).jupyterapp.shell.currentWidget.content.widgets.map(
      (cell: any) => cell.model.sharedModel.getSource()
    )
  );
  const indices = sources
    .map((source, index) => (source.startsWith(start) ? index : -1))
    .filter(index => index >= 0);
  if (nth >= indices.length) {
    throw new Error(`No cell ${nth} starts with ${start}`);
  }
  return indices[nth];
}

export const cell = (page: IJupyterLabPageFixture, index: number) =>
  page.locator('.jp-NotebookPanel:not(.lm-mod-hidden) .jp-Cell').nth(index);

/** Runs the cell that starts with this text, waits for it, and returns it. */
export async function run(page: IJupyterLabPageFixture, text: string, nth = 0) {
  const index = await cellIndex(page, text, nth);
  await page.notebook.selectCells(index);
  await page.keyboard.press('Control+Enter');
  const running = cell(page, index);
  await expect(running.locator('.jp-InputPrompt')).toHaveText(/^\[\d+\]:$/, {
    timeout: 60000
  });
  return running;
}

/** The text of a cell's output, once it has run. */
export async function output(
  page: IJupyterLabPageFixture,
  text: string,
  nth = 0
): Promise<string> {
  const ran = await run(page, text, nth);
  return (await ran.locator('.jp-OutputArea').textContent()) ?? '';
}

/** The views of the widgets of a cell's output, live. */
export const views = (
  page: IJupyterLabPageFixture,
  ran: ReturnType<typeof cell>
) => ran.locator('.jp-RHTMLWidget');

/** The page of the first view of a cell's output, sandboxed. */
export const frame = (ran: ReturnType<typeof cell>, nth = 0) =>
  ran.locator('iframe.jp-RHTMLWidget-frame').nth(nth).contentFrame();
