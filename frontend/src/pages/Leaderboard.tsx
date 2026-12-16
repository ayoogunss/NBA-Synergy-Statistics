import { Percentile, PercentileGuide } from '../components/Percentile';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchLeaderboard, teamLogoUrl, type Metric, type RankedPair } from '../api/client';
import { LineupControls } from '../components/LineupControls';
import { Portrait } from '../components/PlayerPopup';
import { metricLabels, readFilters } from '../lineupFilters';

const columns: Record<Metric, string> = {
  net_rating: 'Net', off_rating: 'Offense', def_rating: 'Defense', minutes: 'Minutes',
};
const metrics = Object.keys(columns) as Metric[];

function stat(pair: RankedPair, metric: Metric) {
  const value = pair[metric];
  if (value == null) return '—';
  if (metric === 'minutes') return value.toLocaleString();
  return (metric === 'net_rating' && value > 0 ? '+' : '') + value.toFixed(1);
}

function PairRow({ pair, active, minimum }: { pair: RankedPair; active: Metric; minimum: number }) {
  const rating = pair.net_rating;
  const tone = !rating ? 'text-zinc-300' : rating > 0 ? 'text-emerald-400' : 'text-red-400';
  return (
    <tr className="border-t border-zinc-800 hover:bg-zinc-800/50">
      <td className="pl-3 text-center text-xs tabular-nums text-zinc-400 sm:pl-5">{pair.rank}</td>
      <th scope="row" className="p-3 text-left font-medium sm:p-4">
        <Link to={`/teams/${pair.team_id}`} className="group flex items-center gap-3" title={`Explore ${pair.team_full_name}`}>
          <span className="hidden -space-x-2 sm:flex">
            {pair.members.map(player => <Portrait key={player.id} player={player} compact />)}
          </span>
          <span className="group-hover:text-sky-300">
            {pair.members.map(player => <span key={player.id} className="block">{player.full_name}</span>)}
          </span>
        </Link>
        <Link to={`/compare?a=${pair.team_id}-${pair.members.map(m => m.id).join('-')}&minutes=${minimum}`}
          aria-label={`Compare ${pair.group_name}`}
          className="mt-1 inline-block text-xs text-sky-300 hover:underline sm:ml-[76px]">Compare →</Link>
        <div className="mt-2 flex flex-wrap gap-x-2 text-[11px] font-normal text-zinc-400 md:hidden">
          {metrics.filter(m => m !== active).map(m => (
            <span key={m}>
              {columns[m]} {stat(pair, m)}
              {m !== 'minutes' && pair.percentiles[m].value != null && ` (P${pair.percentiles[m].value})`}
            </span>
          ))}
        </div>
      </th>
      <td>
        <Link to={`/teams/${pair.team_id}`} title={pair.team_full_name}
          className="flex flex-col items-center gap-1 text-xs text-zinc-300 hover:text-sky-300 md:flex-row md:gap-2">
          <img src={teamLogoUrl(pair.team_id)} alt="" loading="lazy" className="size-8"
            onError={event => { event.currentTarget.hidden = true; }} />
          {pair.team_abbreviation}
        </Link>
      </td>
      {metrics.map(metric => (
        <td key={metric} className={`px-3 text-right tabular-nums md:px-4
          ${metric === active ? 'bg-sky-400/5 font-semibold' : 'hidden md:table-cell'}
          ${metric === 'net_rating' ? tone : 'text-zinc-200'}`}>
          {stat(pair, metric)}
          {metric !== 'minutes' && <Percentile pair={pair} metric={metric} />}
        </td>
      ))}
    </tr>
  );
}

export function Leaderboard() {
  const [params, setParams] = useSearchParams();
  const { chart: filters } = readFilters(params, true);
  const { sortBy, order } = filters;
  const { data, isError, refetch } = useQuery({
    queryKey: ['leaderboard', filters],
    queryFn: ({ signal }) => fetchLeaderboard(filters, signal),
    staleTime: 60_000,
  });

  function sort(metric: Metric) {
    const next = new URLSearchParams(params);
    next.set('metric', metric);
    if (sortBy === metric) next.set('order', order === 'desc' ? 'asc' : 'desc');
    else next.delete('order');
    setParams(next, { preventScrollReset: true });
  }

  return (
    <>
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-8">
          <Link to="/" className="text-sm text-sky-300 hover:underline">← Teams</Link>
          <span className="font-medium tracking-tight">NBA Synergy Stats</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
        <p className="mb-2 text-xs uppercase tracking-wider text-zinc-400">{data?.filters.season ?? '2025-26'} regular season</p>
        <h1 className="text-2xl font-semibold tracking-tight">League leaderboard</h1>
        <p className="mb-7 mt-1 text-sm text-zinc-400">
          Compare two-player lineups across the NBA. Select a pair to open its team network.
        </p>
        <LineupControls section="Leaderboard" filters={filters} />
        {data?.lineups[0] && <PercentileGuide pair={data.lineups[0]} minimum={filters.minMinutes} />}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <span>{metricLabels[sortBy]} · {order === 'asc' ? 'Lowest' : 'Highest'} first</span>
          <span role="status">{data ? `${data.count} pairs · ${new Set(data.lineups.map(row => row.team_id)).size} teams shown` : ''}</span>
        </div>
        <div className="overflow-hidden rounded-xl border border-zinc-800">
          {isError ? (
            <p role="alert" className="p-6">Could not load the leaderboard. <button className="underline" onClick={() => refetch()}>Retry</button></p>
          ) : !data ? (
            <p role="status" className="p-6">Loading pairs…</p>
          ) : !data.count ? (
            <p role="status" className="p-6">No pairs qualify. Try lowering the minimum shared minutes.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">NBA player pairs ranked by {metricLabels[sortBy]}</caption>
              <thead className="bg-zinc-900 text-left text-xs text-zinc-400">
                <tr>
                  <th scope="col" className="pl-3 text-center sm:pl-5">#</th>
                  <th scope="col" className="p-3 sm:p-4">Player pair</th>
                  <th scope="col" className="text-center md:text-left">Team</th>
                  {metrics.map(metric => (
                    <th key={metric} scope="col"
                      aria-sort={metric !== sortBy ? undefined : order === 'asc' ? 'ascending' : 'descending'}
                      className={`text-right ${metric === sortBy ? 'bg-sky-400/5 text-sky-300' : 'hidden md:table-cell'}`}>
                      <button onClick={() => sort(metric)} aria-label={`Sort by ${metricLabels[metric]}`}
                        className="cursor-pointer whitespace-nowrap p-3 hover:text-white md:p-4">
                        {columns[metric]}{metric === sortBy && (order === 'asc' ? ' ↑' : ' ↓')}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.lineups.map(pair => (
                  <PairRow key={pair.team_id + '-' + pair.members.map(m => m.id).join('-')} pair={pair} active={sortBy} minimum={filters.minMinutes} />
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-zinc-400">
          Ratings are per 100 possessions with both players on the floor. Net is scoring margin, offense is points scored
          and defense is points allowed. Lower defensive ratings are better. Small samples can produce extreme ratings.
        </p>
      </main>
    </>
  );
}
