const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

export type Team = {
  id: number;
  abbreviation: string;
  full_name: string;
};

export type Lineup = {
  group_name: string;
  members: { id: number; full_name: string; display_name: string }[];
  fetched_at: string | null;
  minutes: number | null;
  games_played: number | null;
  net_rating: number | null;
  off_rating: number | null;
  def_rating: number | null;
  pace: number | null;
};

export type TeamLineupsResponse = {
  team: Team;
  filters: Record<string, unknown>;
  count: number;
  lineups: Lineup[];
};

export async function fetchTeams(): Promise<Team[]> {
  const res = await fetch(`${API_BASE}/teams/`);
  if (!res.ok) throw new Error('Failed to fetch teams');
  return res.json();
}

export type Metric = 'net_rating' | 'off_rating' | 'def_rating' | 'minutes';
export type LineupFilters = {
  minMinutes: number;
  limit: number;
  sortBy: Metric;
  order: 'asc' | 'desc';
};

function lineupSearch(filters: LineupFilters) {
  return new URLSearchParams({
    min_minutes: String(filters.minMinutes),
    limit: String(filters.limit),
    sort_by: filters.sortBy,
    order: filters.order,
  });
}

export type RatedPair = Lineup & {
  percentiles: Record<Exclude<Metric, 'minutes'>, { value: number | null; sample_size: number }>;
};

export type RankedPair = RatedPair & {
  rank: number;
  team_id: number;
  team_abbreviation: string;
  team_full_name: string;
};

export function teamLogoUrl(teamId: number) {
  return `${API_BASE}/teams/${teamId}/logo`;
}

export async function fetchLeaderboard(filters: LineupFilters, signal?: AbortSignal): Promise<{
  filters: { season: string };
  count: number;
  lineups: RankedPair[];
}> {
  const res = await fetch(`${API_BASE}/leaderboard/?${lineupSearch(filters)}`, { signal });
  if (!res.ok) throw new Error('Failed to fetch leaderboard');
  return res.json();
}

export async function fetchTeamLineups(
  teamId: number, filters: LineupFilters, signal?: AbortSignal
): Promise<TeamLineupsResponse> {
  const res = await fetch(`${API_BASE}/teams/${teamId}/lineups/?${lineupSearch(filters)}`, { signal });
  if (!res.ok) throw new Error('Failed to fetch lineups');
  return res.json();
}

export async function fetchCoverage(): Promise<{
  season: string;
  teams_with_pairs: number;
  player_count: number;
  pair_count: number;
  teams: { abbreviation: string; pair_count: number }[];
}> {
  const res = await fetch(`${API_BASE}/teams/coverage`);
  if (!res.ok) throw new Error('Failed to fetch coverage');
  return res.json();
}

export function headshotUrl(playerId: number) {
  return `${API_BASE}/players/${playerId}/headshot`;
}

export async function fetchComparisonPairs(teamId: number, minimum: number, signal?: AbortSignal): Promise<RatedPair[]> {
  const res = await fetch(`${API_BASE}/teams/${teamId}/lineups/comparison?min_minutes=${minimum}`, { signal });
  if (!res.ok) throw new Error('Failed to load pairs');
  return res.json();
}
