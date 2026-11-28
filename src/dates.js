// ---------------------------------------------------------------------------
// dates.js – converting dates in any Age into "time" on the timeline.
//
// Dates in the data files always say which Age they're in:
//   "FA 456"           a year in the First Age
//   "SA 3319"          a year in the Second Age
//   "TA 3018-09-23"    a day in the Third Age (year-month-day)
//
// The timeline needs ONE number that keeps increasing through all the Ages,
// so each Age is laid end to end (in the order listed in eras.json):
//
//   First Age   FA 1 … FA 590    -> time 1 … 591
//   Second Age  SA 1 … SA 3441   -> time 591 … 4032
//   Third Age   TA 1 … TA 3021   -> time 4032 … 7053
//   Fourth Age  FoA 1 …          -> time 7053 …
//
// i.e. time = (total length of all earlier Ages) + year. Fractions of a year
// are the day: 1 July ≈ halfway through the year.
//
// Appendix B gives Shire Reckoning dates but names them with our months, so
// we simply use our ordinary 365-day calendar. It's close enough to place
// events in the right order and roughly the right distance apart.
//
// setEras() must be called once (main.js does it) before anything else here.
// ---------------------------------------------------------------------------

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Day of the year each month starts on (January = 0, February = 31, …).
const MONTH_STARTS = MONTH_LENGTHS.map((_, i) =>
  MONTH_LENGTHS.slice(0, i).reduce((sum, days) => sum + days, 0),
);

let ages = []; // the eras, each with .offset, .startTime and .endTime added

// Work out where each Age sits on the timeline. An Age with no fixed end
// (the Fourth Age) uses its `timelineEndYear` instead – how far the slider
// should go.
export function setEras(eras) {
  let offset = 0;
  ages = eras.map((era) => {
    const length = era.endYear ?? era.timelineEndYear;
    const age = { ...era, offset, startTime: offset + 1, endTime: offset + length + 1 };
    offset += length;
    return age;
  });
  return ages;
}

// The Age that a time falls in (the last Age if it's past the end).
export function eraAt(time) {
  return ages.find((a) => time < a.endTime) ?? ages[ages.length - 1];
}

// "TA 3018-09-23" -> 7049.726…   "SA 1697" -> 2287
// null stays null (meaning "no date": before the timeline / never ends).
export function parseDate(text) {
  if (text === null || text === undefined) return null;
  const match = /^([A-Za-z]+) (\d+)(?:-(\d+)-(\d+))?$/.exec(text.trim());
  const age = match && ages.find((a) => a.abbreviation === match[1]);
  if (!age) {
    const known = ages.map((a) => a.abbreviation).join(', ');
    throw new Error(
      `Can't read the date "${text}". Dates look like "TA 3018" or "TA 3018-09-23", ` +
        `starting with one of: ${known}.`,
    );
  }
  const year = Number(match[2]);
  const month = match[3] ? Number(match[3]) : 1;
  const day = match[4] ? Number(match[4]) : 1;
  return age.offset + year + (MONTH_STARTS[month - 1] + day - 1) / 365;
}

// 7049.726… -> { age, year: 3018, month: 8 (0 = January), day: 23 }
function splitTime(time) {
  const age = eraAt(time);
  const yearsIn = time - age.offset;
  const year = Math.floor(yearsIn);
  // The tiny 0.000001 stops rounding errors (e.g. 82.9999999 instead of 83)
  // from showing the day before.
  const dayOfYear = Math.min(364, Math.floor((yearsIn - year) * 365 + 0.000001));
  let month = 11;
  while (MONTH_STARTS[month] > dayOfYear) month--;
  return { age, year, month, day: dayOfYear - MONTH_STARTS[month] + 1 };
}

// 7049.726… -> "TA 3018"
export function formatYear(time) {
  const { age, year } = splitTime(time);
  // Don't show the year after an Age's last year (the very end of the slider).
  const lastYear = age.endYear ?? age.timelineEndYear;
  return `${age.abbreviation} ${Math.max(1, Math.min(year, lastYear))}`;
}

// 7049.726… -> "23 September, TA 3018"
export function formatTime(time) {
  const { age, year, month, day } = splitTime(time);
  return `${day} ${MONTH_NAMES[month]}, ${age.abbreviation} ${year}`;
}

// "TA 3018-09-23" -> "23 September, TA 3018";  "SA 1697" -> "SA 1697"
export function formatDate(text) {
  const time = parseDate(text);
  return /-/.test(text) ? formatTime(time) : formatYear(time);
}
