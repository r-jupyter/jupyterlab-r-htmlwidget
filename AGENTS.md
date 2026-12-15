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
- The R package uses the kernel only through hera's API
  (`CommManager`, comm ids; `hera (>= 0.6.0.9008)`). hera is the
  kernel's R package, moving to
  [r-jupyter/hera](https://github.com/r-jupyter/hera)
  (jupyter-xeus/xeus-r#314), whose next API adds `new_comm()` and
  `register_comm_target()`.
- The R package must load outside a kernel.
