# The earthquakes of the last 30 days, from the USGS, and a table of them.

no_earthquakes <- data.frame(
  id = character(),
  longitude = numeric(),
  latitude = numeric(),
  magnitude = numeric(),
  place = character(),
  time = as.POSIXct(character(), tz = "UTC")
)

# The earthquakes within bounds, as leaflet's input `bounds` gives them:
# a list with north, east, south and west.
get_earthquakes <- function(bounds) {
  req <- httr2::request(
    "https://earthquake.usgs.gov/fdsnws/event/1/query"
  ) |>
    httr2::req_url_query(
      format = "geojson",
      minlatitude = bounds$south,
      maxlatitude = bounds$north,
      minlongitude = bounds$west,
      maxlongitude = bounds$east,
      starttime = as.character(Sys.Date() - 30),
      minmagnitude = 2.5,
      orderby = "time",
      limit = 500
    )
  features <- httr2::resp_body_json(httr2::req_perform(req))$features

  rows <- lapply(features, function(feature) {
    p <- feature$properties
    coords <- unlist(feature$geometry$coordinates)
    data.frame(
      id = feature$id,
      longitude = coords[1],
      latitude = coords[2],
      magnitude = p$mag,
      place = p$place %||% NA_character_,
      time = as.POSIXct(p$time / 1000, origin = "1970-01-01", tz = "UTC")
    )
  })
  do.call(rbind, c(list(no_earthquakes), rows))
}

# A table of earthquakes, whose rows can be selected.
earthquake_table <- function(earthquakes) {
  DT::datatable(
    earthquakes[c("time", "magnitude", "place")],
    rownames = FALSE,
    selection = "multiple",
    options = list(pageLength = 10, scrollX = TRUE)
  )
}
