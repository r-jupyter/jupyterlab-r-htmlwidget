# The htmlwidget comm protocol

How the R package
[jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets)
and this JupyterLab extension show
an htmlwidget. They are released separately: this document is the
contract between them.

## Versions

Version 1 is the first, spoken by the first releases of both. Version 2 is
a draft (r-jupyter/roadmap#14): nothing speaks it yet, and it may change
until a release of both does.

A change that an older side would misunderstand gets a new version, and a
side may speak several. Fields a side doesn't know are ignored, so adding an
optional field doesn't need a new version.

- **Version 1:** the R package opens the comm with the version it speaks.
  The extension closes a comm whose version it does not know, with
  `{"reason": "unsupported-version", "versions": [...]}`, and the R package
  then shows the widget as text.
- **Version 2:** the extension announces the versions it speaks (below),
  and the R package publishes an output in a version the frontend speaks.
  The extension opens the comms, with the version of the output. The R
  package closes a comm whose version it does not know, the same way.

## Version 2 (draft)

What changes from version 1:

- **The extension announces itself.** R knows, before it publishes an
  output, whether a frontend will render it.
- **The output names a widget, not a comm.** The extension opens a comm for
  each view, so a page that is reloaded, or a second page, shows the widget
  live again while the kernel runs.
- **Files travel over the comm,** as binary buffers, rather than from an HTTP
  server on the kernel's machine. They load on remote servers, on Binder and
  in JupyterLite. The page keeps them by hash, and asks only for those it
  doesn't have.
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
with the versions it speaks: `{"protocols": [1, 2]}`. The R package checks
`hera::frontend_has("r-jupyter.htmlwidget", protocol = 2)` before it
publishes an output:

| What the frontends announced       | What R publishes                            |
| ---------------------------------- | ------------------------------------------- |
| version 2                          | a version 2 output                          |
| version 1 only                     | a version 1 output, while R still speaks it |
| nothing, or no comms in the kernel | a standalone `text/html` page, and the text |

A frontend that announces nothing, such as nbconvert or papermill, gets the
standalone page.

### The output

R publishes the MIME type `application/vnd.r-jupyter.htmlwidget+json`, with
the data:

```json
{ "version": 2, "widget_id": "5f0c9b2e-3d1a-4c7e-9a51-0e6f2b7d8c43" }
```

alongside `text/plain`.

| Field       | Type    | Meaning                                                                                                     |
| ----------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `version`   | integer | The protocol version, `2`.                                                                                  |
| `widget_id` | string  | The widget's id, a UUID chosen by R, so that the id of a widget from an earlier kernel never names another. |

The output is saved in the notebook. It holds no comm: every page that
renders it opens one.

### Opening a view

1. **The extension opens a comm** to the target `r-jupyter.htmlwidget`, which
   the R package registers in the kernel, with the data of the output:
   `{"version": 2, "widget_id": "<id>"}`. There is one comm for each view: an
   output rendered in two pages is two views of the same widget.
2. **R answers with `render`**, below, on that comm. If R doesn't know the
   widget, because it was closed or the kernel restarted, it closes the comm
   with `{"reason": "unknown-widget"}`. The extension then shows that the
   widget is no longer available, and the output's text.
3. **The extension asks for the files it doesn't have** (below), renders the
   view, and sends `{"method": "rendered"}`.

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

| Field         | Type           | Meaning                                                     |
| ------------- | -------------- | ----------------------------------------------------------- |
| `name`        | string         | Its name.                                                   |
| `version`     | string         | Its version.                                                |
| `scripts`     | array          | Files to load as scripts, in order.                         |
| `stylesheets` | array          | Files to load as stylesheets, in order.                     |
| `head`        | string or null | HTML for the page's `<head>`, from the dependency's `head`. |

Each file has `path`, relative to the dependency's directory, and either:

- `hash` (`"sha256:<hex>"`, of its bytes) and `size` (bytes), for a file in
  the R library, to ask R for;
- or `url`, for a dependency that htmltools serves from a URL, which the
  page loads from there.

A script or a stylesheet may also have `attributes`, an object of the
attributes of its tag, such as `{"type": "module"}`.

### Files

The page asks for files by dependency and path, and keeps them by hash: a
file loads once per page, however many widgets use it. It asks only for
those it doesn't have, in one message:

```json
{
  "method": "files",
  "request": 3,
  "files": [
    { "dependency": "leaflet", "version": "1.3.1", "path": "leaflet.js" }
  ]
}
```

R answers with the same `method` and `request`, and the files' bytes as the
message's buffers, in the order of `files`:

```json
{
  "method": "files",
  "request": 3,
  "files": [
    {
      "dependency": "leaflet",
      "version": "1.3.1",
      "path": "leaflet.js",
      "hash": "sha256:9f86d0..."
    }
  ]
}
```

- **Files beyond the manifest:** the page may ask for any file in a
  dependency's directory, such as images and fonts that a stylesheet refers
  to with `url()`. R answers with their hash.
- **Errors:** a file that doesn't exist, or isn't inside the dependency's
  directory, has `"error": "not-found"` and no buffer. R serves only files
  inside the directories of the widget's dependencies.
- `request` is chosen by the extension, to match answers with requests.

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
  same value. The input belongs to the view of the comm it arrives on,
  whatever its name.

- **Custom messages:** R sends `{"method": "custom", "type": "<type>",
"message": <JSON>}`, which the extension passes to the widget's handler for
  that type, as `session$sendCustomMessage()` does in Shiny. After `render`,
  R may send the custom messages it sent the widget's views since its last
  payload, in order, so that a new view shows what they changed.
- **Closing:** either side closes the comm. The extension closes it when the
  output is removed; R forgets the view. R closes the comms of a widget that
  is closed, and the extension then shows that it is no longer available.

### Open questions

From r-jupyter/roadmap#14, the ones that change this protocol:

- Whether a version 2 output also carries the standalone page, for exports
  and notebooks opened without their kernel.
- Whether the replay of custom messages is capped.
- Whether R also sends an input's last value to a new view.
- Files that DT's server-side processing and `session$registerDataObj()`
  serve over Shiny's HTTP server.

## Version 1

### Showing a widget

1. **R opens the comm** to the target `r-jupyter.htmlwidget`, with the data
   `{"version": 1}`. There is one comm for each view of a widget.
2. **R publishes the output**, with the MIME type
   `application/vnd.r-jupyter.htmlwidget+json` and the data
   `{"comm_id": "<the comm's id>", "version": 1}`, alongside `text/plain`.
   The extension renders it; other frontends show the text.
3. **The extension asks for what it needs**, over the comm, and R replies
   with a message of the same `method`:

| The extension sends          | R replies                                                                                                                                            |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{"method": "runtime"}`      | `{"method": "runtime", "content": "<htmlwidgets.js, base64>"}`, once for the page                                                                    |
| `{"method": "dependencies"}` | `{"method": "dependencies", "dependencies": [{"name", "version", "scripts": [<URL>], "stylesheets": [<URL>]}]}`, URLs served by R over loopback HTTP |
| `{"method": "init"}`         | `{"method": "init", "payload": "<the widget's HTML>"}`                                                                                               |

4. **The extension renders the widget** and sends
   `{"method": "initialized", "id": "<the widget element's id>"}`.

### While it is shown

- **Inputs:** the extension sends `{"method": "input", "name":
"<element id>_<input>", "value": <JSON>}` when the widget sets a
  Shiny-style input.
- **Custom messages:** R sends `{"method": "custom", "type": "<type>",
"message": <JSON>}`, which the extension passes to the widget's handler
  for that type.
- **Closing:** either side closes the comm. The extension then removes the
  widget; R forgets the view.
