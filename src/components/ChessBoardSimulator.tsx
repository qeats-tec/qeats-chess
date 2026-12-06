import React, { useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { ArrowUpDown, RotateCcw, Undo2, Volume2, VolumeX } from 'lucide-react';
import type { BoardTheme, EngineMoveLine, PieceColor, PieceType } from '../types/chess';
import { ChessPieceSvg } from './ChessPieceSvg';

interface ChessBoardSimulatorProps {
  fen: string;
  orientation: PieceColor;
  theme: BoardTheme;
  lines: EngineMoveLine[];
  showArrows: boolean;
  showAltArrows: boolean;
  previewMove: EngineMoveLine | null;
  lastMove: { from: string; to: string } | null;
  botAutoPlay: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onToggleBotPlay: () => void;
  onMakeMove: (from: string, to: string, promotion?: string) => boolean;
  onFlipBoard: () => void;
  onUndo: () => void;
  onReset: () => void;
  onThemeChange: (theme: BoardTheme) => void;
  boardContainerRef: React.RefObject<HTMLDivElement | null>;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const THEME_COLORS: Record<BoardTheme, { light: string; dark: string; label: string }> = {
  chesscom: { light: '#EBECD0', dark: '#739552', label: 'Chess.com' },
  lichess: { light: '#F0D9B5', dark: '#B58863', label: 'Lichess' },
  tournament: { light: '#E2E8F0', dark: '#334155', label: 'Turnuva' },
};

function squareToPoint(sq: string, orientation: PieceColor) {
  const file = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]);
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 8 - rank : rank - 1;
  return { x: (col + 0.5) * 100, y: (row + 0.5) * 100, col, row };
}

function formatScoreLabel(best: EngineMoveLine | undefined): string {
  if (!best) return '0.00';
  if (best.whiteMate !== null) {
    return best.whiteMate > 0 ? `+M${best.whiteMate}` : `-M${Math.abs(best.whiteMate)}`;
  }
  const cp = best.whiteCp ?? 0;
  const val = (cp / 100).toFixed(2);
  return cp > 0 ? `+${val}` : val;
}

function evalBarWhitePercent(best: EngineMoveLine | undefined): number {
  if (!best) return 50;
  if (best.whiteMate !== null) return best.whiteMate > 0 ? 96 : 4;
  const cp = best.whiteCp ?? 0;
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return Math.round(50 + (clamped / 1000) * 46);
}

export const ChessBoardSimulator: React.FC<ChessBoardSimulatorProps> = ({
  fen,
  orientation,
  theme,
  lines,
  showArrows,
  showAltArrows,
  previewMove,
  lastMove,
  botAutoPlay,
  soundEnabled,
  onToggleSound,
  onToggleBotPlay,
  onMakeMove,
  onFlipBoard,
  onUndo,
  onReset,
  onThemeChange,
  boardContainerRef,
}) => {
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSq) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSq as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSq]);

  const playSound = (isCapture: boolean) => {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isCapture ? 260 : 390, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(isCapture ? 130 : 210, ctx.currentTime + 0.07);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.085);
    } catch {
      // Ignore audio errors when autoplay blocked
    }
  };

  const handleSquareClick = (sq: string) => {
    if (selectedSq && legalTargets.has(sq)) {
      const isCapture = legalTargets.get(sq) ?? false;
      const ok = onMakeMove(selectedSq, sq, 'q');
      if (ok) playSound(isCapture);
      setSelectedSq(null);
      return;
    }

    const piece = chess.get(sq as Square);
    if (piece && piece.color === chess.turn()) {
      setSelectedSq(selectedSq === sq ? null : sq);
    } else {
      setSelectedSq(null);
    }
  };

  const board = chess.board();
  const ranks = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const cols = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const palette = THEME_COLORS[theme];

  const arrowsToDraw = useMemo(() => {
    if (!showArrows) return [];
    const list: Array<{ move: EngineMoveLine; kind: 'best' | 'alt2' | 'alt3' | 'preview' }> = [];
    if (lines[0]) list.push({ move: lines[0], kind: 'best' });
    if (showAltArrows) {
      if (lines[1]) list.push({ move: lines[1], kind: 'alt2' });
      if (lines[2]) list.push({ move: lines[2], kind: 'alt3' });
    }
    if (previewMove) {
      list.push({ move: previewMove, kind: 'preview' });
    }
    return list.reverse();
  }, [lines, showArrows, showAltArrows, previewMove]);

  const whitePct = evalBarWhitePercent(lines[0]);
  const blackPct = 100 - whitePct;
  const bestScore = formatScoreLabel(lines[0]);
  const turnText = chess.turn() === 'w' ? 'Beyaz' : 'Siyah';
  const gameStatus = chess.isCheckmate()
    ? `Şah Mat · ${chess.turn() === 'w' ? 'Siyah' : 'Beyaz'} Kazandı`
    : chess.isDraw()
      ? 'Berabere'
      : chess.inCheck()
        ? `Şah! · Sıra: ${turnText}`
        : `Sıra: ${turnText}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar above board */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
          {(['chesscom', 'lichess', 'tournament'] as BoardTheme[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onThemeChange(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                theme === key
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {THEME_COLORS[key].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleBotPlay}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              botAutoPlay
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {botAutoPlay ? 'Karşılıklı Bot: Açık' : 'Karşılıklı Bot: Kapalı'}
          </button>

          <button
            type="button"
            onClick={onFlipBoard}
            title="Tahtayı Çevir"
            aria-label="Tahtayı Çevir"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onUndo}
            title="Hamleyi Geri Al"
            aria-label="Hamleyi Geri Al"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Başlangıç Pozisyonu"
            aria-label="Başlangıç Pozisyonu"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Sesi Kapat' : 'Sesi Aç'}
            aria-label={soundEnabled ? 'Sesi Kapat' : 'Sesi Aç'}
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Eval Bar + Chessboard */}
      <div className="flex items-stretch gap-3">
        {/* Vertical Eval Bar */}
        <div
          className="w-7 rounded-lg overflow-hidden border border-slate-800 bg-slate-900 flex flex-col justify-between shrink-0 relative select-none"
          aria-label={`Değerlendirme: ${bestScore}`}
        >
          <div
            className="w-full bg-slate-950 transition-[height] duration-300 ease-out"
            style={{ height: `${orientation === 'w' ? blackPct : whitePct}%` }}
          />
          <div
            className="w-full bg-slate-100 transition-[height] duration-300 ease-out"
            style={{ height: `${orientation === 'w' ? whitePct : blackPct}%` }}
          />
          <span
            className={`absolute left-0 right-0 text-center font-mono text-[10px] font-bold px-0.5 ${
              (orientation === 'w' ? whitePct : blackPct) >= 50
                ? 'bottom-1.5 text-slate-900'
                : 'top-1.5 text-slate-100'
            }`}
          >
            {bestScore}
          </span>
        </div>

        {/* Interactive Board with DOM attributes matching Extension Detector */}
        <div
          ref={boardContainerRef}
          data-chess-board="true"
          data-orientation={orientation}
          data-fen={fen}
          className="relative w-full max-w-[540px] aspect-square rounded-lg overflow-hidden border border-slate-800 shadow-2xl select-none"
        >
          <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
            {ranks.map((rIdx, visualRow) =>
              cols.map((cIdx, visualCol) => {
                const sq = `${FILES[cIdx]}${8 - rIdx}`;
                const isLight = (rIdx + cIdx) % 2 === 0;
                const piece = board[rIdx][cIdx];
                const isSelected = selectedSq === sq;
                const isLegal = legalTargets.has(sq);
                const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
                const fenChar = piece
                  ? piece.color === 'w'
                    ? piece.type.toUpperCase()
                    : piece.type.toLowerCase()
                  : '';

                return (
                  <button
                    key={sq}
                    type="button"
                    data-square={sq}
                    data-piece={fenChar}
                    onClick={() => handleSquareClick(sq)}
                    aria-label={`Kare ${sq}`}
                    className="relative flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 cursor-pointer"
                    style={{
                      backgroundColor: isLight ? palette.light : palette.dark,
                    }}
                  >
                    {/* Last move or selection tint */}
                    {(isLastMove || isSelected) && (
                      <span
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          backgroundColor: isSelected
                            ? 'rgba(16, 185, 129, 0.42)'
                            : 'rgba(245, 158, 11, 0.28)',
                        }}
                      />
                    )}

                    {/* Rank / File coordinates */}
                    {visualCol === 0 && (
                      <span
                        className="absolute top-0.5 left-1 font-mono text-[10px] font-bold pointer-events-none"
                        style={{ color: isLight ? palette.dark : palette.light }}
                      >
                        {8 - rIdx}
                      </span>
                    )}
                    {visualRow === 7 && (
                      <span
                        className="absolute bottom-0.5 right-1 font-mono text-[10px] font-bold pointer-events-none"
                        style={{ color: isLight ? palette.dark : palette.light }}
                      >
                        {FILES[cIdx]}
                      </span>
                    )}

                    {/* Piece SVG */}
                    {piece && (
                      <div className="w-[82%] h-[82%] z-10 pointer-events-none transition-transform duration-150">
                        <ChessPieceSvg
                          type={piece.type as PieceType}
                          color={piece.color as PieceColor}
                        />
                      </div>
                    )}

                    {/* Legal move indicator */}
                    {isLegal && !piece && (
                      <span className="w-3.5 h-3.5 rounded-full bg-slate-900/30 z-20 pointer-events-none" />
                    )}
                    {isLegal && piece && (
                      <span className="absolute inset-1 rounded-full border-[3px] border-slate-900/35 z-20 pointer-events-none" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* SVG Arrow Overlay (Identical to Extension Content Script) */}
          {arrowsToDraw.length > 0 && (
            <svg
              viewBox="0 0 800 800"
              className="absolute inset-0 w-full h-full pointer-events-none z-30"
              aria-hidden="true"
            >
              <defs>
                <marker id="sim-arrow-best" markerWidth="4.2" markerHeight="4.2" refX="2.7" refY="2.1" orient="auto">
                  <polygon points="0 0.3, 3.6 2.1, 0 3.9" fill="#10b981" />
                </marker>
                <marker id="sim-arrow-alt2" markerWidth="4.2" markerHeight="4.2" refX="2.7" refY="2.1" orient="auto">
                  <polygon points="0 0.3, 3.6 2.1, 0 3.9" fill="#f59e0b" />
                </marker>
                <marker id="sim-arrow-alt3" markerWidth="4.2" markerHeight="4.2" refX="2.7" refY="2.1" orient="auto">
                  <polygon points="0 0.3, 3.6 2.1, 0 3.9" fill="#38bdf8" />
                </marker>
                <marker id="sim-arrow-preview" markerWidth="4.2" markerHeight="4.2" refX="2.7" refY="2.1" orient="auto">
                  <polygon points="0 0.3, 3.6 2.1, 0 3.9" fill="#a855f7" />
                </marker>
              </defs>

              {arrowsToDraw.map(({ move, kind }) => {
                const a = squareToPoint(move.from, orientation);
                const b = squareToPoint(move.to, orientation);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len;
                const uy = dy / len;

                const color =
                  kind === 'preview'
                    ? '#a855f7'
                    : kind === 'best'
                      ? '#10b981'
                      : kind === 'alt2'
                        ? '#f59e0b'
                        : '#38bdf8';
                const marker = `url(#sim-arrow-${kind})`;
                const strokeWidth = kind === 'best' || kind === 'preview' ? 17 : 11;
                const opacity = kind === 'best' || kind === 'preview' ? 0.92 : 0.65;

                return (
                  <g key={`${kind}-${move.uci}`}>
                    {(kind === 'best' || kind === 'preview') && (
                      <>
                        <rect
                          x={a.col * 100}
                          y={a.row * 100}
                          width="100"
                          height="100"
                          fill={color}
                          fillOpacity={kind === 'preview' ? 0.24 : 0.16}
                        />
                        <rect
                          x={b.col * 100}
                          y={b.row * 100}
                          width="100"
                          height="100"
                          fill={color}
                          fillOpacity={kind === 'preview' ? 0.24 : 0.16}
                        />
                      </>
                    )}
                    <line
                      x1={a.x + ux * 16}
                      y1={a.y + uy * 16}
                      x2={b.x - ux * 24}
                      y2={b.y - uy * 24}
                      stroke={color}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeOpacity={opacity}
                      markerEnd={marker}
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Quiet status metadata below board */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>{gameStatus}</span>
        <span className="font-mono text-slate-500 truncate max-w-[360px]" title={fen}>
          {fen}
        </span>
      </div>
    </div>
  );
};
