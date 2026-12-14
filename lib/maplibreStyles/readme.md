# MapLibre styles

Each style's top-level `metadata` records where it came from (`stargazer:source`) and the edits it needed (`stargazer:steps`). MapLibre ignores `metadata`, so these notes ship with the style without changing how it renders.

## Converting a style to the free Carto tiles

1. Get the style JSON. For an open source style, use its `style.json` from GitHub. For a MapTiler showcase style, open the page, find the `style.json?key=` request in the network tab and copy its response. [Maputnik](https://maplibre.org/maputnik) is handy for the steps below.
2. Point every `vector` source at `https://tiles.basemaps.cartocdn.com/vector/carto.streets/v1/tiles.json`.
3. Set `sprite` to `https://raw.githubusercontent.com/CodaBool/stargazer/refs/heads/main/public/svg/spritesheet` (or a combined sheet in `public/sprite/<style>/` when the style has its own icons or textures) and `glyphs` to `https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf`.
4. Rename each layer's `source-layer` to the Carto (OpenMapTiles) name using the table below.
5. Check the filters of renamed layers. Field names and values differ between schemas; Dataviz's country borders needed their filters rewritten.

| Layers in the source style | Carto `source-layer` |
| --- | --- |
| road, pathway and railway geometry (including tunnels and bridges) | `transportation` |
| road and pathway text labels | `transportation_name` |
| place, town, city, state, country and continent labels | `place` |
| water labels (centroid and line) | `water_name` |
| water, water shadow | `water` |
| waterway | `waterway` |
| borders (country, disputed, sub-national) | `boundary` |
| residential, cemetery, stadium (`leisure`) | `landuse` |
| wood, grass, forest | `landcover` |
| aviation lines | `aeroway` |
| building | `building` |

Carto has no direct equivalent for `pier` or `bridge` polygon layers.

For 3D terrain, add a `raster-dem` source using Mapterhorn (`https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`, `"encoding": "terrarium"`, `"tileSize": 512`, `"maxzoom": 12`) and a `hillshade` layer on it (see `liberty.json`). Keep `maxzoom` at 12: that is the highest zoom with worldwide land coverage, and MapLibre overzooms it. Open ocean has no tiles past about zoom 5; MapLibre reads those as 0 m. Avoid elevation sources with seafloor data, such as the AWS terrarium tiles: draped roads and water sink into the seabed, so bridges dip into a trench.
