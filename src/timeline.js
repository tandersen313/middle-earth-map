// ---------------------------------------------------------------------------
// timeline.js – the time slider and Play button along the bottom.
//
// "Time" is a decimal year (see dates.js): 3018.73 is late September 3018.
// Whenever time changes – by dragging, arrow keys or playing – the timeline
// calls onChange(time), and main.js passes it on to the markers and journeys.
//
// PLAYING: time moves forward on its own. Normally it moves fast (whole
// centuries per second), but inside a "slow span" – a period when a journey
// is underway – it slows right down to days per second, so you can watch
// the journey being drawn. Then it speeds up again.
//
// The HTML for the slider is in index.html (the #timeline box).
// ---------------------------------------------------------------------------

import { formatTime } from './dates.js';

const FAST_SPEED = 150; // years per second, when nothing is happening
const SLOW_SPEED = 20 / 365; // years per second during a journey (20 days/sec)

export function createTimeline({ era, startAt, slowSpans = [], onChange }) {
  const slider = document.getElementById('timeline-slider');
  const yearLabel = document.getElementById('timeline-year');
  const playButton = document.getElementById('timeline-play');

  // Slider range from eras.json. step "any" lets it hold fractions of a year.
  // (+1 on the end so the slider can reach the very end of the last year.)
  slider.min = era.startYear;
  slider.max = era.endYear + 1;
  slider.step = 'any';
  slider.value = startAt ?? era.endYear;

  document.getElementById('timeline-era').textContent = era.name;
  document.getElementById('timeline-start').textContent = `${era.abbreviation} ${era.startYear}`;
  document.getElementById('timeline-end').textContent = `${era.abbreviation} ${era.endYear}`;

  // Is this time inside one of the slow spans (a journey underway)?
  const inSlowSpan = (time) => slowSpans.some((s) => time >= s.start && time <= s.end);

  // Set the time, update the label, and tell the rest of the app.
  function setTime(time) {
    time = Math.min(Number(slider.max), Math.max(Number(slider.min), time));
    slider.value = time;
    // During a journey show the full date; otherwise just the year.
    // (The slider runs to the very end of the last year, which as a number is
    // the start of the next one – so don't let the label show that year.)
    yearLabel.textContent = inSlowSpan(time)
      ? formatTime(time, era.abbreviation)
      : `${era.abbreviation} ${Math.min(Math.floor(time), era.endYear)}`;
    onChange(time);
  }
  const currentTime = () => Number(slider.value);

  // --- Dragging and keyboard -----------------------------------------------------
  // "input" fires continuously while dragging, so the map updates live.
  slider.addEventListener('input', () => {
    stop(); // grabbing the slider stops playback
    setTime(currentTime());
  });

  // Once the slider has been clicked: arrow keys step 1 year, Shift+arrow 100.
  slider.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    stop();
    const jump = (event.shiftKey ? 100 : 1) * (event.key === 'ArrowRight' ? 1 : -1);
    setTime(currentTime() + jump);
  });

  // --- Playing ---------------------------------------------------------------------
  let playing = false;
  let lastFrame = 0;
  let stopAt = Infinity; // playing pauses itself when it reaches this time

  function play() {
    // Pressing Play at the very end starts again from the beginning.
    if (currentTime() >= Number(slider.max)) setTime(Number(slider.min));
    playing = true;
    playButton.textContent = '⏸';
    playButton.title = 'Pause';
    lastFrame = performance.now();
    requestAnimationFrame(tick);
  }

  function stop() {
    playing = false;
    stopAt = Infinity;
    playButton.textContent = '▶';
    playButton.title = 'Play';
  }

  // Runs about 60 times a second while playing.
  function tick(now) {
    if (!playing) return;
    const seconds = Math.min(0.1, (now - lastFrame) / 1000); // time since last frame
    lastFrame = now;

    const time = currentTime();
    let next = time + (inSlowSpan(time) ? SLOW_SPEED : FAST_SPEED) * seconds;

    // At fast speed one frame can jump over 2 years – right past a 6-month
    // journey. So if this step would cross the start of a slow span, stop
    // exactly at its start; the next frames then run at slow speed.
    for (const span of slowSpans) {
      if (time < span.start && next > span.start) next = span.start;
    }

    if (next >= stopAt) {
      setTime(stopAt); // reached the requested stopping point
      stop();
      return;
    }
    setTime(next);
    if (next >= Number(slider.max)) stop(); // reached the end of the era
    else requestAnimationFrame(tick);
  }

  playButton.addEventListener('click', () => (playing ? stop() : play()));

  setTime(currentTime()); // apply the starting time straight away

  // Other parts of the app can jump to a time and play from there, optionally
  // pausing at `until` (the ▶ buttons in the Journeys key use this).
  function playFrom(time, until = Infinity) {
    stop();
    setTime(time);
    play();
    stopAt = until;
  }

  return { playFrom };
}

// True if something with startYear/endYear exists at the given time.
// null startYear = was already there before the era began.
// null endYear   = still there when the era ends.
// Works with decimal years too: endYear 1409 means "until the end of 1409".
export function existsInYear({ startYear, endYear }, time) {
  const started = startYear === null || startYear <= time;
  const notEnded = endYear === null || time < endYear + 1;
  return started && notEnded;
}
