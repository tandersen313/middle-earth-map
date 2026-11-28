// ---------------------------------------------------------------------------
// timeline.js – the time slider and Play button along the bottom.
//
// The slider runs through ALL the Ages, one after another. "Time" is the
// single increasing number described in dates.js. Under the slider, a strip
// shows where each Age begins and ends.
//
// Whenever time changes – by dragging, arrow keys or playing – the timeline
// calls onChange(time), and main.js passes it on to the markers, journeys
// and terrain.
//
// PLAYING: time moves forward on its own. Normally it moves fast (whole
// centuries per second), but inside a "slow span" – a period when a journey
// is underway – it slows right down to days per second, so you can watch
// the journey being drawn. Then it speeds up again.
//
// The HTML for the slider is in index.html (the #timeline box).
// ---------------------------------------------------------------------------

import { eraAt, formatTime, formatYear } from './dates.js';

const FAST_SPEED = 200; // years per second, when nothing is happening
const SLOW_SPEED = 20 / 365; // years per second during a journey (20 days/sec)

// ages: the eras from setEras() in dates.js (they know their place in time).
export function createTimeline({ ages, startAt, slowSpans = [], onChange }) {
  const slider = document.getElementById('timeline-slider');
  const yearLabel = document.getElementById('timeline-year');
  const eraLabel = document.getElementById('timeline-era');
  const playButton = document.getElementById('timeline-play');

  // The slider covers every Age. step "any" lets it hold fractions of a year.
  const first = ages[0], last = ages[ages.length - 1];
  slider.min = first.startTime;
  slider.max = last.endTime;
  slider.step = 'any';
  slider.value = startAt ?? first.startTime;

  document.getElementById('timeline-start').textContent = formatYear(first.startTime);
  document.getElementById('timeline-end').textContent = formatYear(last.endTime);
  // Clicking an Age in the strip under the slider jumps to the middle of it.
  drawAgeStrip(ages, (age) => jumpTo((age.startTime + age.endTime) / 2));

  // Is this time inside one of the slow spans (a journey underway)?
  const inSlowSpan = (time) => slowSpans.some((s) => time >= s.start && time <= s.end);

  // The exact current time. We keep it here rather than reading it back from
  // the slider, because the slider stores its value as text rounded to about
  // 15 digits – just enough to land a hair before a journey's start date and
  // get playback stuck there.
  let current = Number(slider.value);

  // Set the time, update the labels, and tell the rest of the app.
  function setTime(time) {
    time = Math.min(Number(slider.max), Math.max(Number(slider.min), time));
    current = time;
    slider.value = time;
    eraLabel.textContent = eraAt(time).name;
    // During a journey show the full date; otherwise just the year.
    yearLabel.textContent = inSlowSpan(time) ? formatTime(time) : formatYear(time);
    onChange(time);
  }
  const currentTime = () => current;

  // --- Dragging and keyboard -----------------------------------------------------
  // "input" fires continuously while dragging, so the map updates live.
  slider.addEventListener('input', () => {
    stop(); // grabbing the slider stops playback
    setTime(Number(slider.value)); // here the slider IS the source of the new time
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

    // At fast speed one frame can jump over 3 years – right past a 6-month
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
    if (next >= Number(slider.max)) stop(); // reached the end of the timeline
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

  // Jump straight to a time without playing (the "Go to" buttons and the Age
  // strip use this).
  function jumpTo(time) {
    stop();
    setTime(time);
  }

  return { playFrom, jumpTo, currentTime };
}

// The strip under the slider: one coloured block per Age, as wide as the Age
// is long. Ages too narrow for their name (the Fourth Age) show it only in a
// tooltip. Clicking a block calls onPick(age).
function drawAgeStrip(ages, onPick) {
  const strip = document.getElementById('timeline-ages');
  strip.replaceChildren();
  const total = ages[ages.length - 1].endTime - ages[0].startTime;
  for (const age of ages) {
    const block = document.createElement('div');
    block.className = 'timeline-age';
    const share = (age.endTime - age.startTime) / total;
    block.style.flexGrow = share;
    block.title = `${age.name} – click to jump there`;
    block.addEventListener('click', () => onPick(age));
    // Only write the name if there's room for it (about 6% of the strip).
    if (share > 0.06) block.textContent = age.name;
    strip.append(block);
  }
}

// True if something exists at the given time. startTime/endTime are numbers
// from parseDate() in dates.js:
//   startTime null = already there before the timeline begins
//   endTime null   = still there at the end of the timeline
// endTime is the START of the last year, so add 1 to include that whole year.
export function existsAt({ startTime, endTime }, time) {
  const started = startTime === null || startTime <= time;
  const notEnded = endTime === null || time < endTime + 1;
  return started && notEnded;
}
