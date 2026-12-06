export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type BoardTheme = 'chesscom' | 'lichess' | 'tournament';
export type TurnOverride = 'auto' | 'w' | 'b';
export type EngineFlavor = 'full' | 'lite';
export type SearchMode = 'fast' | 'balanced' | 'think' | 'grandmaster';

export interface EngineMoveLine {
  rank: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion: string;
  depth: number;
  nps: number;
  scoreType: 'cp' | 'mate';
  scoreValue: number;
  whiteCp: number | null;
  whiteMate: number | null;
  pvSan: string[];
  pvUci: string[];
}

export interface EngineSettings {
  flavor: EngineFlavor;
  searchMode: SearchMode;
  multiPv: number;
  hashMb: number;
  showArrows: boolean;
  showAltArrows: boolean;
  turnOverride: TurnOverride;
}

export interface PositionPreset {
  id: string;
  label: string;
  fen: string;
  description: string;
}
