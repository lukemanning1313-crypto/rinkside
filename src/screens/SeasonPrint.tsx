import { addDays } from '../model/dates.ts';
import { iceTimes } from '../model/ics.ts';
import { seasonMondays, weekFor } from '../model/season.ts';
import { ageName } from '../model/region.ts';
import { useStore, teamOn } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { catInfo, fmtDate, fmtTime } from '../components/ui.tsx';

// The season on one page, for assistants, parents and the wall of the dressing room.
export function SeasonPrint({ id }: { id: string }) {
  const { data, ready } = useStore();
  const season = data.seasons.find((s) => s.id === id);
  if (!ready) return null;
  if (!season) return <div className="page"><p>Season not found.</p></div>;
  const ice = iceTimes(season, data.season, data.plans);
  const weeks = seasonMondays(season).map((w) => ({ w, week: weekFor(data.season, w, season.id), days: ice.filter((x) => x.date >= w && x.date <= addDays(w, 6)) })).filter((x) => x.days.length || x.week?.focus);
  return (
    <div className="print-page">
      <div className="print-actions no-print">
        <button className="btn btn-ghost" onClick={() => go('season')}><Icon name="left" />Back</button>
        <button className="btn btn-primary" onClick={() => window.print()}><Icon name="print" />Print or save as PDF</button>
      </div>
      <header className="print-head">
        <p className="eyebrow">{[teamOn(data.settings), ageName(season.age)].filter(Boolean).join(' · ')}</p>
        <h1>Season plan {season.name}</h1>
        <p>{ice.length} practices, {fmtDate(season.start)} to {fmtDate(season.end)}</p>
      </header>
      <table className={'season-table' + (weeks.length > 21 ? ' tight' : '')}>
        <thead><tr><th>Week of</th><th>Theme</th><th>On the ice</th></tr></thead>
        <tbody>
          {weeks.map(({ w, week, days }) => (
            <tr key={w}>
              <td>{fmtDate(w).replace(/^\w+,?\s/, '')}</td>
              <td><i style={{ background: week?.skills[0] ? catInfo(week.skills[0]).color : '#b8c0cd' }} /><b>{week?.focus || 'Open'}</b>{week?.note && <span>{week.note}</span>}</td>
              <td>{season.games?.filter((g) => g.date >= w && g.date <= addDays(w, 6)).length || days.length ? [...days.map((x) => ({ at: x.date, el: <span key={x.date + x.start}>{fmtDate(x.date)}, {fmtTime(x.start)}</span> })), ...(season.games ?? []).filter((g) => g.date >= w && g.date <= addDays(w, 6)).map((g) => ({ at: g.date + 'z', el: <span key={'g' + g.date}><b>{fmtDate(g.date)}, game</b>{g.vs ? `: ${g.vs}` : ''}</span> }))].sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.el) : <span className="muted">No practice</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
