import type { CSSProperties } from 'react';

// Display accents chosen for contrast on dark surfaces.
const accents: Record<string, string> = {
  ATL: '#ed3245', BOS: '#009764', BKN: '#8994a5', CHA: '#00a6b3', CHI: '#e21c46',
  CLE: '#ba1248', DAL: '#1684dc', DEN: '#ffb52f', DET: '#ea3048', GSW: '#2877e3',
  HOU: '#f32e51', IND: '#f4b71a', LAC: '#436acc', LAL: '#9057df', MEM: '#7495db',
  MIA: '#dd1543', MIL: '#239665', MIN: '#55ab52', NOP: '#bf9a62', NYK: '#f57c22',
  OKC: '#009bd8', ORL: '#078bd4', PHI: '#267ae0', PHX: '#ef7224', POR: '#ef4148',
  SAC: '#9266d7', SAS: '#92a1ad', TOR: '#e22441', UTA: '#946fe2', WAS: '#e23758',
};

// 2025–26 alignments from https://www.nba.com/teams
const east = new Set('ATL BOS BKN CHA CHI CLE DET IND MIA MIL NYK ORL PHI TOR WAS'.split(' '));

export function conference(abbr: string) {
  return east.has(abbr) ? 'East' : 'West';
}

export function teamStyle(abbr: string) {
  return { '--team': accents[abbr] ?? '#ff783f' } as CSSProperties;
}
