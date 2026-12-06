import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { EngineFlavor, EngineMoveLine, PieceColor, SearchMode } from '../types/chess';
import { loadFullStockfishWasm } from '../utils/loadFullWasm';

interface EngineJob {
  id: number;
  fen: string;
  turn: PieceColor;
  searchMode: SearchMode;
  multiPv: number;
  hashMb: number;
}

interface UseStockfishResult {
  isReady: boolean;
  loadProgress: number;
  isSearching: boolean;
  isFinal: boolean;
  analyzedFen: string;
  currentDepth: number;
  nps: number;
  lines: EngineMoveLine[];
  error: string | null;
  analyzeFen: (fen: string, searchMode: SearchMode, multiPv: number, hashMb?: number) => void;
  stop: () => void;
}

function uciLineToSan(fen: string, uciMoves: string[], maxLen = 6): string[] {
  try {
    const chess = new Chess(fen);
    const out: string[] = [];
    for (let i = 0; i < Math.min(uciMoves.length, maxLen); i++) {
      const uci = uciMoves[i];
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length >= 5 ? uci[4] : undefined;
      const moved = chess.move({ from, to, promotion });
      if (!moved) break;
      out.push(moved.san);
    }
    return out;
  } catch {
    return uciMoves.slice(0, maxLen);
  }
}

function searchModeToGoCommand(mode: SearchMode): string {
  switch (mode) {
    case 'fast':
      return 'go movetime 1000';
    case 'balanced':
      return 'go movetime 2500';
    case 'think':
      return 'go movetime 5000';
    case 'grandmaster':
      return 'go movetime 8000';
  }
}

export function useStockfish(flavor: EngineFlavor): UseStockfishResult {
  const workerRef = useRef<Worker | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const isReadyRef = useRef(false);
  const jobIdCounterRef = useRef(0);
  const activeJobRef = useRef<EngineJob | null>(null);
  const pendingJobRef = useRef<EngineJob | null>(null);
  const linesMapRef = useRef<Record<number, EngineMoveLine>>({});
  const configuredHashRef = useRef<number>(0);

  const [isReady, setIsReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [isFinal, setIsFinal] = useState(false);
  const [analyzedFen, setAnalyzedFen] = useState('');
  const [currentDepth, setCurrentDepth] = useState(0);
  const [nps, setNps] = useState(0);
  const [lines, setLines] = useState<EngineMoveLine[]>([]);
  const [error, setError] = useState<string | null>(null);

  const dispatchJob = useCallback((job: EngineJob) => {
    const worker = workerRef.current;
    if (!worker) return;
    if (!isReadyRef.current) {
      pendingJobRef.current = job;
      return;
    }
    if (activeJobRef.current) {
      pendingJobRef.current = job;
      worker.postMessage('stop');
      return;
    }

    activeJobRef.current = job;
    linesMapRef.current = {};
    setCurrentDepth(0);
    setNps(0);
    setLines([]);
    setIsFinal(false);
    setAnalyzedFen(job.fen);
    setIsSearching(true);

    if (configuredHashRef.current !== job.hashMb) {
      configuredHashRef.current = job.hashMb;
      worker.postMessage(`setoption name Hash value ${job.hashMb}`);
    }
    worker.postMessage(`setoption name MultiPV value ${Math.max(1, Math.min(5, job.multiPv))}`);
    worker.postMessage(`position fen ${job.fen}`);
    worker.postMessage(searchModeToGoCommand(job.searchMode));
  }, []);

  useEffect(() => {
    let terminated = false;
    isReadyRef.current = false;
    activeJobRef.current = null;
    configuredHashRef.current = 0;
    setIsReady(false);
    setLoadProgress(flavor === 'lite' ? 100 : 0);
    setIsSearching(false);
    setIsFinal(false);
    setLines([]);
    setError(null);

    async function bootWorker() {
      try {
        let workerUrl = '/engine/stockfish-19-lite-single.js';
        if (flavor === 'full') {
          const wasmBytes = await loadFullStockfishWasm((pct) => {
            if (!terminated) setLoadProgress(pct);
          });
          if (terminated) return;
          const copy = new Uint8Array(wasmBytes.byteLength);
          copy.set(wasmBytes);
          const blob = new Blob([copy.buffer], { type: 'application/wasm' });
          const blobUrl = URL.createObjectURL(blob);
          blobUrlRef.current = blobUrl;
          workerUrl = `/engine/stockfish-19-single.js#${encodeURIComponent(blobUrl)}`;
        }

        if (terminated) return;
        const worker = new Worker(workerUrl);
        workerRef.current = worker;

        worker.onmessage = (event: MessageEvent<string>) => {
          if (terminated) return;
          const line = typeof event.data === 'string' ? event.data : String(event.data || '');

          if (line === 'uciok') {
            worker.postMessage('setoption name Skill Level value 20');
            worker.postMessage('setoption name UCI_LimitStrength value false');
            worker.postMessage('setoption name Move Overhead value 10');
            worker.postMessage('setoption name Hash value 128');
            configuredHashRef.current = 128;
            worker.postMessage('isready');
            return;
          }

          if (line === 'readyok') {
            isReadyRef.current = true;
            setIsReady(true);
            setLoadProgress(100);
            if (pendingJobRef.current) {
              const next = pendingJobRef.current;
              pendingJobRef.current = null;
              dispatchJob(next);
            }
            return;
          }

          if (line.startsWith('info ') && activeJobRef.current && !pendingJobRef.current) {
            if (!line.includes(' pv ')) return;
            if (/\b(upperbound|lowerbound)\b/.test(line)) return;

            const job = activeJobRef.current;
            const depthMatch = line.match(/\bdepth\s+(\d+)/);
            const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
            const npsMatch = line.match(/\bnps\s+(\d+)/);
            const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
            const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
            const pvMatch = line.match(/\bpv\s+(.+)$/);

            if (!pvMatch) return;

            const depth = depthMatch ? Number(depthMatch[1]) : 1;
            const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
            const lineNps = npsMatch ? Number(npsMatch[1]) : 0;
            const pvUci = pvMatch[1].trim().split(/\s+/);
            const uci = pvUci[0];
            if (!uci || uci.length < 4) return;

            let scoreType: 'cp' | 'mate' = 'cp';
            let scoreValue = 0;
            if (mateMatch) {
              scoreType = 'mate';
              scoreValue = Number(mateMatch[1]);
            } else if (cpMatch) {
              scoreType = 'cp';
              scoreValue = Number(cpMatch[1]);
            }

            const mult = job.turn === 'b' ? -1 : 1;
            const whiteCp = scoreType === 'cp' ? scoreValue * mult : null;
            const whiteMate = scoreType === 'mate' ? scoreValue * mult : null;

            const pvSan = uciLineToSan(job.fen, pvUci, 6);
            const san = pvSan[0] || uci;

            linesMapRef.current[multipv] = {
              rank: multipv,
              uci,
              san,
              from: uci.slice(0, 2),
              to: uci.slice(2, 4),
              promotion: uci.slice(4) || '',
              depth,
              nps: lineNps,
              scoreType,
              scoreValue,
              whiteCp,
              whiteMate,
              pvSan,
              pvUci: pvUci.slice(0, 6),
            };

            // Update only depth & nps live; lock arrows & candidate list once thinking finishes (bestmove)
            setCurrentDepth((prev) => Math.max(prev, depth));
            if (lineNps > 0) setNps(lineNps);
            return;
          }

          if (line.startsWith('bestmove ')) {
            const finishedJob = activeJobRef.current;
            const queuedNext = pendingJobRef.current;

            if (finishedJob && !queuedNext) {
              const bmMatch = line.match(/^bestmove\s+(\S+)/);
              const bestUci = bmMatch ? bmMatch[1] : null;

              if (bestUci && bestUci !== '(none)') {
                const currentTop = linesMapRef.current[1];
                if (!currentTop || currentTop.uci !== bestUci) {
                  const matching = Object.values(linesMapRef.current).find((l) => l.uci === bestUci);
                  if (matching) {
                    linesMapRef.current[1] = { ...matching, rank: 1 };
                  } else {
                    const pvSan = uciLineToSan(finishedJob.fen, [bestUci], 1);
                    linesMapRef.current[1] = {
                      rank: 1,
                      uci: bestUci,
                      san: pvSan[0] || bestUci,
                      from: bestUci.slice(0, 2),
                      to: bestUci.slice(2, 4),
                      promotion: bestUci.slice(4) || '',
                      depth: currentTop?.depth || 1,
                      nps: currentTop?.nps || 0,
                      scoreType: currentTop?.scoreType || 'cp',
                      scoreValue: currentTop?.scoreValue || 0,
                      whiteCp: currentTop?.whiteCp ?? 0,
                      whiteMate: currentTop?.whiteMate ?? null,
                      pvSan,
                      pvUci: [bestUci],
                    };
                  }
                }
              }

              const sorted = Object.values(linesMapRef.current)
                .filter((item) => item.rank <= finishedJob.multiPv)
                .sort((a, b) => a.rank - b.rank);

              setLines(sorted);
              setIsFinal(true);
            }

            activeJobRef.current = null;
            setIsSearching(false);

            if (queuedNext) {
              pendingJobRef.current = null;
              dispatchJob(queuedNext);
            }
          }
        };

        worker.onerror = (err) => {
          setError(err.message || 'Stockfish motoru başlatılamadı.');
          setIsSearching(false);
        };

        worker.postMessage('uci');
      } catch (e) {
        if (!terminated) {
          setError(e instanceof Error ? e.message : 'Stockfish WASM yüklenemedi.');
        }
      }
    }

    bootWorker();

    return () => {
      terminated = true;
      if (workerRef.current) {
        try {
          workerRef.current.postMessage('quit');
        } catch {
          // Ignore
        }
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [flavor, dispatchJob]);

  const analyzeFen = useCallback(
    (fen: string, searchMode: SearchMode, multiPv: number, hashMb = 128) => {
      const turn: PieceColor = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      jobIdCounterRef.current += 1;
      dispatchJob({
        id: jobIdCounterRef.current,
        fen,
        turn,
        searchMode,
        multiPv,
        hashMb,
      });
    },
    [dispatchJob]
  );

  const stop = useCallback(() => {
    pendingJobRef.current = null;
    if (workerRef.current && activeJobRef.current) {
      workerRef.current.postMessage('stop');
    }
  }, []);

  return {
    isReady,
    loadProgress,
    isSearching,
    isFinal,
    analyzedFen,
    currentDepth,
    nps,
    lines,
    error,
    analyzeFen,
    stop,
  };
}
