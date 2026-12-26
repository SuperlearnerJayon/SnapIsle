// Validate the calendar date in the supplied offset, including local noon today.
// Keep the offset until validation; HTTP normalizes to UTC only afterwards.
export const earliestEncounterDay = '1900-01-01';
export function validEncounterDate(value: string, now = Date.now()) {
  const zone = value.match(/(Z|([+-])(\d{2}):(\d{2}))$/);
  if (!zone || !Number.isFinite(Date.parse(value))) return false;
  const hours = Number(zone[3] ?? 0), minutes = Number(zone[4] ?? 0);
  if (hours > 14 || minutes > 59 || (hours === 14 && minutes > 0)) return false;
  const offset = (zone[2] === '-' ? -1 : 1) * (hours * 60 + minutes);
  const today = new Date(now + offset * 60_000).toISOString().slice(0, 10);
  const day = value.slice(0, 10);
  return day >= earliestEncounterDay && day <= today;
}

export function encounterDateAtNoon(day: string) {
  const local = new Date(day + 'T12:00:00');
  const offset = -local.getTimezoneOffset();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day}T12:00:00${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}
