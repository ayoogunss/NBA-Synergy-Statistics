import { metricLabels } from '../lineupFilters';
import { useState } from 'react';
import { headshotUrl, type Lineup, type Metric } from '../api/client';

type Player = Lineup['members'][number];

export function Portrait({ player, compact = false }: { player: Player; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = player.full_name.split(' ').slice(0, 2).map(part => part[0]).join('');

  return (
    <div className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-700 ring-1 ring-white/15 ${compact ? 'size-9 text-xs' : 'size-14'}`}>
      <span aria-hidden="true" className="font-semibold text-zinc-200">{initials}</span>
      {!failed && (
        <img
          className="absolute inset-0 size-full bg-zinc-700 object-cover opacity-0 transition-opacity"
          loading={compact ? 'lazy' : 'eager'}
          src={headshotUrl(player.id)}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={event => event.currentTarget.classList.remove('opacity-0')}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

type Props = { player: Player; pairs: number } | { lineup: Lineup; metric: Metric };

export function PlayerPopup(props: Props) {
  const players = 'lineup' in props ? props.lineup.members : [props.player];
  const metric = 'metric' in props ? props.metric : 'net_rating';
  const rating = 'lineup' in props ? props.lineup[metric] : null;
  const color = metric !== 'net_rating' || !rating ? 'text-zinc-200' : rating > 0 ? 'text-emerald-400' : 'text-red-400';

  return (
    <div role="tooltip" className="pointer-events-none w-64 max-w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm text-zinc-100 shadow-xl">
      <div className="space-y-2">
        {players.map(player => (
          <div key={player.id} className="flex items-center gap-3">
            <Portrait player={player} />
            <div>
              <div className="font-semibold">{player.full_name}</div>
              {'pairs' in props && (
                <div className="mt-1 text-xs text-zinc-400">{props.pairs} visible {props.pairs === 1 ? 'pair' : 'pairs'}</div>
              )}
            </div>
          </div>
        ))}
      </div>
      {'lineup' in props && (
        <div className="mt-3 flex justify-between border-t border-zinc-800 pt-2 text-xs text-zinc-400">
          <span>{metricLabels[metric]} <strong className={color}>{rating == null ? 'N/A' : `${metric === 'net_rating' && rating > 0 ? '+' : ''}${rating.toFixed(1)}`}</strong></span>
          <span>{metric === 'minutes' ? `${props.lineup.games_played ?? '—'} games` : `${props.lineup.minutes ?? '—'} shared min`}</span>
        </div>
      )}
    </div>
  );
}
