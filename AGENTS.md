# AGENTS.md

Instructions for coding agents and contributors.

## What this is

[htmlwidgets](https://www.htmlwidgets.org/) in Jupyter through the
[xeus-r](https://github.com/jupyter-xeus/xeus-r) kernel: the JupyterLab
extension `jupyterlab_r_htmlwidget`, which renders them.

- TypeScript in `src/`:
  - `protocol.ts`: the messages of PROTOCOL.md.
  - `view.ts`: a view per output; it opens the comm and feeds its page.
  - `frame.ts`: the view's page, an iframe sandboxed with
    `allow-scripts` only, with the Shiny shim. Its code is serialized
    into the page, so it uses nothing from outside its function.
  - `files.ts`: dependencies' files, through the server extension or
    over the comm.
  - Tests: `jlpm test` (Jest, `src/__tests__/`).
- `legacy/`: the first design's TypeScript, for reference; not built.
- Python packaging in `pyproject.toml` and `jupyterlab_r_htmlwidget/`.
- A Jupyter server extension in `jupyterlab_r_htmlwidget/handlers.py`,
  enabled by `jupyter-config/`: it serves the files of the widgets'
  dependency directories to the views' sandboxed pages (PROTOCOL.md,
  "Loading files"). Tests: `python -m pytest`, after
  `pip install -e ".[test]"`. Created from the JupyterLab extension
  template (`.copier-answers.yml`).
- The R package that sends the widgets, `jupyter.htmlwidgets`, is in
  [r-jupyter/jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets).
  It was in `r/` until #31.
- `examples/`: notebooks that use both. `examples/htmlwidgets.ipynb` is
  the preview's, and its Playwright test finds cells by how their source
  starts (`ui-tests/preview/`): keep those starts when editing it.
- The preview (`pixi.toml`, `preview/`): the xeus-r kernel built from
  source, hera, jupyter.htmlwidgets and frontend-capabilities at the
  commits of `preview/pins.txt`, and this checkout, all in `.pixi/` and
  `.preview/`. `pixi run preview` opens the example notebook;
  `pixi run preview-test` is the integration test, run by
  `.github/workflows/preview.yml` on main, weekly and on demand.
- `COMPATIBILITY.md`: which widgets work, as `ui-tests/preview/matrix.spec.ts`
  checks with `matrix.ipynb`. A change to one changes the other; a widget
  that doesn't work yet is a `test.fail()`.
- The extension announces `r-jupyter.htmlwidget` and its protocols to
  kernels through
  [jupyterlab-frontend-capabilities](https://github.com/r-jupyter/jupyterlab-frontend-capabilities)'s
  command, not its token, so that it doesn't depend on it.

## Build and check

See `CONTRIBUTING.md` (development install, `jlpm build`, `jlpm watch`).
Lint with `jlpm lint:check`; test with `jlpm test`. Releases: `RELEASE.md` (jupyter-releaser).

## Invariants

- The comm target `r-jupyter.htmlwidget` and its messages are the
  contract between the extension and the R package, which are released
  separately: [PROTOCOL.md](PROTOCOL.md). A change that an older side would
  misunderstand gets a new protocol version (`PROTOCOL_VERSIONS` in
  `src/protocol.ts`, `widget_protocol_version` in the R package), and
  PROTOCOL.md changes first.
