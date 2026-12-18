import { expect, test } from '@jupyterlab/galata';

import {
  cell,
  cellIndex,
  frame,
  openNotebook,
  output,
  reload,
  run
} from './notebook';

/**
 * examples/htmlwidgets.ipynb on the xeus-r kernel, with hera,
 * jupyter.htmlwidgets and this extension: what a user sees, from end to end.
 */

test.use({ autoGoto: false });

test('the example notebook', async ({ page, tmpPath }) => {
  await openNotebook(page, tmpPath);
  await run(page, 'library(jupyter.htmlwidgets)');

  await test.step('a printed htmlwidget is live, in its page', async () => {
    const printed = await run(page, 'leaflet() |>');
    await expect(frame(printed).locator('.leaflet-container')).toBeVisible({
      timeout: 60000
    });
  });

  await test.step("a widget's inputs reach R", async () => {
    const map = await run(page, 'm <- as_widget(');
    const mapPage = frame(map);
    await expect(mapPage.locator('.leaflet-container')).toBeVisible({
      timeout: 60000
    });
    await expect
      .poll(() => output(page, 'm$inputs$zoom'), { timeout: 60000 })
      .toContain('[1] 12');

    // A click in the page, as a user's.
    await mapPage.locator('.leaflet-control-zoom-in').click();
    await expect
      .poll(() => output(page, 'm$inputs$zoom'), { timeout: 60000 })
      .toContain('[1] 13');
    await expect
      .poll(() => output(page, 'zooms'), { timeout: 30000 })
      .toMatch(/\[1\] 12 13/);
  });

  await test.step("leaflet's proxy drives it", async () => {
    await run(page, 'leafletProxy(');
    await expect
      .poll(() => output(page, 'm$inputs$zoom # after the proxy'), {
        timeout: 60000
      })
      .toContain('[1] 8');
  });

  await test.step('update_widget() renders it again', async () => {
    await run(page, 'update_widget(');
    await expect
      .poll(() => output(page, 'm$inputs$zoom', 2), { timeout: 60000 })
      .toContain('[1] 5');
  });

  await test.step('a second output is another view', async () => {
    const second = await run(page, 'm # another view');
    await expect(frame(second).locator('.leaflet-container')).toBeVisible({
      timeout: 60000
    });
  });

  await test.step('the rows selected in a table reach R', async () => {
    const table = await run(page, 'library(DT)');
    await frame(table)
      .locator('table.dataTable tbody tr')
      .first()
      .click({ timeout: 60000 });
    await expect
      .poll(() => output(page, 't$inputs$rows_selected'), { timeout: 60000 })
      .toContain('[1] 1');
  });

  await test.step('after a reload, outputs come back live', async () => {
    await reload(page);
    const index = await cellIndex(page, 'm <- as_widget(');
    await expect(
      frame(cell(page, index)).locator('.leaflet-container')
    ).toBeVisible({ timeout: 60000 });
  });

  await test.step("a closed widget's views say so", async () => {
    await run(page, 'm$close()');
    const index = await cellIndex(page, 'm <- as_widget(');
    await expect(
      cell(page, index).locator('.jp-RHTMLWidget-status')
    ).toBeVisible({ timeout: 30000 });
  });
});
