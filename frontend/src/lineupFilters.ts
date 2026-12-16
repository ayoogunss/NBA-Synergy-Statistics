import type { LineupFilters, Metric } from './api/client';

export const metricLabels: Record<Metric, string> = {
  net_rating: 'Net rating',
  off_rating: 'Offensive rating',
  def_rating: 'Defensive rating',
  minutes: 'Shared minutes',
};

export const minuteOptions = [0, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000];
export const networkLimits = [10, 25, 50, 75, 100];
export const chartLimits = [5, 10, 15, 25, 50];

export const leagueLimits = [5, 10, 15, 25, 50, 100];

export function readFilters(params: URLSearchParams, league = false) {
  function numeric(key: string, choices: number[], fallback: number) {
    return choices.find(value => String(value) === params.get(key)) ?? fallback;
  }
  const metric = params.get('metric');
  const sortBy = metric && Object.hasOwn(metricLabels, metric) ? metric as Metric : 'net_rating';
  const order = params.get('order');
  const chart: LineupFilters = {
    minMinutes: numeric('minutes', minuteOptions, 500),
    limit: numeric('limit', league ? leagueLimits : chartLimits, league ? 25 : 15),
    sortBy,
    order: order === 'asc' || order === 'desc' ? order : sortBy === 'def_rating' ? 'asc' : 'desc',
  };
  const network: LineupFilters = {
    minMinutes: numeric('networkMinutes', minuteOptions, 200),
    limit: numeric('networkLimit', networkLimits, 100),
    sortBy: 'minutes',
    order: 'desc',
  };
  return { chart, network };
}
