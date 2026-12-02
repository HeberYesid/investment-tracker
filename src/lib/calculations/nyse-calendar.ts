const utcDayMs = 86_400_000;
const weekday = (ms: number) => new Date(ms).getUTCDay();

function observedHoliday(year: number, month: number, day: number, observeSaturday = true) {
  const date = Date.UTC(year, month, day);
  return date + (weekday(date) === 0 ? utcDayMs : weekday(date) === 6 && observeSaturday ? -utcDayMs : 0);
}

function nthWeekday(year: number, month: number, day: number, n: number) {
  const first = Date.UTC(year, month, 1);
  return first + ((day - weekday(first) + 7) % 7 + (n - 1) * 7) * utcDayMs;
}

function goodFriday(year: number) {
  // Computus gregoriano: fecha de Pascua menos dos días.
  const cycle = year % 19;
  const century = Math.floor(year / 100);
  const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * cycle + century - Math.floor(century / 4) - correction + 15) % 30;
  const withinCentury = year % 100;
  const offset = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4) - epact - withinCentury % 4) % 7;
  const adjustment = Math.floor((cycle + 11 * epact + 22 * offset) / 451);
  const easter = epact + offset - 7 * adjustment + 114;
  return Date.UTC(year, Math.floor(easter / 31) - 1, easter % 31 - 1);
}

export function isScheduledNyseClosure(day: number) {
  const dayOfWeek = weekday(day);
  if (dayOfWeek === 0 || dayOfWeek === 6) return true;
  const year = new Date(day).getUTCFullYear();
  const mayEnd = Date.UTC(year, 5, 0);
  const memorialDay = mayEnd - (weekday(mayEnd) + 6) % 7 * utcDayMs;
  // Festivos regulares publicados en nyse.com/markets/hours-calendars.
  return day === observedHoliday(year, 0, 1, false)
    || day === nthWeekday(year, 0, 1, 3)
    || day === nthWeekday(year, 1, 1, 3)
    || day === goodFriday(year)
    || day === memorialDay
    || (year >= 2022 && day === observedHoliday(year, 5, 19))
    || day === observedHoliday(year, 6, 4)
    || day === nthWeekday(year, 8, 1, 1)
    || day === nthWeekday(year, 10, 4, 4)
    || day === observedHoliday(year, 11, 25);
}
