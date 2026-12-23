/* Phone-style launcher. Images stay in the existing IndexedDB; only their IDs are stored. */
(function (DESK) {
  'use strict';
  const { $, el, toast, setText } = DESK.ui;
  const apps = {
    work: ['근무 현황','◷'], photo: ['최애 사진','♡'], calendar: ['캘린더','▦'],
    translator: ['회사어','✉'], clip: ['복붙','▤'], dday: ['D-Day','♡'],
    memo: ['메모장','≡'], todo: ['할 일','✓'], timer: ['타이머','◴'],
    calc: ['계산기','±'], theme: ['꾸미기','✿'], settings: ['설정','⚙']
  };
  const state = () => DESK.store.get().home;
  const tools = () => DESK.store.get().tools;
  const update = fn => DESK.store.update(s => fn(s.home, s.tools));
  const urls = new Map();
  let navigate, editing = false, dragged = null, favoriteUrl = '', favoriteName = '', generation = 0, uploading = false;
  const fallback = 'assets/characters/web/2x/default-idle.webp';
  function btn(text, action, cls = '') {
    const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', action); return b;
  }
  function move(id, target) {
    if (id === target) return;
    update(h => {
      const from = h.order.indexOf(id), to = h.order.indexOf(target);
      if (from < 0 || to < 0) return;
      h.order.splice(from, 1); h.order.splice(to, 0, id);
    });
    render();
  }
  function syncPhoto() {
    const h = state(), src = urls.get(h.photoId) || favoriteUrl || fallback;
    const name = h.photoId ? '내 사진' : favoriteName || '꼬직 기본 이미지';
    const caption = h.photoId ? 'my favorite' : favoriteName || 'my favorite';
    for (const [imageId, captionId] of [['home-photo-img','home-photo-caption'],['theme-preview-img','theme-preview-caption']]) {
      const img = $('#'+imageId);
      if (!img) continue;
      if (img.getAttribute('src') !== src) img.src = src;
      img.alt = name;
      setText($('#'+captionId), caption);
    }
    const preview = $('#theme-preview-frame');
    if (preview) {
      const cls = 'photo-frame frame-'+h.photoFrame;
      if (preview.className !== cls) preview.className = cls;
    }
  }
  function syncWallpaper() {
    const h = state(), url = urls.get(h.wallpaperId), veil = h.wallpaperVeil;
    const image = url ? 'url("'+url+'")' : '';
    const layers = image && veil ? 'linear-gradient(rgba(255,255,255,'+veil/100+'),rgba(255,255,255,'+veil/100+')), '+image : image;
    for (const id of ['screen-home','theme-preview-stage','theme-wallpaper-preview']) {
      const node = $('#'+id);
      node.style.setProperty('--home-bg',h.background);
      node.style.backgroundImage = layers;
      node.style.backgroundSize = image && veil ? 'cover, '+h.wallpaperFit : h.wallpaperFit;
    }
    $('#home-bg').value = h.background;
    $('#theme-wall-color').value = h.background;
    $('#theme-wall-fit').value = h.wallpaperFit;
    $('#theme-wall-veil').value = veil;
    setText($('#theme-wall-veil-value'),veil+'%');
    setText($('#theme-wall-status'),h.wallpaperId ? '내 사진' : '기본 배경');
    $('#theme-wall-fit').disabled = $('#theme-wall-veil').disabled = !url;
  }
  function render() {
    const h = state(), grid = $('#home-grid');
    grid.dataset.icons = h.iconSet;
    grid.classList.toggle('editing', editing);
    grid.replaceChildren();
    h.order.forEach((id, index) => {
      const [name, glyph] = apps[id];
      const tile = el('div', 'home-tile tile-' + id);
      tile.dataset.id = id;
      if (id === 'work' || id === 'photo') tile.classList.add('tile-widget');
      const b = btn('', () => {
        if (editing) { if (id === 'photo') $('#home-photo-upload').click(); else if (id !== 'work') { $('#home-icon-target').value = id; syncIconControls(); $('#home-icon-upload').click(); } return; }
        navigate(id === 'photo' ? 'theme' : id);
      }, 'home-app');
      b.setAttribute('aria-label', name);
      if (id === 'work') {
        b.append(el('span','work-kicker','퇴근까지'), el('strong','work-time','—'), el('span','work-money','₩ —'), el('span','work-link','근무 현황 ↗'));
        b.firstChild.id = 'home-work-label'; b.children[1].id = 'home-work-time'; b.children[2].id = 'home-work-money'; b.children[3].id = 'home-work-link';
      } else if (id === 'photo') {
        const frame = el('div','photo-frame frame-' + h.photoFrame);
        const img = el('img'); img.id = 'home-photo-img'; img.draggable = false;
        const caption = el('span','photo-caption'); caption.id = 'home-photo-caption';
        frame.append(img, caption); b.append(frame);
      } else {
        const icon = el('span','home-app-icon');
        const url = urls.get(h.icons[id]);
        if (url) { icon.classList.add('is-custom'); const img = el('img'); img.src = url; img.alt = ''; img.draggable = false; icon.append(img); }
        else icon.textContent = glyph;
        b.append(icon, el('span','home-app-label',name));
      }
      tile.append(b);
      if (editing) {
        tile.draggable = true;
        tile.addEventListener('dragstart', e => { dragged = id; e.dataTransfer.setData('text/plain',id); e.dataTransfer.effectAllowed = 'move'; tile.classList.add('dragging'); });
        tile.addEventListener('dragend', () => { dragged = null; tile.classList.remove('dragging'); });
        tile.addEventListener('dragover', e => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
        tile.addEventListener('drop', e => { if (dragged) { e.preventDefault(); const from = dragged; dragged = null; move(from,id); } });
        const arrows = el('div','tile-arrows');
        const prev = btn('‹', () => move(id,h.order[index-1])); prev.disabled = index === 0; prev.setAttribute('aria-label',name+' 앞으로 이동');
        const next = btn('›', () => move(id,h.order[index+1])); next.disabled = index === h.order.length-1; next.setAttribute('aria-label',name+' 뒤로 이동');
        arrows.append(prev,next); tile.append(arrows);
        if (h.icons[id]) {
          const reset = btn('↺', () => replaceImage('icon:'+id,null), 'tile-icon-reset');
          reset.setAttribute('aria-label',name+' 기본 아이콘 복원');
          reset.title = '기본 아이콘 복원'; tile.append(reset);
        }
      }
      grid.append(tile);
    });
    syncPhoto();
    syncWallpaper();
    $('#home-icon-set').value = h.iconSet;
    $('#home-theme').value = DESK.store.get().theme;
    $('#home-frame').value = h.photoFrame;
    $('#theme-photo-frame').value = h.photoFrame;
    $('#home-bg').value = h.background;
    syncIconControls();
    if (lastData) tick(lastData, favoriteUrl);
  }
  async function refresh() {
    const token = ++generation, h = state();
    const ids = new Set([h.photoId,h.wallpaperId,...Object.values(h.icons)].filter(Boolean));
    for (const [id,url] of urls) if (!ids.has(id)) { URL.revokeObjectURL(url); urls.delete(id); }
    await Promise.all([...ids].map(async id => {
      if (urls.has(id)) return;
      try { const record = await DESK.db.get(id); if (record && token === generation) urls.set(id,URL.createObjectURL(record.blob)); } catch (_) {}
    }));
    if (token === generation) render();
  }
  function imageId(h,key) { return key.startsWith('icon:') ? h.icons[key.slice(5)] : h[key]; }
  function assign(h,key,value) {
    if (key.startsWith('icon:')) { if (value) h.icons[key.slice(5)] = value; else delete h.icons[key.slice(5)]; }
    else h[key] = value;
  }
  function usedImageIds(h) {
    return [h.photoId,h.wallpaperId,...Object.values(h.icons),...Object.values(h.iconOriginals)];
  }
  async function dropUnused(ids) {
    for (const id of new Set(ids.filter(Boolean))) {
      if (usedImageIds(state()).includes(id)) continue;
      try { const row=await DESK.db.get(id); if(row && row.type==='home-image') await DESK.db.remove(id); } catch (_) {}
    }
  }
  function syncIconControls() {
    const id = $('#home-icon-target').value, h=state();
    const custom = !!h.icons[id];
    $('#home-icon-reset').disabled = !custom || uploading;
    $('#home-icon-erase').disabled = !custom || uploading;
    $('#home-icon-cut').disabled = !custom || uploading;
    $('#home-icon-original').disabled = !h.iconOriginals[id] || h.iconOriginals[id]===h.icons[id] || uploading;
    $('#home-icon-auto').checked=h.iconAuto;
    $('#home-icon-auto').disabled=uploading;
  }
  function iconStatus(message) { setText($('#home-icon-status'),message); }
  // Crop only the visible alpha bounds, with a little breathing room. Never stretch the subject.
  async function trimIcon(blob) {
    const bmp=await createImageBitmap(blob);
    const scale=Math.min(1,1024/Math.max(bmp.width,bmp.height));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0,c.width,c.height);bmp.close();
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    let x0=c.width,y0=c.height,x1=-1,y1=-1;
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
      if(data[(y*c.width+x)*4+3]>24){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
    }
    if(x1<x0||y1<y0)throw new Error('표시할 이미지가 없어요');
    const w=x1-x0+1,h=y1-y0+1, max=Math.max(w,h), pad=Math.max(2,Math.round(max*.04)), k=Math.min(1,512/(max+pad*2));
    const out=document.createElement('canvas');out.width=Math.max(1,Math.round((w+pad*2)*k));out.height=Math.max(1,Math.round((h+pad*2)*k));
    out.getContext('2d').drawImage(c,x0,y0,w,h,pad*k,pad*k,w*k,h*k);
    return new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error('아이콘 변환 실패')),'image/png'));
  }
  async function autoIcon(blob) {
    if(await DESK.cutout.alphaRatio(blob)>.02) {
      iconStatus('투명 배경의 여백을 정리하는 중...');
      return trimIcon(blob);
    }
    const cut=await DESK.cutout.run(blob,{engine:'auto',quality:'fast',strength:'normal',onProgress:iconStatus});
    return trimIcon(cut);
  }
  async function updateIcon(id,file=null) {
    if(uploading){toast('이미지 저장 중이에요');return;}
    if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)){toast('PNG, JPG, WebP 5MB 이하만 가능해요');return;}
    const before=state(), old=before.icons[id], oldOriginal=before.iconOriginals[id];
    if(!file&&!old)return;
    uploading=true;syncIconControls();
    const created=[];
    try {
      let originalId=oldOriginal||old, blob=file, processed=null, failed=false;
      if(file) {
        const bitmap=await createImageBitmap(file);bitmap.close();
        const row=await DESK.db.put(file,{type:'home-image',name:file.name});
        originalId=row.id;created.push(row.id);
      } else {
        const row=await DESK.db.get(originalId);if(!row)throw Error('원본을 찾지 못했어요');blob=row.blob;
      }
      if(!file||before.iconAuto){
        iconStatus('아이콘 배경 자동 제거 중...');toast('아이콘을 만드는 중이에요');
        try{processed=await autoIcon(blob);}catch(_){failed=true;}
      }
      if(failed&&!file){iconStatus('자동 분리가 어려워 기존 아이콘을 유지했어요. 직접 지우기를 사용해 주세요.');toast('자동 분리가 어려워 기존 아이콘을 유지했어요');return;}
      let resultId=originalId;
      if(processed){
        const row=await DESK.db.put(processed,{type:'home-image',name:'자동 배경 제거 아이콘',sourceImageId:originalId});
        resultId=row.id;created.push(row.id);
      }
      if(state()!==before){await dropUnused(created);return;}
      update(h=>{h.icons[id]=resultId;h.iconOriginals[id]=originalId;});
      await dropUnused([old,oldOriginal]);await refresh();
      const message=failed?'자동 분리가 어려워 원본을 저장했어요. 직접 지우기를 사용해 주세요.':processed?'배경 제거 · 투명 여백 정리 완료':'원본 아이콘 저장 완료';
      iconStatus(message);toast(message);
    } catch (_) {await dropUnused(created);iconStatus('아이콘을 저장하지 못했어요. 다시 시도해 주세요.');toast('아이콘을 저장하지 못했어요');}
    finally{uploading=false;syncIconControls();}
  }
  async function restoreIconOriginal() {
    if(uploading)return;
    const id=$('#home-icon-target').value,h=state(),original=h.iconOriginals[id],old=h.icons[id];
    if(!original||original===old)return;
    uploading=true;syncIconControls();
    try{
      if(!await DESK.db.get(original))throw Error();
      update(s=>s.icons[id]=original);
      await dropUnused([old]);await refresh();iconStatus('업로드한 원본 아이콘으로 돌아왔어요');toast('원본으로 복원했어요');
    }catch(_){toast('원본 아이콘을 찾지 못했어요');}
    finally{uploading=false;syncIconControls();}
  }
  async function eraseIcon() {
    const id = $('#home-icon-target').value, key = 'icon:'+id, source = state().icons[id];
    if (!source || uploading) return;
    try {
      const row = await DESK.db.get(source);
      if (!row || state().icons[id] !== source) return;
      await DESK.retouch.open(row.blob,row.blob,blob => {
        if (state().icons[id] !== source) { toast('이미지가 변경되어 저장하지 않았어요'); return; }
        replaceImage(key,new File([blob],'icon-edited.png',{type:'image/png'}));
      },{initialTool:'erase'});
    } catch (_) { toast('아이콘 편집을 열지 못했어요'); }
  }
  async function replaceImage(key,file,resetWallpaper=false) {
    if (uploading) { toast('이미지 저장 중이에요'); return; }
    if (file && (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5*1024*1024)) { toast('PNG, JPG, WebP 5MB 이하만 가능해요'); return; }
    uploading = true; syncIconControls();
    const before = state(), old = imageId(before,key), iconId=key.startsWith('icon:')?key.slice(5):null, oldOriginal=iconId?before.iconOriginals[iconId]:null;
    try {
      if (file) { const bitmap = await createImageBitmap(file); bitmap.close(); }
      const record = file ? await DESK.db.put(file,{type:'home-image',name:file.name}) : null;
      if (state() !== before) { if (record) await DESK.db.remove(record.id); return; }
      update(h => {
        assign(h,key,record ? record.id : null);
        if(iconId){
          if(!record) delete h.iconOriginals[iconId];
          else if(old&&!h.iconOriginals[iconId])h.iconOriginals[iconId]=old;
        }
        if (resetWallpaper && key==='wallpaperId') {
          const d=DESK.store.DEFAULTS.home;
          h.background=d.background;h.wallpaperFit=d.wallpaperFit;h.wallpaperVeil=d.wallpaperVeil;
        }
      });
      await dropUnused([old,oldOriginal]);
      await refresh(); toast('저장했어요');
    } catch (_) { toast('이미지를 저장하지 못했어요'); }
    finally { uploading = false; syncIconControls(); }
  }
  function edit(on) {
    editing = on; $('#home-editor').hidden = !on; $('#home-edit').textContent = on ? '완료' : '편집';
    render();
  }
  function renderTodos() {
    const list = $('#todo-list'); list.replaceChildren();
    for (const item of tools().todos) {
      const row = el('li', 'todo-row'); const label = el('label'); const check = el('input'); check.type = 'checkbox'; check.checked = !!item.done;
      check.addEventListener('change', () => { update((h,t) => { const found = t.todos.find(x=>x.id===item.id); if(found) found.done=check.checked; }); renderTodos(); });
      label.append(check,el('span',item.done?'done':'',item.text));
      const del = btn('×', () => { update((h,t) => { t.todos=t.todos.filter(x=>x.id!==item.id); }); renderTodos(); }); del.setAttribute('aria-label',item.text+' 삭제');
      row.append(label,del); list.append(row);
    }
    if (!list.children.length) list.append(el('li','sec-note','아직 할 일이 없어요.'));
  }
  function seconds(t) { return t.deadline ? Math.max(0,Math.ceil((t.deadline-Date.now())/1000)) : t.remaining; }
  function timerTick() {
    let t = tools().timer, left = seconds(t);
    if (t.deadline && left===0) { update((h,x)=>{x.timer.deadline=null;x.timer.remaining=0;}); t=tools().timer; toast('타이머 종료!'); }
    setText($('#timer-display'),String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0'));
    setText($('#timer-start'),t.deadline?'일시정지':left===0?'다시 시작':'시작');
    $('#timer-minutes').disabled = !!t.deadline;
    setText($('#timer-status'),left===0?'시간이 끝났어요.':t.deadline?'집중 중':'');
  }
  let calc = '0', acc = null, op = null, fresh = true;
  function calculator(key) {
    const result = (a,b,o) => o==='+'?a+b:o==='−'?a-b:o==='×'?a*b:a/b;
    if (key==='C') { calc='0'; acc=null; op=null; fresh=true; }
    else if (key==='⌫') { calc=fresh?'0':calc.slice(0,-1)||'0'; }
    else if (key==='±') { calc=String(-Number(calc)); }
    else if ('+−×÷='.includes(key)) {
      if (op && !fresh) { const n=result(acc,Number(calc),op); calc=Number.isFinite(n)?String(Number(n.toPrecision(12))):'오류'; }
      if (key==='=' || calc==='오류') { acc=null; op=null; } else { acc=Number(calc); op=key; }
      fresh=true;
    } else if (/^[0-9.]$/.test(key)) {
      if (fresh || calc==='오류') { calc=key==='.'?'0.':key; fresh=false; }
      else if (calc.length<15 && !(key==='.' && calc.includes('.'))) calc=calc==='0'&&key!=='.'?key:calc+key;
    }
    setText($('#calc-display'),calc);
  }
  let lastData = null;
  function tick(d,url) {
    lastData=d; favoriteUrl=url||''; favoriteName=d.fav&&d.fav.name||'';
    const date=new Date();
    setText($('#home-clock'),date.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}));
    setText($('#home-date'),date.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'}));
    setText($('#home-work-label'),d.label); setText($('#home-work-time'),d.time); setText($('#home-work-money'),'₩ '+d.amount);
    const next=d.dday;
    setText($('#home-work-link'),next ? next.item.title+' '+DESK.dday.label(next.days) : '근무 현황 ↗');
    const quote=$('#home-quote'); quote.hidden=!d.isQuote; setText(quote,d.isQuote?d.status:'');
    syncPhoto(); timerTick();
  }
  function enter(name) {
    if (name!=='home' && editing) edit(false);
    if (name==='home') render();
    if (name==='memo') $('#memo-text').value=tools().memo;
    if (name==='todo') renderTodos();
    if (name==='timer') { $('#timer-minutes').value=tools().timer.duration/60; timerTick(); }
  }
  function init(show) {
    navigate=show;
    $('#home-edit').onclick=()=>edit(!editing);
    $('#home-theme').onchange=e=>{DESK.store.update(s=>s.theme=e.target.value);document.documentElement.dataset.theme=e.target.value;};
    $('#home-edit-done').onclick=()=>edit(false);
    $('#home-icon-set').onchange=e=>{update(h=>h.iconSet=e.target.value);render();};
    const setPhotoFrame=e=>{update(h=>h.photoFrame=e.target.value);render();};
    $('#home-frame').onchange=setPhotoFrame;
    $('#theme-photo-frame').onchange=setPhotoFrame;
    const setBackground=e=>{update(h=>h.background=e.target.value);syncWallpaper();};
    $('#home-bg').oninput=setBackground;
    $('#theme-wall-color').oninput=setBackground;
    $('#theme-wall-fit').onchange=e=>{update(h=>h.wallpaperFit=e.target.value);syncWallpaper();};
    $('#theme-wall-veil').oninput=e=>{update(h=>h.wallpaperVeil=Number(e.target.value));syncWallpaper();};
    $('#theme-wall-upload').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)replaceImage('wallpaperId',f);};
    $('#theme-wall-reset').onclick=()=>replaceImage('wallpaperId',null,true);
    $('#home-order-reset').onclick=()=>{update(h=>h.order=[...DESK.store.DEFAULTS.home.order]);render();};
    for(const id of Object.keys(apps).filter(x=>x!=='work'&&x!=='photo')) { const option=el('option','',apps[id][0]);option.value=id;$('#home-icon-target').append(option); }
    const iconKey=()=> 'icon:'+$('#home-icon-target').value;
    $('#home-icon-target').onchange=syncIconControls;
    $('#home-icon-erase').onclick=eraseIcon;
    $('#home-icon-cut').onclick=()=>updateIcon($('#home-icon-target').value);
    $('#home-icon-original').onclick=restoreIconOriginal;
    $('#home-icon-auto').onchange=e=>{update(h=>h.iconAuto=e.target.checked);};
    for(const [prefix,key] of [['photo',()=> 'photoId'],['wall',()=> 'wallpaperId'],['icon',iconKey]]) {
      $('#home-'+prefix+'-upload').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f){if(prefix==='icon')updateIcon($('#home-icon-target').value,f);else replaceImage(key(),f);}};
      $('#home-'+prefix+'-reset').onclick=()=>replaceImage(key(),null);
    }
    $('#memo-text').oninput=e=>update((h,t)=>t.memo=e.target.value);
    $('#todo-form').onsubmit=e=>{e.preventDefault();const input=$('#todo-text'),text=input.value.trim();if(!text)return;update((h,t)=>t.todos.push({id:DESK.store.makeId(),text,done:false}));input.value='';renderTodos();};
    $('#timer-minutes').onchange=e=>{const v=Number(e.target.value);if(!Number.isFinite(v)||v<1||v>1440){e.target.value=tools().timer.duration/60;return;}update((h,t)=>{t.timer.duration=Math.round(v*60);t.timer.remaining=t.timer.duration;t.timer.deadline=null;});timerTick();};
    $('#timer-start').onclick=()=>{update((h,t)=>{const x=t.timer;if(x.deadline){x.remaining=seconds(x);x.deadline=null;}else{x.remaining=x.remaining||x.duration;x.deadline=Date.now()+x.remaining*1000;}});timerTick();};
    $('#timer-reset').onclick=()=>{update((h,t)=>{t.timer.remaining=t.timer.duration;t.timer.deadline=null;});timerTick();};
    for(const key of ['C','⌫','±','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','=']) $('#calc-keys').append(btn(key,()=>calculator(key),'calc-key'));
    refresh();
  }
  function reset() { editing=false; $('#home-editor').hidden=true; $('#home-edit').textContent='편집'; calc='0';acc=null;op=null;fresh=true;setText($('#calc-display'),'0');refresh(); }
  DESK.home={init,enter,tick,reset};
})(window.DESK);
