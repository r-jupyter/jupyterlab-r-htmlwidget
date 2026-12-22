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
| DT         | 0.34.0  | yes     | yes: `rows_selected` (1), `cells_selected`, `cell_edit` (6) | yes: `dataTableProxy()`                           |
| plotly     | 4.12.1  | yes     | yes: `plotly_afterplot-A`                                   | yes: `plotlyProxy()`                              |
| reactable  | 0.4.5   | yes     | yes: `selected` (2)                                         | yes: `updateReactable()`                          |
| visNetwork | 2.1.4   | yes     | yes: `initialized`                                          | yes: `visNetworkProxy()`, with the element id (3) |
| dygraphs   | 1.1.1.6 | yes (4) | yes: `date_window`                                          | no proxy                                          |
| echarts4r  | 0.5.0   | yes (5) | yes: `mouseover_row` (6)                                    | yes: `echarts4rProxy()` (7)                       |
| crosstalk  | 1.2.2   | no (8)  |                                                             |                                                   |

The inputs named are the ones the test checks. Proxies take
`session = widget_session(w)`, where `w` is the widget from
`live_widget()`, and its `ns()` gives the widget's element id whatever the id
given to the proxy.

1. DT makes rows selectable only where it thinks Shiny runs:
   `options(DT.datatable.shiny = TRUE)`.
2. Named `<id>__reactable__selected` by reactable. jupyter.htmlwidgets takes
   `<id>_` away, and `__reactable__` too from
   r-jupyter/jupyter.htmlwidgets#17: `selected`. `getReactableState()` gives
   `NULL`, as `widget_session()` has no `input`: use `w$inputs`.
3. `visNetworkProxy()` doesn't call `session$ns()`, and `visNetwork()` has no
   `elementId`: give the proxy the widget's element id, `w$element_id`.
4. With a numeric x axis. A time series, such as `dygraph(ldeaths)`, fails
   ("x value in row 1 is not a Date"), and in a page saved with
   `htmlwidgets::saveWidget()` too: not this extension.
5. echarts4r uses jQuery in Shiny, where pages always have it, after it has
   drawn the chart: without it, its `connect`, `buttons`, `on` and `off`, and
   its loading spinner, are skipped.
6. With a type, after `:` in the input's name: jupyter.htmlwidgets makes the
   value with the handler registered with `shiny::registerInputHandler()`, as
   Shiny does. DT registers its own for `cell_edit` in `renderDT()` only:
   jupyter.htmlwidgets has the same one.
7. `e_append1_p()` needs `name`: without it, it selects a column named
   `"NULL"`, in Shiny too.
8. `bscols()`, and other tag lists of widgets, print as text: only
   htmlwidgets are shown live. Crosstalk between widgets in different
   outputs would also need the extension to relay it.

## To do

- jQuery in the page where no dependency loads it, as Shiny pages have it
  (echarts4r, 5).
- Tag lists of widgets, and crosstalk (8).
- The rest of the roadmap's list, and more widgets.
