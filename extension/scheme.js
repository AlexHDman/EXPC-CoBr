'use strict';
const media=matchMedia('(prefers-color-scheme: dark)');
function announce(){
  chrome.runtime.sendMessage({op:'iconScheme',dark:media.matches}).catch(()=>{});
}
media.addEventListener('change',announce);
announce();
