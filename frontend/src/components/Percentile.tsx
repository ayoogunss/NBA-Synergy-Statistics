import type { RatedPair, Metric } from '../api/client';
import { metricLabels } from '../lineupFilters';

type Rating = Exclude<Metric, 'minutes'>;

export function Percentile({ pair, metric }: { pair: RatedPair; metric: Rating }) {
  const { value, sample_size } = pair.percentiles[metric];
  if (value == null) return null;
  const label = `${metricLabels[metric]} percentile ${value} among ${sample_size.toLocaleString()} pairs`;
  return (
    <span title={label} className="mt-1 block text-xs font-medium tabular-nums text-zinc-400">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">P{value}</span>
    </span>
  );
}

export function PercentileGuide({ pair, minimum }: { pair: RatedPair; minimum: number }) {
  const sizes = pair.percentiles;
  const count = sizes.net_rating.sample_size;
  const equal = Object.values(sizes).every(s => s.sample_size === count);
  return (
    <div className="my-4 rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs leading-relaxed text-zinc-400">
      <p className="font-medium text-zinc-200">
        League percentiles · {minimum.toLocaleString()}+ shared minutes · {equal
          ? `${count.toLocaleString()} qualifying ${count === 1 ? 'pair' : 'pairs'}`
          : `${count} net · ${sizes.off_rating.sample_size} offense · ${sizes.def_rating.sample_size} defense`}
      </p>
      <p>P90 means the duo matched or outperformed 90% of qualifying pairs. Lower defensive ratings score higher.
        Each rating needs at least two qualifying pairs with data.</p>
    </div>
  );
}
