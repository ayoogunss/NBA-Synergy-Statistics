import { Percentile, PercentileGuide } from '../components/Percentile';
import { minuteOptions } from '../lineupFilters';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchComparisonPairs, fetchTeams, teamLogoUrl, type RatedPair, type Team } from '../api/client';
import { Portrait } from '../components/PlayerPopup';

type Player = RatedPair['members'][number];
type Side = 'a' | 'b';
const samples = { a: '1610612743-203999-1627750', b: '1610612738-1628401-1642864' };

function useDuo(key: string, teams: Team[], minimum: number) {
  const [teamId, firstId, secondId] = key.split('-').map(Number);
  const team = teams.find(t => t.id === teamId);
  const query = useQuery({
    queryKey: ['comparison', teamId, minimum],
    queryFn: ({ signal }) => fetchComparisonPairs(teamId, minimum, signal),
    enabled: !!team,
    staleTime: 60_000,
  });
  const pairs = query.data ?? [];
  const players = new Map<number, Player>();
  for (const pair of pairs) {
    for (const player of pair.members) players.set(player.id, player);
  }
  const roster = [...players.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
  // The API orders by shared minutes, so a team-only link starts with its most-used pair.
  const first = firstId === undefined ? pairs[0]?.members[0] : players.get(firstId);
  const partners = pairs.flatMap(pair => {
    if (!pair.members.some(m => m.id === first?.id)) return [];
    const player = pair.members.find(m => m.id !== first?.id);
    return player ? [{ player, pair }] : [];
  });
  const second = secondId === undefined ? partners[0] : partners.find(row => row.player.id === secondId);
  const pair = second?.pair;
  const selection = [teamId, first?.id, second?.player.id].filter(Boolean).join('-');
  return { team, roster, first, partners, second, pair, selection, query };
}

type Duo = ReturnType<typeof useDuo>;
const field = 'mt-1 block w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-2 text-sm text-zinc-100 focus-visible:outline-sky-400';

function Picker({ side, duo, teams, change }: {
  side: Side; duo: Duo; teams: Team[]; change: (key: string) => void;
}) {
  const { team, roster, first, partners, second, query } = duo;
  return (
    <fieldset className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-xs text-zinc-400">
      <legend className="sr-only">Duo {side.toUpperCase()}</legend>
      <div className="mb-3 flex items-center justify-between">
        <span className={`font-semibold uppercase tracking-wider ${side === 'a' ? 'text-sky-300' : 'text-amber-300'}`}>Duo {side}</span>
        {team && <Link to={`/teams/${team.id}`} className="flex items-center gap-2 hover:underline">
          <img key={team.id} src={teamLogoUrl(team.id)} alt="" className="size-7" onError={e => { e.currentTarget.hidden = true; }} />
          {team.abbreviation} ↗
        </Link>}
      </div>
      <label>Team
        <select value={team?.id ?? ''} className={field} onChange={e => change(e.target.value)}>
          <option disabled value="">Select a team</option>
          {teams.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
        </select>
      </label>
      {!team ? <p role="alert" className="mt-4">Unknown team. Choose another team.</p>
        : query.isError ? <p role="alert" className="mt-4">Could not load pairs. <button className="underline" onClick={() => query.refetch()}>Retry</button></p>
        : query.isPending ? <p role="status" className="mt-4">Loading partnerships…</p>
        : !roster.length ? <p className="mt-4">No pairs recorded for this team.</p>
        : <>
          <div className="mt-3 flex items-center gap-3">
            {first && <Portrait key={first.id} player={first} />}
            <label className="min-w-0 flex-1">Player
              <select className={field} value={first?.id ?? ''} onChange={e => change(`${team.id}-${e.target.value}`)}>
                <option disabled value="">Choose a player</option>
                {roster.map(player => <option key={player.id} value={player.id}>{player.full_name}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-3 flex items-center gap-3">
            {second && <Portrait key={second.player.id} player={second.player} />}
            <label className="min-w-0 flex-1">Partner · most minutes first
              <select className={field} disabled={!first} value={second?.player.id ?? ''}
                onChange={e => change(`${team.id}-${first?.id}-${e.target.value}`)}>
                <option disabled value="">Choose a partner</option>
                {partners.map(({ player, pair }) => (
                  <option key={player.id} value={player.id}>{player.full_name} · {pair.minutes ?? '—'} min</option>
                ))}
              </select>
            </label>
          </div>
          {!second && <p role="alert" className="mt-3">This pair is unavailable. Choose two teammates.</p>}
        </>}
    </fieldset>
  );
}

const metrics = [
  ['net_rating', 'Net rating', 1],
  ['off_rating', 'Offensive rating', 1],
  ['def_rating', 'Defensive rating', -1],
  ['minutes', 'Shared minutes', 0],
  ['games_played', 'Games together', 0],
] as const;

function Stats({ a, b, minimum }: { a: RatedPair; b: RatedPair; minimum: number }) {
  return (
    <div aria-live="polite" className="mt-6">
      <PercentileGuide pair={a} minimum={minimum} />
      {[a, b].some(pair => pair.minutes == null || pair.minutes < minimum) && (
        <p className="mb-2 text-sm text-zinc-400">Pairs below the cutoff keep their raw ratings but receive no percentile.</p>
      )}
      <table className="w-full table-fixed text-center text-sm">
        <caption className="sr-only">Season statistics for the two selected partnerships</caption>
        <thead>
          <tr className="text-xs">
            <th className="w-[32%] py-3 text-sky-300">A · {a.members.map(m => m.display_name).join(' / ')}</th>
            <th className="text-zinc-400">2025–26</th>
            <th className="w-[32%] py-3 text-amber-300">B · {b.members.map(m => m.display_name).join(' / ')}</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([key, label, direction]) => {
            const left = a[key], right = b[key];
            const advantage = left == null || right == null ? 0 : direction * (left - right);
            function format(value: number | null) {
              if (value == null) return '—';
              if (!direction) return value.toLocaleString();
              return (key === 'net_rating' && value > 0 ? '+' : '') + value.toFixed(1);
            }
            return (
              <tr key={key} className="border-t border-zinc-800 tabular-nums">
                <td className={`rounded-l-lg py-4 text-lg ${advantage > 0 ? 'bg-sky-400/10 font-semibold text-sky-300' : ''}`}>
                  {format(left)}
                  {key !== 'minutes' && key !== 'games_played' && <Percentile pair={a} metric={key} />}
                </td>
                <th scope="row" className="font-medium text-zinc-300">{label}
                  {advantage !== 0 && <span className="block text-xs font-normal text-zinc-400">
                    {advantage > 0 ? 'A' : 'B'} by {Math.abs(advantage).toFixed(1)}
                  </span>}
                </th>
                <td className={`rounded-r-lg py-4 text-lg ${advantage < 0 ? 'bg-amber-400/10 font-semibold text-amber-300' : ''}`}>
                  {format(right)}
                  {key !== 'minutes' && key !== 'games_played' && <Percentile pair={b} metric={key} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {[a, b].some(pair => pair.minutes != null && pair.minutes < 200) &&
        <p className="mt-3 text-sm text-amber-300">At least one duo played fewer than 200 minutes together. Small samples can produce extreme ratings.</p>}
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">Ratings are per 100 possessions. Higher net and offensive ratings are better. Lower defensive ratings mean fewer points allowed. Minutes and games show sample size. Each duo’s stats cover all regular-season opponents.</p>
    </div>
  );
}

export function Compare() {
  const [params, setParams] = useSearchParams();
  const teams = useQuery({ queryKey: ['teams'], queryFn: fetchTeams });
  const left = params.get('a') ?? samples.a;
  const right = params.get('b') ?? (left.split('-')[0] === samples.b.split('-')[0] ? samples.a : samples.b);
  const minimum = minuteOptions.find(n => String(n) === params.get('minutes')) ?? 500;
  const a = useDuo(left, teams.data ?? [], minimum);
  const b = useDuo(right, teams.data ?? [], minimum);
  const same = a.team?.id === b.team?.id && a.pair && b.pair &&
    b.pair.members.every(member => a.pair?.members.some(m => member.id === m.id));

  // Resolve team-only links to explicit player IDs so a later refresh cannot change a shared comparison.
  useEffect(() => {
    if (!a.pair || !b.pair) return;
    if (params.get('a') === a.selection && params.get('b') === b.selection) return;
    setParams({ a: a.selection, b: b.selection, minutes: String(minimum) }, { replace: true, preventScrollReset: true });
  }, [a.pair, a.selection, b.pair, b.selection, minimum, params, setParams]);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  function change(side: Side, key: string) {
    const next = new URLSearchParams({ minutes: String(minimum), a: a.pair ? a.selection : left, b: b.pair ? b.selection : right });
    next.set(side, key);
    setParams(next, { preventScrollReset: true });
  }

  return (
    <>
      <header className="border-b border-zinc-800">
        <nav className="mx-auto flex max-w-5xl justify-between px-4 py-5 text-sm text-sky-300 sm:px-8">
          <Link to="/" className="hover:underline">← Teams</Link>
          <Link to="/leaderboard" className="hover:underline">Leaderboard →</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
        <p className="text-xs uppercase tracking-wider text-zinc-400">2025–26 regular season</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Compare duos</h1>
        <p className="mt-1 text-sm text-zinc-400">Pick two partnerships from any team. Choosing a player selects their most-used partner first.</p>
        {teams.isError ? <p role="alert">Could not load teams. <button onClick={() => teams.refetch()}>Retry</button></p>
          : !teams.data ? <p role="status">Loading teams…</p>
          : <>
            <div className="my-4 flex flex-wrap items-center justify-end gap-4 text-sm text-sky-300">
              <label className="mr-auto flex items-center gap-2 text-xs text-zinc-300">
                Percentile cutoff
                <select className="rounded-md border border-zinc-700 bg-zinc-900 p-2" value={minimum}
                  onChange={event => {
                    const next = new URLSearchParams(params);
                    next.set('minutes', event.target.value);
                    setParams(next, { preventScrollReset: true });
                  }}>
                  {minuteOptions.map(n => <option key={n} value={n}>{n}+ min</option>)}
                </select>
              </label>
              <button className="cursor-pointer hover:underline disabled:text-zinc-500" disabled={!a.pair || !b.pair}
                onClick={() => setParams({ a: b.selection, b: a.selection, minutes: String(minimum) }, { preventScrollReset: true })}>Swap sides ⇄</button>
              <button className="cursor-pointer hover:underline" onClick={() => setParams(samples)}>Reset</button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Picker side="a" teams={teams.data} duo={a} change={key => change('a', key)} />
              <Picker side="b" teams={teams.data} duo={b} change={key => change('b', key)} />
            </div>
            {same ? <p role="status" className="mt-6 text-center">Both sides show the same duo. Select a different partner or team.</p>
              : a.pair && b.pair && <Stats a={a.pair} b={b.pair} minimum={minimum} />}
          </>}
      </main>
    </>
  );
}
