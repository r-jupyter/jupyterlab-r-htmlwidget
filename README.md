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
- In R, xeus-r 1.0.0 or later and the package jupyter.htmlwidgets:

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

## Try it: the preview

[examples/htmlwidgets.ipynb](examples/htmlwidgets.ipynb) shows leaflet maps
and a DT table, live: their inputs reach R, leaflet's proxy drives the map,
and R renders them again. Two more notebooks link widgets through their
inputs: [examples/leaflet](examples/leaflet), a search box that drives a map
through a subclass of `Widget`, and [examples/earthquakes](examples/earthquakes),
a map and a table of the USGS's earthquakes. The preview runs it on your computer, with what is on this branch: the xeus-r
kernel, built from source, hera, jupyter.htmlwidgets, and this extension,
all installed inside this folder. It works on macOS (Apple silicon or
Intel) and Linux (x86-64).

### 1. Install pixi

[pixi](https://pixi.sh) installs everything the preview needs: R,
JupyterLab, compilers and Node.js. If `pixi --version` doesn't print a
version:

```bash
curl -fsSL https://pixi.sh/install.sh | sh
```

or, with Homebrew, `brew install pixi`. Then open a new terminal, so that
`pixi` is on your `PATH`.

### 2. Get the extension

```bash
git clone https://github.com/r-jupyter/jupyterlab-r-htmlwidget
cd jupyterlab-r-htmlwidget
```

### 3. Run it

```bash
pixi run preview
```

The first time, this takes a few minutes, mostly building xeus-r. It:

1. installs R, JupyterLab and the build tools into `.pixi/`;
2. builds xeus-r, and installs the R packages and the JupyterLab extensions
   at the commits of [preview/pins.txt](preview/pins.txt);
3. builds the extension from this folder, and installs it;
4. starts JupyterLab, and opens the notebook in your browser.

The next times, only the extension is built again, so that the preview
shows your changes to it. Run the cells one by one
(<kbd>Shift</kbd>+<kbd>Enter</kbd>).

### 4. Stop it

Press <kbd>Ctrl</kbd>+<kbd>C</kbd> twice in the terminal, or use **File >
Shut Down** in JupyterLab.

### Keep it apart

The preview uses its own Jupyter settings and kernels, in `.preview/`, and
its own R library, in `.pixi/`: it doesn't change your own R or Jupyter
setup. Delete both folders to start again from scratch.

### The integration test

```bash
pixi run preview-test
```

runs the notebook with Playwright, as CI does
([.github/workflows/preview.yml](.github/workflows/preview.yml)): both
sides of the protocol, from end to end. It also runs the notebooks of
`ui-tests/preview/`: the order of a view's messages, and the
compatibility matrix of [COMPATIBILITY.md](COMPATIBILITY.md), which
widgets render, send their inputs to R, and follow their proxies.

## Contributing

If you would like to contribute to this extension, please refer to the [Contributing Guide](CONTRIBUTING.md).
