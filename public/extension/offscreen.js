/* HamlePusula — Offscreen Stockfish 19 WASM Engine Host (Full & Lite NNUE) */
let worker = null;
let currentFlavor = 'full';
let engineReady = false;
let currentJob = null;
let pendingJob = null;
let pvLines = {};
let currentDepth = 0;

function searchModeToGo(mode) {
  switch (mode) {
    case 'fast':
      return 'go movetime 1000';
    case 'balanced':
      return 'go movetime 2500';
    case 'think':
      return 'go movetime 5000';
    case 'grandmaster':
      return 'go movetime 8000';
    default:
      return 'go movetime 2500';
  }
}

function initStockfish(flavor) {
  const targetFlavor = flavor === 'lite' ? 'lite' : 'full';
  if (worker && currentFlavor === targetFlavor) return;

  if (worker) {
    try {
      worker.postMessage('quit');
      worker.terminate();
    } catch {
      // Ignore
    }
    worker = null;
    engineReady = false;
  }

  currentFlavor = targetFlavor;
  const relPath =
    targetFlavor === 'full'
      ? 'engine/stockfish-19-single.js'
      : 'engine/stockfish-19-lite-single.js';
  const workerUrl = chrome.runtime.getURL(relPath);
  worker = new Worker(workerUrl);

  worker.onmessage = (event) => {
    const line = typeof event.data === 'string' ? event.data : String(event.data || '');
    if (line === 'uciok') {
      worker.postMessage('setoption name Skill Level value 20');
      worker.postMessage('setoption name UCI_LimitStrength value false');
      worker.postMessage('setoption name Move Overhead value 10');
      worker.postMessage('setoption name Hash value 128');
      worker.postMessage('isready');
    } else if (line === 'readyok') {
      engineReady = true;
      if (pendingJob) {
        const job = pendingJob;
        pendingJob = null;
        startSearch(job);
      }
    } else if (line.startsWith('info ') && currentJob && !pendingJob) {
      parseInfoLine(line);
    } else if (line.startsWith('bestmove ') && currentJob) {
      const finishedJob = currentJob;
      const queuedNext = pendingJob;

      if (!queuedNext) {
        const bm = line.match(/^bestmove\s+(\S+)/);
        const bestUci = bm ? bm[1] : null;
        if (bestUci && bestUci !== '(none)') {
          const top = pvLines[1];
          if (!top || top.move !== bestUci) {
            const matched = Object.values(pvLines).find((m) => m.move === bestUci);
            if (matched) {
              pvLines[1] = { ...matched, rank: 1 };
            }
          }
        }
        broadcastFinal(finishedJob);
      }

      currentJob = null;
      if (queuedNext) {
        pendingJob = null;
        startSearch(queuedNext);
      }
    }
  };

  worker.postMessage('uci');
}

function parseInfoLine(line) {
  if (!line.includes(' pv ')) return;
  if (/\b(upperbound|lowerbound)\b/.test(line)) return;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const scoreCpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const scoreMateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!pvMatch) return;

  const depth = depthMatch ? Number(depthMatch[1]) : currentDepth;
  const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
  const pvTokens = pvMatch[1].trim().split(/\s+/);
  const bestUci = pvTokens[0];
  if (!bestUci || bestUci.length < 4) return;

  let scoreType = 'cp';
  let scoreValue = 0;
  if (scoreMateMatch) {
    scoreType = 'mate';
    scoreValue = Number(scoreMateMatch[1]);
  } else if (scoreCpMatch) {
    scoreType = 'cp';
    scoreValue = Number(scoreCpMatch[1]);
  }

  const sideMultiplier = currentJob.turn === 'b' ? -1 : 1;
  const whiteCp = scoreType === 'cp' ? scoreValue * sideMultiplier : null;
  const whiteMate = scoreType === 'mate' ? scoreValue * sideMultiplier : null;

  if (depth > currentDepth) {
    currentDepth = depth;
    chrome.runtime.sendMessage({
      type: 'ENGINE_PROGRESS',
      payload: {
        tabId: currentJob.tabId,
        fen: currentJob.fen,
        depth: currentDepth,
        flavor: currentFlavor,
      },
    });
  }

  pvLines[multipv] = {
    rank: multipv,
    move: bestUci,
    from: bestUci.slice(0, 2),
    to: bestUci.slice(2, 4),
    promotion: bestUci.slice(4) || '',
    depth,
    scoreType,
    scoreValue,
    whiteCp,
    whiteMate,
    pv: pvTokens.slice(0, 8),
  };
}

function broadcastFinal(job) {
  const maxPv = Math.max(1, Math.min(5, Number(job.multiPv) || 3));
  const moves = Object.values(pvLines)
    .filter((m) => m.rank <= maxPv)
    .sort((a, b) => a.rank - b.rank);

  chrome.runtime.sendMessage({
    type: 'ENGINE_ANALYSIS',
    payload: {
      tabId: job.tabId,
      fen: job.fen,
      depth: currentDepth,
      isFinal: true,
      flavor: currentFlavor,
      moves,
    },
  });
}

function startSearch(job) {
  initStockfish(job.flavor || 'full');
  if (!engineReady) {
    pendingJob = job;
    return;
  }
  if (currentJob) {
    if (currentJob.fen === job.fen && currentJob.searchMode === job.searchMode && currentJob.multiPv === job.multiPv) {
      return;
    }
    pendingJob = job;
    worker.postMessage('stop');
    return;
  }
  currentJob = job;
  pvLines = {};
  currentDepth = 0;
  const multiPv = Math.max(1, Math.min(5, Number(job.multiPv) || 3));

  worker.postMessage(`setoption name MultiPV value ${multiPv}`);
  worker.postMessage(`position fen ${job.fen}`);
  worker.postMessage(searchModeToGo(job.searchMode));
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'ANALYZE_FEN') {
    startSearch(msg.payload);
    sendResponse({ ok: true });
  } else if (msg.type === 'STOP_ENGINE') {
    pendingJob = null;
    if (worker) worker.postMessage('stop');
    sendResponse({ ok: true });
  }
});

initStockfish('full');
