# The htmlwidget comm protocol

How the R package
[jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets)
and this JupyterLab extension show
an htmlwidget. They are released separately: this document is the
contract between them.

## Versions

Version 1 is the first, spoken by the first releases of both. The R package opens the comm with the version of the protocol it speaks.
The extension closes a comm whose version it does not know, with
`{"reason": "unsupported-version", "versions": [...]}`, and the R package
then shows the widget as text. A change that an older side would
misunderstand gets a new version; a side may speak several.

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
