// Shared by the Weekly Plan page (server) and its controls (client).
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "Thu 10 Dec". */
export const fmtDay = (d: string) => dayName.format(new Date(`${d}T00:00:00.000Z`));
