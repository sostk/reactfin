// How Jellyfin writes an item's names, times and info line (itemHelper.js, datetime.js, mediainfo.js)
export const pad = n => String(n).padStart(2, '0');

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
export function duration(ticks) {
  const min = Math.max(1, Math.round(ticks / 600000000));
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
}
export function timeOfDay(date) {
  const h = date.getHours();
  return `${h % 12 || 12}:${pad(date.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}
export const endsAt = seconds => `Ends at ${timeOfDay(new Date(Date.now() + seconds * 1000))}`;

export function episodeNumber(it) {
  if (it.IndexNumber == null) return '';
  const end = it.IndexNumberEnd ? `-${it.IndexNumberEnd}` : '';
  return it.ParentIndexNumber != null ? `S${it.ParentIndexNumber}:E${it.IndexNumber}${end}` : `E${it.IndexNumber}${end}`;
}
// "S1:E2 - Name" for an episode, else its name
export function displayName(it, parentInfo = true) {
  if (it.Type !== 'Episode' || it.IndexNumber == null) return it.Name ?? '';
  if (it.ParentIndexNumber === 0) return `Special - ${it.Name}`;
  return parentInfo ? `${episodeNumber(it)} - ${it.Name}` : `${it.IndexNumber}. ${it.Name}`;
}
export function years(it) {
  if (!it.ProductionYear) return '';
  if (it.Type !== 'Series') return String(it.ProductionYear);
  if (it.Status === 'Continuing') return `${it.ProductionYear} - Present`;
  const end = it.EndDate ? new Date(it.EndDate).getFullYear() : null;
  return end && end !== it.ProductionYear ? `${it.ProductionYear} - ${end}` : String(it.ProductionYear);
}
export function airDate(it) {
  if (!it.PremiereDate) return '';
  const [y, m, d] = it.PremiereDate.slice(0, 10).split('-');
  return `${+m}/${+d}/${y}`;
}
// a card's two lines
export function cardLines(it) {
  if (it.Type === 'Episode') return [it.SeriesName ?? it.Name, displayName(it)];
  if (it.Type === 'Season') return [it.SeriesName ?? it.Name, it.SeriesName ? it.Name : ''];
  if (['Movie', 'Series', 'Video', 'MusicVideo'].includes(it.Type)) return [it.Name, years(it)];
  return [it.Name, ''];
}
export const languageName = s => s.DisplayTitle || s.Title || s.Language || s.Codec || 'Unknown';
