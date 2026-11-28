export function age(value, now = Date.now()) {
  const time = Date.parse(value); if (!Number.isFinite(time)) return '';
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
export function when(value, now = Date.now()) {
  const date = new Date(value); if (!Number.isFinite(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const today = new Date(now);
  return date.toDateString() === today.toDateString() ? time : `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${time}`;
}
export const priorityTone = priority => priority == null ? 'muted' : ['ansi1','ansi5','ansi3','ansi4','muted'][Number(priority)] || 'muted';
export function dateBadge(deadline, scheduled, now = Date.now()) {
  const day = value => { if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return Date.parse(value + 'T00:00:00Z'); const d = new Date(value); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  if (deadline && Number.isFinite(day(deadline))) {
    const days = Math.round((day(deadline) - day(now)) / 86400000);
    if (days < 0) return {kind: "overdue", days: -days};
    if (days === 0) return {kind: "today"};
    return {kind: "due", date: String(deadline).slice(0,10)};
  }
  return scheduled ? {kind: "scheduled", date: String(scheduled).slice(0,10)} : null;
}
