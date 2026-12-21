import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCoverage, fetchLeaderboard, fetchTeams, headshotUrl, teamLogoUrl, type RankedPair } from '../api/client';
import { Icon } from '../components/Shell';
import { conference, teamStyle } from '../teamStyle';

const filters = { minMinutes: 500, limit: 5, sortBy: 'net_rating', order: 'desc' } as const;

function rating(value: number | null) {
  return value == null ? '—' : (value > 0 ? '+' : '') + value.toFixed(1);
}

function Spotlight({ pair, active }: { pair: RankedPair; active: boolean }) {
  const longNames = pair.members.some(player => player.full_name.length > 14);
  return (
    <article className="spotlight" inert={!active} aria-hidden={!active}
      style={teamStyle(pair.team_abbreviation)}>
      <div className="spot-art" aria-hidden="true">
        <img className="watermark" src={teamLogoUrl(pair.team_id)} alt="" onError={e => { e.currentTarget.hidden = true; }} />
        {[...pair.members].reverse().map(player => (
          <img key={player.id} className="cutout" alt="" src={headshotUrl(player.id)}
            onError={e => { e.currentTarget.hidden = true; }} />
        ))}
      </div>
      <div className="spot-copy">
        <div className="eyebrow"><i />Duo spotlight <span>/</span> #{pair.rank}</div>
        <h2 className={longNames ? 'long-names' : undefined}>
          {pair.members.map(player => <span key={player.id}>{player.full_name}</span>)}
        </h2>
        <p className="spot-team">
          <img width="25" height="25" src={teamLogoUrl(pair.team_id)} alt="" onError={e => { e.currentTarget.hidden = true; }} />
          {pair.team_full_name}
        </p>
        <Link className="action" to={`/teams/${pair.team_id}`}>Explore team <Icon name="arrow" size={16} /></Link>
      </div>
      <div className="spot-stats">
        <div><strong className={pair.net_rating != null && pair.net_rating > 0 ? 'text-emerald-300' : ''}>{rating(pair.net_rating)}</strong>Net rating</div>
        <div><strong>{pair.minutes?.toLocaleString() ?? '—'}</strong>Shared min</div>
        <div><strong>{pair.games_played ?? '—'}</strong>Games</div>
        <Link to={`/compare?a=${pair.team_id}-${pair.members.map(m => m.id).join('-')}`}><Icon name="compare" size={16} />Compare</Link>
      </div>
    </article>
  );
}

function Leaders() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hidden, setHidden] = useState(document.hidden);
  const [reading, setReading] = useState(false);
  const { data, isError, refetch } = useQuery({
    queryKey: ['leaderboard', filters],
    queryFn: ({ signal }) => fetchLeaderboard(filters, signal),
    staleTime: 60_000,
  });
  const pair = data?.lineups[index] ?? data?.lineups[0];
  const count = data?.lineups.length ?? 0;
  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => { if (motion.matches) setPlaying(false); };
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', stop);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', stop);
    };
  }, []);

  useEffect(() => {
    if (!playing || hidden || reading || count < 2) return;
    const timer = window.setTimeout(() => setIndex((index + 1) % count), 6000);
    return () => window.clearTimeout(timer);
  }, [playing, hidden, reading, count, index]);

  if (isError) return <p role="alert">Could not load leaders. <button onClick={() => refetch()}>Retry</button></p>;
  if (!data) return (
    <div className="leaders" role="status">
      <span className="sr-only">Loading league leaders…</span>
      <div className="loading-panel" />
      <div className="loading-panel" />
    </div>
  );
  if (!pair) return <p>No pairs with 500 shared minutes yet.</p>;
  return (
    <section className="leaders" aria-label="League leaders">
      <div className="spot-carousel" role="group" aria-label="Duo spotlight" aria-roledescription="carousel">
        {count > 1 && (
          <button type="button" className="spot-toggle" onClick={() => setPlaying(!playing)}
            aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} title={playing ? 'Pause slideshow' : 'Play slideshow'}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z' : 'M4 2v12l10-6z'} />
            </svg>
          </button>
        )}
        <div className="spot-stack" aria-live={playing ? 'off' : 'polite'}
          onFocus={() => setReading(true)} onBlur={() => setReading(false)}>
          {data.lineups.map(row => (
            <Spotlight key={row.rank} pair={row} active={row.rank === pair.rank} />
          ))}
        </div>
        <div className="spot-steps" aria-hidden="true">
          {data.lineups.map(row => <i key={row.rank} className={row.rank === pair.rank ? 'current' : ''} />)}
        </div>
      </div>
      <div className="rank-panel">
        <div className="rank-heading">
          <h2>Net rating leaders</h2>
          <span>500+ min</span>
        </div>
        <ol>
          {data.lineups.map((row, i) => (
            <li key={row.rank}>
              <button aria-pressed={row.rank === pair.rank} onClick={() => setIndex(i)}
                aria-label={`Show ${row.group_name} in spotlight`}>
                <span>{row.rank}</span>
                <img width="30" height="30" src={teamLogoUrl(row.team_id)} alt={row.team_abbreviation} />
                <span>{row.members.map(m => m.display_name).join(' / ')}</span>
                <strong>{rating(row.net_rating)}</strong>
              </button>
            </li>
          ))}
        </ol>
        <Link to="/leaderboard">Full leaderboard <Icon name="arrow" size={16} /></Link>
      </div>
    </section>
  );
}

export function TeamsList() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['teams'], queryFn: fetchTeams });
  const { data: coverage, isError: coverageError, refetch: retryCoverage } = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage });
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const regions = ['All', 'East', 'West'];
  const region = regions.find(r => r === params.get('conference')) ?? 'All';
  const term = search.trim().toLowerCase();
  const exact = data?.some(t => t.abbreviation.toLowerCase() === term);
  const teams = data?.filter(t => (region === 'All' || region === conference(t.abbreviation))
    && (exact ? t.abbreviation.toLowerCase() === term : (t.full_name + ' ' + t.abbreviation).toLowerCase().includes(term)));
  const counts = new Map(coverage?.teams.map(t => [t.abbreviation, t.pair_count]));
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  }

  return (
    <main className="wrap home">
      <div className="overview">
        <h1>League overview</h1>
        {coverageError ? (
          <p role="alert">Season totals unavailable. <button className="underline" onClick={() => retryCoverage()}>Retry</button></p>
        ) : <dl>
          <div><dt><Icon name="teams" />Teams</dt><dd>{coverage?.teams_with_pairs ?? '—'}</dd></div>
          <div><dt><Icon name="players" />Players</dt><dd>{coverage?.player_count?.toLocaleString() ?? '—'}</dd></div>
          <div><dt><Icon name="pairs" />Pairs</dt><dd>{coverage?.pair_count.toLocaleString() ?? '—'}</dd></div>
        </dl>}
      </div>
      <Leaders />
      <section aria-labelledby="team-heading">
        <div className="explorer">
          <h2 id="team-heading">Explore teams <span aria-live="polite">{teams?.length}</span></h2>
          <label className="search">
            <Icon name="search" />
            <input type="search" placeholder="Search teams" aria-label="Search teams" value={search}
              onChange={e => filter('q', e.target.value)} />
          </label>
          <div className="switch" role="group" aria-label="Conference">
            {regions.map(r => <button key={r} aria-pressed={r === region}
              onClick={() => filter('conference', r === 'All' ? '' : r)}>{r}</button>)}
          </div>
        </div>
        {isLoading && <div className="team-grid" role="status">
          <span className="sr-only">Loading teams…</span>
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="loading-panel" />)}
        </div>}
        {error && <p role="alert">Could not load teams. <button onClick={() => refetch()}>Retry</button></p>}
        {teams?.length === 0 && <p role="status">No matching teams. <button className="text-orange-300" onClick={() => setParams({})}>Clear filters</button></p>}
        <div className="team-grid">
          {teams?.map(team => (
            <Link key={team.id} to={`/teams/${team.id}`} className="team-link" style={teamStyle(team.abbreviation)}>
              <img width="58" height="58" loading="lazy" src={teamLogoUrl(team.id)} alt="" onError={e => { e.currentTarget.hidden = true; }} />
              <div>
                <h3>{team.full_name}</h3>
                <span>{team.abbreviation}{counts.has(team.abbreviation) && `  ·  ${counts.get(team.abbreviation)} pairs`}</span>
              </div>
              <Icon name="next" size={16} />
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
