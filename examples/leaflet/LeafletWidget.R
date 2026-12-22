# A leaflet map that R drives with methods: a subclass of Widget, whose
# views are of a subclass of WidgetView (see ?jupyter.htmlwidgets::Widget).
# leafletProxy() does the same with leaflet's own functions: see
# leaflet.ipynb.

LeafletView <- R6::R6Class(
  "LeafletView",
  inherit = WidgetView,
  public = list(
    set_view = function(lat, lng, zoom = NULL, options = NULL) {
      private$call_method("setView", c(lat, lng), zoom, options)
    },

    fly_to = function(lat, lng, zoom = NULL, options = NULL) {
      private$call_method("flyTo", c(lat, lng), zoom, options)
    },

    fit_bounds = function(south, west, north, east, options = NULL) {
      private$call_method(
        "fitBounds",
        list(c(south, west), c(north, east)),
        options
      )
    },

    zoom_in = function(delta = 1, options = NULL) {
      private$call_method("zoomIn", delta, options)
    },

    zoom_out = function(delta = 1, options = NULL) {
      private$call_method("zoomOut", delta, options)
    }
  ),

  private = list(
    # A call of leaflet's methods, as leafletProxy() sends it.
    call_method = function(method, ...) {
      args <- list(...)

      # Omit trailing NULL arguments
      while (length(args) && is.null(args[[length(args)]])) {
        args <- args[-length(args)]
      }

      self$send("leaflet-calls", list(
        id = self$widget$element_id,
        calls = list(list(
          dependencies = list(),
          method = method,
          args = args,
          evals = list()
        ))
      ))
    }
  )
)

LeafletWidget <- R6::R6Class(
  "LeafletWidget",
  inherit = Widget,
  public = list(
    view_class = LeafletView,

    initialize = function(htmlwidget) {
      # leaflet has no zoomIn and zoomOut methods: add them.
      htmlwidget <- htmlwidgets::onRender(htmlwidget, "
        function(el, x) {
          LeafletWidget.methods.zoomIn = function(delta, options) {
            this.zoomIn(delta, options);
          };
          LeafletWidget.methods.zoomOut = function(delta, options) {
            this.zoomOut(delta, options);
          };
        }
      ")
      super$initialize(htmlwidget)
    },

    # Each calls the method of the same name on every open view.
    set_view = function(lat, lng, zoom = NULL, options = NULL) {
      self$broadcast("set_view", lat, lng, zoom, options)
    },

    fly_to = function(lat, lng, zoom = NULL, options = NULL) {
      self$broadcast("fly_to", lat, lng, zoom, options)
    },

    fit_bounds = function(south, west, north, east, options = NULL) {
      self$broadcast("fit_bounds", south, west, north, east, options)
    },

    zoom_in = function(delta = 1, options = NULL) {
      self$broadcast("zoom_in", delta, options)
    },

    zoom_out = function(delta = 1, options = NULL) {
      self$broadcast("zoom_out", delta, options)
    }
  )
)
