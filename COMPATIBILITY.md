# Which widgets work

For each widget, whether it renders, whether its inputs reach R, and whether
its proxy drives it, from a notebook: with
[jupyter.htmlwidgets](https://github.com/r-jupyter/jupyter.htmlwidgets) and
this extension, on the xeus-r kernel (r-jupyter/roadmap#14, step 4).

The preview checks it: `ui-tests/preview/matrix.spec.ts` runs
`ui-tests/preview/matrix.ipynb` (`pixi run preview-test`). What doesn't work
yet is marked `test.fail()` there, so that the run fails once it works, to
update this page.

| Widget     | Version | Renders | Inputs reach R                                              | Proxy drives it                                   |
| ---------- | ------- | ------- | ----------------------------------------------------------- | ------------------------------------------------- |
| leaflet    | 2.2.3   | yes     | yes: `zoom`                                                 | yes: `leafletProxy()`                             |
| DT         | 0.34.0  | yes     | yes: `rows_selected` (1), `cells_selected`, `cell_edit` (7) | yes: `dataTableProxy()`                           |
| plotly     | 4.12.1  | yes     | yes: `plotly_afterplot-A` (2)                               | yes: `plotlyProxy()`                              |
| reactable  | 0.4.5   | yes     | no (3)                                                      | no: `updateReactable()` (3)                       |
| visNetwork | 2.1.4   | yes     | yes: `initialized`                                          | yes: `visNetworkProxy()`, with the element id (4) |
| dygraphs   | 1.1.1.6 | yes (5) | yes: `date_window`                                          | no proxy                                          |
| echarts4r  | 0.5.0   | yes (6) | yes: `mouseover_row` (7)                                    | yes: `echarts4rProxy()` (8)                       |
| crosstalk  | 1.2.2   | no (9)  |                                                             |                                                   |

The inputs named are the ones the test checks. Proxies take
`session = widget_session(w)`, where `w` is the widget from
`as_widget()`, and its `ns()` gives the widget's element id whatever the id
given to the proxy.

1. DT makes rows selectable only where it thinks Shiny runs:
   `options(DT.datatable.shiny = TRUE)`.
2. plotly exports an `as_widget()` of its own: attach jupyter.htmlwidgets
   after plotly, or call `jupyter.htmlwidgets::as_widget()`.
3. reactable reads its output id from the attribute `data-reactable-output`,
   which `reactableOutput()` adds in Shiny. Without it, it sets no input and
   handles no message from `updateReactable()`.
4. `visNetworkProxy()` doesn't call `session$ns()`, and `visNetwork()` has no
   `elementId`: give the proxy the widget's element id, `w$element_id`.
5. With a numeric x axis. A time series, such as `dygraph(ldeaths)`, fails
   ("x value in row 1 is not a Date"), and in a page saved with
   `htmlwidgets::saveWidget()` too: not this extension.
6. echarts4r uses jQuery in Shiny, where pages always have it, after it has
   drawn the chart: without it, its `connect`, `buttons`, `on` and `off`, and
   its loading spinner, are skipped.
7. With a type, after `:` in the input's name: jupyter.htmlwidgets makes the
   value with the handler registered with `shiny::registerInputHandler()`, as
   Shiny does. DT registers its own for `cell_edit` in `renderDT()` only:
   jupyter.htmlwidgets has the same one.
8. `e_append1_p()` needs `name`: without it, it selects a column named
   `"NULL"`, in Shiny too.
9. `bscols()`, and other tag lists of widgets, print as text: only
   htmlwidgets are shown live. Crosstalk between widgets in different
   outputs would also need the extension to relay it.

## To do

- jQuery in the page where no dependency loads it, as Shiny pages have it
  (echarts4r, 6).
- reactable's `data-reactable-output` (3).
- Tag lists of widgets, and crosstalk (9).
- The rest of the roadmap's list, and more widgets.
