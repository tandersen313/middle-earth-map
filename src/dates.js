// ---------------------------------------------------------------------------
// dates.js – converting between dates and "time" on the timeline.
//
// The timeline needs a single number it can slide along, so a date like
// "3018-09-23" is turned into a decimal year: 3018 + (how far through the
// year 23 September is). 1 January ≈ 3018.00, 1 July ≈ 3018.50, and so on.
//
// Appendix B gives Shire Reckoning dates but names them with our months, so
// we simply use our ordinary 365-day calendar. It's close enough to place
// events in the right order and roughly the right distance apart.
// ---------------------------------------------------------------------------

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Day of the year each month starts on (January = 0, February = 31, …).
const MONTH_STARTS = MONTH_LENGTHS.map((_, i) =>
  MONTH_LENGTHS.slice(0, i).reduce((sum, days) => sum + days, 0),
);

// "3018-09-23" -> 3018.726…
export function dateToTime(date) {
  const [year, month, day] = date.split('-').map(Number);
  return year + (MONTH_STARTS[month - 1] + day - 1) / 365;
}

// 3018.726… -> "23 September, TA 3018"
export function formatTime(time, abbreviation = 'TA') {
  const year = Math.floor(time);
  // The tiny 0.000001 stops rounding errors (e.g. 82.9999999 instead of 83)
  // from showing the day before.
  const dayOfYear = Math.min(364, Math.floor((time - year) * 365 + 0.000001));
  let month = 11;
  while (MONTH_STARTS[month] > dayOfYear) month--;
  const day = dayOfYear - MONTH_STARTS[month] + 1;
  return `${day} ${MONTH_NAMES[month]}, ${abbreviation} ${year}`;
}

// "3018-09-23" -> "23 September, TA 3018"
export function formatDate(date) {
  return formatTime(dateToTime(date));
}
