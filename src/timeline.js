// ---------------------------------------------------------------------------
// timeline.js – the year slider along the bottom of the screen.
//
// It covers one era (for now the Third Age, TA 1 to TA 3021). Whenever you
// move it, it calls onChange(year), and main.js passes that year on to
// the markers and journeys so they can show or hide themselves.
//
// The HTML for the slider is in index.html (the #timeline box).
// ---------------------------------------------------------------------------

export function createTimeline({ era, startAt, onChange }) {
  const slider = document.getElementById('timeline-slider');
  const yearLabel = document.getElementById('timeline-year');

  // Set the slider's range from eras.json.
  slider.min = era.startYear;
  slider.max = era.endYear;
  slider.step = 1;
  slider.value = startAt ?? era.endYear;

  document.getElementById('timeline-era').textContent = era.name;
  document.getElementById('timeline-start').textContent = `${era.abbreviation} ${era.startYear}`;
  document.getElementById('timeline-end').textContent = `${era.abbreviation} ${era.endYear}`;

  function update() {
    const year = Number(slider.value);
    yearLabel.textContent = `${era.abbreviation} ${year}`;
    onChange(year);
  }

  // "input" fires continuously while dragging, so the map updates live.
  slider.addEventListener('input', update);

  // Left/right arrow keys already move the slider one year once it's been
  // clicked. Shift+arrow jumps 100 years, for quicker browsing.
  slider.addEventListener('keydown', (event) => {
    if (!event.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const jump = event.key === 'ArrowRight' ? 100 : -100;
    slider.value = Number(slider.value) + jump; // the browser keeps it within min/max
    update();
  });

  update(); // apply the starting year straight away
}

// True if something with startYear/endYear exists in the given year.
// null startYear = was already there before the era began.
// null endYear   = still there when the era ends.
export function existsInYear({ startYear, endYear }, year) {
  const started = startYear === null || startYear <= year;
  const notEnded = endYear === null || year <= endYear;
  return started && notEnded;
}
