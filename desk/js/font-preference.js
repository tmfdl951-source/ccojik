/* Font preference: default Kangwon Hyunok; independent from existing app storage. */
(() => {
  'use strict';
  const key='ccojik-desk-font';
  const fonts={hyunok:'KGE-Hyunok',moduBold:'KGE-ModuBold',moduLight:'KGE-ModuLight',saeum:'KGE-Saeum',tteunteun:'KGE-Tteunteun'};
  let chosen='hyunok';
  try { const saved=localStorage.getItem(key); if(Object.prototype.hasOwnProperty.call(fonts,saved)) chosen=saved; } catch (_) {}
  document.documentElement.style.setProperty('--desk-font','"'+fonts[chosen]+'", "Malgun Gothic", sans-serif');
  window.CCOJIK_FONTS={list:Object.keys(fonts),get:()=>chosen,set(value){if(!Object.prototype.hasOwnProperty.call(fonts,value))return false;chosen=value;document.documentElement.style.setProperty('--desk-font','"'+fonts[value]+'", "Malgun Gothic", sans-serif');try{localStorage.setItem(key,value);}catch(_){}return true;}};
})();

document.addEventListener('DOMContentLoaded',()=>{const select=document.getElementById('desk-font-select');if(!select||!window.CCOJIK_FONTS)return;select.value=window.CCOJIK_FONTS.get();select.addEventListener('change',()=>window.CCOJIK_FONTS.set(select.value));});
