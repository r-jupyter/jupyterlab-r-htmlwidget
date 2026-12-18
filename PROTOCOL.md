# The htmlwidget comm protocol

How the R package
[jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets)
and this JupyterLab extension show
an htmlwidget. They are released separately: this document is the
contract between them.

## Versions

Version 1 is the first, and has not been released. Until a release of both
sides speaks it, it may still change, and the code is catching up with this
document (r-jupyter/roadmap#14).

A change that an older side would misunderstand gets a new version, and a
side may speak several. Fields a side doesn't know are ignored, so adding an
optional field doesn't need a new version.

The extension announces the versions it speaks (below), and the R package
publishes an output in a version the frontend speaks. The extension opens
the comms, with the version of the output. The R package closes a comm whose
version it does not know, with
`{"reason": "unsupported-version", "versions": [...]}`, the versions it
speaks.

## Version 1

In short:

- **The extension announces itself.** R knows, before it publishes an
  output, whether a frontend will render it.
- **The output names a widget, not a comm.** The extension opens a comm for
  each view, so a page that is reloaded, or a second page, shows the widget
  live again while the kernel runs.
- **Files come through the Jupyter server,** which the browser reaches
  wherever it runs, rather than from an HTTP server on the kernel's machine.
  A widget can load any file in its dependencies' directories, not only the
  ones they declare. Where the Jupyter server can't read the kernel's files,
  as in JupyterLite, they travel over the comm.
- **A view starts in one message**, with the widget's HTML and the manifest
  of its dependencies. With its files cached, it renders without asking for
  anything else.
- **Inputs are routed by the view they come from,** and carry their name as
  the widget sets it, and their priority.

How the view runs, in a sandboxed iframe with a Shiny shim, is the
extension's business, not this protocol's.

### Knowing the frontend

The extension registers the capability `r-jupyter.htmlwidget` with
[jupyterlab-frontend-capabilities](https://github.com/r-jupyter/jupyterlab-frontend-capabilities),
with the versions it speaks: `{"protocols": [1]}`. The R package checks
`hera::frontend_has("r-jupyter.htmlwidget", protocol = 1)` before it
publishes an output:

| Where                          | What R publishes                                     |
| ------------------------------ | ---------------------------------------------------- |
| a frontend announced version 1 | an output of this protocol, and its text             |
| no frontend announced it       | text that names this extension                       |
| the kernel has no comms        | text that asks for a notebook with the xeus-r kernel |

Widgets never render statically: there is no `text/html` page, in the
output or instead of it. A frontend that announces nothing, such as
nbconvert or papermill, or a JupyterLab without this extension, gets the
text.

### The output

R publishes the MIME type `application/vnd.r-jupyter.htmlwidget+json`, with
the data:

```json
{ "version": 1, "widget_id": "5f0c9b2e-3d1a-4c7e-9a51-0e6f2b7d8c43" }
```

alongside `text/plain`.

| Field       | Type    | Meaning                                                                                                     |
| ----------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `version`   | integer | The protocol version, `1`.                                                                                  |
| `widget_id` | string  | The widget's id, a UUID chosen by R, so that the id of a widget from an earlier kernel never names another. |

The output is saved in the notebook. It holds no comm: every page that
renders it opens one.

### Opening a view

1. **The extension opens a comm** to the target `r-jupyter.htmlwidget`, which
   the R package registers in the kernel, with the data of the output:
   `{"version": 1, "widget_id": "<id>"}`. There is one comm for each view: an
   output rendered in two pages is two views of the same widget.
2. **R answers with `render`**, below, on that comm. If R doesn't know the
   widget, because it was closed or the kernel restarted, it closes the comm
   with `{"reason": "unknown-widget"}`. The extension then shows that the
   widget is no longer available, and the output's text.
3. **The extension loads the files** (below), renders the view, and sends
   `{"method": "rendered"}`. R needn't wait for it: it may send custom
   messages right after `render` (see [Order](#order-and-new-payloads)).

If the kernel doesn't know the target, because jupyter.htmlwidgets isn't
loaded, the comm is closed with no data, and the extension shows the same as
for an unknown widget.

### `render`

R sends it when the view opens, and again when the widget gets a new payload,
to every view, as Shiny renders an output again. The view then starts again
from it.

```json
{
  "method": "render",
  "html": "<div id=\"htmlwidget-1\" class=\"leaflet html-widget\" ...></div>\n<script type=\"application/json\" data-for=\"htmlwidget-1\">...</script>",
  "head": "",
  "dependencies": [
    {
      "name": "leaflet",
      "version": "1.3.1",
      "directory": "/usr/lib/R/site-library/leaflet/htmlwidgets/lib/leaflet",
      "scripts": [
        {
          "path": "leaflet.js",
          "hash": "sha256:9f86d0...",
          "size": 147552
        }
      ],
      "stylesheets": [
        { "path": "leaflet.css", "hash": "sha256:2c26b4...", "size": 14031 }
      ],
      "attachments": [],
      "all_files": true,
      "head": null
    }
  ]
}
```

| Field          | Type   | Meaning                                                                                                                  |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| `html`         | string | The widget's HTML, as htmltools renders it: its element and its data.                                                    |
| `head`         | string | HTML for the page's `<head>`, from the widget's `singletons` and `tags$head()`. Often empty.                             |
| `dependencies` | array  | The widget's HTML dependencies, in the order they load, the htmlwidgets runtime included. Resolved: one version of each. |

Each dependency has:

| Field         | Type           | Meaning                                                                                                                                         |
| ------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | string         | Its name.                                                                                                                                       |
| `version`     | string         | Its version.                                                                                                                                    |
| `scripts`     | array          | Files to load as scripts, in order.                                                                                                             |
| `stylesheets` | array          | Files to load as stylesheets, in order.                                                                                                         |
| `directory`   | string or null | Its directory, an absolute path on the kernel's machine. `null` for a dependency served from a URL.                                             |
| `attachments` | array          | Its attachments, files that its scripts find with `HTMLWidgets.getAttachmentUrl()`: each with `key` and the fields of a file.                   |
| `all_files`   | boolean        | Whether all the files in its directory are its own, as htmltools' `all_files`. When `false`, only its scripts, stylesheets and attachments are. |
| `head`        | string or null | HTML for the page's `<head>`, from the dependency's `head`.                                                                                     |

Each file has `path`, relative to the dependency's directory, and either:

- `hash` (`"sha256:<hex>"`, of its bytes) and `size` (bytes), for a file in
  the dependency's directory;
- or `url`, for a dependency that htmltools serves from a URL, which the
  page loads from there.

These are the files the dependency declares. With `all_files`, which is
htmltools' default, a widget loads others from its directory too, which no
manifest can list: images and fonts that a stylesheet refers to with
`url()`, and files that scripts load themselves, such as plugins, locales
and workers. Without it, the declared files are all the files of the
dependency.

The files of a dependency are those that htmltools copies for a page that
isn't self-contained (`copyDependencyToDir()`): all the files of its
directory with `all_files`, and its declared files without. Shiny serves
the whole directory in both cases: a widget that loads files it doesn't
declare, from a dependency without `all_files`, works in Shiny and not
here, nor in a page saved with
htmlwidgets' `saveWidget(selfcontained = FALSE)`.

A script or a stylesheet may also have `attributes`, an object of the
attributes of its tag, such as `{"type": "module"}`.

### Loading files

The extension loads files in one of two ways. It chooses, and R supports
both.

#### Through the Jupyter server

This package also installs an extension of the Jupyter server, which serves
the files of dependency directories. Where the Jupyter server can read the
kernel's files, as on a laptop, JupyterHub, Binder or Codespaces, the
extension registers the widget's directories with it, and gets back a URL
for each. The view's page loads its dependencies from those URLs, and every
URL relative to them resolves as on any web server: a widget loads all the
files of its dependencies, declared or not.

The Jupyter server serves only the files of the dependency, as `all_files`
says, and a directory only:

- to the user of the page, who registers it, under a URL with a token that
  can't be guessed, since the view's sandboxed page has no cookies;
- if the files of the manifest have the sizes and hashes of the manifest: a
  Jupyter server on another machine, which has a directory of the same
  name, isn't used. Without `all_files`, every file it serves is checked.

It answers with `Access-Control-Allow-Origin: *`, since the page's origin is
opaque, and fonts and `fetch()` make CORS requests: the token, not the
origin, grants access. This is between the extension and its server
extension: R only sends the directories and the manifest.

#### Over the comm

Where the Jupyter server can't read the kernel's files, as in JupyterLite or
with a kernel on another machine, the page asks R for files by dependency
and path, and keeps them by hash: a file loads once per page, however many
widgets use it. It asks only for those it doesn't have, in one message:

```json
{
  "method": "files",
  "request": 3,
  "files": [
    { "dependency": "leaflet", "version": "1.3.1", "path": "leaflet.js" }
  ]
}
```

R answers with the same `method` and `request`, the files in the order of
the request, and their bytes as the message's buffers. Each file found has
`buffer`, the index of its bytes among the buffers:

```json
{
  "method": "files",
  "request": 3,
  "files": [
    {
      "dependency": "leaflet",
      "version": "1.3.1",
      "path": "leaflet.js",
      "hash": "sha256:9f86d0...",
      "buffer": 0
    }
  ]
}
```

- **Files beyond the manifest:** the page may ask for any file of a
  dependency with `all_files` in its directory. R answers with their hash.
- **Errors:** a file that doesn't exist, or isn't a file of the dependency,
  has `"error": "not-found"` and no buffer. R serves only the files of the
  widget's dependencies.
- `request` is chosen by the extension, to match answers with requests.

The extension loads these files from `blob:` URLs, against which nothing
resolves. It rewrites the `url()` of stylesheets to the files it asks for,
as a self-contained page does (htmlwidgets' `saveWidget()`, Quarto's
`embed-resources`), and gives attachments their URLs. Files that scripts
load themselves don't load this way: the widgets that work are those that
work in a self-contained page.

### While it is shown

- **Inputs:** the extension sends

  ```json
  { "method": "input", "name": "map_zoom", "value": 12, "priority": "event" }
  ```

  when the widget sets a Shiny input, with `Shiny.setInputValue()` or
  `Shiny.onInputChange()`. `name` is the input's name as the widget sets it:
  with the element's id when the widget adds it, and with its type after `:`,
  as `"table_cell_clicked:DT.cellInfo"`. `priority` is `"event"` or absent,
  as in Shiny: an input with `"event"` reaches R every time, even with the
  same value. Without it, an input whose value hasn't changed is skipped:
  the extension may send it again, as widgets often set an input twice,
  and R drops it. The input belongs to the view of the comm it arrives on,
  whatever its name.

- **Custom messages:** R sends `{"method": "custom", "type": "<type>",
"message": <JSON>}`, which the extension passes to the widget's handler for
  that type, as `session$sendCustomMessage()` does in Shiny. After `render`,
  R may send the custom messages it sent the widget's views since its last
  payload, in order, so that a new view shows what they changed.

  Messages are JSON as Shiny sends them (its `toJSON()`: `null` for `NULL`,
  data frames by column). A message may carry HTML dependencies, as the
  calls of leaflet's proxy do, wherever the widget puts them: each is an
  entry of the manifest, as in `render`, and the page loads it when the
  widget's handler asks Shiny to (`Shiny.renderDependencies()`). R serves
  its files as those of the widget's dependencies.

- **Closing:** either side closes the comm. The extension closes it when the
  output is removed; R forgets the view. R closes the comms of a widget that
  is closed, and the extension then shows that it is no longer available.

### Order, and new payloads

The messages of a comm are applied in the order they arrive, R sending
them in the order it makes them:

- **A custom message waits for the render before it:** the extension
  applies it once the view's page has loaded the render's dependencies
  and rendered the widget, and once the dependencies that the message
  carries have loaded. R sends `render` and the replayed custom messages
  at once, without waiting for `rendered`, and a view with no file cached
  still shows them.
- **A `render` replaces what came before it.** The extension drops the
  work of earlier messages that it hasn't finished: a render it is still
  loading, custom messages it hasn't applied, and the files they asked
  for. It doesn't wait for them before it starts the new render. Those
  custom messages are the ones R forgot with the payload, and doesn't
  replay to a view that opens after it.
- **R serves files for the payload it has:** the dependencies of the last
  `render`, and those of the custom messages sent since. A request for the
  files of an earlier payload may get `"error": "not-found"`, for work
  that a `render` already replaced. The answers keep the order of the
  requests: one that comes after a `render` sees the new payload.

`rendered` tells R that a view shows the widget. R may ignore it.

### Open questions

From r-jupyter/roadmap#14, the ones that change this protocol:

- Whether the replay of custom messages is capped.
- Whether R also sends an input's last value to a new view.
- Files that DT's server-side processing and `session$registerDataObj()`
  serve over Shiny's HTTP server.
