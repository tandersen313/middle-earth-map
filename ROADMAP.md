# Roadmap

What's planned next for the Middle-earth 3D Map. Lore notes below are starting
points to check against the sources while building each item, not settled facts.

## Done

- **Beta (milestone 1):** 3D terrain from a height map, 10 clickable Third Age
  places, Frodo's journey with dated stops, Third Age timeline slider.
- Generated Third Age terrain from feature positions (coastline, mountains,
  the Anduin), with region colours (Mordor, Mirkwood, Rohan, Lórien, …).
- Journey animation: paths draw themselves as the timeline plays.
- More rivers (Brandywine, Bruinen, Hoarwell/Greyflood, Isen) and route
  waypoints (`via`) for journeys.
- **Multi-Age groundwork:** dates name their Age (`FA`, `SA`, `TA`, `FoA`), one
  timeline slider runs through all the Ages, and each Age's terrain is swapped
  in when the slider crosses into it.
- **Second Age map:** the world widened westward into one big map (x −2400 to
  2000 miles), with Númenor in the Great Sea from SA 1 until its Downfall in
  SA 3319, plus Second Age places (Grey Havens, Ost-in-Edhil, Armenelos,
  Rómenna, Andúnië, the Meneltarma).
- **First Age map:** Beleriand joined to Middle-earth along the unbroken Blue
  Mountains, with the Iron Mountains and Thangorodrim, Hithlum, Dorthonion,
  Doriath, the Sirion and Gelion river systems, the Falas, Balar and the
  Helcaraxë; the world frame grew north (to y −900) and Númenor moved west
  beyond Beleriand's old coast. First Age places: Angband, Menegroth,
  Nargothrond, Gondolin, Brithombar, Eglarest, Himring.
- **Easier navigation:** drag to move, zoom to cursor, arrow keys, "Go to"
  buttons and a clickable Age strip.
- **Valinor:** Aman in the far west (the Pelóri, Taniquetil, the Calacirya and
  Túna, the Bay of Eldamar and Tol Eressëa, the plain of Valinor, Araman and
  Avathar), joined to Beleriand by the Helcaraxë, shown until the Downfall of
  Númenor (SA 3319). Places: Taniquetil, Tirion, Alqualondë, Valmar, Avallónë.
- **The round world:** from the Downfall of Númenor the flat map bends into an
  Earth-sized globe (with Middle-earth at about 47°N), with an ocean sphere,
  dark space around it, north-up globe controls, and pins and journeys on the
  curved surface. Dragging the timeline back before SA 3320 flattens it again.

## Next

### 1. The First and Second Ages

Expand the map beyond the Third Age, including the events of *The Silmarillion*,
with a terrain for each age.

- **First Age:** Beleriand before it sank, west of the Blue Mountains (Ered
  Luin). It was drowned in the War of Wrath at the end of the First Age.
  *(The Silmarillion, 'Of Beleriand and its Realms' and 'Of the Voyage of
  Eärendil and the War of Wrath')*
- **Second Age:** Beleriand gone except for Lindon, and the island of Númenor
  raised in the sea between Middle-earth and Valinor. *(The Silmarillion,
  'Akallabêth'; LotR Appendix B, The Second Age; Unfinished Tales, 'A
  Description of the Island of Númenor')*
- Each age gets its own features file, height map and colour map, listed in
  `eras.json`.
- Places and journeys get era-aware dates (e.g. `FA 456`, `SA 3319`).

### 2. One timeline across all the ages

One map, where the timeline slider runs continuously from the First Age to the
Fourth, swapping terrain at the big changes.

- At the **Downfall of Númenor (SA 3319)**, the flat world bends into a round
  globe, like Google Earth, and **Valinor is removed** from the map.
  *(The Silmarillion, 'Akallabêth'; LotR Appendix B, SA 3319)*
- An animated transition from the flat map to the globe when the slider passes
  that year.
- Likely needs a way to map our flat 2000 × 1600 mile coordinates onto a
  sphere, so places and journeys still line up after the change.

### 3. Valinor

Add Valinor (Aman) as its own land in the far west, across the sea.

- Shown in the First and Second Ages, removed at the Downfall of Númenor.
- Features to place: the Pelóri mountains, Taniquetil, the Calacirya, Tirion,
  Alqualondë, Valmar. *(The Silmarillion, 'Of Valinor and the Two Trees', 'Of
  Eldamar and the Princes of the Eldalië')*
- Needs a wider map frame (or a separate western panel) to fit Belegaer, the
  Great Sea, between Middle-earth and Aman.

### 4. More character journeys

Starting with:

- **Galadriel**, across the ages: leaving Valinor with the Noldor, crossing the
  Helcaraxë, Doriath, Eregion and Lórien, sailing West at the end of the Third
  Age. *(The Silmarillion; Unfinished Tales, 'The History of Galadriel and
  Celeborn'; LotR Appendix B, TA 3021)*
- **Fingolfin**: leading his host across the Helcaraxë (the Grinding Ice) to
  Middle-earth, and his last ride to Angband. *(The Silmarillion, 'Of the Flight
  of the Noldor', 'Of the Return of the Noldor', 'Of the Ruin of Beleriand')*

Journeys that cross ages will need the era-aware dates from item 1.

### 5. Accuracy

Keep everything as accurate to the lore as possible, with a source note for each
fact.

- Every place, stop, terrain feature, region and era entry keeps a `source`
  field (book and chapter, or wiki page).
- Where sources disagree or Tolkien changed his mind (common for Galadriel and
  for First Age dates), pick one version and say which in the source note.
- Descriptions stay in original wording. No text from the books, and none of
  Tolkien's map artwork.

### 6. Street view for prominent landmarks

Zoom right down into a close-up, ground-level "street view" of prominent
landmarks, such as Minas Tirith, Edoras, Rivendell, the Hornburg, Barad-dûr and
Armenelos.

- A smooth zoom from the map down to eye level when a landmark is chosen.
- A simple 3D model or scene for each landmark, built from its descriptions in
  the books (e.g. Minas Tirith's seven walled tiers and the white tower;
  Meduseld's golden roof on its green hill). Original models, not copies of
  film designs or artwork.
- Walk or look around at ground level, then return to the map view.
- Each landmark scene keeps source notes for the details it shows.

## Later

- Package the app in a container and run it on the Kubernetes home lab as a
  portfolio piece.
