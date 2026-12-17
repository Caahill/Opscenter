/** "3h 30m", "8h", "45m": time on the Daily Log and Team MIS. */
export const hrs = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
};
