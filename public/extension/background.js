/* HamlePusula — Background Service Worker */
const tabStates = new Map();
let settings = {
  flavor: 'full',
  searchMode: 'balanced',
  multiPv: 3,
  showArrows: true,
  showAltArrows: true,
  turnOverride: 'auto',
};

chrome.storage.local.get(['hpSettings'], (res) => {
  if (res && res.hpSettings) {
    settings = { ...settings, ...res.hpSettings };
  }
});

async function ensureOffscreen() {
  const existing = await chrome.offscreen.hasDocument();
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Stockfish 19 WASM satranç motorunu arka planda çalıştırmak için.',
    });
  }
}

function applyTurnOverride(fen, turnOverride) {
  if (!fen || turnOverride === 'auto') return fen;
  const parts = fen.split(/\s+/);
  if (parts.length >= 2) {
    parts[1] = turnOverride;
    return parts.join(' ');
  }
  return fen;
}

async function triggerAnalysis(tabId, boardData, force) {
  await ensureOffscreen();
  const effectiveFen = applyTurnOverride(boardData.fen, settings.turnOverride);
  const turn = effectiveFen.split(/\s+/)[1] === 'b' ? 'b' : 'w';

  const current = tabStates.get(tabId) || {};
  if (!force && current.fen === effectiveFen && current.isFinal) {
    return;
  }

  tabStates.set(tabId, {
    ...current,
    ...boardData,
    fen: effectiveFen,
    turn,
    isFinal: false,
    isSearching: true,
    moves: current.fen === effectiveFen ? current.moves || [] : [],
  });

  chrome.runtime.sendMessage({
    type: 'ANALYZE_FEN',
    payload: {
      tabId,
      fen: effectiveFen,
      turn,
      flavor: settings.flavor,
      searchMode: settings.searchMode,
      multiPv: settings.multiPv,
    },
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === 'BOARD_UPDATED' && sender.tab) {
    triggerAnalysis(sender.tab.id, msg.payload, !!msg.payload.force);
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'ENGINE_PROGRESS') {
    const { tabId, fen, depth, flavor } = msg.payload;
    const prev = tabStates.get(tabId);
    if (!prev || prev.fen !== fen) return;
    const updated = { ...prev, depth, flavor, isSearching: true };
    tabStates.set(tabId, updated);
    chrome.runtime.sendMessage(
      { type: 'POPUP_STATE_UPDATE', payload: { tabId, state: updated, settings } },
      () => void chrome.runtime.lastError
    );
    return;
  }

  if (msg.type === 'ENGINE_ANALYSIS') {
    const { tabId, fen, depth, isFinal, flavor, moves } = msg.payload;
    const prev = tabStates.get(tabId) || {};
    if (prev.fen && prev.fen !== fen) return;
    const updated = {
      ...prev,
      fen,
      depth,
      isFinal,
      isSearching: false,
      flavor,
      moves,
      updatedAt: Date.now(),
    };
    tabStates.set(tabId, updated);

    chrome.tabs.sendMessage(
      tabId,
      {
        type: 'RENDER_ANALYSIS',
        payload: {
          fen,
          moves,
          showArrows: settings.showArrows,
          showAltArrows: settings.showAltArrows,
        },
      },
      () => void chrome.runtime.lastError
    );

    chrome.runtime.sendMessage(
      { type: 'POPUP_STATE_UPDATE', payload: { tabId, state: updated, settings } },
      () => void chrome.runtime.lastError
    );
    return;
  }

  if (msg.type === 'GET_POPUP_STATE') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab) {
        sendResponse({ state: null, settings });
        return;
      }
      const existing = tabStates.get(tab.id) || null;
      sendResponse({ tabId: tab.id, state: existing, settings });
      if (!existing || !existing.fen) {
        chrome.tabs.sendMessage(
          tab.id,
          { type: 'RESCAN_BOARD', payload: { turnOverride: settings.turnOverride } },
          () => void chrome.runtime.lastError
        );
      }
    });
    return true;
  }

  if (msg.type === 'UPDATE_SETTINGS') {
    const prevSettings = settings;
    settings = { ...settings, ...msg.payload };
    chrome.storage.local.set({ hpSettings: settings });
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (tab) {
        const st = tabStates.get(tab.id);
        chrome.tabs.sendMessage(
          tab.id,
          {
            type: 'TOGGLE_ARROWS',
            payload: {
              showArrows: settings.showArrows,
              showAltArrows: settings.showAltArrows,
            },
          },
          () => void chrome.runtime.lastError
        );
        const engineSettingsChanged =
          prevSettings.flavor !== settings.flavor ||
          prevSettings.searchMode !== settings.searchMode ||
          prevSettings.multiPv !== settings.multiPv ||
          prevSettings.turnOverride !== settings.turnOverride;
        if (engineSettingsChanged && st && st.fen) {
          triggerAnalysis(tab.id, st, true);
        }
      }
      sendResponse({ ok: true, settings });
    });
    return true;
  }

  if (msg.type === 'FORCE_RESCAN') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab) return sendResponse({ ok: false });
      chrome.tabs.sendMessage(
        tab.id,
        { type: 'RESCAN_BOARD', payload: { turnOverride: settings.turnOverride } },
        (res) => {
          void chrome.runtime.lastError;
          sendResponse(res || { ok: false });
        }
      );
    });
    return true;
  }

  if (msg.type === 'PREVIEW_MOVE_ON_TAB') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab) return;
      chrome.tabs.sendMessage(
        tab.id,
        { type: 'PREVIEW_MOVE', payload: { move: msg.payload?.move || null } },
        () => void chrome.runtime.lastError
      );
    });
  }
});
