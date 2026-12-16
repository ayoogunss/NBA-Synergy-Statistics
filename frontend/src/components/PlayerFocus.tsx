import type { Lineup } from '../api/client';
import { Portrait } from './PlayerPopup';

type Player = Lineup['members'][number];

type Props = {
  player: Player;
  pairs: Lineup[];
  onSelect: (id: number) => void;
};

export function PlayerFocus({ player, pairs, onSelect }: Props) {
  const ranked = pairs.flatMap(pair => {
    const partner = pair.members.find(member => member.id !== player.id);
    return partner && pair.net_rating != null
      ? [{ partner, rating: pair.net_rating, minutes: pair.minutes }]
      : [];
  }).sort((a, b) => b.rating - a.rating || (b.minutes ?? 0) - (a.minutes ?? 0));

  const high = ranked[0]?.rating;
  const low = ranked.at(-1)?.rating;
  const extremes = ranked.filter(row => row.rating === high || row.rating === low);

  return (
    <section aria-label="Player partnerships" aria-live="polite"
      className="grid gap-4 border-t border-zinc-800 bg-zinc-950/70 p-4 md:grid-cols-[1fr_2fr]">
      <div className="flex items-center gap-3">
        <Portrait key={player.id} player={player} />
        <div>
          <h4 className="font-semibold">{player.full_name}</h4>
          <p className="text-xs text-zinc-400">{ranked.length} of {pairs.length} visible pairs rated</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {!ranked.length && <p className="text-sm text-zinc-400">No net ratings available.</p>}
        {extremes.map(({ partner, rating, minutes }) => {
          const label = ranked.length === 1 ? 'Only rated pair' : high === low ? 'Tied net rating'
            : rating === high ? 'Highest net rating' : 'Lowest net rating';
          const color = rating > 0 ? 'text-emerald-400' : rating < 0 ? 'text-red-400' : 'text-zinc-200';
          return (
            <button key={partner.id} onClick={() => onSelect(partner.id)}
              title={`Focus on ${partner.full_name}`}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-left hover:border-sky-400 focus-visible:outline-sky-400">
              <span>
                <span className="block text-xs text-zinc-400">{label}</span>
                <span className="text-sm font-medium">{partner.full_name}</span>
                <span className="block text-xs text-zinc-400">{minutes ?? '—'} shared min</span>
              </span>
              <span className={`text-lg font-semibold tabular-nums ${color}`}>
                {rating > 0 ? '+' : ''}{rating.toFixed(1)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
