import { expect, test } from '@jupyterlab/galata';
import type { Page } from '@playwright/test';
import * as path from 'path';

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
 * The order of a view's messages, and what a render replaces (PROTOCOL.md,
 * "Order, and new payloads"), with order.ipynb. The server extension is
 * blocked: files come over the comm, as in JupyterLite, to a page that has
 * none cached.
 */

test.use({ autoGoto: false });

test('a render replaces what came before it', async ({ page, tmpPath }) => {
  await page.route('**/r-htmlwidget/directories', route =>
    route.fulfill({ status: 404 })
  );
  await openNotebook(page, tmpPath, path.resolve(__dirname, 'order.ipynb'));
  await run(page, 'library(jupyter.htmlwidgets)');

  const map = await run(page, 'w <- live_widget(');
  await expect(frame(map).locator('.leaflet-container')).toBeVisible({
    timeout: 60000
  });

  await test.step('renders in a row: the last one shows', async () => {
    await run(page, 'for (zoom in 4:8)');
    await expect
      .poll(() => output(page, 'w$inputs$zoom'), { timeout: 60000 })
      .toContain('[1] 8');
    await expect(map.locator('iframe.jp-RHTMLWidget-frame')).toHaveCount(1);
  });

  await test.step('the render after a message wins', async () => {
    await run(page, 'w$send("leaflet-calls", set_view(10))');
    await expect
      .poll(() => output(page, 'w$inputs$zoom # after the render'), {
        timeout: 60000
      })
      .toContain('[1] 6');
  });

  await test.step('a custom message waits for its render', async () => {
    await run(page, 'w$send("leaflet-calls", set_view(9))');
    await expect
      .poll(() => output(page, 'w$inputs$zoom # after the custom'), {
        timeout: 60000
      })
      .toContain('[1] 9');
  });

  await test.step('a new page gets the render, then the replay', async () => {
    await reload(page);
    const index = await cellIndex(page, 'w <- live_widget(');
    await expect(
      frame(cell(page, index)).locator('.leaflet-container')
    ).toBeVisible({ timeout: 60000 });
    // The render sets zoom 6, then the replayed message 9.
    await expect.poll(() => mapZoom(page), { timeout: 60000 }).toBe(9);
  });
});

/** The zoom of the map "map", once leaflet has rendered it in its page. */
async function mapZoom(page: Page): Promise<number | null> {
  for (const pageFrame of page.frames()) {
    const zoom = await pageFrame
      .evaluate(() => {
        const el = document.getElementById('map');
        const jquery = (window as any).jQuery;
        const map = el && jquery ? jquery(el).data('leaflet-map') : null;
        return map && map.leafletr.hasRendered ? map.getZoom() : null;
      })
      .catch(() => null);
    if (zoom !== null) {
      return zoom;
    }
  }
  return null;
}
