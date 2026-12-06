import React from 'react';
import { ScanSearch } from 'lucide-react';
import type {
  BoardTheme,
  EngineFlavor,
  EngineMoveLine,
  EngineSettings,
  TurnOverride,
} from '../types/chess';

interface ExtensionPopupPreviewProps {
  detectedSite: BoardTheme;
  turn: 'w' | 'b';
  isReady: boolean;
  loadProgress: number;
  isSearching: boolean;
  currentDepth: number;
  nps: number;
  lines: EngineMoveLine[];
  settings: EngineSettings;
  onRescan: () => void;
  onPreviewMove: (move: EngineMoveLine | null) => void;
  onPlayAlternative: (move: EngineMoveLine) => void;
  onUpdateSettings: (patch: Partial<EngineSettings>) => void;
}

function formatScore(move: EngineMoveLine | undefined): string {
  if (!move) return '0.00';
  if (move.whiteMate !== null) {
    return move.whiteMate > 0 ? `+M${move.whiteMate}` : `-M${Math.abs(move.whiteMate)}`;
  }
  const cp = move.whiteCp ?? 0;
  const val = (cp / 100).toFixed(2);
  return cp > 0 ? `+${val}` : val;
}

function evalToPercent(move: EngineMoveLine | undefined): number {
  if (!move) return 50;
  if (move.whiteMate !== null) return move.whiteMate > 0 ? 96 : 4;
  const cp = move.whiteCp ?? 0;
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return Math.round(50 + (clamped / 1000) * 46);
}

function formatNps(nps: number): string {
  if (!nps) return '';
  if (nps >= 1_000_000) return `${(nps / 1_000_000).toFixed(1)}M/sn`;
  if (nps >= 1_000) return `${Math.round(nps / 1_000)}k/sn`;
  return `${nps}/sn`;
}

const SITE_LABELS: Record<BoardTheme, string> = {
  chesscom: 'Chess.com',
  lichess: 'Lichess',
  tournament: 'Web Tahtası',
};

export const ExtensionPopupPreview: React.FC<ExtensionPopupPreviewProps> = ({
  detectedSite,
  turn,
  isReady,
  loadProgress,
  isSearching,
  currentDepth,
  nps,
  lines,
  settings,
  onRescan,
  onPreviewMove,
  onPlayAlternative,
  onUpdateSettings,
}) => {
  const best = lines[0];
  const alternatives = lines.slice(1);
  const turnLabel = turn === 'w' ? 'Beyaz' : 'Siyah';
  const engineTag = settings.flavor === 'full' ? 'Tam Güç (~3700 Elo)' : 'Hızlı Lite';

  return (
    <aside
      aria-label="Chrome Uzantı Penceresi Önizlemesi"
      className="w-full max-w-[400px] bg-[#0F172A] border border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col"
    >
      {/* Realistic Chrome Extension Popup Header */}
      <div className="px-4 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-slate-900/60">
        <div className="min-w-0">
          <div className="font-display text-base font-bold text-white tracking-tight">
            HamlePusula
          </div>
          <div className="text-xs text-slate-400 truncate mt-0.5">
            {SITE_LABELS[detectedSite]} · Sıra: {turnLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={onRescan}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ScanSearch className="w-3.5 h-3.5 text-emerald-400" />
          <span>Tahtayı Tara</span>
        </button>
      </div>

      <div className="p-4 flex flex-col gap-4">
        {/* Evaluation & Engine Depth */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-emerald-400">
              {formatScore(best)}
            </span>
            <span className="text-[11px] text-slate-400 font-mono truncate">
              {!isReady
                ? `${engineTag} yükleniyor (%${loadProgress})`
                : isSearching
                  ? `Düşünüyor · Derinlik ${currentDepth}${nps ? ` · ${formatNps(nps)}` : ''}`
                  : `SF 19 ${settings.flavor === 'full' ? 'Tam Güç' : 'Lite'} · Derinlik ${currentDepth}`}
            </span>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded overflow-hidden border border-slate-700/60">
            <div
              className="h-full bg-slate-100 transition-[width] duration-200 ease-out"
              style={{ width: `${evalToPercent(best)}%` }}
            />
          </div>
        </div>

        {/* Best Move Card */}
        <div className="bg-slate-900/90 border border-emerald-500/35 rounded-lg p-3.5">
          <div className="text-[11px] font-semibold text-emerald-400 mb-1">
            Önerilen En İyi Hamle
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-2xl font-bold text-white">
              {isSearching ? '—' : best ? best.san : '—'}
            </span>
            <span className="font-mono text-xs text-slate-300">
              {!isReady
                ? 'Motor yükleniyor'
                : isSearching
                  ? `Derinlik ${currentDepth} hesaplanıyor`
                  : best
                    ? `${best.from} → ${best.to}`
                    : 'Hamle bekleniyor'}
            </span>
          </div>
          <div className="mt-1.5 font-mono text-xs text-slate-400 truncate">
            {!isReady
              ? '95 MB Tam Güç NNUE ağı hazırlanıyor...'
              : isSearching
                ? 'En güçlü hamle netleşene kadar bekleniyor (oklar titremez)...'
                : best
                  ? best.pvSan.join(' ')
                  : 'Pozisyon taranıyor...'}
          </div>
        </div>

        {/* Alternatives List (MultiPV) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-200">
              Alternatif Hamleler
            </h3>
            <span className="text-[11px] text-slate-500">
              Üzerine gel: önizle · Tıkla: oyna
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {alternatives.length === 0 ? (
              <div className="text-xs text-slate-500 py-3">
                {settings.multiPv === 1
                  ? 'Saf En İyi Hamle modu aktif (en yüksek Elo).'
                  : isSearching
                    ? 'Alternatif varyantlar hesaplanıyor...'
                    : 'Mevcut pozisyonda başka alternatif bulunmuyor.'}
              </div>
            ) : (
              alternatives.map((alt) => (
                <button
                  key={`${alt.rank}-${alt.uci}`}
                  type="button"
                  onMouseEnter={() => onPreviewMove(alt)}
                  onMouseLeave={() => onPreviewMove(null)}
                  onClick={() => onPlayAlternative(alt)}
                  className="grid grid-cols-[26px_62px_60px_1fr] items-center gap-2 px-2.5 py-2 text-left bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-purple-500/50 rounded-lg transition-colors cursor-pointer"
                >
                  <span className="font-mono text-xs font-bold text-slate-400">
                    #{alt.rank}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-100 truncate">
                    {alt.san}
                  </span>
                  <span className="font-mono text-xs font-semibold text-amber-400">
                    {formatScore(alt)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 truncate">
                    {alt.pvSan.join(' ')}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Speed vs Think Mode Quick Selector */}
        <div className="pt-3 border-t border-slate-800 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Hız ve Düşünce Modu</span>
              <span className="font-mono text-slate-500">
                {settings.searchMode === 'fast'
                  ? '1 sn'
                  : settings.searchMode === 'balanced'
                    ? '2.5 sn'
                    : settings.searchMode === 'think'
                      ? '5 sn'
                      : '8 sn'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'fast', label: 'Hız' },
                  { id: 'balanced', label: 'Dengeli' },
                  { id: 'think', label: 'Düşünce' },
                  { id: 'grandmaster', label: 'Usta' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ searchMode: m.id })}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    settings.searchMode === m.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Motor Gücü</span>
              <select
                value={settings.flavor}
                onChange={(e) =>
                  onUpdateSettings({ flavor: e.target.value as EngineFlavor })
                }
                className="bg-slate-900 text-slate-100 border border-slate-700 rounded-md px-2 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
              >
                <option value="full">Tam Güç</option>
                <option value="lite">Hızlı Lite</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Alternatif</span>
              <select
                value={settings.multiPv}
                onChange={(e) =>
                  onUpdateSettings({ multiPv: Number(e.target.value) })
                }
                className="bg-slate-900 text-slate-100 border border-slate-700 rounded-md px-2 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
              >
                <option value={1}>1 (Saf)</option>
                <option value={3}>3 Varyant</option>
                <option value={4}>4 Varyant</option>
                <option value={5}>5 Varyant</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Sıra</span>
              <select
                value={settings.turnOverride}
                onChange={(e) =>
                  onUpdateSettings({ turnOverride: e.target.value as TurnOverride })
                }
                className="bg-slate-900 text-slate-100 border border-slate-700 rounded-md px-2 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
              >
                <option value="auto">Otomatik</option>
                <option value="w">Beyaz</option>
                <option value="b">Siyah</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showArrows}
                onChange={(e) => onUpdateSettings({ showArrows: e.target.checked })}
                className="accent-emerald-500 rounded"
              />
              <span>Tahta Okları</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showAltArrows}
                onChange={(e) => onUpdateSettings({ showAltArrows: e.target.checked })}
                className="accent-amber-500 rounded"
              />
              <span>Alternatif Okları</span>
            </label>
          </div>
        </div>
      </div>
    </aside>
  );
};
