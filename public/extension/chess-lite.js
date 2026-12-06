/* HamlePusula — Lightweight Chess FEN & UCI-to-SAN Helper for Extension Popup */
(function (globalScope) {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  function parseFen(fen) {
    const parts = (fen || '').trim().split(/\s+/);
    const placement = parts[0] || '8/8/8/8/8/8/8/8';
    const turn = parts[1] === 'b' ? 'b' : 'w';
    const castling = parts[2] || '-';
    const ep = parts[3] || '-';
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));
    const rows = placement.split('/');
    for (let r = 0; r < 8 && r < rows.length; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          c += Number(ch);
        } else if (c < 8) {
          board[r][c] = ch;
          c++;
        }
      }
    }
    return { board, turn, castling, ep };
  }

  function sqToRC(sq) {
    if (!sq || sq.length < 2) return null;
    const col = FILES.indexOf(sq[0]);
    const rank = Number(sq[1]);
    if (col < 0 || rank < 1 || rank > 8) return null;
    return { r: 8 - rank, c: col };
  }

  function rcToSq(r, c) {
    return FILES[c] + String(8 - r);
  }

  function cloneBoard(board) {
    return board.map((row) => row.slice());
  }

  function isWhitePiece(p) {
    return !!p && p === p.toUpperCase();
  }

  function isPathClear(board, r1, c1, r2, c2) {
    const dr = Math.sign(r2 - r1);
    const dc = Math.sign(c2 - c1);
    let r = r1 + dr;
    let c = c1 + dc;
    while (r !== r2 || c !== c2) {
      if (board[r][c]) return false;
      r += dr;
      c += dc;
    }
    return true;
  }

  function canPieceReach(board, r1, c1, r2, c2, typeLower) {
    const dr = r2 - r1;
    const dc = c2 - c1;
    if (typeLower === 'n') {
      return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
    }
    if (typeLower === 'b') {
      return Math.abs(dr) === Math.abs(dc) && dr !== 0 && isPathClear(board, r1, c1, r2, c2);
    }
    if (typeLower === 'r') {
      return (dr === 0 || dc === 0) && (dr !== 0 || dc !== 0) && isPathClear(board, r1, c1, r2, c2);
    }
    if (typeLower === 'q') {
      return (
        (Math.abs(dr) === Math.abs(dc) || dr === 0 || dc === 0) &&
        (dr !== 0 || dc !== 0) &&
        isPathClear(board, r1, c1, r2, c2)
      );
    }
    return false;
  }

  function uciMoveToSan(state, uci) {
    if (!uci || uci.length < 4) return { san: uci, nextState: state };
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promo = uci.length >= 5 ? uci[4].toUpperCase() : '';
    const src = sqToRC(from);
    const dst = sqToRC(to);
    if (!src || !dst) return { san: uci, nextState: state };

    const board = cloneBoard(state.board);
    const piece = board[src.r][src.c];
    if (!piece) return { san: uci, nextState: state };

    const lower = piece.toLowerCase();
    const target = board[dst.r][dst.c];
    const isCapture = !!target || (lower === 'p' && from[0] !== to[0]);

    let san = '';
    if (lower === 'k' && Math.abs(dst.c - src.c) === 2) {
      san = dst.c > src.c ? 'O-O' : 'O-O-O';
      // Move rook as well
      const rookFromC = dst.c > src.c ? 7 : 0;
      const rookToC = dst.c > src.c ? 5 : 3;
      board[src.r][rookToC] = board[src.r][rookFromC];
      board[src.r][rookFromC] = null;
    } else if (lower === 'p') {
      if (isCapture) {
        san = from[0] + 'x' + to;
      } else {
        san = to;
      }
      if (promo) san += '=' + promo;
      // En-passant capture
      if (!target && from[0] !== to[0]) {
        board[src.r][dst.c] = null;
      }
    } else {
      const pieceChar = lower.toUpperCase();
      // Disambiguation check
      let sameFile = false;
      let sameRank = false;
      let ambig = false;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (r === src.r && c === src.c) continue;
          if (board[r][c] === piece && canPieceReach(board, r, c, dst.r, dst.c, lower)) {
            ambig = true;
            if (c === src.c) sameFile = true;
            if (r === src.r) sameRank = true;
          }
        }
      }
      let disambig = '';
      if (ambig) {
        if (!sameFile) disambig = from[0];
        else if (!sameRank) disambig = from[1];
        else disambig = from;
      }
      san = pieceChar + disambig + (isCapture ? 'x' : '') + to;
    }

    board[dst.r][dst.c] = promo ? (isWhitePiece(piece) ? promo : promo.toLowerCase()) : piece;
    board[src.r][src.c] = null;

    return {
      san,
      nextState: {
        board,
        turn: state.turn === 'w' ? 'b' : 'w',
        castling: state.castling,
        ep: '-',
      },
    };
  }

  function formatPvLine(fen, pvMoves, maxMoves) {
    if (!Array.isArray(pvMoves) || pvMoves.length === 0) return [];
    let state = parseFen(fen);
    const out = [];
    const limit = Math.min(pvMoves.length, maxMoves || 6);
    for (let i = 0; i < limit; i++) {
      const uci = pvMoves[i];
      const res = uciMoveToSan(state, uci);
      out.push({ uci, san: res.san, turn: state.turn });
      state = res.nextState;
    }
    return out;
  }

  globalScope.ChessLite = {
    parseFen,
    uciMoveToSan,
    formatPvLine,
    rcToSq,
    sqToRC,
  };
})(typeof window !== 'undefined' ? window : globalThis);
