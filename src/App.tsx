import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Download } from 'lucide-react';
import { ChessBoardSimulator } from './components/ChessBoardSimulator';
import { ExtensionInstallSection } from './components/ExtensionInstallSection';
import { ExtensionPopupPreview } from './components/ExtensionPopupPreview';
import { useStockfish } from './engine/useStockfish';
import type {
  BoardTheme,
  EngineMoveLine,
  EngineSettings,
  PieceColor,
  PositionPreset,
} from './types/chess';
import { downloadExtensionZip } from './utils/exportExtensionZip';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const PRESETS: PositionPreset[] = [
  {
    id: 'start',
    label: 'Başlangıç',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    description: 'Standart açılış tahtası',
  },
  {
    id: 'ruy-lopez',
    label: 'İspanyol Açılışı',
    fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    description: '1. e4 e5 2. Nf3 Nc6 3. Bb5',
  },
  {
    id: 'sicilian',
    label: 'Sicilya Savunması',
    fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2',
    description: '1. e4 c5 sonrası keskin hatlar',
  },
  {
    id: 'queens-gambit',
    label: 'Vezir Gambiti',
    fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq c3 0 2',
    description: '1. d4 d5 2. c4',
  },
  {
    id: 'tactic-mate',
    label: 'Taktik Mat Konumu',
    fen: 'r1b2rk1/pp1p1ppp/2n1pq2/2b5/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 8',
    description: 'Orta oyun taktik kombinasyonları',
  },
];

function applyTurnOverride(fen: string, override: EngineSettings['turnOverride']): string {
  if (override === 'auto') return fen;
  const parts = fen.split(/\s+/);
  if (parts.length >= 2) {
    parts[1] = override;
    return parts.join(' ');
  }
  return fen;
}

function scanRenderedDomPlacement(container: HTMLDivElement | null): string | null {
  if (!container) return null;
  const squares = container.querySelectorAll<HTMLElement>('[data-square]');
  if (squares.length !== 64) return null;

  const grid: (string | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
  squares.forEach((sqEl) => {
    const sq = sqEl.getAttribute('data-square');
    const piece = sqEl.getAttribute('data-piece');
    if (sq && piece && /^[a-h][1-8]$/.test(sq)) {
      const col = FILES.indexOf(sq[0]);
      const rank = Number(sq[1]);
      grid[8 - rank][col] = piece;
    }
  });

  return grid
    .map((row) => {
      let str = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) empty++;
        else {
          if (empty > 0) {
            str += String(empty);
            empty = 0;
          }
          str += cell;
        }
      }
      if (empty > 0) str += String(empty);
      return str;
    })
    .join('/');
}

export default function App() {
  const chessRef = useRef<Chess>(new Chess());
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const botMoveTimerRef = useRef<number | null>(null);

  const [fen, setFen] = useState<string>(chessRef.current.fen());
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [theme, setTheme] = useState<BoardTheme>('chesscom');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [previewMove, setPreviewMove] = useState<EngineMoveLine | null>(null);
  const [botAutoPlay, setBotAutoPlay] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fenInput, setFenInput] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [settings, setSettings] = useState<EngineSettings>({
    flavor: 'full',
    searchMode: 'balanced',
    multiPv: 3,
    hashMb: 128,
    showArrows: true,
    showAltArrows: true,
    turnOverride: 'auto',
  });

  const {
    isReady,
    loadProgress,
    isSearching,
    isFinal,
    analyzedFen,
    currentDepth,
    nps,
    lines,
    error: engineError,
    analyzeFen,
  } = useStockfish(settings.flavor);

  const effectiveFen = applyTurnOverride(fen, settings.turnOverride);
  const effectiveTurn: PieceColor = effectiveFen.split(/\s+/)[1] === 'b' ? 'b' : 'w';

  useEffect(() => {
    const chess = new Chess(effectiveFen);
    if (!chess.isGameOver()) {
      analyzeFen(effectiveFen, settings.searchMode, settings.multiPv, settings.hashMb);
    }
  }, [effectiveFen, settings.searchMode, settings.multiPv, settings.hashMb, analyzeFen]);

  // Bot auto-reply ONLY once Stockfish finishes searching the exact current FEN
  useEffect(() => {
    if (botMoveTimerRef.current) {
      window.clearTimeout(botMoveTimerRef.current);
      botMoveTimerRef.current = null;
    }
    if (!botAutoPlay || isSearching || !isFinal || analyzedFen !== effectiveFen || lines.length === 0) {
      return;
    }

    const currentTurn = chessRef.current.turn();
    const botColor: PieceColor = orientation === 'w' ? 'b' : 'w';
    if (currentTurn !== botColor || chessRef.current.isGameOver()) return;

    const topMove = lines[0];
    if (!topMove) return;

    botMoveTimerRef.current = window.setTimeout(() => {
      try {
        const res = chessRef.current.move({
          from: topMove.from,
          to: topMove.to,
          promotion: topMove.promotion || 'q',
        });
        if (res) {
          setLastMove({ from: res.from, to: res.to });
          setFen(chessRef.current.fen());
          setPreviewMove(null);
        }
      } catch {
        // Ignore if board changed concurrently
      }
    }, 520);

    return () => {
      if (botMoveTimerRef.current) {
        window.clearTimeout(botMoveTimerRef.current);
        botMoveTimerRef.current = null;
      }
    };
  }, [botAutoPlay, isSearching, isFinal, analyzedFen, effectiveFen, lines, orientation]);

  const handleMakeMove = useCallback((from: string, to: string, promotion = 'q'): boolean => {
    try {
      const moved = chessRef.current.move({ from, to, promotion });
      if (!moved) return false;
      setLastMove({ from: moved.from, to: moved.to });
      setPreviewMove(null);
      setFen(chessRef.current.fen());
      return true;
    } catch {
      return false;
    }
  }, []);

  const handlePlayAlternative = useCallback(
    (move: EngineMoveLine) => {
      handleMakeMove(move.from, move.to, move.promotion || 'q');
    },
    [handleMakeMove]
  );

  const handleUndo = () => {
    if (botMoveTimerRef.current) {
      window.clearTimeout(botMoveTimerRef.current);
      botMoveTimerRef.current = null;
    }
    chessRef.current.undo();
    const history = chessRef.current.history({ verbose: true });
    const prev = history[history.length - 1];
    setLastMove(prev ? { from: prev.from, to: prev.to } : null);
    setPreviewMove(null);
    setFen(chessRef.current.fen());
  };

  const handleReset = () => {
    loadPresetFen(PRESETS[0].fen);
  };

  const loadPresetFen = (targetFen: string) => {
    if (botMoveTimerRef.current) {
      window.clearTimeout(botMoveTimerRef.current);
      botMoveTimerRef.current = null;
    }
    try {
      chessRef.current = new Chess(targetFen);
      setLastMove(null);
      setPreviewMove(null);
      setFenError(null);
      setFen(chessRef.current.fen());
    } catch {
      setFenError('Geçersiz FEN formatı.');
    }
  };

  const handleApplyCustomFen = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fenInput.trim()) return;
    loadPresetFen(fenInput.trim());
  };

  const handleRescanDom = () => {
    const placement = scanRenderedDomPlacement(boardContainerRef.current);
    if (!placement) {
      setScanNotice('Ekranda tahta algılanamadı.');
      return;
    }
    const parts = effectiveFen.split(/\s+/);
    const reconstructedFen = `${placement} ${parts[1] || 'w'} ${parts[2] || '-'} ${parts[3] || '-'} 0 1`;
    setScanNotice('Ekrandaki 64 kare DOM üzerinden tarandı ve Stockfish 19 Tam Güç ile analiz edildi.');
    analyzeFen(reconstructedFen, settings.searchMode, settings.multiPv, settings.hashMb);
    window.setTimeout(() => setScanNotice(null), 3500);
  };

  const handleDownloadZip = async (liteOnly = false) => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadExtensionZip(liteOnly);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'ZIP paketi oluşturulamadı.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-[#0B1120]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1200px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#simulator"
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            HamlePusula
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#simulator"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Canlı Simülatör
            </a>
            <a
              href="#uzanti-penceresi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Uzantı Penceresi
            </a>
            <a
              href="#kurulum-rehberi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Kurulum Rehberi
            </a>
            <a
              href="#uzanti-dosyalari"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Uzantı Dosyaları
            </a>
          </nav>

          <button
            type="button"
            onClick={() => handleDownloadZip(false)}
            disabled={isDownloading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloading ? 'Hazırlanıyor...' : 'Uzantıyı İndir (.zip)'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col gap-16">
        {/* Focused Workspace Header + Live Simulator & Extension Popup */}
        <section id="simulator" className="scroll-mt-24 flex flex-col gap-8">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight [text-wrap:balance]">
              Tam Güç Stockfish 19 NNUE Satranç Uzantısı
            </h1>
            <p className="mt-3 text-base text-slate-400 leading-relaxed">
              Chess.com ve Lichess tahtalarını otomatik algılar; yaklaşık 3700 Elo gücündeki tam NNUE ağı ile en iyi hamleyi tahtada okla, alternatif varyantları ise uzantı penceresinde gösterir.
            </p>
          </div>

          {downloadError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-sm text-red-200">
              İndirme hatası: {downloadError}
            </div>
          )}
          {engineError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-sm text-red-200">
              Motor hatası: {engineError}
            </div>
          )}
          {scanNotice && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-800 text-sm text-emerald-200">
              {scanNotice}
            </div>
          )}

          {/* 2-Column Interactive Simulator & Realistic Extension Window */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] items-start gap-8">
            <div className="flex flex-col gap-5">
              <ChessBoardSimulator
                fen={effectiveFen}
                orientation={orientation}
                theme={theme}
                lines={lines}
                showArrows={settings.showArrows}
                showAltArrows={settings.showAltArrows}
                previewMove={previewMove}
                lastMove={lastMove}
                botAutoPlay={botAutoPlay}
                soundEnabled={soundEnabled}
                onToggleSound={() => setSoundEnabled((s) => !s)}
                onToggleBotPlay={() => setBotAutoPlay((b) => !b)}
                onMakeMove={handleMakeMove}
                onFlipBoard={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                onUndo={handleUndo}
                onReset={handleReset}
                onThemeChange={setTheme}
                boardContainerRef={boardContainerRef}
              />

              {/* Preset Positions & Custom FEN */}
              <div className="flex flex-col gap-3 pt-2 border-t border-slate-800/80">
                <div className="flex flex-wrap items-center gap-2">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => loadPresetFen(preset.fen)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleApplyCustomFen} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={fenInput}
                    onChange={(e) => setFenInput(e.target.value)}
                    placeholder="Özel FEN yapıştırın (ör. rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1)"
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    FEN Yükle
                  </button>
                </form>
                {fenError && <p className="text-xs text-red-400">{fenError}</p>}
              </div>
            </div>

            {/* Right Column: Extension Popup Window */}
            <div id="uzanti-penceresi" className="scroll-mt-24 flex flex-col gap-3">
              <div className="flex items-baseline justify-between text-xs text-slate-400">
                <span>Chrome Uzantı Penceresi (Canlı Stockfish 19)</span>
                <span>MultiPV: {settings.multiPv}</span>
              </div>
              <ExtensionPopupPreview
                detectedSite={theme}
                turn={effectiveTurn}
                isReady={isReady}
                loadProgress={loadProgress}
                isSearching={isSearching}
                currentDepth={currentDepth}
                nps={nps}
                lines={lines}
                settings={settings}
                onRescan={handleRescanDom}
                onPreviewMove={setPreviewMove}
                onPlayAlternative={handlePlayAlternative}
                onUpdateSettings={(patch) =>
                  setSettings((prev) => ({ ...prev, ...patch }))
                }
              />
            </div>
          </div>
        </section>

        {/* Install Guide & Source Code Inspector */}
        <ExtensionInstallSection
          isDownloading={isDownloading}
          onDownloadZip={handleDownloadZip}
        />
      </main>

      <footer className="border-t border-slate-800/80 mt-12">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>HamlePusula · Stockfish 19 NNUE (GPLv3) WebAssembly Motoru</span>
          <span>Chess.com · Lichess · Manifest V3 Chrome Uzantısı</span>
        </div>
      </footer>
    </div>
  );
}
