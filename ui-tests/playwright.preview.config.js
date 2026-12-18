/**
 * The preview's tests: examples/htmlwidgets.ipynb on the xeus-r kernel, in
 * the preview environment (`pixi run preview-test`).
 */
const baseConfig = require('@jupyterlab/galata/lib/playwright-config');

module.exports = {
  ...baseConfig,
  testDir: './preview',
  timeout: 240 * 1000,
  webServer: {
    command: 'jlpm start',
    url: 'http://localhost:8888/lab',
    timeout: 120 * 1000,
    reuseExistingServer: !process.env.CI
  }
};
