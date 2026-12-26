# Data and credits

The MIT license covers the original software. These files and third-party components keep their own terms.

## Map data

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The modified map databases in `data/city.json`, `data/canopy.json` and `data/courtyards.json` and the projected town outline at the start of `location.js` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). You can download the data directly from this repository. Keep attribution and share derivative databases under the ODbL.

The map uses a local projection centered at 55.5925° N, 26.425° E. Coordinates in metres increase east and south. The city data includes simplified footprints, paths and vegetation. The viewer adds estimates for missing details. The [Visaginas town boundary](https://www.openstreetmap.org/relation/1235895) was retrieved as a WGS84 polygon via Nominatim on 2026-12-20 and projected to the same grid. It is approximate. The viewer uses the local copy, including offline.

`data/terrain.json` adapts [GEDTM30 v1.2 by Yufeng Ho and Tom Hengl](https://doi.org/10.5281/zenodo.18887460) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The local terrain was cropped, filtered, masked at the lake and interpolated onto a 20 m grid.

The bus uses road IDs and stop positions from the OpenStreetMap data in this repository. The route and stop arrays in play/transit.js share the same ODbL terms. Stop names follow local usage. The clockwise circuit and timetable are for gameplay.

The ODbL also covers the house records in `data/houses/` and the combined `data/house_overrides.json`. They supplement building outlines with details such as paths and courtyard entrances. Door spacing and some stairwell counts are estimates. The public viewer uses markers for artworks.

Run `python3 tools/build_house_overrides.py` after editing a record. Update the first eight characters of the file's SHA-256 in `index.html` and `sw.js` and bump the service worker cache version. Run the same command with `--check` to verify the combined file.

## Visual references

The reconstruction uses [NŽT ORT10LT orthophotography](https://www.geoportal.lt/) and local photographs as visual references. For example, the Gerosios Vilties area follows a [municipal plan](https://www.visaginas.lt/doclib/mbq61jc0upf97dhazffvaaeg6cgpvdus#page=1), an [aerial photo](https://photos.visaginas.guide/uploads/viktor-kalinin-2020.jpg) and [school photographs](https://vgvp.lt/lt/naujienos/renginiai/2026/09/rugsejo-1-oji-visagino-gerosios-vilties-progimnazijoje). Building details, routes and elevations are approximations. The repository includes no source photos or scans. The viewer marks the sites of public artworks with generic pins. The city clock uses a plain digital sign.

## Libraries

- [Three.js r170 and its addons](vendor/three-0.170.0/LICENSE) ship with the viewer under MIT.
- [Gorilla WebSocket v1.5.3](licenses/gorilla-websocket.txt) uses the BSD 2-Clause license. The relay build downloads the module using Go's checksum file. Keep the notice with binary distributions.
