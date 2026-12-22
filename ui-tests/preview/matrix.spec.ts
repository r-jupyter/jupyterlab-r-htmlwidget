import { expect, test } from '@jupyterlab/galata';
import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import * as path from 'path';

import { frame, openNotebook, output, run } from './notebook';

/**
 * The compatibility matrix (COMPATIBILITY.md), with matrix.ipynb: for each
 * widget, whether it renders, whether its inputs reach R, and whether its
 * proxy drives it. What doesn't work yet is marked `test.fail()`: such a
 * test fails the run once it passes, to update the matrix.
 */

test.use({ autoGoto: false });

const NOTEBOOK = path.resolve(__dirname, 'matrix.ipynb');

/** Opens matrix.ipynb, and loads the packages. */
async function setup(page: IJupyterLabPageFixture, tmpPath: string) {
  await openNotebook(page, tmpPath, NOTEBOOK);
  await run(page, 'library(leaflet)');
}

/** Shows a widget, and waits for its page to have `selector`. */
async function renders(
  page: IJupyterLabPageFixture,
  cell: string,
  selector: string
) {
  const ran = await run(page, cell);
  await expect(frame(ran).locator(selector).first()).toBeVisible({
    timeout: 60000
  });
  return ran;
}

/** Polls a cell's output until it matches. */
async function outputs(
  page: IJupyterLabPageFixture,
  cell: string,
  expected: string | RegExp,
  timeout = 60000
) {
  await expect.poll(() => output(page, cell), { timeout }).toMatch(expected);
}

test('leaflet', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  await test.step('renders', () =>
    renders(page, 'map <- live_widget(', '.leaflet-container'));
  await test.step('inputs reach R', () =>
    outputs(page, 'map$inputs$zoom', /\[1\] 12/));
  await test.step('its proxy drives it', async () => {
    await run(page, 'leafletProxy(');
    await outputs(page, 'map$inputs$zoom # after the proxy', /\[1\] 6/);
  });
});

test('DT', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  const table = await renders(
    page,
    'table <- live_widget(',
    'table.dataTable tbody tr'
  );
  await test.step('inputs reach R', async () => {
    await frame(table).locator('table.dataTable tbody tr').first().click();
    await outputs(page, 'table$inputs$rows_selected', /\[1\] 1/);
  });
  await test.step('its proxy drives it', async () => {
    await run(page, 'dataTableProxy(');
    await outputs(
      page,
      'table$inputs$rows_selected # after the proxy',
      /\[1\] 2 3/
    );
  });
});

test('DT: typed inputs', async ({ page, tmpPath }) => {
  // Inputs whose value R makes with the handler for their type.
  await setup(page, tmpPath);
  const table = await renders(
    page,
    'cells <- live_widget(',
    'table.dataTable tbody tr'
  );
  const cell = (row: number, column: number) =>
    frame(table)
      .locator('table.dataTable tbody tr')
      .nth(row - 1)
      .locator('td')
      .nth(column);
  await test.step('selected cells are a matrix, a row for each', async () => {
    await cell(1, 1).click();
    await cell(2, 3).click();
    await outputs(
      page,
      'cells$inputs$cells_selected',
      /\[1,\]\s+1\s+1\s+\[2,\]\s+2\s+3/
    );
  });
  await test.step('an edited cell is a data frame', async () => {
    await cell(3, 2).dblclick();
    const input = cell(3, 2).locator('input');
    await input.fill('9.9');
    await input.blur();
    await outputs(
      page,
      'cells$inputs$cell_edit',
      /col\s+row\s+value\s+1\s+2\s+3\s+9\.9/
    );
  });
});

test('plotly', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  const plot = await renders(page, 'plot <- live_widget(', '.main-svg');
  await test.step('inputs reach R', () =>
    outputs(page, 'sort(names(plot$inputs))', /plotly_afterplot-A/));
  await test.step('its proxy drives it', async () => {
    await run(page, 'plotlyProxy(');
    await expect(frame(plot).locator('.gtitle')).toHaveText('Moved', {
      timeout: 60000
    });
    await outputs(page, 'plot$inputs[["plotly_relayout-A"]]', /Moved/);
  });
});

test('reactable', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  const table = await renders(page, 'rt <- live_widget(', '.rt-table');
  const row = (ran: typeof table, n: number) =>
    frame(ran)
      .locator('.rt-tbody input[type="checkbox"]')
      .nth(n - 1);
  const selected = 'rt$inputs[grep("selected", names(rt$inputs))]';
  await test.step('inputs reach R', async () => {
    await row(table, 1).click();
    await outputs(page, selected, /\[1\] 1\s*$/);
  });
  await test.step('its proxy drives it', async () => {
    await run(page, 'updateReactable(');
    await expect(row(table, 2)).toBeChecked({ timeout: 60000 });
    await expect(row(table, 1)).not.toBeChecked();
    await outputs(page, `${selected} # after the proxy`, /\[1\] 2\s*$/);
  });
  // reactable registers its handler after it has rendered.
  await test.step('a view that opens later shows what the proxy did', async () => {
    const later = await run(page, 'rt # another view');
    await expect(row(later, 2)).toBeChecked({ timeout: 60000 });
  });
  await test.step('the proxy drives the table that an update renders', async () => {
    await run(page, 'rt$update(');
    await expect(row(table, 3)).toBeChecked({ timeout: 60000 });
    await outputs(page, `${selected} # after the update`, /\[1\] 3\s*$/);
  });
});

test('visNetwork', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  await test.step('renders', () =>
    renders(page, 'net <- live_widget(', 'canvas'));
  await test.step('inputs reach R', () =>
    outputs(page, 'net$inputs$initialized', /\[1\] TRUE/));
  await test.step('its proxy drives it', async () => {
    await run(page, '# visNetworkProxy()');
    await outputs(page, 'net$inputs$selectedNodes', /\[1\] 2/);
  });
});

test('dygraphs', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  await test.step('renders', () =>
    renders(page, 'dy <- live_widget(', 'canvas'));
  await test.step('inputs reach R', () =>
    outputs(page, 'sort(names(dy$inputs))', /date_window/));
});

test('echarts4r', async ({ page, tmpPath }) => {
  await setup(page, tmpPath);
  const chart = await renders(page, 'chart <- live_widget(', '#chart canvas');
  // The page of the chart, to ask echarts where its points are.
  const chartPage = async () => {
    const handle = await chart
      .locator('iframe.jp-RHTMLWidget-frame')
      .elementHandle();
    return (await handle!.contentFrame())!;
  };
  await test.step('inputs reach R', async () => {
    // As the pointer over the third point: echarts' own event, which the
    // widget turns into inputs.
    const inPage = await chartPage();
    await inPage.evaluate(() => {
      const echarts = (window as any).echarts;
      const instance = echarts.getInstanceByDom(
        document.getElementById('chart')
      );
      instance.trigger('mouseover', {
        data: [3, 3],
        dataIndex: 2,
        seriesName: 'y'
      });
    });
    await outputs(page, 'chart$inputs$mouseover_row', /\[1\] 3/);
  });
  await test.step('its proxy drives it', async () => {
    await run(page, '# e_append1_p()');
    const inPage = await chartPage();
    await expect
      .poll(
        () =>
          inPage.evaluate(() => {
            const echarts = (window as any).echarts;
            const instance = echarts.getInstanceByDom(
              document.getElementById('chart')
            );
            return instance.getOption().series[0].data.length;
          }),
        { timeout: 60000 }
      )
      .toBe(4);
  });
});
