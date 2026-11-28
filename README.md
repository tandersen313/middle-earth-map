# Middle-earth 3D Map

A personal 3D map of Tolkien's world, built with Three.js and Vite.

> **Unofficial fan project.** This is a non-commercial hobby project made by a
> fan. It is not affiliated with, endorsed by, or connected to the Tolkien
> Estate, the Tolkien Trust, Middle-earth Enterprises, HarperCollins, or any
> film studio. *The Lord of the Rings*, *The Silmarillion*, and the names of
> people and places in them belong to their respective owners.
>
> All place descriptions and journey notes are original writing, and the
> terrain is hand-drawn. No text from Tolkien's books and none of his original
> map artwork is reproduced. Facts are checked against the sources named in
> each data entry.

See [ROADMAP.md](ROADMAP.md) for what's planned next.

## Running it

```bash
npm install          # first time only: downloads the libraries
npm run dev          # starts the local server; open the link it prints
```

Stop the server with `Ctrl+C`.

## Moving around the map

Before the Downfall of Númenor (SA 3319) the world is **flat**. From SA 3320
onward it's a **globe**: when the timeline passes that date the map bends into a
round world, and back again if you go earlier. See "The round world" below.

On the flat map:

| Do this | To |
|---|---|
| Drag | Move around the map |
| Shift+drag, or right-drag | Tilt and turn the view |
| Scroll / pinch | Zoom in or out, towards the mouse pointer |
| Arrow keys or W A S D | Move around the map |
| **Go to** buttons (top-left) | Fly to the whole world, Middle-earth, Beleriand, Númenor or Valinor. Beleriand, Númenor and Valinor also move the timeline to a time when they existed |
| Click an Age in the strip under the slider | Jump the timeline into that Age |

On the globe, **drag** or use the **arrow keys** to spin it, and **scroll** to zoom.
North stays at the top. The Go to buttons and clicking a place swing the globe
round to it.

Control settings are in `src/scene.js`. The Go to list is `VIEWS` at the top of
`src/main.js`.

## The round world

At the Downfall of Númenor the world was "made round" (*The Silmarillion*,
"Akallabêth"). `src/globe.js` wraps the flat map onto a ball: one mile across the
map equals one mile along the ball's surface, and the middle of Middle-earth
touches the top of the ball, so Middle-earth itself hardly changes shape.

- **Size and place:** Tolkien described Middle-earth as our own Earth long ago,
  with Hobbiton at about Oxford's latitude (*Letters*, nos. 165, 211, 294). So
  the ball is Earth-sized (radius 3,959 miles) with Middle-earth centred at about
  47°N.
- **What gets bent:** the land and sea (on the graphics card), and the pins,
  journey paths and travellers. An ocean sphere fills in the rest of the globe.
- **When:** `"roundWorld"` in `eras.json` (from SA 3320, the same moment the
  post-Downfall map appears).

## Height maps

The terrain comes from a greyscale image in `public/terrain/`:

- **Black = lowest, white = highest.** Anything darker than about 10% grey is sea.
- Keep a **61:25 shape** (e.g. 3050×1250). The image is stretched over the whole
  6100 × 2500 mile world (see Map coordinates), so any resolution works.

The maps are **generated** from feature lists in `scripts/`: land outlines,
mountain ranges, hills, rivers and lakes, all as rough positions in miles.

| Features file | Map it makes | Shown |
|---|---|---|
| `first-age-features.json` | `first-age-generated.png` | FA 1 – FA 590 (Beleriand, before it sank) |
| `third-age-features.json` | `third-age-generated.png` | From SA 3320 (after the Downfall of Númenor) |
| `second-age-features.json` | `second-age-generated.png` | SA 1 – SA 3319 |

The Second and First Age files **extend** the Third Age file and
`valinor-features.json` (Valinor, which existed until the Downfall of Númenor):
they start from those features and only add what's different. The Second Age
adds Númenor. The First Age adds Beleriand and uses
`"remove": { "lands": ["Middle-earth"] }` to swap in its own coastline, because
there was no Gulf of Lune yet and Beleriand was joined to Middle-earth along the
Blue Mountains. To reshape the land,
edit a features file and run:

```bash
npm run heightmap
```

### Colour map

The same command also writes a `…-generated-colours.png` for each map, a **colour map**
giving the ground colour of the land: ash for Mordor, dark green for Mirkwood,
gold for Lórien, and so on. The regions are in the `regions` list in the
features file. The 3D terrain uses the colour map fully on lowland, partly on
mountainsides, and not at all on snowy peaks or beaches. You can also paint
your own colour map in GIMP (same 61:25 shape) and name it in `eras.json` under
`"colours"`.

**To use a height map you draw yourself**, save it as `public/terrain/third-age.png`
and change the Third Age map's `"terrain"` in `public/data/eras.json` (the
`maps` list) to `"third-age.png"`. The generator only ever writes `third-age-generated.png`, so
it can't overwrite your drawing.

## Map coordinates

Places are positioned in **miles**: `x` = miles east, `y` = miles south.

The world map runs from **x −4100 to 2000** and **y −900 to 1600**
(`src/mapFrame.js`). `x = 0` is just west of Lindon, so Middle-earth is at
positive x. Beleriand, the Great Sea, Númenor and (furthest west) Valinor are at
negative x, and Angband, the Iron Mountains and the Helcaraxë are at negative y.

## Editing places (`public/data/places.json`)

Each place has:

| Field | Meaning |
|---|---|
| `id` | Short unique name, lowercase with dashes (used by journeys later) |
| `name` | Name shown on the map |
| `x`, `y` | Position in miles (see above) |
| `start`, `end` | Dates naming their Age, e.g. `"SA 1697"` or `"TA 2569"`; `null` = already there before the timeline / still there at the end |
| `description` | Short description in your own words |
| `source` | Where the facts can be checked (book + chapter, or wiki page) |

Save the file and the browser reloads. If you make a typo (e.g. a missing comma),
the page shows an error message telling you to check the file.

## Editing journeys (`public/data/journeys.json`)

Each journey has `id`, `character`, `title`, `colour` (e.g. `"#e8572a"`), `source`
and a list of `stops`. Each stop has:

| Field | Meaning |
|---|---|
| `placeId` **or** `name` + `x` + `y` | A place from places.json, or a one-off position in miles |
| `date` | The Age, then year-month-day, e.g. `"TA 3018-09-23"` |
| `note` | What happened there, in your own words |
| `source` | Optional; otherwise the journey's `source` is shown |
| `via` | Optional list of `[x, y]` points the route passes through on the way **to** this stop (a river, a pass) without being stops themselves |

Without `via`, the path goes in a straight line from stop to stop.

## Timeline and eras (`public/data/eras.json`)

The slider at the bottom runs through **all the Ages**, laid end to end: the
First Age (FA 1–590, the Years of the Sun), Second Age (SA 1–3441), Third Age
(TA 1–3021) and Fourth Age (up to FoA 120). The strip under the slider shows
where each Age begins and ends.

**Dates** everywhere name their Age: `"FA 456"`, `"SA 1697"`, `"TA 3018-09-23"`.
`src/dates.js` turns them into positions on the timeline.

Places show only between their `start` and `end`. Click the slider and use the
arrow keys to step one year at a time, or Shift+arrow to jump 100 years.

**Playing:** the ▶ on the timeline plays through the Ages at about 200 years a
second, slowing to 20 days a second whenever a journey is underway, so you can
watch the path draw itself behind the traveller. The ▶ next to a journey in
the Journeys key plays just that journey. Speeds are `FAST_SPEED` and
`SLOW_SPEED` at the top of `src/timeline.js`.

Between two stops a traveller moves at a steady pace, so for a long stay add a
second stop at the same place dated when they left (as with Rivendell and
Lórien in Frodo's journey).

`eras.json` lists each Age, in order, with its `startYear` and `endYear`, and a
**`maps`** list saying which map to show **from** which date: no map yet from
the First Age map with Beleriand from FA 1, the Second Age map with Númenor from
SA 1, and the Third Age map from SA 3320, after the Downfall. When the slider crosses one of those dates the map
is swapped in, and the pins and paths are re-seated on the new land. A map with
`"terrain": null` hasn't been made yet: the Third Age land is shown instead, with
a notice saying so. `START_DATE` at the top of `src/main.js` sets where the
slider starts.

`eras.json` also has a `layers` list for lands that aren't Ages but only exist
for part of the timeline. Valinor is there: it's drawn into the First and Second
Age maps and is gone from SA 3320, after the Downfall of Númenor.

## Project layout

| Path | What it does |
|---|---|
| `index.html` | The web page |
| `src/main.js` | Starting point: wires everything together |
| `src/scene.js` | Camera, lights, mouse controls, render loop |
| `src/terrain.js` | Turns the height map into 3D land and sea |
| `src/markers.js` | Place pins and labels |
| `src/journeys.js` | Journey paths, stop balls, the Journeys key |
| `src/clicks.js` | Works out what 3D object you clicked |
| `src/infoPanel.js` | The info panel on the right |
| `src/timeline.js` | The time slider and Play button; decides what exists when |
| `src/globe.js` | Bends the flat world into a globe after the Downfall of Númenor |
| `src/mapFrame.js` | The size and edges of the world map, shared by the app and the generator |
| `src/dates.js` | Converts dates like `TA 3018-09-23` to timeline positions and back |
| `public/terrain/` | Height map images |
| `public/data/` | JSON data files (places, journeys, eras) |
| `scripts/` | Height map generator and its feature list |
