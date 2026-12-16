# AGENTS.md

Instructions for coding agents and contributors.

## What this is

[htmlwidgets](https://www.htmlwidgets.org/) in Jupyter through the
[xeus-r](https://github.com/jupyter-xeus/xeus-r) kernel: the JupyterLab
extension `jupyterlab_r_htmlwidget`, which renders them.

- TypeScript in `src/`: comms, dependency loading, rendering, Shiny
  support. Python packaging in `pyproject.toml` and
  `jupyterlab_r_htmlwidget/`.
- A Jupyter server extension in `jupyterlab_r_htmlwidget/handlers.py`,
  enabled by `jupyter-config/`: it serves the files of the widgets'
  dependency directories to the views' sandboxed pages (PROTOCOL.md,
  "Loading files"). Tests: `python -m pytest`, after
  `pip install -e ".[test]"`. Created from the JupyterLab extension
  template (`.copier-answers.yml`).
- The R package that sends the widgets, `jupyter.htmlwidgets`, is in
  [r-jupyter/jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets).
  It was in `r/` until #31.
- `examples/`: notebooks that use both.

## Build and check

See `CONTRIBUTING.md` (development install, `jlpm build`, `jlpm watch`).
Lint with `jlpm lint:check`. Releases: `RELEASE.md` (jupyter-releaser).

## Invariants

- The comm target `r-jupyter.htmlwidget` and its messages are the
  contract between the extension and the R package, which are released
  separately: [PROTOCOL.md](PROTOCOL.md). A change that an older side would
  misunderstand gets a new protocol version (`PROTOCOL_VERSIONS` in
  `src/comms.ts`, `widget_protocol_version` in the R package), and
  PROTOCOL.md changes first.
