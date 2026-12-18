const jestJupyterLab = require('@jupyterlab/testing/lib/jest-config');

const esModules = [
  '@codemirror',
  '@jupyter/ydoc',
  '@jupyterlab/',
  'lib0',
  'nanoid',
  'vscode-ws-jsonrpc',
  'y-protocols',
  'y-websocket',
  'yjs'
].join('|');

const baseConfig = jestJupyterLab(__dirname);

module.exports = {
  ...baseConfig,
  automock: false,
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  coverageReporters: ['lcov', 'text'],
  testRegex: 'src/.*/.*.spec.ts[x]?$',
  // The preview's environment, and the sources it builds.
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/.pixi/',
    '<rootDir>/.preview/'
  ],
  modulePathIgnorePatterns: ['<rootDir>/.pixi/', '<rootDir>/.preview/'],
  transformIgnorePatterns: [`/node_modules/(?!${esModules}).*`]
};
