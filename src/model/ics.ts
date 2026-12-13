import type { Plan, Season, SeasonWeek } from './types.ts';
import { plansIn, slotsBetween, weekFor } from './season.ts';
import { addDays } from './dates.ts';

/** Every ice time in a season: what's been built, plus the slots that aren't built yet. */
export function iceTimes(s: Season, weeks: SeasonWeek[], plans: Plan[]): { date: string; start: string; minutes: number; focus: string }[] {
  const mine = plansIn(s, plans).filter((p) => /^\d{4}-\d\d-\d\d$/.test(p.date) && /^\d\d?:\d\d$/.test(p.start));
  const built = mine.filter((p) => !p.cancelled).map((p) => ({ date: p.date, start: p.start, minutes: p.items.reduce((a, i) => a + i.minutes, 0) || 60, focus: p.focus || weekFor(weeks, p.date, s.id)?.focus || '' }));
  const off = new Set(mine.map((p) => p.date));
  const open = slotsBetween(s, s.start, s.end).filter((x) => !off.has(x.date) && !s.skip.includes(x.date)).map((x) => ({ date: x.date, start: x.slot.start, minutes: x.slot.minutes, focus: weekFor(weeks, x.date, s.id)?.focus ?? '' }));
  return [...built, ...open].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');

/** A calendar file any phone can open. Times have no zone on purpose: 5:30 at the rink is 5:30. */
export function seasonIcs(s: Season, weeks: SeasonWeek[], plans: Plan[], team: string, stamp = new Date()): string {
  const at = (date: string, hhmm: string, plus = 0) => {
    const [h, m] = hhmm.split(':').map(Number);
    const t = h * 60 + m + plus;
    const day = addDays(date, Math.floor(t / 1440));
    const left = t % 1440;
    return `${day.replace(/-/g, '')}T${String(Math.floor(left / 60)).padStart(2, '0')}${String(left % 60).padStart(2, '0')}00`;
  };
  const now = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rinkside//Season//EN', 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${esc(`${team} ${s.name}`.trim())}`,
    ...iceTimes(s, weeks, plans).flatMap((p) => [
      'BEGIN:VEVENT',
      `UID:${s.id}-${p.date}-${p.start.replace(':', '')}@rinkside`,
      `DTSTAMP:${now}`,
      `DTSTART:${at(p.date, p.start)}`,
      `DTEND:${at(p.date, p.start, p.minutes)}`,
      `SUMMARY:${esc(`${team || 'Hockey'} practice`)}`,
      ...(p.focus ? [`DESCRIPTION:${esc(p.focus)}`] : []),
      'END:VEVENT',
    ]),
    // games have a day but no time here, so they go in as all-day
    ...(s.games ?? []).flatMap((g) => [
      'BEGIN:VEVENT',
      `UID:${s.id}-${g.date}-game@rinkside`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${g.date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(g.date, 1).replace(/-/g, '')}`,
      `SUMMARY:${esc(`${team || 'Hockey'} game${g.vs ? ` (${g.vs})` : ''}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]),
    'END:VCALENDAR', '',
  ].join('\r\n');
}
