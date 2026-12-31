/* Phone-style launcher. Images stay in the existing IndexedDB; only their IDs are stored. */
(function (DESK) {
  'use strict';
  const { $, el, toast, setText } = DESK.ui;
  const apps = {
    work: ['근무 현황','◷'], photo: ['최애 사진','♡'], calendar: ['캘린더','▦'],
    translator: ['회사어','✉'], clip: ['복붙','▤'], dday: ['D-Day','♡'],
    memo: ['메모장','≡'], todo: ['할 일','✓'], timer: ['타이머','◴'],
    calc: ['계산기','±'], theme: ['꾸미기','✿'], settings: ['설정','⚙'], shortcuts: ['바로가기','↗'], lunch: ['점심룰렛','◉']
  };
  const state = () => DESK.store.get().home;
  const tools = () => DESK.store.get().tools;
  const update = fn => DESK.store.update(s => fn(s.home, s.tools));
  const urls = new Map();
  let navigate, editing = false, dragged = null, generation = 0, uploading = false;
  const fallback = 'assets/characters/web/2x/default-idle.webp';
  function btn(text, action, cls = '') {
    const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', action); return b;
  }
  function shortcut(id) { return tools().shortcuts.find(x=>x.id===id); }
  function appInfo(id) { return apps[id] || [shortcut(id)?.name || '바로가기','↗']; }
  function openLink(item) {
    const url=DESK.store.shortcutUrl(item?.url);
    if(!url){toast('올바른 웹 주소를 입력해 주세요');return;}
    window.open(url,'_blank','noopener,noreferrer');
  }
  function launch(id) { const item=shortcut(id);if(item)openLink(item);else navigate(id==='photo'?'theme':id); }
  function syncAppSelects() {
    if(!state().order.includes(selected))selected='work';
    for(const [selector,ids] of [['#home-layout-target',state().order],['#home-icon-target',state().order.filter(id=>!isWidget(id))]]) {
      const control=$(selector),previous=control.value;control.replaceChildren();
      for(const id of ids){const option=el('option','',appInfo(id)[0]);option.value=id;control.append(option);}
      if(ids.includes(previous))control.value=previous;
    }
  }
  let selected='work';
  const {layoutPlan,placeTile,dimensions,isWidget}=DESK.store;
  function selectTile(id) { selected=id; if(!isWidget(id)){ $('#home-icon-target').value=id; syncIconControls(); } render(); }
  function place(id,col,row) {
    const [w,h]=dimensions(state(),id);
    if(col<1||row<1||col+w>5||row+h>31){toast('이 위치에는 놓을 수 없어요');return;}
    update(s=>placeTile(s,id,col,row));selected=id;render();
  }
  function dockTile(id,index) {
    if(isWidget(id)){toast('독에는 앱 아이콘만 놓을 수 있어요');return;}
    if(!state().dock.includes(id)&&state().dock.length>=4){toast('독에는 앱을 최대 4개 놓을 수 있어요');return;}
    update(h=>{h.positions={...h.positions,...Object.fromEntries(Object.entries(layoutPlan(h)).map(([key,p])=>[key,{col:p.col,row:p.row}]))};
      h.dock=h.dock.filter(x=>x!==id);h.dock.splice(index===undefined?h.dock.length:index,0,id);});
    selected=id;render();
  }
  function undock(id) { update(h=>{h.dock=h.dock.filter(x=>x!==id);});selected=id;render(); }
  function dragItem(node,id,onDrop) {
    node.draggable=true;
    node.ondragstart=e=>{dragged=id;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';node.classList.add('dragging');};
    node.ondragend=()=>{dragged=null;node.classList.remove('dragging');};
    node.ondragover=e=>{if(dragged){e.preventDefault();e.dataTransfer.dropEffect='move';}};
    node.ondrop=e=>{if(dragged){e.preventDefault();e.stopPropagation();const from=dragged;dragged=null;if(from!==id)onDrop(from);}};
  }
  function syncLayoutControls(h,plan) {
    const target=$('#home-layout-target'),size=$('#home-layout-size'),inDock=h.dock.includes(selected),widget=isWidget(selected);
    target.value=selected;size.replaceChildren();
    const options=widget?[['compact','미니 · 2×1'],['square','정사각 · 2×2'],['wide','가로형 · 4×2'],['large','대형 · 4×3']]:[['0.75','작게'],['1','보통'],['1.15','크게']];
    for(const [value,label] of options){const option=el('option','',label);option.value=value;size.append(option);}
    size.value=widget?h.sizes[selected]||'square':String(h.iconScales[selected]||1);
    $('#home-layout-dock').hidden=widget;$('#home-layout-dock').textContent=inDock?'독에서 빼기':'독에 추가';
    $('#home-layout-dock').disabled=!inDock&&h.dock.length>=4;
    $('#home-layout-upload').disabled=selected==='work';
    const p=plan[selected],i=h.dock.indexOf(selected);
    $('#home-layout-left').disabled=inDock?i===0:!p||p.col===1;
    $('#home-layout-right').disabled=inDock?i===h.dock.length-1:!p||p.col+p.w>4;
    $('#home-layout-up').disabled=inDock||!p||p.row===1;
    $('#home-layout-down').disabled=inDock||!p||p.row+p.h>30;
    setText($('#home-layout-hint'),inDock?'독에서 좌우 이동하거나 홈의 빈 칸에 놓으세요.':'끌어서 이동하거나 빈 칸을 눌러 배치하세요.');
  }
  function syncPhoto() {
    const h = state(), src = urls.get(h.photoId) || fallback;
    const name = h.photoId ? '내 사진' : '꼬직 기본 이미지';
    for (const imageId of ['home-photo-img','theme-preview-img']) {
      const img = $('#'+imageId);
      if (!img) continue;
      if (img.getAttribute('src') !== src) img.src = src;
      img.alt = name;
    }
    setText($('#theme-photo-status'), h.photoId ? '내 사진' : '꼬직 기본');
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
    setText($('#theme-wall-status'),h.wallpaperId===DESK.store.firstRunAppearance().home.wallpaperId ? '기본 배경' : h.wallpaperId ? '내 사진' : '배경 사진 없음');
    $('#theme-wall-fit').disabled = $('#theme-wall-veil').disabled = !url;
  }
  function render() {
    const h = state(), grid = $('#home-grid');
    syncAppSelects();
    grid.dataset.icons = h.iconSet;
    grid.classList.toggle('editing', editing);
    grid.replaceChildren();
    const plan=layoutPlan(h);
    h.order.filter(id=>!h.dock.includes(id)).forEach(id => {
      const p=plan[id]; if(!p)return;
      const [name, glyph] = appInfo(id);
      const tile = el('div', 'home-tile tile-' + id);
      tile.dataset.id = id;
      tile.style.gridColumn=p.col+' / span '+p.w;tile.style.gridRow=p.row+' / span '+p.h;
      tile.style.setProperty('--icon-scale',h.iconScales[id]||1);
      tile.dataset.size=h.sizes[id]||'square';
      if (id === 'work' || id === 'photo') tile.classList.add('tile-widget');
      const b = btn('', () => {
        if (editing) { selectTile(id); return; }
        launch(id);
      }, 'home-app');
      b.setAttribute('aria-label', name);
      if (id === 'work') {
        b.append(el('span','work-kicker','퇴근까지'), el('strong','work-time','—'), el('span','work-money','₩ —'), el('span','work-link','근무 현황 ↗'));
        b.firstChild.id = 'home-work-label'; b.children[1].id = 'home-work-time'; b.children[2].id = 'home-work-money'; b.children[3].id = 'home-work-link';
      } else if (id === 'photo') {
        const frame = el('div','photo-frame frame-' + h.photoFrame);
        const img = el('img'); img.id = 'home-photo-img'; img.draggable = false;
        frame.append(img); b.append(frame);
      } else {
        const icon = el('span','home-app-icon');
        const url = urls.get(h.icons[id]);
        if (url) { icon.classList.add('is-custom'); const img = el('img'); img.src = url; img.alt = ''; img.draggable = false; icon.append(img); }
        else icon.textContent = glyph;
        b.append(icon, el('span','home-app-label',name));
      }
      tile.append(b);
      if (editing) {
        tile.classList.toggle('selected',selected===id);
        dragItem(tile,id,from=>place(from,p.col,p.row));
        if (h.icons[id]) {
          const reset = btn('↺', () => replaceImage('icon:'+id,null), 'tile-icon-reset');
          reset.setAttribute('aria-label',name+' 기본 아이콘 복원');
          reset.title = '기본 아이콘 복원'; tile.append(reset);
        }
      }
      grid.append(tile);
    });
    if(editing) {
      const end=Math.min(30,Math.max(4,...Object.values(plan).map(p=>p.row+p.h-1))+1);
      for(let row=1;row<=end;row++)for(let col=1;col<=4;col++){
        if(Object.values(plan).some(p=>col>=p.col&&col<p.col+p.w&&row>=p.row&&row<p.row+p.h))continue;
        const slot=btn('+',()=>place(selected,col,row),'home-slot');slot.style.gridColumn=col;slot.style.gridRow=row;slot.dataset.col=col;slot.dataset.row=row;
        slot.setAttribute('aria-label',row+'행 '+col+'열에 배치');
        slot.ondragover=e=>{if(dragged)e.preventDefault();};slot.ondrop=e=>{if(dragged){e.preventDefault();e.stopPropagation();const id=dragged;dragged=null;place(id,col,row);}};
        grid.append(slot);
      }
    }
    const dock=$('#home-dock-apps');dock.dataset.icons=h.iconSet;dock.classList.toggle('editing',editing);dock.replaceChildren();
    h.dock.forEach((id,index)=>{
      const [name,glyph]=appInfo(id),b=btn('',()=>editing?selectTile(id):launch(id),'dock-app');
      b.dataset.id=id;b.setAttribute('aria-label',name);b.title=name;b.style.setProperty('--icon-scale',h.iconScales[id]||1);
      const icon=el('span','home-app-icon'),url=urls.get(h.icons[id]);
      if(url){icon.classList.add('is-custom');const img=el('img');img.src=url;img.alt='';img.draggable=false;icon.append(img);}else icon.textContent=glyph;
      b.append(icon,el('span','home-app-label',name));
      if(editing){b.classList.toggle('selected',selected===id);dragItem(b,id,from=>dockTile(from,index));}
      dock.append(b);
    });
    if(editing&&h.dock.length<4){const add=btn('+',()=>dockTile(selected),'dock-add');add.disabled=isWidget(selected);add.setAttribute('aria-label','선택 앱을 독에 추가');dock.append(add);}
    if(!editing&&!h.dock.length)dock.append(btn('+ 즐겨찾기 설정',()=>edit(true),'dock-empty'));
    dock.ondragover=e=>{if(editing&&dragged)e.preventDefault();};dock.ondrop=e=>{if(editing&&dragged){e.preventDefault();const id=dragged;dragged=null;dockTile(id);}};
    syncLayoutControls(h,plan);
    syncPhoto();
    syncWallpaper();
    $('#home-icon-set').value = h.iconSet;
    $('#home-theme').value = DESK.store.get().theme;
    $('#home-frame').value = h.photoFrame;
    $('#theme-photo-frame').value = h.photoFrame;
    $('#home-bg').value = h.background;
    syncIconControls();
    if (lastData) tick(lastData);
  }
  async function refresh() {
    const token = ++generation, h = state();
    const ids = new Set([h.photoId,h.photoOriginalId,h.wallpaperId,...Object.values(h.icons)].filter(Boolean));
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
    return [h.photoId,h.photoOriginalId,h.wallpaperId,...Object.values(h.icons),...Object.values(h.iconOriginals)];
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
    for(const id of ['theme-photo-cut','theme-photo-erase','theme-photo-reset','home-photo-reset']) {
      const button=$('#'+id);if(button)button.disabled=uploading||!h.photoId;
    }
    $('#theme-photo-original').disabled=uploading||!h.photoOriginalId||h.photoOriginalId===h.photoId;
    for(const id of ['theme-photo-upload','home-photo-upload']) $('#'+id).disabled=uploading;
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
      if(state()!==before||(!apps[id]&&!shortcut(id))){await dropUnused(created);return;}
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
  function photoStatus(message){setText($('#theme-photo-edit-status'),message);}
  async function updatePhoto(file,mode='upload') {
    if(uploading){toast('이미지 저장 중이에요');return;}
    if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)){toast('PNG, JPG, WebP 5MB 이하만 가능해요');return;}
    const before=state(),old=before.photoId,previous=before.photoOriginalId,created=[];
    if(!file&&!old)return;
    uploading=true;syncIconControls();
    try {
      if(mode==='reset'){
        update(h=>{h.photoId=null;h.photoOriginalId=null;});
        await dropUnused([old,previous]);await refresh();photoStatus('기본 이미지 사용 중');return;
      }
      let original=previous||old,source=file;
      if(file){
        const bitmap=await createImageBitmap(file);bitmap.close();
        const rec=await DESK.db.put(file,{type:'home-image',name:file.name});
        original=rec.id;created.push(original);
      }else{
        const rec=await DESK.db.get(original);if(!rec?.blob)throw Error('원본 없음');source=rec.blob;
      }
      let result=original,failed=false;
      if(mode!=='original'){
        photoStatus('배경 제거 중…');toast('홈 사진 배경을 제거하는 중이에요');
        try{
          if(mode==='cut'||await DESK.cutout.alphaRatio(source)<.02){
            const blob=await DESK.cutout.run(source,{engine:'auto',quality:'fine',strength:'normal',onProgress:photoStatus});
            const rec=await DESK.db.put(blob,{type:'home-image',name:'홈 사진 배경 제거',sourceImageId:original});
            result=rec.id;created.push(result);
          }
        }catch(_){failed=true;}
        if(failed&&!file){photoStatus('자동 분리가 어려워 현재 사진을 유지했어요. 직접 지우기를 사용해 주세요.');return;}
      }
      if(state().photoId!==old||state().photoOriginalId!==previous){await dropUnused(created);return;}
      update(h=>{h.photoId=result;h.photoOriginalId=original;});
      await dropUnused([old,previous]);await refresh();
      const msg=failed?'자동 분리가 어려워 원본을 저장했어요. 직접 지우기를 사용해 주세요.':mode==='original'?'업로드한 원본 사용 중':'투명 배경 사진 저장 완료';
      photoStatus(msg);toast(msg);
    }catch(_){await dropUnused(created);photoStatus('이미지를 저장하지 못했어요. 다시 시도해 주세요.');toast('이미지를 저장하지 못했어요');}
    finally{uploading=false;syncIconControls();}
  }
  async function erasePhoto(){
    const h=state(),current=h.photoId,original=h.photoOriginalId||current;
    if(!current||uploading)return;
    try{
      const [src,cut]=await Promise.all([DESK.db.get(original),DESK.db.get(current)]);
      if(!src?.blob||!cut?.blob||state().photoId!==current)return;
      await DESK.retouch.open(src.blob,cut.blob,async blob=>{
        if(uploading||state().photoId!==current)return;
        uploading=true;syncIconControls();
        let id;
        try{
          const rec=await DESK.db.put(blob,{type:'home-image',name:'홈 사진 브러시 편집',sourceImageId:original});id=rec.id;
          if(state().photoId!==current){await dropUnused([id]);return;}
          update(s=>{s.photoId=id;s.photoOriginalId=original;});
          await dropUnused([current]);await refresh();photoStatus('브러시 편집 저장 완료');
        }catch(_){await dropUnused([id]);toast('편집한 사진을 저장하지 못했어요');}
        finally{uploading=false;syncIconControls();}
      },{initialTool:'erase'});
    }catch(_){toast('사진 편집을 열지 못했어요');}
  }
  async function replaceImage(key,file,resetWallpaper=false) {
    if(key==='photoId')return updatePhoto(file,file?'upload':'reset');
    if (uploading) { toast('이미지 저장 중이에요'); return; }
    if (file && (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5*1024*1024)) { toast('PNG, JPG, WebP 5MB 이하만 가능해요'); return; }
    uploading = true; syncIconControls();
    const before = state(), old = imageId(before,key), iconId=key.startsWith('icon:')?key.slice(5):null, oldOriginal=iconId?before.iconOriginals[iconId]:null;
    try {
      if (file) { const bitmap = await createImageBitmap(file); bitmap.close(); }
      const record = file ? await DESK.db.put(file,{type:'home-image',name:file.name}) : null;
      if (state() !== before) { if (record) await DESK.db.remove(record.id); return; }
      update(h => {
        assign(h,key,record ? record.id : resetWallpaper && key==='wallpaperId' ? DESK.store.firstRunAppearance().home.wallpaperId : null);
        if(iconId){
          if(!record) delete h.iconOriginals[iconId];
          else if(old&&!h.iconOriginals[iconId])h.iconOriginals[iconId]=old;
        }
        if (resetWallpaper && key==='wallpaperId') {
          const d=DESK.store.firstRunAppearance().home;
          h.background=d.background;h.wallpaperFit=d.wallpaperFit;h.wallpaperVeil=d.wallpaperVeil;
        }
      });
      await dropUnused([old,oldOriginal]);
      await refresh(); toast('저장했어요');
    } catch (_) { toast('이미지를 저장하지 못했어요'); }
    finally { uploading = false; syncIconControls(); }
  }
  function edit(on) {
    editing = on; $('#home-layout-controls').hidden = !on; $('#home-editor').hidden = !on; $('#home-edit').textContent = on ? '완료' : '편집';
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
  let editingLink=null;
  function resetLinkForm() {
    editingLink=null;$('#shortcut-form').reset();setText($('#shortcut-save'),'추가');$('#shortcut-cancel').hidden=true;
  }
  function renderShortcuts() {
    const list=$('#shortcut-list');list.replaceChildren();
    for(const item of tools().shortcuts) {
      const row=el('li','shortcut-row'), info=el('div','shortcut-info');
      const title=btn(item.name,()=>openLink(item),'shortcut-open');title.title=item.url;
      info.append(title,el('span','shortcut-url',item.url));
      const actions=el('div','shortcut-actions');
      const pin=btn(item.pinned?'홈에서 빼기':'홈에 추가',()=>{
        update((h,t)=>{const link=t.shortcuts.find(x=>x.id===item.id);if(!link)return;link.pinned=!link.pinned;
          if(link.pinned)h.order.push(link.id);else {h.order=h.order.filter(x=>x!==link.id);h.dock=h.dock.filter(x=>x!==link.id);delete h.positions[link.id];}});
        renderShortcuts();render();toast(item.pinned?'홈에 추가했어요':'홈에서 뺐어요');
      },'btn btn-ghost btn-sm');pin.setAttribute('aria-label',item.name+' '+pin.textContent);
      const editBtn=btn('수정',()=>{editingLink=item.id;$('#shortcut-name').value=item.name;$('#shortcut-url').value=item.url;setText($('#shortcut-save'),'저장');$('#shortcut-cancel').hidden=false;$('#shortcut-name').focus();},'btn btn-ghost btn-sm');
      const del=btn('삭제',async()=>{if(!confirm(item.name+' 바로가기를 삭제할까요?'))return;const h=state(),old=[h.icons[item.id],h.iconOriginals[item.id]];
        update((home,t)=>{t.shortcuts=t.shortcuts.filter(x=>x.id!==item.id);home.order=home.order.filter(x=>x!==item.id);home.dock=home.dock.filter(x=>x!==item.id);delete home.positions[item.id];delete home.icons[item.id];delete home.iconOriginals[item.id];delete home.iconScales[item.id];});
        if(editingLink===item.id)resetLinkForm();renderShortcuts();await dropUnused(old);refresh();
      },'btn btn-ghost btn-sm');
      actions.append(pin,editBtn,del);row.append(info,actions);list.append(row);
    }
    if(!list.children.length)list.append(el('li','sec-note','자주 사용하는 사이트를 추가해 보세요.'));
  }
  const wheelColors=['#e9bdbf','#f2d7ad','#d8dec0','#b9d8d0','#bfcde6','#d5c2df','#ebc9bc','#d6d5d2'];
  let rotation=0,spinTimer=null;
  function renderLunch() {
    const {menus,last}=tools().lunch,wheel=$('#lunch-wheel'),list=$('#lunch-list');
    const n=menus.length, step=360/Math.max(1,n);
    if(spinTimer===null&&menus.includes(last)) {
      const target=(360-(menus.indexOf(last)+.5)*step)%360;
      const delta=(target-rotation%360+540)%360-180;
      if(Math.abs(delta)>.001)rotation+=delta;
    }
    const signature=JSON.stringify(menus);
    if(wheel.dataset.signature!==signature) {
      wheel.replaceChildren();wheel.dataset.signature=signature;
      menus.forEach((name,i)=>{
        const a=(i+.5)*step*Math.PI/180;
        const label=el('span','wheel-label',n>12?String(i+1):name);
        label.style.left='calc(50% + '+(Math.sin(a)*80).toFixed(3)+'px)';
        label.style.top='calc(50% + '+(-Math.cos(a)*80).toFixed(3)+'px)';
        label.style.transform='translate(-50%,-50%) rotate('+(-rotation)+'deg)';
        label.title=name;wheel.append(label);
      });
    }
    wheel.style.transform='rotate('+rotation+'deg)';wheel.dataset.many=String(n>12);
    for(const label of wheel.children)label.style.transform='translate(-50%,-50%) rotate('+(-rotation)+'deg)';
    wheel.style.background=n?'conic-gradient('+menus.map((x,i)=>wheelColors[i%wheelColors.length]+' '+(i*step)+'deg '+((i+1)*step)+'deg').join(',')+')':'#e5e5e2';
    setText($('#lunch-result'),spinTimer!==null?'고르는 중…':last||'오늘 뭐 먹지?');
    $('#lunch-spin').disabled=!n||spinTimer!==null;
    $('#lunch-add').disabled=n>=24||spinTimer!==null;
    $('#lunch-reset').disabled=spinTimer!==null;
    list.replaceChildren();
    for(const name of menus){const row=el('li','lunch-item');row.append(el('span','',n>12?(menus.indexOf(name)+1)+'. '+name:name));
      const del=btn('×',()=>{update((h,t)=>{t.lunch.menus=t.lunch.menus.filter(x=>x!==name);if(t.lunch.last===name)t.lunch.last='';});rotation=0;renderLunch();},'lunch-delete');
      del.setAttribute('aria-label',name+' 삭제');del.disabled=spinTimer!==null;row.append(del);list.append(row);}
    if(!n)list.append(el('li','sec-note','메뉴를 추가해 주세요.'));
  }
  function spinLunch() {
    const menus=[...tools().lunch.menus];if(!menus.length||spinTimer!==null)return;
    const index=Math.floor(Math.random()*menus.length),step=360/menus.length;
    const target=(360-(index+.5)*step)%360;
    rotation+=1440+((target-rotation%360+360)%360);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    spinTimer=setTimeout(()=>{
      spinTimer=null;
      update((h,t)=>{if(t.lunch.menus.includes(menus[index]))t.lunch.last=menus[index];});
      renderLunch();
    },reduced?30:1250);
    renderLunch();setText($('#lunch-result'),'고르는 중…');
  }
  function initExtraApps() {
    $('#shortcut-form').onsubmit=e=>{e.preventDefault();const name=$('#shortcut-name').value.trim(),url=DESK.store.shortcutUrl($('#shortcut-url').value);
      if(!name||!url){toast('이름과 올바른 http(s) 주소를 입력해 주세요');return;}
      if(!editingLink&&tools().shortcuts.length>=30){toast('바로가기는 30개까지 등록할 수 있어요');return;}
      update((h,t)=>{const item=t.shortcuts.find(x=>x.id===editingLink);if(item){item.name=name;item.url=url;}else t.shortcuts.push({id:'link-'+DESK.store.makeId(),name,url,pinned:false});});
      resetLinkForm();renderShortcuts();render();toast('바로가기를 저장했어요');
    };
    $('#shortcut-cancel').onclick=resetLinkForm;
    $('#lunch-form').onsubmit=e=>{e.preventDefault();if(spinTimer!==null)return;const input=$('#lunch-menu'),name=input.value.trim();if(!name)return;
      if(tools().lunch.menus.includes(name)){toast('이미 등록된 메뉴예요');return;}
      if(tools().lunch.menus.length>=24){toast('메뉴는 24개까지 등록할 수 있어요');return;}
      update((h,t)=>t.lunch.menus.push(name));input.value='';rotation=0;renderLunch();
    };
    $('#lunch-reset').onclick=()=>{if(spinTimer!==null||!confirm('기본 메뉴 목록으로 되돌릴까요?'))return;update((h,t)=>t.lunch={menus:[...DESK.store.DEFAULTS.tools.lunch.menus],last:''});rotation=0;renderLunch();};
    $('#lunch-spin').onclick=spinLunch;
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
    else if (key==='⌫') { calc=fresh?'0':calc.slice(0,-1)||'0';if(calc==='-')calc='0'; }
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
  // Use the same calculation path for clicks, main keyboard and physical numpad.
  // Numpad scan codes also work when Num Lock is off (only in the calculator).
  const calcNumpad = Object.freeze({
    NumpadAdd:'+', NumpadSubtract:'−', NumpadMultiply:'×', NumpadDivide:'÷',
    NumpadDecimal:'.', NumpadComma:'.', NumpadEnter:'=', NumpadEqual:'='
  });
  const calcKeyboard = Object.freeze({
    '+':'+', '-':'−', '−':'−', '*':'×', '×':'×', '/':'÷', '÷':'÷',
    '.':'.', ',':'.', '=':'=', Enter:'=', Backspace:'⌫',
    Delete:'C', Escape:'C', c:'C', C:'C'
  });
  function calculatorKeydown(event) {
    const app=$('#app'), screen=$('#screen-calc');
    if (app.dataset.screen!=='calc' || screen.hidden || app.classList.contains('is-collapsed')) return;
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])') || !$('#onb').hidden) return;
    const target=event.target;
    if (target instanceof Element && (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') || target.isContentEditable)) return;
    // Let Enter activate navigation/header buttons if focus was deliberately moved there.
    if (event.key==='Enter' && target instanceof Element && target.closest('button') && !screen.contains(target) && target.getClientRects().length) return;
    const digit=/^Numpad([0-9])$/.exec(event.code);
    const key=digit ? digit[1] : Object.hasOwn(calcNumpad,event.code) ? calcNumpad[event.code] :
      /^[0-9]$/.test(event.key) ? event.key : Object.hasOwn(calcKeyboard,event.key) ? calcKeyboard[event.key] : '';
    if (!key) return;
    // Prevent Enter from also clicking the currently focused key, and stop
    // Backspace/number-pad navigation keys from acting on the page.
    event.preventDefault();
    calculator(key);
  }
  let lastData = null;
  function tick(d) {
    lastData=d;
    const date=new Date();
    setText($('#home-clock'),date.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}));
    setText($('#home-date'),date.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'}));
    setText($('#home-work-label'),d.label); setText($('#home-work-time'),d.time); setText($('#home-work-money'),'₩ '+d.amount);
    const next=d.dday;
    setText($('#home-work-link'),next ? next.item.title+' '+DESK.dday.label(next.days) : '근무 현황 ↗');
    const quote=$('#home-quote'); quote.hidden=!d.isQuote; setText(quote,d.isQuote?d.status:'');
    syncPhoto(); timerTick();
  }
  // Auto-save on input, with an explicit Save button and a separate new draft.
  // Keep unsaved text in the editor when storage is full; never switch over it.
  let memoId=null,memoDirty=false;
  function memoTitle(note) {
    return note.title.trim() || note.text.split(/\r?\n/).find(line=>line.trim())?.trim().slice(0,60) || '제목 없음';
  }
  function memoStatus(text,error=false) {
    const node=$('#memo-status');node.textContent=text;node.dataset.error=String(error);
  }
  function renderMemos() {
    const list=$('#memo-list'),notes=tools().memos;
    list.replaceChildren();setText($('#memo-count'),notes.length+'개');$('#memo-empty').hidden=notes.length>0;
    notes.forEach(note=>{
      const title=memoTitle(note);
      const row=el('li','memo-row'+(note.id===memoId?' is-active':''));
      row.dataset.id=note.id;
      const open=btn('',()=>openMemo(note.id),'memo-open');
      open.setAttribute('aria-label',title+' 열기');open.title=title;
      if(note.id===memoId)open.setAttribute('aria-current','true');
      open.append(el('strong','',title),el('span','',note.text.replace(/\s+/g,' ').trim().slice(0,100)||'내용 없음'));
      const del=btn('삭제',()=>{
        if(!confirm('“'+title+'” 메모를 삭제할까요?'))return;
        if(!DESK.store.memoRemove(note.id)){memoStatus('삭제하지 못했어요. 저장 공간을 확인해주세요.',true);return;}
        if(memoId===note.id){memoId=null;memoDirty=false;$('#memo-title').value='';$('#memo-text').value='';memoStatus('메모를 삭제했어요.');}
        renderMemos();
      },'btn btn-ghost btn-sm memo-delete');
      del.setAttribute('aria-label',title+' 삭제');row.append(open,del);list.append(row);
    });
  }
  function saveMemo(explicit=false) {
    const title=$('#memo-title').value,text=$('#memo-text').value;
    const result=DESK.store.memoWrite(memoId,title,text);
    if(!result.ok){memoDirty=true;memoStatus('저장하지 못했어요. 다른 메모를 지워 공간을 확보하거나 내용을 복사해두세요.',true);return false;}
    memoId=result.id;memoDirty=false;
    memoStatus(memoId?(explicit?'저장했어요.':'이 기기에 자동 저장했습니다.'):'제목이나 내용을 입력해 주세요.');
    renderMemos();
    return true;
  }
  function loadMemoEditor(id) {
    const note=tools().memos.find(n=>n.id===id);
    memoId=note?.id||null;memoDirty=false;
    $('#memo-title').value=note?.title||'';$('#memo-text').value=note?.text||'';
    memoStatus('이 기기에 자동 저장됩니다.');renderMemos();
  }
  function openMemo(id) {
    if(memoDirty&&!saveMemo())return;
    if(!DESK.store.memoSelect(id)){memoStatus('메모를 열지 못했어요. 저장 공간을 확인해주세요.',true);return;}
    loadMemoEditor(id);
    $('#content-panel').scrollTop=0;
    if(id===null)$('#memo-title').focus();
  }
  function enter(name) {
    if (name!=='home' && editing) edit(false);
    // Keep the existing launcher and decoded photos mounted between routes.
    // Appearance changes already render/refresh explicitly at their source.
    if (name==='home') {
      if (!$('#home-grid').childElementCount) render();
      else $('#home-theme').value = DESK.store.get().theme;
    }
    if (name==='memo') { if(memoDirty)renderMemos();else loadMemoEditor(tools().activeMemoId); }
    if (name==='todo') renderTodos();
    if (name==='shortcuts') renderShortcuts();
    if (name==='lunch') renderLunch();
    if (name==='timer') { $('#timer-minutes').value=tools().timer.duration/60; timerTick(); }
  }

  // Export only the visible design, not personal work records or private links.
  async function exportAppearance() {
    const button=$('#appearance-export');
    if(uploading||button.disabled)return;
    button.disabled=true;
    try {
      const s=DESK.store.get(), home=JSON.parse(JSON.stringify(s.home));
      const allowed=DESK.store.DEFAULTS.home.order;
      home.order=home.order.filter(id=>allowed.includes(id));
      home.dock=home.dock.filter(id=>allowed.includes(id));
      home.positions=Object.fromEntries(Object.entries(layoutPlan(s.home)).filter(([id])=>allowed.includes(id)).map(([id,p])=>[id,{col:p.col,row:p.row}]));
      for(const key of ['icons','iconOriginals','iconScales','sizes'])home[key]=Object.fromEntries(Object.entries(home[key]||{}).filter(([id])=>allowed.includes(id)));
      // Only the displayed version is packaged. Unused uploads and originals are private.
      home.iconOriginals={};home.photoOriginalId=null;
      const favorite=s.characterSettings.type==='none'?null:DESK.favorites.active();
      const activeId=favorite&&DESK.favorites.activeImageId(favorite);
      const activeFavorite=favorite?{name:favorite.name,showName:favorite.showName,accentColor:favorite.accentColor,imageId:activeId||null}:null;
      const ids=[...new Set([home.wallpaperId,home.photoId,...Object.values(home.icons),activeId].filter(Boolean))];
      const images={};
      for(const id of ids) {
        const record=await DESK.db.get(id);
        if(!record?.blob)throw new Error('저장된 이미지가 없어요');
        if(!['image/png','image/jpeg','image/webp'].includes(record.blob.type))throw new Error('지원하지 않는 이미지 형식');
        images[id]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(record.blob);});
      }
      const payload={format:'ccojik-appearance',version:1,theme:s.theme,home,characterSettings:{...s.characterSettings},favorite:activeFavorite,favoriteSettings:{decoration:s.favoriteSettings.decoration,decorationLevel:s.favoriteSettings.decorationLevel},images};
      const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='ccojik-appearance.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      toast('현재 꾸미기 설정을 내보냈어요');
    } catch (e) {toast('내보내기 실패: '+(e.message||'이미지를 확인해 주세요'));}
    finally {button.disabled=false;}
  }
  function init(show) {
    navigate=show;
    initExtraApps();
    $('#appearance-export').onclick=exportAppearance;
    $('#home-edit').onclick=()=>edit(!editing);
    $('#home-theme').onchange=e=>{DESK.store.update(s=>s.theme=e.target.value);document.documentElement.dataset.theme=e.target.value;};
    $('#home-edit-done').onclick=()=>edit(false);
    $('#home-icon-set').onchange=e=>{update(h=>h.iconSet=e.target.value);render();};
    const setPhotoFrame=e=>{update(h=>h.photoFrame=e.target.value);render();};
    $('#home-frame').onchange=setPhotoFrame;
    $('#theme-photo-frame').onchange=setPhotoFrame;
    $('#theme-photo-upload').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)replaceImage('photoId',f);};
    $('#theme-photo-reset').onclick=()=>replaceImage('photoId',null);
    $('#theme-photo-cut').onclick=()=>updatePhoto(null,'cut');
    $('#theme-photo-original').onclick=()=>updatePhoto(null,'original');
    $('#theme-photo-erase').onclick=erasePhoto;
    const setBackground=e=>{update(h=>h.background=e.target.value);syncWallpaper();};
    $('#home-bg').oninput=setBackground;
    $('#theme-wall-color').oninput=setBackground;
    $('#theme-wall-fit').onchange=e=>{update(h=>h.wallpaperFit=e.target.value);syncWallpaper();};
    $('#theme-wall-veil').oninput=e=>{update(h=>h.wallpaperVeil=Number(e.target.value));syncWallpaper();};
    $('#theme-wall-upload').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)replaceImage('wallpaperId',f);};
    $('#theme-wall-reset').onclick=()=>replaceImage('wallpaperId',null,true);
    $('#home-order-reset').onclick=()=>{const d=DESK.store.firstRunAppearance().home;update(h=>{h.order=[...d.order,...tools().shortcuts.filter(x=>x.pinned).map(x=>x.id)];h.dock=d.dock;h.positions=d.positions;h.sizes=d.sizes;h.iconScales=d.iconScales;});render();};
    $('#home-layout-target').onchange=e=>selectTile(e.target.value);
    $('#home-layout-size').onchange=e=>{
      const value=e.target.value;
      update(h=>{if(isWidget(selected)){const old=layoutPlan(h)[selected];h.sizes[selected]=value;const [w,hh]=dimensions(h,selected);if(old)placeTile(h,selected,Math.min(old.col,5-w),Math.min(old.row,31-hh));}else h.iconScales[selected]=Number(value);});render();
    };
    $('#home-layout-dock').onclick=()=>state().dock.includes(selected)?undock(selected):dockTile(selected);
    $('#home-layout-upload').onclick=()=>{if(selected==='photo')$('#home-photo-upload').click();else if(!isWidget(selected)){$('#home-icon-target').value=selected;syncIconControls();$('#home-icon-upload').click();}};
    for(const [dir,dx,dy] of [['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]])$('#home-layout-'+dir).onclick=()=>{
      const h=state(),i=h.dock.indexOf(selected);if(i>=0){if(dx)dockTile(selected,i+dx);return;}const p=layoutPlan(h)[selected];if(p)place(selected,p.col+dx,p.row+dy);
    };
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
    $('#memo-title').oninput=$('#memo-text').oninput=()=>{memoDirty=true;saveMemo();};
    $('#memo-new').onclick=()=>openMemo(null);
    $('#memo-save').onclick=()=>saveMemo(true);
    $('#todo-form').onsubmit=e=>{e.preventDefault();const input=$('#todo-text'),text=input.value.trim();if(!text)return;update((h,t)=>t.todos.push({id:DESK.store.makeId(),text,done:false}));input.value='';renderTodos();};
    $('#timer-minutes').onchange=e=>{const v=Number(e.target.value);if(!Number.isFinite(v)||v<1||v>1440){e.target.value=tools().timer.duration/60;return;}update((h,t)=>{t.timer.duration=Math.round(v*60);t.timer.remaining=t.timer.duration;t.timer.deadline=null;});timerTick();};
    $('#timer-start').onclick=()=>{update((h,t)=>{const x=t.timer;if(x.deadline){x.remaining=seconds(x);x.deadline=null;}else{x.remaining=x.remaining||x.duration;x.deadline=Date.now()+x.remaining*1000;}});timerTick();};
    $('#timer-reset').onclick=()=>{update((h,t)=>{t.timer.remaining=t.timer.duration;t.timer.deadline=null;});timerTick();};
    for(const key of ['C','⌫','±','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','=']) $('#calc-keys').append(btn(key,()=>calculator(key),'calc-key'));
    document.addEventListener('keydown',calculatorKeydown);
    refresh();
  }
  function reset() { memoId=null;memoDirty=false; if(spinTimer!==null)clearTimeout(spinTimer);spinTimer=null;rotation=0;resetLinkForm();editing=false; $('#home-layout-controls').hidden=true; $('#home-editor').hidden=true; $('#home-edit').textContent='편집'; calc='0';acc=null;op=null;fresh=true;setText($('#calc-display'),'0');refresh(); }
  function refreshAppearance() { selected='work'; edit(false); return refresh(); }
  DESK.home={init,enter,tick,reset,refreshAppearance,isBusy:()=>uploading};
})(window.DESK);
