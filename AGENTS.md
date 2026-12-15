# AGENTS.md

Instructions for coding agents and contributors.

## What this is

[htmlwidgets](https://www.htmlwidgets.org/) in Jupyter through the
[xeus-r](https://github.com/jupyter-xeus/xeus-r) kernel. Two parts in
one repository:

- **JupyterLab extension** `jupyterlab_r_htmlwidget`: TypeScript in `src/`
  (comms, dependency loading, rendering, shiny support), Python
  packaging in `pyproject.toml` and `jupyterlab_r_htmlwidget/`. Created from
  the JupyterLab extension template (`.copier-answers.yml`).
- **R package** `jupyter.htmlwidgets` in `r/`: displays htmlwidgets
  over a comm (`r/R/htmlwidget.R`), and HTTP support (`r/R/http.R`).

## Build and check

Extension: see `CONTRIBUTING.md` (development install, `jlpm build`,
`jlpm watch`). Lint with `jlpm lint:check`. Releases: `RELEASE.md`
(jupyter-releaser).

R package:

```r
devtools::document("r")
devtools::check("r")
```

## Invariants

- The comm target `xeus-r.htmlwidget` is shared by `src/comms.ts`
  (`COMM_TARGET`) and `r/R/htmlwidget.R`. Change both, or neither, and
  keep the message format in step.
- The R package uses the kernel only through
  [hera](https://github.com/r-jupyter/hera) (`>= 0.7.0.9000`):
  `comm_new()`, and `xeusr_has_capability("comm")` before showing a
  widget. Where there are no comms, as outside a kernel, widgets and
  htmlwidgets show as text.
- The R package registers `mime_bundle()` and `mime_types()` methods for
  `Widget`, `WidgetView` and `htmlwidget` on hera's generics.
- The R package must load outside a kernel.
