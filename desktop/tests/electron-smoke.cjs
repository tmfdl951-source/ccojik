// Execute on a dedicated Windows CI runner, not alongside a user's installed DESK.
const { _electron }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const packaged=process.env.DESK_ELECTRON_PATH;
 const electron=await _electron.launch({executablePath:packaged||require('electron'),args:packaged?[]:[path.resolve(__dirname,'..')]});
 try {
  const page=await electron.firstWindow();
  if(process.env.DESK_REQUIRE_FONTS==='1'){
    await page.waitForFunction(()=>[...document.fonts].some(f=>f.family.replace(/"/g,'')==='KGE-ModuBold'&&f.status==='loaded'));
    const localFonts=await page.evaluate(async()=>{try{const r=await fetch('assets/fonts/embedded.css');return r.ok&&(await r.text()).includes('KGE-ModuBold');}catch(_){return false;}});
    assert(localFonts,'offline embedded font stylesheet must be present');
  }
  // Check the actual packaged EXE icon using the Windows shell, rather than just a filename.
  if(packaged){
    const info=await electron.evaluate(async({app,nativeImage})=>{
      const icon=nativeImage.createFromPath(process.resourcesPath+'/branding/icon.ico');
      const shellIcon=await app.getFileIcon(app.getPath('exe'),{size:'normal'});
      const bitmap=shellIcon.toBitmap();let light=0,dark=0,visible=0;
      for(let i=0;i<bitmap.length;i+=4){const [b,g,r,a]=bitmap.subarray(i,i+4);if(a<128)continue;visible++;if(r>210&&g>210&&b>200)light++;if(r<100&&g<100&&b<100)dark++;}
      return {hasAsset:!icon.isEmpty(),hasShellIcon:!shellIcon.isEmpty(),light:light/visible,dark:dark/visible};
    });
    assert(info.hasAsset&&info.hasShellIcon,'custom application icon must be bundled and registered');
    assert(info.light>.25&&info.dark>.04,'Windows executable icon must contain the ivory background and dark character lines');
  }
  await page.waitForSelector('#home-grid .home-tile');
  if(await page.locator('#onb').isVisible()) await page.locator('#onb-form button[type="submit"]').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.home-app-icon.is-custom img')].length===12 && [...document.querySelectorAll('.home-app-icon.is-custom img')].every(x=>x.complete&&x.naturalWidth>0) && document.querySelector('#screen-home').style.backgroundImage.includes('blob:'));
  assert.equal(await page.locator('html').getAttribute('data-theme'),'mocha');
  const snapshot=()=>electron.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];return {bounds:w.getBounds(),min:w.getMinimumSize(),resize:w.isResizable(),pin:w.isAlwaysOnTop(),movable:w.isMovable(),minimized:w.isMinimized()};});
  const wait=async predicate=>{for(let i=0;i<40;i++){const s=await snapshot();if(predicate(s))return s;await new Promise(r=>setTimeout(r,150));}throw Error('window state did not change: '+JSON.stringify(await snapshot()));};
  const full=await wait(s=>s.bounds.height===600&&s.min[1]===400);
  // Check the original screenshot failure inside the real packaged Electron window.
  const dockErrors=await page.evaluate(()=>{
    const root=document.documentElement,oldTheme=root.dataset.theme;root.dataset.theme='retro98';
    try{
      return [...document.querySelectorAll('.dock-app')].filter(b=>{
        const l=b.querySelector('.home-app-label'),i=b.querySelector('.home-app-icon'),r=l.getBoundingClientRect(),p=b.getBoundingClientRect(),s=getComputedStyle(l);
        return r.height+1<parseFloat(s.lineHeight)+parseFloat(s.paddingTop)+parseFloat(s.paddingBottom)||l.scrollHeight>l.clientHeight+1||l.scrollWidth>l.clientWidth+1||r.bottom>p.bottom+1||i.getBoundingClientRect().bottom>r.top+1;
      }).map(b=>b.textContent);
    }finally{root.dataset.theme=oldTheme;}
  });
  assert.deepEqual(dockErrors,[],'Retro 98 dock labels must not clip in Electron');
  await page.locator('#help-btn').click();
  assert(await page.getByRole('dialog',{name:'꼬직 DESK 사용법'}).isVisible());
  assert.deepEqual((await snapshot()).bounds,full.bounds);
  await page.locator('#help-close').click();
  assert.equal(await page.locator('#app').getAttribute('data-screen'),'home');
  await page.locator('#home-dock-apps [data-id=memo]').click();await wait(s=>s.bounds.height===full.bounds.height&&s.min[1]===400);
  await page.locator('#memo-new').click();
  await page.locator('#memo-title').fill('첫 메모');await page.locator('#memo-text').fill('첫 메모 내용');await page.locator('#memo-save').click();
  await page.locator('#memo-new').click();await page.locator('#memo-text').fill('둘째 메모 내용');await page.locator('#memo-save').click();
  assert.equal(await page.locator('#memo-list .memo-row').count(),2);
  await page.getByRole('button',{name:'첫 메모 열기',exact:true}).click();assert.equal(await page.locator('#memo-text').inputValue(),'첫 메모 내용');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ccojik-desk-v1')).tools.memos.length),2);
  await page.locator('#home-return').click();await wait(s=>s.bounds.height===full.bounds.height&&s.min[1]===400);
  await page.locator('#fold-btn').click();
  await wait(s=>s.bounds.width===270&&s.bounds.height===285&&!s.resize);
  await page.waitForFunction(()=>{
    const app=document.querySelector('#app');
    return app.classList.contains('is-collapsed') && getComputedStyle(app).backgroundColor==='rgba(0, 0, 0, 0)' &&
      getComputedStyle(document.querySelector('.app-header')).display==='none' &&
      getComputedStyle(document.querySelector('.char-name')).display==='none' &&
      getComputedStyle(document.querySelector('.deco-layer')).display==='none' &&
      getComputedStyle(document.querySelector('#summary')).backgroundImage==='none';
  });
  // Verify a genuine transparent capture, not a solid-colour imitation.
  const pixels=await electron.evaluate(async({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0];const img=await w.capturePage();const b=img.toBitmap();
    return {alpha:b[3],width:img.getSize().width,shadow:w.hasShadow()};
  });
  assert.equal(pixels.alpha,0,'folded corner must be transparent');assert(pixels.width>0);assert.equal(pixels.shadow,false);
  assert(await page.locator('.mini-bubble').isVisible());assert(await page.locator('.character-box').isVisible());
  assert.match(await page.locator('.mini-bubble').evaluate(e=>getComputedStyle(e).fontFamily),/KGE-ModuBold/);
  assert(!(await page.locator('#fold-btn').isVisible()));
  assert(!(await page.locator('#help-btn').isVisible()));
  await page.locator('.mini-bubble').click();
  await wait(s=>s.bounds.width===full.bounds.width&&s.bounds.height===full.bounds.height&&s.resize&&s.min[0]===320);
  assert(await page.locator('.desk-resize').isVisible());
  // A settled bounds assertion alone missed the transient scrollbar/width
  // jump in 400x600. Measure the first painted frames, not just the final size.
  async function checkInstantRoutes() {
    const failures=await page.evaluate(async()=>{
      const app=document.querySelector('#app'),panel=document.querySelector('#content-panel');
      const home=document.querySelector('#screen-home'),grid=document.querySelector('#home-grid');
      const dock=document.querySelector('#home-dock-apps');
      const nodes=[...grid.children,...dock.children];
      const frame=()=>new Promise(requestAnimationFrame);
      await frame();await frame();
      const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
      const geometry=()=>[...rect(app),...rect(home),...rect(grid),...rect(dock),panel.clientWidth];
      const baseline=geometry(),errors=[];
      const routes=['work','calendar','translator','clip','dday','theme','settings','memo','todo','timer','calc','shortcuts','lunch'];
      function check(name,i){
        const screen=document.querySelector('#screen-'+name),s=getComputedStyle(screen);
        if(s.opacity!=='1'||s.transform!=='none'||s.animationName!=='none')errors.push({name,i,opacity:s.opacity,transform:s.transform,animation:s.animationName});
        if(name==='home'){
          const g=geometry();
          if(g.some((v,j)=>Math.abs(v-baseline[j])>0.5))errors.push({name,i,baseline,g});
          if(nodes.some((n,j)=>n!==[...grid.children,...dock.children][j]))errors.push({name,i,recreated:true});
        }
      }
      for(const id of routes){
        const btn=grid.querySelector('.tile-'+id+' .home-app')||dock.querySelector('[data-id="'+id+'"]');
        btn.click();check(id,0);await frame();check(id,1);
        document.querySelector('#home-return').click();check('home',0);
        for(let i=1;i<=16;i++){await frame();check('home',i);}
      }
      return errors;
    });
    assert.deepEqual(failures,[],'instant navigation must not shift or fade home, create a scrollbar, or rebuild icons');
  }
  await electron.evaluate(({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0];w.__deskRouteResizes=[];
    w.on('resize',()=>w.__deskRouteResizes.push(w.getBounds()));
  });
  await checkInstantRoutes();
  assert.deepEqual(await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].__deskRouteResizes),[],'no native resize events during navigation');
  console.log('PASS: immediate home geometry and persistent launcher nodes on all 13 routes at 400x600');
  // Resize once, then visit every tool. Native window dimensions must not
  // change on entry, return, edit mode, or fold/unfold.
  await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(420,540));
  const custom=await wait(s=>s.bounds.width===420&&s.bounds.height===540);
  async function sameSize(label){
    await page.waitForTimeout(80);
    const s=await snapshot();
    assert.deepEqual([s.bounds.width,s.bounds.height],[custom.bounds.width,custom.bounds.height],label);
    assert.equal(s.min[1],400,label+' minHeight');
  }
  for(const id of ['work','calendar','translator','clip','dday','theme','settings','memo','todo','timer','calc','shortcuts','lunch']){
    await page.locator('#home-grid .tile-'+id+' .home-app,#home-dock-apps [data-id="'+id+'"]').click();
    await page.locator('#screen-'+id).waitFor({state:'visible'});await sameSize(id+' open');
    if(id==='calc'){
      for(const key of ['Escape','Numpad1','Numpad2','NumpadDecimal','Numpad5','NumpadMultiply','Numpad2','NumpadEnter'])await page.keyboard.press(key);
      assert.equal(await page.locator('#calc-display').textContent(),'25');
      for(const key of ['Delete','3','0','Backspace','6','/','4','Enter'])await page.keyboard.press(key);
      assert.equal(await page.locator('#calc-display').textContent(),'9');
      console.log('PASS: calculator numpad and keyboard in Electron');
    }
    await page.locator('#home-return').click();await sameSize(id+' home');
  }
  await page.locator('#home-edit').click();await sameSize('edit');await page.locator('#home-edit').click();await sameSize('edit done');
  await page.locator('#fold-btn').click();await wait(s=>s.bounds.width===270&&s.bounds.height===285);
  await page.locator('.mini-bubble').click();await wait(s=>s.bounds.width===420&&s.bounds.height===540);
  await sameSize('unfold');
  await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(400,600));
  await wait(s=>s.bounds.width===400&&s.bounds.height===600);
  console.log('PASS: fixed expanded window size on 13 app routes, edit and fold/unfold');
  await page.locator('#desktop-pin-btn').click();const locked=await wait(s=>s.pin!==full.pin);
  const pos=s=>[s.bounds.x,s.bounds.y];
  assert.equal(await page.locator('#desktop-pin-btn').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.app-header').evaluate(e=>getComputedStyle(e).webkitAppRegion),'no-drag');
  if(process.platform==='win32')assert.equal(locked.movable,false);
  // Full window and folded character must keep the same anchor even during layout changes.
  await page.locator('#home-dock-apps [data-id=memo]').click();const expanded=await wait(s=>s.bounds.height===full.bounds.height&&s.min[1]===400);
  assert.deepEqual(pos(expanded),pos(locked));
  await page.locator('#home-return').click();await wait(s=>s.bounds.height===full.bounds.height);
  await page.locator('#fold-btn').click();const mini=await wait(s=>s.bounds.width===270&&s.bounds.height===285);
  assert.deepEqual(pos(mini),pos(locked));
  const rect=await page.locator('.character-box').boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();
  await page.mouse.move(rect.x+rect.width/2+45,rect.y+rect.height/2+35,{steps:5});await page.mouse.up();
  assert.deepEqual(pos(await snapshot()),pos(locked));
  await page.locator('.mini-bubble').click();await wait(s=>s.bounds.width===full.bounds.width);
  assert.deepEqual(pos(await snapshot()),pos(locked));
  const saved=await electron.evaluate(({app})=>JSON.parse(process.getBuiltinModule('node:fs').readFileSync(process.getBuiltinModule('node:path').join(app.getPath('userData'),'window-pin.json'),'utf8')));
  assert.deepEqual(saved,{pinned:true,x:locked.bounds.x,y:locked.bounds.y});
  await page.reload();await page.waitForSelector('#desktop-pin-btn');
  await page.waitForFunction(()=>document.querySelector('#desktop-pin-btn').getAttribute('aria-pressed')==='true');
  assert.deepEqual(pos(await snapshot()),pos(locked));
  await page.locator('#desktop-pin-btn').click();const unlocked=await wait(s=>s.pin===full.pin);
  if(process.platform==='win32')assert.equal(unlocked.movable,true);
  assert.equal(await page.locator('#desktop-pin-btn').getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'최소화',exact:true}).click();await wait(s=>s.minimized);
  await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].restore());await wait(s=>!s.minimized);
  assert(await page.locator('#screen-home').isVisible());
  // On the real installed application, switching only the situation must re-render both cards.
  await page.locator('.tile-translator .home-app').click();
  await page.locator('#tr-input').fill('클린본 언제까지 받을 수 있나요');await page.locator('#tr-run').click();
  await page.locator('#chips-relation').getByRole('button',{name:'거래처',exact:true}).click();
  await page.locator('#chips-tone').getByRole('button',{name:'기본',exact:true}).click();
  const situationResults=[];
  for(const intent of ['확인','요청','재촉','보고','거절','사과']){
    await page.locator('#chips-intent').getByRole('button',{name:intent,exact:true}).click();
    const pair=await page.locator('#tr-results .result-text').allTextContents();
    assert.equal(pair.length,2);pair.forEach(t=>assert.match(t,/클린본/));situationResults.push(pair);
  }
  for(let i=0;i<2;i++)assert.equal(new Set(situationResults.map(p=>p[i])).size,6);
  await page.locator('#home-return').click();
  // Use a real uploaded favourite and ensure the exact image survives collapse/reopen.
  await page.locator('.tile-theme .home-app').click();
  const b64=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=30;c.height=30;const x=c.getContext('2d');x.fillStyle='#e04080';x.fillRect(3,3,24,24);return c.toDataURL('image/png').split(',')[1]});
  await page.locator('#char-upload').setInputFiles({name:'fold-test.png',mimeType:'image/png',buffer:Buffer.from(b64,'base64')});
  await page.waitForFunction(()=>document.querySelector('#summary .char-layer.is-on .char-base')?.src.startsWith('blob:'));
  const src=await page.locator('#summary .char-layer.is-on .char-base').getAttribute('src');
  await page.locator('#home-return').click();
  await page.locator('#fold-btn').click();await wait(s=>s.bounds.width===270&&s.bounds.height===285);
  assert.equal(await page.locator('#summary .char-layer.is-on .char-base').getAttribute('src'),src);
  await page.waitForFunction(()=>{const i=document.querySelector('#summary .char-layer.is-on .char-base');return i?.complete&&i.naturalWidth===30;});
  await page.reload();await page.waitForFunction(()=>document.querySelector('#app').classList.contains('is-collapsed')&&document.querySelector('#summary .char-layer.is-on .char-base')?.naturalWidth===30);
  await page.locator('.mini-bubble').click();assert(await page.locator('#screen-home').isVisible());
  console.log('PASS Electron window controls, first-run images and custom favourite persistence'+(packaged?' (packaged)':''));
 } finally {await electron.close();}
})().catch(e=>{console.error(e);process.exit(1)});
