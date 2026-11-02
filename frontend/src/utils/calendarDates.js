// Date-only calendar values must never round-trip through UTC serialization.
export function localISO(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function addCalendarDays(date, count) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + count);
  return localISO(value);
}
export function calendarMonday(date = localISO()) {
  const value = new Date(`${date}T12:00:00`);
  return addCalendarDays(date, -((value.getDay() + 6) % 7));
}
