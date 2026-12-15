# jupyterlab-r-htmlwidget

[![Github Actions Status](https://github.com/r-jupyter/jupyterlab-r-htmlwidget/workflows/Build/badge.svg)](https://github.com/r-jupyter/jupyterlab-r-htmlwidget/actions/workflows/build.yml)

A JupyterLab extension that renders R [htmlwidgets](https://www.htmlwidgets.org/),
such as leaflet maps or DT tables, as live widgets in notebooks that run
the [xeus-r](https://github.com/jupyter-xeus/xeus-r) kernel. The widgets
come from the R package
[jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets),
over a versioned comm ([PROTOCOL.md](PROTOCOL.md)).

## Requirements

- JupyterLab >= 4.0.0
- In R, xeus-r 0.12.0 or later and the package jupyter.htmlwidgets:

  ```r
  pak::pak("r-jupyter/jupyter.htmlwidgets")
  ```

## Install

To install the extension, execute:

```bash
pip install jupyterlab_r_htmlwidget
```

## Uninstall

To remove the extension, execute:

```bash
pip uninstall jupyterlab_r_htmlwidget
```

## Contributing

If you would like to contribute to this extension, please refer to the [Contributing Guide](CONTRIBUTING.md).
