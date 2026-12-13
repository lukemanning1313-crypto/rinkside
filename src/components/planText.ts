import type { Drill, Plan } from '../model/types.ts';
import { planGear } from '../model/gear.ts';
import { bothEndsNote, goalieNote } from '../model/fit.ts';
import { drillIn, drillIds, fmtMin, perStation, spots } from '../model/stations.ts';
import { addMinutes, fmtDate, fmtTime, groupLabel } from './ui.tsx';

const addMinutes24 = (hhmm: string, m: number) => { const [h, x] = hhmm.split(':').map(Number); const t = h * 60 + x + m; return `${Math.floor(t / 60) % 24}:${String(t % 60).padStart(2, '0')}`; };

/** The practice as a plain message for a group chat or an email: times, drills and one cue each. */
export function planText(plan: Plan, byId: (id: string) => Drill | undefined, team: string): string {
  const total = plan.items.reduce((a, i) => a + i.minutes, 0);
  const out = [plan.name, `${fmtDate(plan.date)}, ${fmtTime(plan.start)} to ${fmtTime(addMinutes24(plan.start, total))}`, [team, groupLabel(plan.players, plan.goalies)].filter(Boolean).join(' · '), ''];
  let clock = 0;
  for (const it of plan.items) {
    const at = addMinutes(plan.start, clock);
    clock += it.minutes;
    const ids = drillIds(it);
    if (it.rotate) {
      const where = spots(ids.length, plan.ice, plan.goalies ?? 1);
      out.push(`${at}  ${ids.length} stations, ${fmtMin(perStation(it))} each`);
      ids.forEach((x, k) => out.push(`  ${where[k].where}: ${byId(x)?.name ?? 'Drill'}${it.leads?.[k]?.trim() ? ` (${it.leads[k].trim()})` : ''}`));
    } else {
      const d = drillIn(plan, it, 0, byId);
      out.push(`${at}  ${ids.map((x) => byId(x)?.name ?? 'Drill').join(' + ')} (${it.minutes} min)`);
      const ends = d && bothEndsNote(d, plan.players, plan.ice, plan.goalies);
      const net = d && goalieNote(d, plan.goalies, ends ? 2 : 1);
      if (ends) out.push(`  ${ends}`);
      if (net) out.push(`  ${net}`);
      if (d?.coachingPoints[0]) out.push(`  ${d.coachingPoints[0]}`);
    }
    if (it.notes?.trim()) out.push(`  ${it.notes.trim()}`);
  }
  const gear = planGear(plan, byId);
  if (gear.length) out.push('', `Bring: ${gear.join(', ')}`);
  if (plan.notes?.trim()) out.push('', plan.notes.trim());
  return out.join('\n');
}
