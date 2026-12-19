'use strict';
// Match only saved conversations. The browser never accepts a URL from
// a report or the native history payload.
function chatRoute(tab) {
  if (!tab?.url || !Number.isInteger(tab.id)) throw Error('TAB_ACCESS');
  const url = new URL(tab.url);
  const m = /^\/(?:g\/[^/]+\/)?c\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/?$/i.exec(url.pathname);
  if (url.origin!=='https://chatgpt.com' || !m) throw Error('CHAT');
  const title = (tab.title||'').replace(/^ChatGPT\s+[-–—|]\s+|\s+[-–—|]\s+ChatGPT$/gi,'').trim();
  return {tabId:tab.id,chat:m[1].toLowerCase(),path:url.pathname,title};
}

// Injected into the isolated world only after a second, explicit user click.
// Refuse existing drafts. No Enter, submit, keyboard simulation or page HTML.
function insertReport(chat,text) {
  if (location.origin!=='https://chatgpt.com' || document.hidden ||
      !new RegExp('^/(?:g/[^/]+/)?c/'+chat+'/?$','i').test(location.pathname)) return 'CHANGED';
  const boxes=[...document.querySelectorAll('#prompt-textarea')].filter(b=>
    b.getClientRects().length && !b.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]') &&
    (b.isContentEditable || (b instanceof HTMLTextAreaElement && !b.disabled && !b.readOnly)));
  if (boxes.length!==1) return 'NO_COMPOSER';
  const box=boxes[0], area=box instanceof HTMLTextAreaElement;
  if ((area?box.value:box.textContent).length || box.querySelector('img,video,audio,[contenteditable="false"]')) return 'HAS_DRAFT';
  box.focus();
  if (document.activeElement!==box || document.hidden) return 'NO_COMPOSER';
  const value=text.replace(/\r\n?/g,'\n');
  if (area) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(box,value);
    box.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:value}));
  } else {
    const selection=window.getSelection();
    selection.selectAllChildren(box);
    selection.collapseToStart();
    document.execCommand('insertText',false,value);
  }
  // Chromium counts paragraph margins as extra newlines in innerText.
  const lines=[...box.childNodes];
  const actual = area ? box.value : lines.length && lines.every(n=>n.nodeName==='P')
    ? lines.map(p=>p.childNodes.length===1 && p.firstChild.nodeName==='BR'?'':p.innerText).join('\n')
    : box.innerText;
  return actual===value ? 'INSERTED' : 'CHECK_INSERT';
}

async function goToChat(chat) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(chat)) throw Error('STALE_TARGET');
  const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'});
  const matches=tabs.filter(t=>{
    try {return chatRoute(t).chat===chat;} catch {return false;}
  });
  const tab=matches.find(t=>t.windowId===windowId && t.active) || matches.find(t=>t.windowId===windowId) || matches[0];
  if (!tab) return chrome.tabs.create({url:'https://chatgpt.com/c/'+chat,active:false,windowId});
  return tab;
}
