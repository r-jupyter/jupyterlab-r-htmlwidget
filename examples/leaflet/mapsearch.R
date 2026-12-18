# A search box and two buttons, as an htmlwidget: it sets the inputs
# address, zoom_in and zoom_out (see mapsearch.js).
mapsearch <- function() {
  dependency <- htmltools::htmlDependency(
    name = "mapsearch",
    version = "0.1.0",
    # An absolute path: R serves the files of its directory.
    src = c(file = normalizePath(".")),
    script = "mapsearch.js",
    all_files = FALSE
  )

  htmlwidgets::createWidget(
    name = "mapsearch",
    x = list(),
    dependencies = list(dependency),
    width = NULL,
    height = 50
  )
}
