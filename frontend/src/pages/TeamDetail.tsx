import { LineupControls } from '../components/LineupControls';
import { metricLabels, readFilters } from '../lineupFilters';
import { PlayerPopup } from '../components/PlayerPopup';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from 'recharts';
import { fetchTeamLineups, type LineupFilters } from '../api/client';
import { lazy, Suspense, useState } from 'react';

const TeamNetwork = lazy(() => import('../components/TeamNetwork').then(module => ({ default: module.TeamNetwork })));

function useLineups(id: number, filters: LineupFilters) {
  return useQuery({
    queryKey: ['team-lineups', id, filters],
    queryFn: ({ signal }) => fetchTeamLineups(id, filters, signal),
    enabled: Number.isFinite(id),
    staleTime: 60_000,
  });
}

export function TeamDetail() {
  const { teamId } = useParams();
  return <TeamDashboard key={teamId} id={Number(teamId)} />;
}

function TeamDashboard({ id }: { id: number }) {
  const [params] = useSearchParams();
  const { chart, network } = readFilters(params);
  const [focusId, setFocusId] = useState<number | null>(null);
  const chartQuery = useLineups(id, chart);
  const networkQuery = useLineups(id, network);
  const data = chartQuery.data;
  const networkData = networkQuery.data;
  const team = data?.team ?? networkData?.team;
  const chartHeight = 64 + chart.limit * 32;
  const descriptions = {
    net_rating: 'Scoring margin per 100 possessions. Higher is better.',
    off_rating: 'Points scored per 100 possessions. Higher is better.',
    def_rating: 'Points allowed per 100 possessions. Lower is better.',
    minutes: 'Total minutes the two players shared the floor.',
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-5 flex flex-wrap items-center gap-3">
          <Link to="/" className="text-sm text-zinc-500 hover:text-zinc-100 transition-colors">
            ← Teams
          </Link>
          <span className="text-sm text-zinc-700">/</span>
          <h1 className="text-base font-medium tracking-tight">
            {team?.full_name ?? 'Team lineups'}
          </h1>
          <Link to={`/compare?a=${id}`} className="ml-auto text-sm text-sky-300 hover:underline">Compare</Link>
          <Link to="/leaderboard" className="text-sm text-sky-300 hover:underline">Leaderboard →</Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-10">
        <div className="mb-8">
          <p className="text-xs uppercase tracking-wider text-zinc-500 mb-2">2025-26 Season</p>
          <h2 className="text-2xl font-medium tracking-tight">{team?.full_name ?? 'Team lineups'}</h2>
          <p className="text-sm text-zinc-400 mt-1">
            Net rating is the team's scoring margin per 100 possessions with both players on the floor.
            Teammates and opponents also affect it. Graph position is for layout only.
          </p>
        </div>

        {/* Network Graph — the headline visualization */}
        <section className="mb-12">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 className="text-lg font-medium">Chemistry network</h3>
            <p className="text-xs text-zinc-500">
              <span role="status">{networkData ? `${networkData.count} pairs by minutes` : ''}</span>
            </p>
          </div>
          <LineupControls section="Network" filters={network} />
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
            {networkQuery.isError ? <p role="alert" className="p-6">Could not load the network. <button onClick={() => networkQuery.refetch()} className="underline">Retry</button></p>
              : !networkData ? <p role="status" className="h-[min(600px,75vw)] p-6">Loading network…</p>
              : networkData.count ? (
                <Suspense fallback={<p>Loading graph…</p>}>
                  <TeamNetwork key={JSON.stringify(network)} lineups={networkData.lineups}
                    focusId={focusId} setFocusId={setFocusId} />
                </Suspense>
              ) : <p role="status" className="p-6">No pairs match. Lower the network minutes minimum.</p>}
          </div>
          <p className="text-xs text-zinc-400 mt-3">The network shows the most-used pairs. Green indicates a positive rating, red a negative rating and gray zero or unavailable.
            Thicker lines mean more shared minutes. Node size sums displayed pair minutes, which can overlap.</p>
        </section>

        {/* Bar Chart — supporting view */}
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 className="text-lg font-medium">Two-man rankings</h3>
            <p role="status" className="text-xs text-zinc-400">{data ? `${data.count} pairs` : ''}</p>
          </div>
          <LineupControls section="Rankings" filters={chart} />
          <p className="mb-3 text-sm text-zinc-400">{descriptions[chart.sortBy]}</p>
          {chartQuery.isError ? <p role="alert">Could not load rankings. <button onClick={() => chartQuery.refetch()} className="underline">Retry</button></p>
            : !data ? <p role="status" style={{ height: chartHeight }}>Loading rankings…</p>
            : !data.count ? <p role="status">No pairs match. Lower the rankings minutes minimum.</p>
            : (
              <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2 sm:p-6">
                <div className="w-full" style={{ height: 64 + data.count * 32 }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={data.lineups.map((l) => ({
                        ...l,
                        short_name: l.members.map((member) => member.display_name).join(' / '),
                      }))}
                      layout="vertical"
                      margin={{ top: 10, right: 12, left: 0, bottom: 10 }}
                    >
                      <CartesianGrid strokeDasharray="2 4" stroke="#27272a" />
                      <XAxis
                        type="number"
                        stroke="#71717a"
                        tick={{ fill: '#a1a1aa', fontSize: 12 }}
                        label={{
                          value: metricLabels[chart.sortBy],
                          position: 'insideBottom',
                          offset: -5,
                          fill: '#71717a',
                          fontSize: 12,
                        }}
                      />
                      <YAxis
                        type="category"
                        dataKey="short_name"
                        width="auto"
                        stroke="#71717a"
                        tick={{ fill: '#d4d4d8', fontSize: 12 }}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                        isAnimationActive={false}
                        filterNull={false}
                        content={({ active, payload }) => {
                          const lineup = payload?.[0]?.payload;
                          return active && lineup ? <PlayerPopup lineup={lineup} metric={chart.sortBy} /> : null;
                        }}
                      />
                      <Bar dataKey={chart.sortBy} isAnimationActive={false} radius={[0, 3, 3, 0]}>
                        {data.lineups.map((lineup, i) => (
                          <Cell
                            key={i}
                            fill={chart.sortBy !== 'net_rating' ? '#7dd3fc'
                              : (lineup.net_rating ?? 0) >= 0 ? '#34d399' : '#f87171'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
          )}
        </section>
      </main>
    </div>
  );
}
