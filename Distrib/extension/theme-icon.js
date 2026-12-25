'use strict';
(()=>{
  const page='scheme.html', url=chrome.runtime.getURL(page);
  const paint=theme=>chrome.action.setIcon({path:Object.fromEntries(
    [16,20,24,32,48,128].map(size=>[size,'icons/'+theme+'-'+size+'.png']))});
  let job=Promise.resolve();
  function refresh(dark) {
    job=job.then(async()=>{
      const {iconMode}=await chrome.storage.local.get('iconMode');
      const manual=['dark','light'].includes(iconMode);
      if (manual) await paint(iconMode);
      else if (typeof dark==='boolean') await paint(dark?'dark':'light');
      if (!chrome.offscreen || !chrome.runtime.getContexts) return;
      const existing=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]});
      if (manual && existing.length) await chrome.offscreen.closeDocument();
      if (!manual && !existing.length) await chrome.offscreen.createDocument({
        url:page,reasons:['MATCH_MEDIA'],justification:'Track the browser color scheme for the toolbar icon while the panel is closed.'
      });
    }).catch(()=>{}); // The manifest provides the initial light icon.
    return job;
  }
  chrome.runtime.onMessage.addListener((m,sender)=>{
    if (sender.id===chrome.runtime.id && sender.url===url && m?.op==='iconScheme' && typeof m.dark==='boolean')
      refresh(m.dark);
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && changes.iconMode) refresh();
    if (area==='session' && typeof changes.panelScheme?.newValue?.dark==='boolean')
      refresh(changes.panelScheme.newValue.dark);
  });
  chrome.runtime.onInstalled.addListener(()=>refresh());
  chrome.runtime.onStartup.addListener(()=>refresh());
  refresh();
})();
