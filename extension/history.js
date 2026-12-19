'use strict';

// Only IDs and selected offsets survive navigation. Resolve the immutable
// report in the native store again before offering it to the user.
const historyStore = (() => {
  const native = async (op,args={})=>{
    const result=await chrome.runtime.sendNativeMessage('expc.codexbridge',{op,...args});
    if (!result?.ok) throw Error(result?.error || 'HOST');
    return result;
  };
  const route = async item=>{
    const result=await native('boxReturn',{id:item.id});
    if (result.chat!==item.chat || result.answerId!==item.answerId) throw Error('STALE_TARGET');
    return result;
  };
  async function read(box,id) {
    let offset=0,text='',total,answerId,itemId;
    for (;;) {
      const page=await native('boxItem',{id,box,offset});
      if (page.text==null) return {text:null};
      if (offset && (page.total!==total || page.answerId!==answerId)) throw Error('CHANGED');
      ({total,answerId,itemId}=page);
      text+=page.text;
      const count=Array.from(page.text).length;
      offset+=count;
      if (offset===total) return {text,answerId,itemId};
      if (!count || offset>total) throw Error('INCOMPLETE');
    }
  }
  async function navigate(item,selected) {
    await route(item);
    const tab=await goToChat(item.chat);
    const intent={id:item.id,chat:item.chat,answerId:item.answerId,selected,at:Date.now()};
    await chrome.storage.session.set({['return:'+tab.id]:intent});
    if (tab.windowId!==windowId) await chrome.windows.update(tab.windowId,{focused:true});
    if (!tab.active) await chrome.tabs.update(tab.id,{active:true});
    return tab.id;
  }
  async function locate(tabId,chat) {
    const key='return:'+tabId;
    const intent=(await chrome.storage.session.get(key))[key];
    if (!intent) return;
    if (intent.chat!==chat || Date.now()-intent.at>600000) {
      await chrome.storage.session.remove(key);
      return;
    }
    const {offset}=await route(intent);
    return {...intent,offset};
  }
  async function insert(item,text) {
    if (typeof text!=='string' || !text.trim()) throw Error('EMPTY_BODY');
    await route(item);
    const tab=await activeTab();
    const dest=chatRoute(tab);
    if (dest.chat!==item.chat || !sameChat(dest)) throw Error('STALE_TARGET');
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:insertReport,args:[item.chat,text]});
    if (result?.result!=='INSERTED') throw Error(result?.result||'INJECT');
    await chrome.storage.session.remove('return:'+tab.id);
  }
  return {native,read,navigate,locate,insert};
})();
