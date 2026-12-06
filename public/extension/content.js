/* HamlePusula — Content Script: DOM Chessboard Detector & SVG Move Arrow Overlay */
(function () {
  if (window.__hamlePusulaInjected) return;
  window.__hamlePusulaInjected = true;

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const OVERLAY_ID = 'hamlepusula-board-overlay';

  let state = {
    site: 'unknown',
    boardEl: null,
    orientation: 'w',
    turn: 'w',
    lastPlacement: '',
    lastFen: '',
    showArrows: true,
    showAltArrows: true,
    moves: [],
    previewMove: null,
  };

  let scanTimer = null;
  let resizeObserver = null;

  /* ------------------ Piece & Board Detection ------------------ */

  function findChessBoard() {
    const chessComBoard =
      document.querySelector('wc-chess-board') ||
      document.querySelector('chess-board') ||
      document.querySelector('.board-layout-chessboard .board');
    if (chessComBoard && isVisibleBox(chessComBoard)) {
      return { el: chessComBoard, site: 'Chess.com' };
    }

    const lichessBoard = document.querySelector('cg-board');
    if (lichessBoard && isVisibleBox(lichessBoard)) {
      return { el: lichessBoard, site: 'Lichess' };
    }

    const genericBoard =
      document.querySelector('[data-chess-board]') ||
      document.querySelector('[data-fen]');
    if (genericBoard && isVisibleBox(genericBoard)) {
      return { el: genericBoard, site: 'Web Tahtası' };
    }

    return null;
  }

  function isVisibleBox(el) {
    const rect = el.getBoundingClientRect();
    return rect.width >= 160 && rect.height >= 160;
  }

  function emptyGrid() {
    return Array.from({ length: 8 }, () => Array(8).fill(null));
  }

  function isValidPlacement(placement) {
    if (!placement || placement === '8/8/8/8/8/8/8/8') return false;
    let whiteKings = 0;
    let blackKings = 0;
    for (const ch of placement) {
      if (ch === 'K') whiteKings++;
      else if (ch === 'k') blackKings++;
    }
    return whiteKings === 1 && blackKings === 1;
  }

  function mapChessComPiece(clsList) {
    for (const cls of clsList) {
      if (/^[wb][pnbrqk]$/.test(cls)) {
        return cls[0] === 'w' ? cls[1].toUpperCase() : cls[1].toLowerCase();
      }
    }
    return null;
  }

  function mapLichessPiece(clsList) {
    let color = null;
    let role = null;
    for (const cls of clsList) {
      if (cls === 'white') color = 'w';
      else if (cls === 'black') color = 'b';
      else if (cls === 'pawn') role = 'p';
      else if (cls === 'knight') role = 'n';
      else if (cls === 'bishop') role = 'b';
      else if (cls === 'rook') role = 'r';
      else if (cls === 'queen') role = 'q';
      else if (cls === 'king') role = 'k';
    }
    if (!color || !role) return null;
    return color === 'w' ? role.toUpperCase() : role.toLowerCase();
  }

  function detectClockTurn(site, orientation) {
    if (site === 'Chess.com') {
      const bottomActive = document.querySelector('.clock-bottom.clock-player-turn');
      const topActive = document.querySelector('.clock-top.clock-player-turn');
      if (bottomActive) return orientation;
      if (topActive) return orientation === 'w' ? 'b' : 'w';
    } else if (site === 'Lichess') {
      const bottomRunning = document.querySelector('.rclock-bottom.running');
      const topRunning = document.querySelector('.rclock-top.running');
      if (bottomRunning) return orientation;
      if (topRunning) return orientation === 'w' ? 'b' : 'w';
    }
    return null;
  }

  function extractBoardState(detected) {
    const { el, site } = detected;

    const directFen = el.getAttribute('data-fen');
    if (directFen) {
      const orientation = el.getAttribute('data-orientation') === 'b' ? 'b' : 'w';
      const parts = directFen.trim().split(/\s+/);
      return {
        site,
        orientation,
        placement: parts[0],
        fen: directFen,
        detectedTurn: parts[1] === 'b' ? 'b' : 'w',
      };
    }

    const grid = emptyGrid();
    let orientation = 'w';

    if (site === 'Chess.com') {
      if (
        el.classList.contains('flipped') ||
        el.closest('.flipped') ||
        el.getAttribute('flipped') === 'true'
      ) {
        orientation = 'b';
      } else {
        const coord = el.querySelector('.coordinate-light, .coordinate-dark, text');
        if (coord && coord.textContent && coord.textContent.trim() === '1') {
          const rect = el.getBoundingClientRect();
          const cRect = coord.getBoundingClientRect();
          if (cRect.top < rect.top + rect.height * 0.25 && cRect.textContent?.trim() === '1') {
            orientation = 'b';
          }
        }
      }

      const pieces = el.querySelectorAll('.piece');
      for (const p of pieces) {
        if (p.classList.contains('dragging')) return null;
        const fenChar = mapChessComPiece(p.classList);
        if (!fenChar) continue;
        let file = -1;
        let rank = -1;
        for (const cls of p.classList) {
          const m = cls.match(/^square-(\d)(\d)$/);
          if (m) {
            file = Number(m[1]) - 1;
            rank = Number(m[2]);
            break;
          }
        }
        if (file >= 0 && file < 8 && rank >= 1 && rank <= 8) {
          grid[8 - rank][file] = fenChar;
        }
      }
    } else if (site === 'Lichess') {
      const wrap = el.closest('.cg-wrap');
      if (wrap && wrap.classList.contains('orientation-black')) {
        orientation = 'b';
      }
      const boardRect = el.getBoundingClientRect();
      const sqSize = boardRect.width / 8;
      if (sqSize > 0) {
        const pieces = el.querySelectorAll('piece');
        for (const p of pieces) {
          if (p.classList.contains('ghost')) continue;
          if (p.classList.contains('dragging')) return null;
          const fenChar = mapLichessPiece(p.classList);
          if (!fenChar) continue;
          const pRect = p.getBoundingClientRect();
          const cx = pRect.left + pRect.width / 2 - boardRect.left;
          const cy = pRect.top + pRect.height / 2 - boardRect.top;
          const colVisual = Math.floor(cx / sqSize);
          const rowVisual = Math.floor(cy / sqSize);
          if (colVisual < 0 || colVisual > 7 || rowVisual < 0 || rowVisual > 7) continue;
          const file = orientation === 'w' ? colVisual : 7 - colVisual;
          const rankIdx = orientation === 'w' ? rowVisual : 7 - rowVisual;
          grid[rankIdx][file] = fenChar;
        }
      }
    } else {
      const squares = el.querySelectorAll('[data-square]');
      for (const sqEl of squares) {
        const sq = sqEl.getAttribute('data-square');
        const piece = sqEl.getAttribute('data-piece');
        if (sq && piece && /^[a-h][1-8]$/.test(sq)) {
          const file = FILES.indexOf(sq[0]);
          const rank = Number(sq[1]);
          grid[8 - rank][file] = piece;
        }
      }
    }

    const placement = gridToPlacement(grid);
    const clockTurn = detectClockTurn(site, orientation);
    return {
      site,
      orientation,
      placement,
      fen: null,
      detectedTurn: clockTurn,
    };
  }

  function gridToPlacement(grid) {
    return grid
      .map((row) => {
        let out = '';
        let empty = 0;
        for (const cell of row) {
          if (!cell) {
            empty++;
          } else {
            if (empty > 0) {
              out += String(empty);
              empty = 0;
            }
            out += cell;
          }
        }
        if (empty > 0) out += String(empty);
        return out;
      })
      .join('/');
  }

  function countPiecesChanged(prevPlacement, nextPlacement) {
    if (!prevPlacement) return null;
    const expand = (pl) =>
      pl
        .split('/')
        .map((r) => r.replace(/[1-8]/g, (n) => '.'.repeat(Number(n))))
        .join('');
    const a = expand(prevPlacement);
    const b = expand(nextPlacement);
    if (a.length !== 64 || b.length !== 64) return null;
    let whiteMoved = false;
    let blackMoved = false;
    for (let i = 0; i < 64; i++) {
      if (a[i] !== b[i]) {
        const chA = a[i];
        const chB = b[i];
        if ((chA === '.' && chB >= 'A' && chB <= 'Z') || (chB === '.' && chA >= 'A' && chA <= 'Z')) {
          whiteMoved = true;
        }
        if ((chA === '.' && chB >= 'a' && chB <= 'z') || (chB === '.' && chA >= 'a' && chA <= 'z')) {
          blackMoved = true;
        }
      }
    }
    if (whiteMoved && !blackMoved) return 'b';
    if (blackMoved && !whiteMoved) return 'w';
    return null;
  }

  function inferCastlingRights(placement) {
    const rows = placement.split('/');
    if (rows.length !== 8) return '-';
    const expandRow = (r) => r.replace(/[1-8]/g, (n) => '.'.repeat(Number(n)));
    const r0 = expandRow(rows[0]);
    const r7 = expandRow(rows[7]);
    let castling = '';
    if (r7[4] === 'K') {
      if (r7[7] === 'R') castling += 'K';
      if (r7[0] === 'R') castling += 'Q';
    }
    if (r0[4] === 'k') {
      if (r0[7] === 'r') castling += 'k';
      if (r0[0] === 'r') castling += 'q';
    }
    return castling || '-';
  }

  function scanBoard(forceBroadcast) {
    const detected = findChessBoard();
    if (!detected) {
      removeOverlay();
      return null;
    }

    if (state.boardEl !== detected.el) {
      state.boardEl = detected.el;
      attachResizeObserver(detected.el);
    }

    const extracted = extractBoardState(detected);
    if (!extracted || !isValidPlacement(extracted.placement)) return null;

    const placementChanged = extracted.placement !== state.lastPlacement;
    const orientationChanged = extracted.orientation !== state.orientation;

    // Ignore clock ticks / hover CSS changes if board pieces haven't moved
    if (!forceBroadcast && !placementChanged) {
      if (orientationChanged) {
        state.orientation = extracted.orientation;
        renderOverlay();
      }
      return state.lastFen;
    }

    state.site = extracted.site;
    state.orientation = extracted.orientation;

    let turn = state.turn;
    if (extracted.detectedTurn) {
      turn = extracted.detectedTurn;
    } else if (extracted.placement === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') {
      turn = 'w';
    } else if (state.lastPlacement && placementChanged) {
      const inferred = countPiecesChanged(state.lastPlacement, extracted.placement);
      turn = inferred || (state.turn === 'w' ? 'b' : 'w');
    }

    state.turn = turn;
    const castling = inferCastlingRights(extracted.placement);
    const fen = extracted.fen || `${extracted.placement} ${turn} ${castling} - 0 1`;

    if (forceBroadcast || fen !== state.lastFen) {
      state.lastPlacement = extracted.placement;
      state.lastFen = fen;
      state.moves = [];
      state.previewMove = null;
      removeOverlay();

      chrome.runtime.sendMessage({
        type: 'BOARD_UPDATED',
        payload: {
          fen,
          site: state.site,
          orientation: state.orientation,
          turn: state.turn,
          url: location.href,
          force: !!forceBroadcast,
        },
      });
    }

    return fen;
  }

  /* ------------------ SVG Overlay Rendering ------------------ */

  function attachResizeObserver(boardEl) {
    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = new ResizeObserver(() => renderOverlay());
    resizeObserver.observe(boardEl);
  }

  function removeOverlay() {
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();
  }

  function ensureOverlayContainer(boardEl) {
    let overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = OVERLAY_ID;
      overlay.style.cssText =
        'position:fixed;pointer-events:none;z-index:2147483640;overflow:visible;';
      document.body.appendChild(overlay);
    }
    const rect = boardEl.getBoundingClientRect();
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    return overlay;
  }

  function squareCenter(sq, orientation) {
    const file = FILES.indexOf(sq[0]);
    const rank = Number(sq[1]);
    const col = orientation === 'w' ? file : 7 - file;
    const row = orientation === 'w' ? 8 - rank : rank - 1;
    return {
      x: (col + 0.5) * 100,
      y: (row + 0.5) * 100,
      col,
      row,
    };
  }

  function renderOverlay() {
    if (!state.boardEl || !document.contains(state.boardEl) || !state.showArrows) {
      removeOverlay();
      return;
    }
    const movesToShow = [];
    if (state.moves.length > 0) {
      movesToShow.push({ ...state.moves[0], primary: true });
      if (state.showAltArrows) {
        for (let i = 1; i < Math.min(3, state.moves.length); i++) {
          movesToShow.push({ ...state.moves[i], primary: false });
        }
      }
    }
    if (state.previewMove) {
      movesToShow.push({ ...state.previewMove, preview: true });
    }
    if (movesToShow.length === 0) {
      removeOverlay();
      return;
    }

    const overlay = ensureOverlayContainer(state.boardEl);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 800 800');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.display = 'block';

    const defs = document.createElementNS(ns, 'defs');
    const makeMarker = (id, color) => {
      const marker = document.createElementNS(ns, 'marker');
      marker.setAttribute('id', id);
      marker.setAttribute('markerWidth', '4.2');
      marker.setAttribute('markerHeight', '4.2');
      marker.setAttribute('refX', '2.7');
      marker.setAttribute('refY', '2.1');
      marker.setAttribute('orient', 'auto');
      const poly = document.createElementNS(ns, 'polygon');
      poly.setAttribute('points', '0 0.3, 3.6 2.1, 0 3.9');
      poly.setAttribute('fill', color);
      marker.appendChild(poly);
      return marker;
    };
    defs.appendChild(makeMarker('hp-arrow-best', '#10b981'));
    defs.appendChild(makeMarker('hp-arrow-alt2', '#f59e0b'));
    defs.appendChild(makeMarker('hp-arrow-alt3', '#38bdf8'));
    defs.appendChild(makeMarker('hp-arrow-prev', '#a855f7'));
    svg.appendChild(defs);

    const ordered = movesToShow.slice().reverse();
    for (const item of ordered) {
      if (!item.from || !item.to) continue;
      const a = squareCenter(item.from, state.orientation);
      const b = squareCenter(item.to, state.orientation);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;

      const color = item.preview
        ? '#a855f7'
        : item.primary
          ? '#10b981'
          : item.rank === 2
            ? '#f59e0b'
            : '#38bdf8';
      const markerId = item.preview
        ? 'url(#hp-arrow-prev)'
        : item.primary
          ? 'url(#hp-arrow-best)'
          : item.rank === 2
            ? 'url(#hp-arrow-alt2)'
            : 'url(#hp-arrow-alt3)';

      if (item.primary || item.preview) {
        for (const pt of [a, b]) {
          const rect = document.createElementNS(ns, 'rect');
          rect.setAttribute('x', String(pt.col * 100));
          rect.setAttribute('y', String(pt.row * 100));
          rect.setAttribute('width', '100');
          rect.setAttribute('height', '100');
          rect.setAttribute('fill', color);
          rect.setAttribute('fill-opacity', item.preview ? '0.24' : '0.18');
          svg.appendChild(rect);
        }
      }

      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(a.x + ux * 16));
      line.setAttribute('y1', String(a.y + uy * 16));
      line.setAttribute('x2', String(b.x - ux * 24));
      line.setAttribute('y2', String(b.y - uy * 24));
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', item.primary || item.preview ? '17' : '11');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-opacity', item.primary || item.preview ? '0.92' : '0.62');
      line.setAttribute('marker-end', markerId);
      svg.appendChild(line);
    }

    overlay.replaceChildren(svg);
  }

  /* ------------------ Observers & Messaging ------------------ */

  function scheduleScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => scanBoard(false), 260);
  }

  const observer = new MutationObserver((mutations) => {
    const overlay = document.getElementById(OVERLAY_ID);
    if (overlay) {
      const onlyOverlay = mutations.every((m) => m.target === overlay || overlay.contains(m.target));
      if (onlyOverlay) return;
    }
    if (state.boardEl && document.contains(state.boardEl)) {
      const insideBoard = mutations.some(
        (m) => m.target === state.boardEl || state.boardEl.contains(m.target)
      );
      if (!insideBoard) return;
    }
    scheduleScan();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'data-fen', 'data-piece'],
  });

  window.addEventListener('scroll', () => renderOverlay(), { passive: true });
  window.addEventListener('resize', () => renderOverlay(), { passive: true });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'RENDER_ANALYSIS') {
      if (msg.payload?.fen && state.lastFen && msg.payload.fen !== state.lastFen) {
        sendResponse({ ok: false });
        return;
      }
      state.moves = msg.payload?.moves || [];
      state.showArrows = msg.payload?.showArrows !== false;
      state.showAltArrows = msg.payload?.showAltArrows !== false;
      renderOverlay();
      sendResponse({ ok: true });
    } else if (msg.type === 'RESCAN_BOARD') {
      if (msg.payload?.turnOverride && msg.payload.turnOverride !== 'auto') {
        state.turn = msg.payload.turnOverride;
      }
      const fen = scanBoard(true);
      sendResponse({ ok: !!fen, fen, site: state.site, turn: state.turn });
    } else if (msg.type === 'PREVIEW_MOVE') {
      state.previewMove = msg.payload?.move || null;
      renderOverlay();
      sendResponse({ ok: true });
    } else if (msg.type === 'TOGGLE_ARROWS') {
      state.showArrows = !!msg.payload?.showArrows;
      state.showAltArrows = !!msg.payload?.showAltArrows;
      renderOverlay();
      sendResponse({ ok: true });
    }
  });

  setTimeout(() => scanBoard(true), 600);
})();
