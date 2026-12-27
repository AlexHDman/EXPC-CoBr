'use strict';
if (typeof importScripts==='function') importScripts('theme-icon.js','history.js');
// An alarm survives panel/tab closure. No page access or queue operations
// are available through this fixed background request.
if (chrome.alarms) {
  const alarm = 'cobr-results';
  let pending = false;
  async function schedule() {
    if (!await chrome.alarms.get(alarm)) await chrome.alarms.create(alarm,{periodInMinutes:1});
  }
  chrome.runtime.onInstalled.addListener(schedule);
  chrome.runtime.onStartup.addListener(schedule);
  chrome.alarms.onAlarm.addListener(async event => {
    if (event.name!==alarm || pending) return;
    pending = true;
    try {
      await historyStore.sync('alarm');
    } catch { /* No retry or delivery claim. The next alarm reads SQLite again. */ }
    finally { pending = false; }
  });
}
async function panelError(ru,en) {
  const pref=await chrome.storage.local.get('panelLanguage');
  chrome.action.setTitle({title:pref.panelLanguage==='en'?en:ru});
}
// Edge hosts the existing extension page as a persistent, window-wide panel.
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(() => {
    panelError('CoBr · Не удалось включить боковую панель Edge','CoBr · Unable to enable the Edge side panel');
  });
} else if (chrome.action) {
  panelError('CoBr · Side Panel API недоступен в этом браузере','CoBr · Side Panel API unavailable in this browser');
}
// Only the exact originating extension page, chat, binding revision and accepted turn
// may steer the app-server connected to this still-open native port.
const running = new Map();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html')
      || !['send','activeTurn'].includes(message?.op)) return false;
  const { draftId, ...msg } = message;
  const key = msg.chat + '/' + msg.target;
  const live = running.get(key);
  if (msg.op === 'activeTurn') {
    respond({ available: !!live && !!live.turnId && live.turnId === msg.base && live.revision === msg.revision });
    return false;
  }
  async function finish(result) {
    try {
      const draftKey = 'draft:' + key;
      const draft = (await chrome.storage.session.get(draftKey))[draftKey];
      if (draft && draft.id === draftId) {
        if (result.ok) await chrome.storage.session.remove(draftKey);
        else await chrome.storage.session.set({ [draftKey]: { ...draft, error: result.error } });
      }
      if (result.ok && result.answer) await chrome.storage.session.set({ [key]: result.answer });
    } catch { /* A cache failure cannot change delivery status. */ }
    // A send can finish while the history tab is open, or after the
    // originating panel has closed. Publish only an invalidation signal.
    if (result.queueId || !result.ok) {
      try { await chrome.storage.session.set({centerDirty:crypto.randomUUID(),centerPosted:crypto.randomUUID()}); } catch {}
    }
    respond(result);
  }
  if (live || msg.active) {
    if (!live || live.edit || msg.mode !== 'correction' || msg.active !== true ||
        !live.turnId || msg.base !== live.turnId || msg.revision !== live.revision) {
      finish({ ok: false, error: 'BUSY' });
    } else {
      live.edit = finish;
      try { live.port.postMessage(msg); }
      catch { live.edit = null; finish({ ok: false, error: 'DISCONNECTED' }); }
    }
    return true;
  }
  const port = chrome.runtime.connectNative('expc.codexbridge');
  const entry = { port, revision: msg.revision };
  running.set(key, entry);
  function end(result) {
    if (running.get(key) !== entry) return;
    running.delete(key);
    entry.edit?.({ ok: false, error: 'NO_RESULT' });
    finish(result);
  }
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    end({ ok: false, error: 'DISCONNECTED' });
  });
  port.onMessage.addListener(result => {
    if (result.event === 'started') {
      entry.turnId = result.turnId;
      return;
    }
    if (result.event === 'edit') {
      const complete = entry.edit;
      entry.edit = null;
      complete?.(result);
      return;
    }
    end(result);
    port.disconnect();
  });
  port.postMessage(msg);
  return true;
});
