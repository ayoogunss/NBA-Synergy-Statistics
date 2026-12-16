import { useSearchParams } from 'react-router-dom';
import { chartLimits, leagueLimits, metricLabels, minuteOptions, networkLimits } from '../lineupFilters';
import type { LineupFilters } from '../api/client';

type Props = { section: 'Network' | 'Rankings' | 'Leaderboard'; filters: LineupFilters };

export function LineupControls({ section, filters }: Props) {
  const [params, setParams] = useSearchParams();
  const network = section === 'Network';
  const minutesKey = network ? 'networkMinutes' : 'minutes';
  const limitKey = network ? 'networkLimit' : 'limit';
  const keys = network ? [minutesKey, limitKey] : [minutesKey, limitKey, 'metric', 'order'];

  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === 'metric') next.delete('order');
    setParams(next, { preventScrollReset: true });
  }

  function reset() {
    const next = new URLSearchParams(params);
    keys.forEach(key => next.delete(key));
    setParams(next, { preventScrollReset: true });
  }

  const selectClass = 'mt-1.5 block w-full cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100 focus-visible:outline-sky-400';
  return (
    <fieldset aria-label={section + ' filters'} className="mb-4 grid grid-cols-2 items-end gap-3 text-xs text-zinc-400 sm:flex sm:flex-wrap">
      <label>Min. shared minutes
        <select className={selectClass} value={filters.minMinutes} onChange={e => change(minutesKey, e.target.value)}>
          {minuteOptions.map(n => <option key={n} value={n}>{n ? n + '+' : 'Any'}</option>)}
        </select>
      </label>
      <label>Max. pairs
        <select className={selectClass} value={filters.limit} onChange={e => change(limitKey, e.target.value)}>
          {(network ? networkLimits : section === 'Leaderboard' ? leagueLimits : chartLimits).map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      {!network && <>
        <label>Rank by
          <select className={selectClass} value={filters.sortBy} onChange={e => change('metric', e.target.value)}>
            {Object.entries(metricLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Order
          <select className={selectClass} value={filters.order} onChange={e => change('order', e.target.value)}>
            <option value="desc">Highest first</option>
            <option value="asc">Lowest first</option>
          </select>
        </label>
      </>}
      <button onClick={reset} disabled={!keys.some(key => params.has(key))}
        className="cursor-pointer py-2 text-left text-sm text-sky-300 hover:underline disabled:cursor-default disabled:text-zinc-500 disabled:no-underline sm:ml-auto">
        Reset {section.toLowerCase()}
      </button>
    </fieldset>
  );
}
