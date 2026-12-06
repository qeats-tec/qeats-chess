/* HamlePusula — Popup Controller */
(function () {
  const elMeta = document.getElementById('hp-meta');
  const elEvalScore = document.getElementById('hp-eval-score');
  const elEvalDepth = document.getElementById('hp-eval-depth');
  const elEvalFill = document.getElementById('hp-eval-bar-fill');
  const elBestSan = document.getElementById('hp-best-san');
  const elBestCoords = document.getElementById('hp-best-coords');
  const elBestPv = document.getElementById('hp-best-pv');
  const elAltList = document.getElementById('hp-alt-list');

  const btnRescan = document.getElementById('btn-rescan');
  const selFlavor = document.getElementById('sel-flavor');
  const selMode = document.getElementById('sel-mode');
  const selTurn = document.getElementById('sel-turn');
  const selMultipv = document.getElementById('sel-multipv');
  const chkArrows = document.getElementById('chk-arrows');
  const chkAltArrows = document.getElementById('chk-alt-arrows');

  let activeTabId = null;

  function formatScore(move) {
    if (!move) return '0.00';
    if (move.whiteMate !== null && move.whiteMate !== undefined) {
      return move.whiteMate > 0 ? `+M${move.whiteMate}` : `-M${Math.abs(move.whiteMate)}`;
    }
    const cp = move.whiteCp !== null && move.whiteCp !== undefined ? move.whiteCp : move.scoreValue;
    const val = (cp / 100).toFixed(2);
    return cp > 0 ? `+${val}` : val;
  }

  function evalToPercent(move) {
    if (!move) return 50;
    if (move.whiteMate !== null && move.whiteMate !== undefined) {
      return move.whiteMate > 0 ? 96 : 4;
    }
    const cp = move.whiteCp !== null && move.whiteCp !== undefined ? move.whiteCp : 0;
    const clamped = Math.max(-1000, Math.min(1000, cp));
    return Math.round(50 + (clamped / 1000) * 46);
  }

  function renderState(state, settings) {
    if (settings) {
      selFlavor.value = settings.flavor || 'full';
      selMode.value = settings.searchMode || 'balanced';
      selTurn.value = settings.turnOverride || 'auto';
      selMultipv.value = String(settings.multiPv || 3);
      chkArrows.checked = settings.showArrows !== false;
      chkAltArrows.checked = settings.showAltArrows !== false;
    }

    if (!state || !state.fen) {
      elMeta.textContent = 'Tahta algılanmadı · Chess.com / Lichess açın';
      elBestSan.textContent = '—';
      elBestCoords.textContent = 'Tahta bekleniyor';
      elBestPv.textContent = 'Satranç sayfasında "Tahtayı Tara" butonuna basın.';
      elAltList.innerHTML = '<div class="hp-empty">Henüz alternatif hamle yok.</div>';
      return;
    }

    const turnLabel = state.turn === 'b' ? 'Siyah' : 'Beyaz';
    elMeta.textContent = `${state.site || 'Web Tahtası'} · Sıra: ${turnLabel}`;

    const moves = state.moves || [];
    const engineTag = (state.flavor || settings?.flavor) === 'lite' ? 'Lite' : 'Tam Güç';
    if (state.isSearching || moves.length === 0) {
      elEvalScore.textContent = '...';
      elEvalDepth.textContent = `SF 19 ${engineTag} düşünüyor · Derinlik ${state.depth || 0}`;
      elBestSan.textContent = '—';
      elBestCoords.textContent = 'Karar hesaplanıyor';
      elBestPv.textContent = 'En iyi hamle kesinleşene kadar bekleniyor...';
      elAltList.innerHTML = '<div class="hp-empty">Hamle düşünülüyor...</div>';
      return;
    }

    const best = moves[0];
    const formattedBest = window.ChessLite.formatPvLine(state.fen, best.pv, 6);
    const bestSan = formattedBest[0]?.san || best.move;

    elEvalScore.textContent = formatScore(best);
    elEvalDepth.textContent = `SF 19 ${engineTag} · Derinlik ${state.depth || best.depth || 0}`;
    elEvalFill.style.width = `${evalToPercent(best)}%`;

    elBestSan.textContent = bestSan;
    elBestCoords.textContent = `${best.from} → ${best.to}`;
    elBestPv.textContent = formattedBest.map((m) => m.san).join(' ');

    const alts = moves.slice(1);
    if (alts.length === 0) {
      elAltList.innerHTML = '<div class="hp-empty">Saf En İyi Hamle modu (MultiPV 1) aktif.</div>';
      return;
    }

    elAltList.innerHTML = '';
    for (const alt of alts) {
      const line = window.ChessLite.formatPvLine(state.fen, alt.pv, 5);
      const san = line[0]?.san || alt.move;
      const row = document.createElement('div');
      row.className = 'hp-alt-item';

      const rankEl = document.createElement('span');
      rankEl.className = 'hp-alt-rank';
      rankEl.textContent = `#${alt.rank}`;

      const sanEl = document.createElement('span');
      sanEl.className = 'hp-alt-san';
      sanEl.textContent = san;

      const evalEl = document.createElement('span');
      evalEl.className = 'hp-alt-eval';
      evalEl.textContent = formatScore(alt);

      const pvEl = document.createElement('span');
      pvEl.className = 'hp-alt-pv';
      pvEl.textContent = line.map((m) => m.san).join(' ');

      row.append(rankEl, sanEl, evalEl, pvEl);

      row.addEventListener('mouseenter', () => {
        chrome.runtime.sendMessage({
          type: 'PREVIEW_MOVE_ON_TAB',
          payload: { move: alt },
        });
      });
      row.addEventListener('mouseleave', () => {
        chrome.runtime.sendMessage({
          type: 'PREVIEW_MOVE_ON_TAB',
          payload: { move: null },
        });
      });

      elAltList.appendChild(row);
    }
  }

  function pushSettings() {
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: {
        flavor: selFlavor.value,
        searchMode: selMode.value,
        turnOverride: selTurn.value,
        multiPv: Number(selMultipv.value),
        showArrows: chkArrows.checked,
        showAltArrows: chkAltArrows.checked,
      },
    });
  }

  btnRescan.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'FORCE_RESCAN' });
  });

  selFlavor.addEventListener('change', pushSettings);
  selMode.addEventListener('change', pushSettings);
  selTurn.addEventListener('change', pushSettings);
  selMultipv.addEventListener('change', pushSettings);
  chkArrows.addEventListener('change', pushSettings);
  chkAltArrows.addEventListener('change', pushSettings);

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'POPUP_STATE_UPDATE') {
      if (!activeTabId || msg.payload.tabId === activeTabId) {
        renderState(msg.payload.state, msg.payload.settings);
      }
    }
  });

  chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    activeTabId = res.tabId;
    renderState(res.state, res.settings);
  });
})();
