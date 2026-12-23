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
async function insertReport(chat,text) {
  const atSource=()=>location.origin==='https://chatgpt.com' && !document.hidden &&
    /^\/(?:g\/[^/]+\/)?c\/([a-f0-9-]{36})\/?$/i.exec(location.pathname)?.[1].toLowerCase()===chat;
  const exclude='[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[aria-readonly="true"],' +
    'article,[data-turn-key],[data-turn-id],[data-message-role],[data-message-author-role],'+
    '[data-response-body],[data-writing-block],[data-testid*="writing-block"],[role="dialog"],aside,nav';
  function editors(){
    const rich='.ProseMirror[role="textbox"][aria-multiline="true"]';
    const selector=['#prompt-textarea','main form '+rich,'[role="main"] form '+rich,
      'form[data-type="unified-composer"] [contenteditable="true"]',
      '[data-testid="composer"] [role="textbox"]','form textarea[name="prompt-textarea"]',
      '[data-testid="composer"] textarea'].join(',');
    return [...document.querySelectorAll(selector)].filter(b=>{
      const rect=b.getBoundingClientRect();
      return rect.width && rect.height && !b.closest(exclude) && getComputedStyle(b).visibility==='visible' &&
        (b.isContentEditable || (b instanceof HTMLTextAreaElement && !b.disabled && !b.readOnly));
    });
  }
  const occupied=b=>!!(b instanceof HTMLTextAreaElement?b.value:b.textContent) ||
    !!b.querySelector('img,audio,video,[contenteditable="false"],[data-mention]') ||
    !!b.closest('form')?.querySelector('[data-testid="attachment"],[data-testid^="composer-attachment"]') ||
    [...(b.closest('form')?.querySelectorAll('input[type=file]')||[])].some(file=>file.files?.length);
  if(!atSource())return 'CHANGED';
  // Wait for one stable editor. All retries precede the single write.
  const until=performance.now()+2400;
  let box;
  do {
    if(!atSource())return 'CHANGED';
    const candidates=editors();
    if(candidates.length>1)return 'AMBIGUOUS_COMPOSER';
    if(box && candidates[0]===box)break;
    box=candidates[0];
    if(performance.now()>=until)return 'NO_COMPOSER';
    await new Promise(resolve=>setTimeout(resolve,80));
  } while(true);
  if(occupied(box))return 'HAS_DRAFT';
  const area=box instanceof HTMLTextAreaElement;
  const value=text.replace(/\r\n?/g,'\n');
  box.focus({preventScroll:true});
  if(!atSource())return 'CHANGED';
  if(document.activeElement!==box || !box.isConnected)return 'NO_COMPOSER';
  if(!area){
    const selection=window.getSelection();
    selection.selectAllChildren(box);
    selection.collapseToStart();
  }
  const current=editors();
  if(!atSource() || current.length!==1 || current[0]!==box || document.activeElement!==box)return 'CHANGED';
  if(occupied(box))return 'HAS_DRAFT';
  if(area){
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(box,value);
    box.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:value}));
  } else document.execCommand('insertText',false,value);
  await new Promise(resolve=>setTimeout(resolve,90));
  if(!atSource() || !box.isConnected)return 'CHECK_INSERT';
  const lines=[...box.childNodes];
  const actual=area?box.value:lines.length && lines.every(n=>n.nodeName==='P')
    ? lines.map(p=>p.childNodes.length===1 && p.firstChild.nodeName==='BR'?'':p.innerText).join('\n')
    : box.innerText;
  return actual===value?'INSERTED':'CHECK_INSERT';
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
