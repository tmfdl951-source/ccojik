// Run against desk/ served on localhost; PLAYWRIGHT_PATH can point to an installed copy.
const { chromium }=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), os=require('node:os');
const root=path.resolve(__dirname,'../../desk');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(file,(err,body)=>{if(err){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(body);});});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:400,height:720},serviceWorkers:'block'}); const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const fontSources=require('../scripts/font-sources.json');
 await page.route('https://**/*',async r=>{
   const hit=fontSources.find(f=>f.url===r.request().url());
   if(hit&&process.env.DESK_REQUIRE_FONTS==='1'){
     return r.fulfill({path:path.join(root,'assets/fonts',hit.name+'.woff'),contentType:'font/woff',headers:{'access-control-allow-origin':'*'}});
   }
   return r.abort();
 });
 const url=process.env.DESK_URL||'http://127.0.0.1:'+server.address().port+'/widget.html';
 await page.goto(url);
 // Fresh install must display the creator's actual assets, not merely reference IDs.
 await page.locator('#onb-form button[type="submit"]').click();
 await page.waitForFunction(()=>document.querySelectorAll('.home-app-icon.is-custom img').length===12 && [...document.querySelectorAll('.home-app-icon.is-custom img')].every(x=>x.complete&&x.naturalWidth>0) && document.querySelector('#screen-home').style.backgroundImage.includes('blob:'));
 assert.equal(await page.locator('html').getAttribute('data-theme'),'mocha');
 assert.equal(await page.locator('html').getAttribute('data-desk-font'),'moduBold');
 assert(parseFloat(await page.locator('.home-heading h2').evaluate(e=>getComputedStyle(e).fontSize))>=47);
 assert(parseFloat(await page.locator('.home-grid .home-app-label').first().evaluate(e=>getComputedStyle(e).fontSize))>=12);

 if(process.env.DESK_REQUIRE_FONTS==='1') await page.waitForFunction(()=>[...document.fonts].some(f=>f.family.replace(/"/g,'')==='KGE-ModuBold'&&f.status==='loaded'));
 assert.equal(await page.locator('#home-dock-apps [data-id]').count(),4);
 assert.equal(await page.locator('#home-photo-img').evaluate(e=>e.complete&&e.naturalWidth>0),true);
 assert(await page.locator('#screen-home').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'home has no horizontal overflow');
 // Verify the exact reported transient: the home screen used to translate 4px,
 // creating overflow and narrowing its grid until the 200ms animation ended.
 await page.setViewportSize({width:400,height:600});
 const routeFrames=await page.evaluate(async()=>{
   const home=document.querySelector('#screen-home'),grid=document.querySelector('#home-grid'),panel=document.querySelector('#content-panel'),dock=document.querySelector('#home-dock-apps');
   const raf=()=>new Promise(requestAnimationFrame);
   await raf();await raf();
   const original=grid.firstElementChild,photo=document.querySelector('#home-photo-img');
   const dims=()=>[home.getBoundingClientRect().width,home.getBoundingClientRect().top,grid.getBoundingClientRect().width,panel.clientWidth,panel.scrollHeight];
   const before=dims(),frames=[];
   for(const id of ['shortcuts','theme','lunch','memo']){
     (grid.querySelector('.tile-'+id+' .home-app')||dock.querySelector('[data-id="'+id+'"]')).click();
     document.querySelector('#home-return').click();
     for(let i=0;i<18;i++){
       const css=getComputedStyle(home);
       frames.push({id,frame:i,geometry:dims(),opacity:css.opacity,transform:css.transform,reused:grid.firstElementChild===original&&document.querySelector('#home-photo-img')===photo});
       await raf();
     }
   }
   return frames.filter(f=>f.geometry.some((v,j)=>Math.abs(v-before[j])>0.5)||f.opacity!=='1'||f.transform!=='none'||!f.reused);
 });
 assert.deepEqual(routeFrames,[],'home must have stable geometry from its first frame and preserve image nodes');
 await page.setViewportSize({width:400,height:720});
 console.log('PASS: no transient home width change, fade or image reconstruction');
 // The help modal stays within the actual compact window and never mutates user settings.
 const helpState=await page.evaluate(()=>JSON.stringify(DESK.store.get()));
 await page.locator('#help-btn').click();
 assert(await page.getByRole('dialog',{name:'꼬직 DESK 사용법'}).isVisible());
 assert.equal(await page.locator('#help-btn').getAttribute('aria-expanded'),'true');
 assert(await page.locator('#help-content').evaluate(e=>e.scrollHeight>e.clientHeight&&e.scrollWidth<=e.clientWidth+1));
 assert(await page.locator('#help-dialog').evaluate(e=>{const r=e.getBoundingClientRect(),a=document.querySelector('#app').getBoundingClientRect();return r.left>=a.left&&r.right<=a.right&&r.top>=a.top&&r.bottom<=a.bottom;}));
 await page.locator('#help-content').evaluate(e=>e.scrollTop=e.scrollHeight);
 assert(await page.locator('#help-close').isVisible());
 await page.locator('#help-close').click();
 await page.waitForFunction(()=>document.querySelector('#help-btn').getAttribute('aria-expanded')==='false');
 assert.equal(await page.evaluate(()=>JSON.stringify(DESK.store.get())),helpState);
 assert.equal(await page.locator('#app').getAttribute('data-screen'),'home');
 await page.locator('#help-btn').click();
 assert.equal(await page.locator('#help-content').evaluate(e=>e.scrollTop),0);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
 // Reproduce the reported 4-icon dock in a compact window. Checking the text
 // line itself (not just the outer grid) catches the old retro border/flex shrink bug.
 for(const viewport of [{width:320,height:560},{width:400,height:720}]){
 await page.setViewportSize(viewport);
 const geometry = await page.evaluate(async()=>{
   const fonts=['moduBold','moduLight','saeum','tteunteun','system','hyunok'];
   const themes=['mono','retro98','lavender','cream-pink','mint','butter','sky','mocha'];
   const root=document.documentElement,oldTheme=root.dataset.theme,oldFont=root.dataset.deskFont;
   const buttons=[...document.querySelectorAll('.home-grid .home-tile:not(.tile-widget) > .home-app,.dock-app')];
   const scaleNodes=buttons.map(b=>b.classList.contains('dock-app')?b:b.parentElement);
   const oldScales=scaleNodes.map(n=>n.style.getPropertyValue('--icon-scale'));
   const errors=[];
   try {
     for(const font of fonts){
       window.CCOJIK_FONTS.set(font);
       await new Promise(requestAnimationFrame);await document.fonts.ready;
       for(const theme of themes){
         root.dataset.theme=theme;
         for(const scale of ['0.75','1','1.15']){
           scaleNodes.forEach(n=>n.style.setProperty('--icon-scale',scale));
           for(const b of buttons){
             const label=b.querySelector('.home-app-label'),icon=b.querySelector('.home-app-icon');
             const l=label.getBoundingClientRect(),i=icon.getBoundingClientRect(),p=b.getBoundingClientRect(),cs=getComputedStyle(label);
             const line=parseFloat(cs.lineHeight)+parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom);
             const range=document.createRange();range.selectNodeContents(label);const ink=range.getBoundingClientRect();
             if(l.height+1<line||label.scrollHeight>label.clientHeight+1||label.scrollWidth>label.clientWidth+1||l.bottom>p.bottom+1||l.top<p.top-1||i.bottom>l.top+1||i.height<12||ink.bottom>l.bottom+1||ink.top<l.top-1){
               errors.push({font,theme,scale,app:label.textContent,labelHeight:l.height,line,scroll:label.scrollHeight,client:label.clientHeight,labelWidth:l.width,scrollWidth:label.scrollWidth,iconHeight:i.height,inkTop:ink.top-l.top,inkBottom:ink.bottom-l.bottom});
             }
           }
         }
       }
     }
   }finally{
     root.dataset.theme=oldTheme;window.CCOJIK_FONTS.set(oldFont);
     scaleNodes.forEach((n,i)=>n.style.setProperty('--icon-scale',oldScales[i]));
   }
   return errors;
 });
 assert.deepEqual(geometry,[],'all launcher and dock label lines must fit across fonts, themes and icon sizes at '+viewport.width);
 }
 console.log('PASS: 288 theme/font/scale/viewport combinations; all built-in launcher and dock label lines fit');
 await page.setViewportSize({width:400,height:720});
 await page.screenshot({path:process.env.DESK_SCREENSHOT||path.join(os.tmpdir(),'desk-home.png')});
 await page.evaluate(()=>{localStorage.setItem('ccojik-desk-v1',JSON.stringify({schemaVersion:8,onboarded:true,theme:'mono',home:{dock:[]},tools:{memo:'이전 메모 내용'},salary:{monthly:4321000},clipboard:[{id:'test',text:'기존 복붙',category:'보고',favorite:true}],favorites:[{id:'fav-dog',name:'꼬직 기본'}]}));});await page.reload();
 await page.waitForSelector('#home-grid .home-tile'); 
 const noFrameStyle=()=>page.locator('#home-photo-img').evaluate(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.objectFit,s.clipPath]});
 assert.deepEqual(await noFrameStyle(),['rgba(0, 0, 0, 0)','contain','none']);
 assert(!(await page.locator('#home-photo-caption').isVisible()));
 await page.locator('.tile-theme .home-app').click();
 assert(await page.locator('#theme-preview-stage').isVisible());
 for(const frame of ['none','heart','flower','circle','polaroid','photocard','heart']){
  await page.locator('#theme-photo-frame').selectOption(frame);
  assert(await page.locator('#theme-preview-frame.frame-'+frame).isVisible());
  assert.equal(await page.locator('.photo-frame .photo-caption').count(),0);
  assert.equal(await page.locator('#theme-preview-frame').innerText(),'');
  assert.equal(await page.locator('#theme-preview-img').getAttribute('src'),await page.locator('#home-photo-img').getAttribute('src'));
  const styles=await page.evaluate(()=>['theme-preview-img','home-photo-img'].map(id=>{const s=getComputedStyle(document.getElementById(id));return [s.clipPath,s.backgroundColor,s.objectFit]}));
  assert.deepEqual(styles[0],styles[1]);
 }
 await page.locator('#home-return').click();assert(await page.locator('.tile-photo .frame-heart').isVisible());
 await page.locator('.tile-theme .home-app').click();await page.locator('#theme-photo-frame').selectOption('none');
 await page.locator('#home-return').click();assert.deepEqual(await noFrameStyle(),['rgba(0, 0, 0, 0)','contain','none']);
 assert.equal(await page.locator('#home-grid .home-tile').count(),14);
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#home-grid')).gridTemplateColumns.split(' ').length),4);
 const shellSize=()=>page.locator('#app').evaluate(e=>{const r=e.getBoundingClientRect();return [r.width,r.height];});
 const homeSize=await shellSize();assert.equal(homeSize[1],680,'home uses the same expanded shell as apps');
 const dockGap=()=>page.evaluate(()=>{const p=document.querySelector('#content-panel');p.scrollTop=p.scrollHeight;return document.querySelector('#home-dock-apps').getBoundingClientRect().top-document.querySelector('#home-grid').getBoundingClientRect().bottom;});
 assert((await dockGap())>=-1,'last row must be scrollable above the dock');await page.locator('#content-panel').evaluate(e=>e.scrollTop=0);
 await page.locator('#home-edit').click();assert.deepEqual(await shellSize(),homeSize);await page.locator('#home-edit').click();assert.deepEqual(await shellSize(),homeSize);
 for(const id of ['work','calendar','translator','clip','dday','theme','settings','memo','todo','timer','calc','shortcuts','lunch']){
  await page.locator('.tile-'+id+' .home-app').click(); assert(await page.locator('#screen-'+id).isVisible());
  assert.deepEqual(await shellSize(),homeSize,id+' changed the expanded shell');
  if(id==='translator'){
   assert.equal(await page.locator('#app').evaluate(e=>e.getBoundingClientRect().height),680);
   await page.locator('#tr-input').fill('오늘 3시까지 50만원 입금 확인해줘');
   await page.locator('#tr-run').click();
   assert.match(await page.locator('#tr-results').innerText(),/오늘 3시까지 50만원 입금 확인/);
   await page.locator('#chips-relation').getByRole('button',{name:'상사',exact:true}).click();
   await page.locator('#chips-intent').getByRole('button',{name:'재촉',exact:true}).click();
   for(const input of ['오늘 라이브쿠지 소재 언제나와요?','클린본 언제까지 받을 수 있나요']){
     await page.locator('#tr-input').fill(input);await page.locator('#tr-run').click();
     const outputs=[];
     for(const label of ['부드럽게','기본','단호하게']){
       await page.locator('#chips-tone').getByRole('button',{name:label,exact:true}).click();
       const t=await page.locator('#tr-results .result-text').first().innerText();outputs.push(t);
       assert.notEqual(t,input);assert.match(t,/라이브쿠지 소재|클린본/);
     }
     assert.equal(new Set(outputs).size,3);
     await page.locator('[data-refine=soft]').click();assert.equal(await page.locator('#tr-results .result-text').first().innerText(),outputs[0]);
     await page.locator('[data-refine=firm]').click();assert.equal(await page.locator('#tr-results .result-text').first().innerText(),outputs[2]);
   }
   await page.locator('#chips-intent').getByRole('button',{name:'요청',exact:true}).click();
   await page.locator('#tr-input').fill('클린본 언제까지 받을 수 있나요');await page.locator('#tr-run').click();
   for(const label of ['부드럽게','기본','단호하게']){
    const tone=page.locator('#chips-tone').getByRole('button',{name:label,exact:true});
    await tone.click();
    const outputs=[];
    for(const recipient of ['상사','동료','후배','거래처']){
     await page.locator('#chips-relation').getByRole('button',{name:recipient,exact:true}).click();
     assert.equal(await tone.getAttribute('aria-pressed'),'true');
     const texts=await page.locator('#tr-results .result-text').allTextContents();
     assert.equal(texts.length,2);for(const t of texts){assert.match(t,/클린본/);assert.notEqual(t,'클린본 언제까지 받을 수 있나요');}
     outputs.push(texts);
    }
    for(let i=0;i<2;i++)assert.equal(new Set(outputs.map(r=>r[i])).size,4,label+' '+JSON.stringify(outputs));
   }
   // Selecting situation alone updates both result cards without changing recipient or tone.
   for(const relation of ['상사','동료','후배','거래처']){
    const recipient=page.locator('#chips-relation').getByRole('button',{name:relation,exact:true});await recipient.click();
    for(const tone of ['부드럽게','기본','단호하게']){
     const toneBtn=page.locator('#chips-tone').getByRole('button',{name:tone,exact:true});await toneBtn.click();
     const results=[];
     for(const intent of ['확인','요청','재촉','보고','거절','사과']){
      await page.locator('#chips-intent').getByRole('button',{name:intent,exact:true}).click();
      assert.equal(await recipient.getAttribute('aria-pressed'),'true');assert.equal(await toneBtn.getAttribute('aria-pressed'),'true');
      const pair=await page.locator('#tr-results .result-text').allTextContents();
      assert.equal(pair.length,2);pair.forEach(t=>assert.match(t,/클린본/));results.push(pair);
     }
     for(let i=0;i<2;i++)assert.equal(new Set(results.map(p=>p[i])).size,6,relation+' '+tone+' '+JSON.stringify(results));
    }
   }
   await page.locator('#chips-relation').getByRole('button',{name:'상사',exact:true}).click();
   await page.locator('#chips-intent').getByRole('button',{name:'자동',exact:true}).click();
   await page.locator('#chips-tone').getByRole('button',{name:'부드럽게',exact:true}).click();
   await page.locator('#tr-input').fill('아까부터 기다리고 있는데 자료 언제 주시나요?');
   await page.locator('#tr-run').click();
   assert.equal(await page.locator('#tr-results .result-text').first().innerText(),'바쁘시겠지만, 요청드린 자료를 언제쯤 전달받을 수 있을지 확인 부탁드립니다.');
   assert(Number.parseFloat(await page.locator('#tr-results .result-text').first().evaluate(e=>getComputedStyle(e).fontSize))>=16);

  }
  if(id==='calendar'){
   let [year,month]=(await page.locator('#cal-title').innerText()).match(/\d+/g).map(Number);
   let delta=(2026-year)*12+12-month;
   assert(Math.abs(delta)<120,'test clock range');
   for(let i=0;i<Math.abs(delta);i++)await page.locator(delta>0?'#cal-next':'#cal-prev').click();
   assert.equal(await page.locator('#cal-grid [data-date="2026-12-25"] .cal-holiday').innerText(),'성탄절');
   assert(await page.locator('#cal-grid [data-date="2026-12-25"]').evaluate(e=>e.classList.contains('is-holiday')));
   await page.locator('#cal-next').click();await page.locator('#cal-next').click();
   assert.equal(await page.locator('#cal-grid [data-date="2027-02-09"] .cal-holiday').innerText(),'대체공휴일');
   await page.locator('#cal-grid [data-date="2027-02-07"]').click();
   assert.match(await page.locator('#leave-sheet-sub').innerText(),/설날/);
   await page.locator('#leave-cancel').click();
   const checkCalendar=()=>page.evaluate(()=>{const p=document.querySelector('#content-panel'),g=document.querySelector('#cal-grid'),c=document.querySelector('.cal-cell:not(.is-empty)');return {ratio:g.offsetHeight/p.clientHeight,height:c.offsetHeight,overflow:g.scrollWidth>g.clientWidth+1,scroll:p.scrollHeight-p.clientHeight};});
   let shape=await checkCalendar();assert(shape.ratio>.60&&shape.height>=58&&!shape.overflow,JSON.stringify(shape));
   await page.setViewportSize({width:320,height:600});shape=await checkCalendar();assert(shape.height>=58&&!shape.overflow,JSON.stringify(shape));
   await page.setViewportSize({width:400,height:720});
  }
  if(id==='clip') assert(await page.getByText('기존 복붙').isVisible());
  if(id==='memo'){
   assert.equal(await page.locator('#memo-text').inputValue(),'이전 메모 내용');
   assert.equal(await page.locator('#memo-list .memo-row').count(),1);
   await page.locator('#memo-title').fill('첫 번째 메모');
   await page.locator('#memo-text').fill('persist me');
   await page.locator('#memo-save').click();
   await page.locator('#memo-new').click();
   assert.equal(await page.locator('#memo-text').inputValue(),'');
   assert.equal(await page.locator('#memo-title').inputValue(),'');
   await page.locator('#memo-title').fill('두 번째 메모');
   await page.locator('#memo-text').fill('다른 메모 내용');
   await page.locator('#memo-save').click();
   assert.equal(await page.locator('#memo-list .memo-row').count(),2);
   await page.getByRole('button',{name:'첫 번째 메모 열기',exact:true}).click();
   assert.equal(await page.locator('#memo-text').inputValue(),'persist me');
   await page.locator('#memo-new').click();
   assert.equal(await page.locator('#memo-list .memo-row').count(),2);
   await page.getByRole('button',{name:'첫 번째 메모 열기',exact:true}).click();
  }
  if(id==='todo'){await page.locator('#todo-text').fill('weekly report');await page.locator('#todo-form button').click();await page.locator('#todo-list input').check();}
  if(id==='timer'){await page.locator('#timer-minutes').fill('1');await page.locator('#timer-minutes').dispatchEvent('change');await page.locator('#timer-start').click();assert.equal(await page.locator('#timer-start').textContent(),'일시정지');}
  if(id==='calc'){
   const checkCalc=()=>page.evaluate(()=>{const p=document.querySelector('#content-panel'),g=document.querySelector('#calc-keys'),b=g.querySelector('button');return {ratio:g.offsetHeight/p.clientHeight,height:b.offsetHeight,overflow:g.scrollWidth>g.clientWidth+1,scroll:p.scrollHeight-p.clientHeight};});
   let shape=await checkCalc();assert(shape.ratio>.60&&shape.height>=65&&!shape.overflow&&shape.scroll<=3,JSON.stringify(shape));
   await page.setViewportSize({width:320,height:600});shape=await checkCalc();assert(shape.height>=48&&!shape.overflow,JSON.stringify(shape));
   await page.setViewportSize({width:400,height:720});
   for(const k of ['7','×','8','='])await page.locator('#calc-keys button').filter({hasText:new RegExp('^'+k.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')+'$')}).click();assert.equal(await page.locator('#calc-display').textContent(),'56');
   const display=()=>page.locator('#calc-display').textContent();
   const keys=async(seq,expected)=>{for(const key of seq)await page.keyboard.press(key);assert.equal(await display(),expected,seq.join(' '));};
   // Physical numpad codes, including navigation-mode digits and decimal.
   await keys(['Escape','Numpad1','Numpad2','NumpadDecimal','Numpad5','NumpadAdd','Numpad7','NumpadEnter'],'19.5');
   await keys(['Delete','Numpad8','NumpadMultiply','Numpad6','NumpadEnter'],'48');
   await keys(['Escape','Numpad9','NumpadSubtract','Numpad3','NumpadEnter'],'6');
   await keys(['Escape','Numpad8','NumpadDivide','Numpad2','NumpadEnter'],'4');
   await keys(['Escape','1','2','Backspace','3','+','4','Enter'],'17');
   await page.locator('#calc-keys button').filter({hasText:/^C$/}).click();
   await keys(['Numpad5','NumpadAdd','Numpad5','NumpadEnter'],'10'); // Enter must not also activate focused C.
   await page.locator('#help-btn').click();
   await page.keyboard.press('Numpad9');assert.equal(await display(),'10');
   await page.locator('#help-close').click();
   await page.locator('#home-return').click();
   await page.locator('.tile-memo .home-app,#home-dock-apps [data-id=memo]').click();
   const oldMemo=await page.locator('#memo-text').inputValue();
   await page.locator('#memo-text').fill('');await page.keyboard.type('123+45');assert.equal(await page.locator('#memo-text').inputValue(),'123+45');
   assert.equal(await display(),'10','calculator keys must not intercept other apps');
   await page.locator('#memo-text').fill(oldMemo);
   await page.locator('#home-return').click();await page.locator('.tile-calc .home-app,#home-dock-apps [data-id=calc]').click();
   await keys(['Escape','Numpad0','Numpad1','Numpad4','NumpadEnter'],'14');
   console.log('PASS: calculator numpad, main keyboard, mixed click, modal and memo isolation');
  }
  await page.locator('#home-return').click();
  assert.deepEqual(await shellSize(),homeSize,id+' changed the home size upon return');
 }
 // Add, pin and execute a personal link without leaving the testing context.
 await page.locator('.tile-shortcuts .home-app').click();await page.locator('#shortcut-name').fill('회의 노션');await page.locator('#shortcut-url').fill('https://example.com/notes');await page.locator('#shortcut-save').click();
 await page.getByRole('button',{name:'회의 노션 홈에 추가',exact:true}).click();const linkId=await page.evaluate(()=>DESK.store.get().tools.shortcuts.find(x=>x.name==='회의 노션').id);
 await page.locator('#home-return').click();await page.locator('.tile-'+linkId+' .home-app').waitFor();
 await page.evaluate(()=>window.open=(url,target,features)=>{window.__opened={url,target,features};});
 await page.locator('.tile-'+linkId+' .home-app').click();assert.deepEqual(await page.evaluate(()=>window.__opened),{url:'https://example.com/notes',target:'_blank',features:'noopener,noreferrer'});
 await page.locator('.tile-lunch .home-app').click();await page.locator('#lunch-menu').fill('파스타');await page.locator('#lunch-add').click();await page.locator('#lunch-spin').click();
 await page.waitForTimeout(300);
 assert(await page.evaluate(()=>{const wheel=document.querySelector('#lunch-wheel'),w=new DOMMatrix(getComputedStyle(wheel).transform);return [...wheel.children].every(l=>{const m=w.multiply(new DOMMatrix(getComputedStyle(l).transform));return Math.abs(Math.atan2(m.b,m.a))<.15;});}),'wheel text remains upright while spinning');
 await page.waitForFunction(()=>!!DESK.store.get().tools.lunch.last);const result=await page.locator('#lunch-result').innerText();assert(await page.evaluate(result=>DESK.store.get().tools.lunch.menus.includes(result),result));
 await page.locator('#home-return').click();
 // Simulate a blocked CDN: automatic mode must use the local colour fallback.
 const fallback=await page.evaluate(async()=>{
  const c=document.createElement('canvas');c.width=160;c.height=160;const x=c.getContext('2d');
  x.fillStyle='#f9c71c';x.fillRect(0,0,160,160);x.fillStyle='#e90083';x.fillRect(56,40,48,80);
  let method;const blob=await new Promise(r=>c.toBlob(r));
  const out=await DESK.cutout.run(blob,{engine:'auto',strength:'hard',onResult:v=>method=v});
  const img=await createImageBitmap(out);x.clearRect(0,0,160,160);x.drawImage(img,0,0);img.close();
  return {method,corner:x.getImageData(4,4,1,1).data[3],center:x.getImageData(80,80,1,1).data[3]};
 });
 assert.equal(fallback.method,'color');assert(fallback.corner<20);assert(fallback.center>220);
 await page.locator('#home-edit').click();await page.locator('#home-frame').selectOption('flower');await page.locator('#home-icon-set').selectOption('ink');
 const calendarPos=await page.evaluate(()=>DESK.store.layoutPlan(DESK.store.get().home).calendar);
 await page.locator('.tile-memo').dragTo(page.locator('.tile-calendar'));assert.deepEqual(await page.evaluate(()=>DESK.store.get().home.positions.memo),{col:calendarPos.col,row:calendarPos.row});
 await page.locator('#home-layout-target').selectOption('photo');await page.locator('#home-layout-size').selectOption('wide');assert.equal(await page.locator('.tile-photo').evaluate(el=>el.style.gridColumn),'1 / span 4');
 await page.locator('#home-layout-size').selectOption('square');
 await page.locator('#home-layout-target').selectOption('calendar');await page.locator('#home-layout-dock').click();assert.equal(await page.locator('#home-dock-apps [data-id=calendar]').count(),1);assert.equal(await page.locator('#home-grid .tile-calendar').count(),0);
 await page.locator('#home-layout-dock').click();assert.equal(await page.locator('#home-grid .tile-calendar').count(),1);
 await page.locator('#home-layout-target').selectOption('memo');await page.locator('#home-layout-size').selectOption('1.15');
 await page.locator('#home-grid .home-slot').last().click();const memoPos=await page.evaluate(()=>DESK.store.get().home.positions.memo);
 // Generate a valid image via canvas (avoids relying on external assets).
 const bytes=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=160;c.height=160;const ctx=c.getContext('2d');ctx.fillStyle='#e8b517';ctx.fillRect(0,0,160,160);ctx.fillStyle='#e90083';ctx.fillRect(56,40,48,80);return c.toDataURL('image/png').split(',')[1];});
 const file={name:'test.png',mimeType:'image/png',buffer:Buffer.from(bytes,'base64')};
 const waitId=key=>page.waitForFunction(key=>{const h=JSON.parse(localStorage.getItem('ccojik-desk-v1')).home;return key==='icon'?h.icons.memo:h[key];},key);
 await page.locator('#home-photo-upload').setInputFiles(file);await waitId('photoOriginalId');await page.waitForFunction(()=>document.querySelector('#home-photo-img').src.startsWith('blob:')&&!document.querySelector('#home-icon-auto').disabled);
 const homeAlpha=()=>page.evaluate(async()=>{const h=DESK.store.get().home,r=await DESK.db.get(h.photoId),b=await createImageBitmap(r.blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();return {corner:ctx.getImageData(0,0,1,1).data[3],center:ctx.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data[3],distinct:h.photoId!==h.photoOriginalId};});
 const firstHomeAlpha=await homeAlpha();assert(firstHomeAlpha.distinct&&firstHomeAlpha.corner<20&&firstHomeAlpha.center>220);
 await page.locator('#home-wall-upload').setInputFiles(file);await waitId('wallpaperId');await page.waitForFunction(()=>document.querySelector('#screen-home').style.backgroundImage.includes('blob:'));
 await page.locator('#home-icon-target').selectOption('calendar');
 assert(await page.locator('#home-icon-auto').isChecked());
 await page.locator('#home-icon-upload').setInputFiles(file);
 await page.waitForFunction(()=>DESK.store.get().home.icons.calendar&&document.querySelector('.tile-calendar img'),{},{timeout:60000});
 const cutResult=await page.evaluate(async()=>{const h=DESK.store.get().home,r=await DESK.db.get(h.icons.calendar),orig=await DESK.db.get(h.iconOriginals.calendar),b=await createImageBitmap(r.blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();return {width:c.width,height:c.height,corner:ctx.getImageData(0,0,1,1).data[3],center:ctx.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data[3],original:!!orig,distinct:h.icons.calendar!==h.iconOriginals.calendar};});
 assert(cutResult.original&&cutResult.distinct);assert(cutResult.width<160&&cutResult.height<160);assert(cutResult.corner<20&&cutResult.center>220);
 await page.locator('#home-icon-original').click();await page.waitForFunction(()=>DESK.store.get().home.icons.calendar===DESK.store.get().home.iconOriginals.calendar);
 await page.locator('#home-icon-cut').click();await page.waitForFunction(()=>DESK.store.get().home.icons.calendar!==DESK.store.get().home.iconOriginals.calendar);
 await page.locator('#home-icon-reset').click();await page.waitForFunction(()=>!DESK.store.get().home.icons.calendar&&!DESK.store.get().home.iconOriginals.calendar&&!document.querySelector('#home-icon-auto').disabled);
 const transparentBytes=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=160;c.height=160;const ctx=c.getContext('2d');ctx.fillStyle='#313f99';ctx.fillRect(70,70,20,20);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('#home-icon-upload').setInputFiles({name:'transparent.png',mimeType:'image/png',buffer:Buffer.from(transparentBytes,'base64')});
 await page.waitForFunction(()=>DESK.store.get().home.icons.calendar&&!document.querySelector('#home-icon-auto').disabled);
 const trimmed=await page.evaluate(async()=>{const r=await DESK.db.get(DESK.store.get().home.icons.calendar),b=await createImageBitmap(r.blob);const size=[b.width,b.height];b.close();return size;});
 assert(trimmed[0]<30&&trimmed[1]<30);
 await page.locator('#home-icon-reset').click();await page.waitForFunction(()=>!DESK.store.get().home.icons.calendar&&!document.querySelector('#home-icon-auto').disabled);
 await page.locator('#home-icon-auto').uncheck();
 await page.locator('#home-icon-target').selectOption('memo');await page.locator('#home-icon-upload').setInputFiles(file);await waitId('icon');await page.waitForSelector('.tile-memo img');
 const style=()=>page.locator('.tile-memo .home-app-icon').evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopWidth,s.boxShadow,getComputedStyle(el.querySelector('img')).objectFit]});
 assert.deepEqual(await style(),['rgba(0, 0, 0, 0)','0px','none','contain']);
 await page.locator('#home-icon-erase').click();await page.waitForSelector('#rt-stage canvas');
 assert.equal(await page.locator('#rt-tools button[aria-pressed=true]').innerText(),'지우개');
 const paintAt=async(fx,fy)=>{const c=page.locator('#rt-stage canvas');const box=await c.boundingBox();await page.mouse.click(box.x+box.width*fx,box.y+box.height*fy);};
 const alphaAt=(x,y)=>page.locator('#rt-stage canvas').evaluate((c,p)=>c.getContext('2d').getImageData(p[0],p[1],1,1).data[3],[x,y]);
 const slider=page.locator('#rt-size');assert(await slider.isVisible());
 await slider.fill('10');const narrow=await page.locator('#rt-size-value').innerText();
 await paintAt(.1,.1);assert.equal(await alphaAt(25,16),255);await page.locator('#rt-undo').click();
 await slider.fill('100');const wide=await page.locator('#rt-size-value').innerText();
 assert(parseInt(wide)>parseInt(narrow));await paintAt(.1,.1);assert.equal(await alphaAt(25,16),0);await page.locator('#rt-undo').click();
 await slider.fill('44');
 await paintAt(.1,.1);assert.equal(await alphaAt(16,16),0);
 await page.locator('#rt-undo').click();assert.equal(await alphaAt(16,16),255);
 await paintAt(.1,.1);await page.locator('#rt-tools').getByRole('button',{name:'복구'}).click();await paintAt(.1,.1);assert.equal(await alphaAt(16,16),255);
 await page.locator('#rt-tools').getByRole('button',{name:'지우개'}).click();await paintAt(.1,.1);
 const iconBefore=await page.evaluate(()=>DESK.store.get().home.icons.memo);
 await page.locator('#rt-apply').click();await page.waitForFunction(old=>DESK.store.get().home.icons.memo!==old,iconBefore);
 await page.waitForSelector('.tile-memo img');
 const savedAlpha=await page.evaluate(async()=>{const row=await DESK.db.get(DESK.store.get().home.icons.memo);const b=await createImageBitmap(row.blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();return ctx.getImageData(16,16,1,1).data[3]});assert.equal(savedAlpha,0);
 await page.locator('#home-edit-done').click();await page.locator('#fold-btn').click();assert(await page.locator('#app').evaluate(e=>e.classList.contains('is-collapsed')));assert(await page.locator('#summary').isVisible());assert(!(await page.locator('#content-panel').isVisible()));await page.locator('#fold-btn').click();
 await page.reload();await page.waitForSelector('.tile-memo img');assert(await page.locator('.tile-'+linkId).count());assert.equal(await page.evaluate(()=>DESK.store.get().tools.lunch.last),result);
 await page.locator('.tile-lunch .home-app').click();assert.equal(await page.locator('#lunch-result').innerText(),result);assert(await page.evaluate(()=>{const x=DESK.store.get().tools.lunch,angle=parseFloat(document.querySelector('#lunch-wheel').style.transform.slice(7));const index=Math.floor(((360-angle%360)%360)/(360/x.menus.length));return x.menus[index]===x.last;}));await page.locator('#home-return').click();assert(await page.locator('.tile-photo .frame-flower').isVisible());assert.deepEqual(await page.evaluate(()=>DESK.store.get().home.positions.memo),memoPos);assert.equal(await page.evaluate(()=>DESK.store.get().home.iconScales.memo),1.15);
 await page.locator('.tile-memo .home-app').click();assert.equal(await page.locator('#memo-text').inputValue(),'persist me');
 assert.equal(await page.locator('#memo-list .memo-row').count(),2);
 await page.getByRole('button',{name:'두 번째 메모 열기',exact:true}).click();assert.equal(await page.locator('#memo-text').inputValue(),'다른 메모 내용');
 await page.getByRole('button',{name:'첫 번째 메모 열기',exact:true}).click();assert.equal(await page.locator('#memo-text').inputValue(),'persist me');
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'두 번째 메모 삭제',exact:true}).click();assert.equal(await page.locator('#memo-list .memo-row').count(),2);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'두 번째 메모 삭제',exact:true}).click();assert.equal(await page.locator('#memo-list .memo-row').count(),1);
 await page.locator('#home-return').click();
 await page.locator('.tile-todo .home-app').click();assert(await page.locator('#todo-list input').isChecked());await page.locator('#home-return').click();
 await page.locator('#home-edit').click();await page.locator('.tile-memo .tile-icon-reset').click();await page.waitForFunction(()=>!DESK.store.get().home.icons.memo);await page.waitForFunction(()=>!document.querySelector('.tile-memo img'));assert(!(await page.locator('.tile-memo .home-app-icon').evaluate(e=>e.classList.contains('is-custom'))));
 await page.locator('#home-edit-done').click();
 await page.locator('.tile-theme .home-app').click();
 await page.locator('#theme-wallpaper-section summary').click();
 await page.locator('#theme-wall-reset').click();
 await page.waitForFunction(()=>DESK.store.get().home.wallpaperId==='preset-v1-wallpaper'&&document.querySelector('#screen-home').style.backgroundImage.includes('blob:')&&!DESK.home.isBusy());
 await page.locator('#theme-wall-upload').setInputFiles(file);
 await page.waitForFunction(()=>DESK.store.get().home.wallpaperId&&DESK.store.get().home.wallpaperId!=='preset-v1-wallpaper'&&!DESK.home.isBusy());await page.waitForFunction(()=>document.querySelector('#theme-wallpaper-preview').style.backgroundImage.includes('blob:'));
 assert.equal(await page.locator('#theme-wallpaper-preview').evaluate(e=>e.style.backgroundImage),await page.locator('#screen-home').evaluate(e=>e.style.backgroundImage));
 await page.locator('#theme-wall-fit').selectOption('contain');await page.locator('#theme-wall-veil').fill('25');
 assert.equal(await page.locator('#screen-home').evaluate(e=>e.style.backgroundSize),'cover, contain');
 assert.equal(await page.locator('#theme-wall-veil-value').innerText(),'25%');
 await page.locator('#theme-wallpaper-section summary').click();
 await page.locator('#char-upload').setInputFiles(file);await page.waitForSelector('#cut-manual');await page.locator('#cut-manual').click();await page.waitForSelector('#rt-stage canvas');await paintAt(.1,.1);await page.locator('#rt-apply').click();await page.waitForSelector('#cut-edit');
 assert.equal(await page.locator('#cut-manual').innerText(),'남은 배경 지우기');await page.locator('#cut-manual').click();await page.waitForSelector('#rt-stage canvas');assert.equal(await alphaAt(16,16),0);await page.locator('#rt-cancel').click();
 await page.waitForFunction(()=>document.querySelector('#summary .char-layer.is-on .char-base')?.src.startsWith('blob:'));
 // The two photo settings must never update each other, even after a reset or reload.
 assert(await page.locator('#theme-home-photo-section').isVisible());
 assert(await page.locator('#theme-fold-photo-section').isVisible());
 const previousFold=await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active()));
 await page.locator('#theme-photo-reset').click();
 await page.waitForFunction(()=>!DESK.store.get().home.photoId && document.querySelector('#home-photo-img').getAttribute('src').endsWith('default-idle.webp')&&!document.querySelector('#home-icon-auto').disabled);
 assert.equal(await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active())),previousFold);
 // Direct home upload is independent; there is no copy action.
 assert.equal(await page.locator('#theme-photo-copy').count(),0);
 await page.locator('#theme-photo-upload').setInputFiles(file);
 await waitId('photoId');
 await page.waitForFunction(()=>document.querySelector('#theme-preview-img').src.startsWith('blob:')&&!document.querySelector('#home-icon-auto').disabled);
 const photoButtons=await page.locator('#theme-home-photo-section .img-btns > .btn').evaluateAll(a=>a.map(e=>({w:e.offsetWidth,h:e.offsetHeight})));
 assert.equal(photoButtons.length,2);assert(Math.abs(photoButtons[0].w-photoButtons[1].w)<=1);assert.equal(photoButtons[0].h,photoButtons[1].h);
 assert((await homeAlpha()).corner<20);
 await page.locator('#theme-photo-original').click();await page.waitForFunction(()=>DESK.store.get().home.photoId===DESK.store.get().home.photoOriginalId&&!document.querySelector('#home-icon-auto').disabled);
 assert.equal((await homeAlpha()).corner,255);
 await page.locator('#theme-photo-cut').click();await page.waitForFunction(()=>DESK.store.get().home.photoId!==DESK.store.get().home.photoOriginalId&&!document.querySelector('#home-icon-auto').disabled);
 assert((await homeAlpha()).corner<20);
 const photoBefore=await page.evaluate(()=>DESK.store.get().home.photoId);
 await page.locator('#theme-photo-erase').click();await page.waitForSelector('#rt-stage canvas');await paintAt(.5,.5);await page.locator('#rt-apply').click();await page.waitForFunction(old=>DESK.store.get().home.photoId!==old&&!document.querySelector('#home-icon-auto').disabled,photoBefore);
 assert.equal((await homeAlpha()).center,0);
 const homeId=await page.evaluate(()=>DESK.store.get().home.photoId);
 const homeSrc=await page.locator('#theme-preview-img').getAttribute('src');
 assert.equal(await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active())),previousFold);
 const oldFoldSrc=await page.locator('#summary .char-layer.is-on .char-base').getAttribute('src');
 await page.locator('#char-upload').setInputFiles(file);
 await page.waitForFunction(id=>DESK.favorites.activeImageId(DESK.favorites.active())!==id,previousFold);
 // Auto-cutout is asynchronous; verify the final processed record before folding.
 await page.waitForFunction(()=>document.querySelector('#img-spin').hidden&&!document.querySelector('#cut-note').hidden);
 const finalFavorite=await page.evaluate(()=>DESK.favorites.active());
 assert(finalFavorite.processedImageId,'opaque two-colour test image should be automatically cut out');
 assert.equal(finalFavorite.activeVersion,'processed');

 assert.equal(await page.evaluate(()=>DESK.store.get().home.photoId),homeId);
 assert.equal(await page.locator('#theme-preview-img').getAttribute('src'),homeSrc);
 await page.waitForFunction(src=>{const i=document.querySelector('#summary .char-layer.is-on .char-base');return i?.src.startsWith('blob:')&&i.src!==src&&i.complete&&i.naturalWidth>0;},oldFoldSrc);
 const foldId=await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active()));
 await page.locator('#fold-btn').click();
 assert(await page.locator('#summary').isVisible());
 assert.equal(await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active())),foldId);
 await page.waitForFunction(()=>{const i=document.querySelector('#summary .char-layer.is-on .char-base');return i?.complete&&i.naturalWidth>0;});
 await page.locator('#fold-btn').click();

 await page.locator('#theme-font-section summary').click();
 for(const id of ['moduBold','moduLight','saeum','tteunteun','system','hyunok']){
   await page.locator('#desk-font-select').selectOption(id);
   assert.equal(await page.locator('html').getAttribute('data-desk-font'),id);
   if(process.env.DESK_REQUIRE_FONTS==='1'&&id!=='system')await page.waitForFunction(()=>document.querySelector('#desk-font-status').textContent==='글꼴 적용됨');
 }
 await page.locator('#desk-font-select').selectOption('saeum');
 assert.equal(await page.evaluate(()=>localStorage.getItem('ccojik-desk-font')),'saeum');
 await page.locator('#desk-font-reset').click();
 assert.equal(await page.locator('#desk-font-select').inputValue(),'moduBold');
 await page.locator('#desk-font-select').selectOption('saeum');
 await page.getByText('위젯 스타일',{exact:true}).click();await page.getByRole('button',{name:'Retro 98 테마'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'retro98');await page.locator('#home-return').click();
 await page.locator('#home-edit').click();await page.locator('#home-layout-target').selectOption('memo');await page.locator('#home-layout-dock').click();await page.locator('#home-edit').click();
 await page.reload();await page.waitForSelector('#home-dock-apps [data-id=memo]');assert.equal(await page.locator('html').getAttribute('data-desk-font'),'saeum');assert.equal(await page.evaluate(()=>DESK.store.get().home.photoId),homeId);assert.equal(await page.evaluate(()=>DESK.favorites.activeImageId(DESK.favorites.active())),foldId);await page.locator('#home-dock-apps [data-id=memo]').click();assert.equal(await page.locator('#memo-text').inputValue(),'persist me');await page.locator('#home-return').click();
 await page.evaluate(()=>window.CCOJIK_FONTS.set("moduBold"));
 for(const width of [320,400]){
   await page.setViewportSize({width,height:720});
   for(const theme of ['mono','retro98','lavender','cream-pink','mint','butter','sky','mocha']){
     const positions=await page.evaluate(()=>JSON.stringify(DESK.store.get().home.positions));
     await page.locator('#home-edit').click();await page.locator('#home-theme').selectOption(theme);await page.locator('#home-edit').click();
     assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
     await page.locator('#help-btn').click();
     assert(await page.locator('#help-dialog').evaluate(e=>{const r=e.getBoundingClientRect(),a=document.querySelector('#app').getBoundingClientRect(),b=document.querySelector('#help-content');return r.left>=a.left&&r.right<=a.right&&r.top>=a.top&&r.bottom<=a.bottom&&b.scrollWidth<=b.clientWidth+1;}),theme+' help bounds '+width);
     await page.locator('#help-close').click();
     assert.equal(await page.evaluate(()=>JSON.stringify(DESK.store.get().home.positions)),positions);
     assert(await page.locator('#screen-home').evaluate(e=>e.scrollWidth<=e.clientWidth+1),theme+' width '+width);
     assert(await page.locator('.tile-photo img').evaluate(e=>{const p=e.parentElement.getBoundingClientRect(),r=e.getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1;}),theme+' photo bounds');
   }
 }
 // Restore the actual creator appearance, including its bundled images, without clearing user data.
 const appearanceBefore=await page.evaluate(()=>JSON.stringify({memos:DESK.store.get().tools.memos,favorites:DESK.store.get().favorites.filter(f=>f.id!==DESK.store.BASE_ID),salary:DESK.store.get().salary}));
 await page.locator('#home-edit').click();
 await page.locator('#home-order-reset').click();
 assert.deepEqual(await page.evaluate(()=>DESK.store.get().home.dock),['calendar','memo','settings','timer']);
 await page.locator('#home-appearance-reset').scrollIntoViewIfNeeded();
 page.once('dialog',d=>d.accept());
 await page.locator('#home-appearance-reset').click();
 await page.waitForFunction(()=>document.querySelector('#screen-home').style.backgroundImage.includes('blob:')&&JSON.stringify(DESK.store.get().home)===JSON.stringify(DESK.store.firstRunAppearance().home)&&document.querySelector('#home-editor').hidden&&document.querySelectorAll('.home-app-icon.is-custom img').length===12&&[...document.querySelectorAll('.home-app-icon.is-custom img')].every(x=>x.complete&&x.naturalWidth>0));
 assert.equal(await page.locator('html').getAttribute('data-theme'),'mocha');
 assert.equal(await page.locator('html').getAttribute('data-desk-font'),'moduBold');
 assert.equal(await page.evaluate(()=>JSON.stringify({memos:DESK.store.get().tools.memos,favorites:DESK.store.get().favorites.filter(f=>f.id!==DESK.store.BASE_ID),salary:DESK.store.get().salary})),appearanceBefore);
 assert(await page.evaluate(async()=>!!(await DESK.db.get('preset-v1-wallpaper'))));
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#screen-home').style.backgroundImage.includes('blob:')&&DESK.store.get().home.wallpaperId==='preset-v1-wallpaper');
 assert.deepEqual(await page.evaluate(()=>DESK.store.get().home),await page.evaluate(()=>DESK.store.firstRunAppearance().home));
 assert.deepEqual(errors,[]);console.log('PASS: launcher, 11 app routes, v8 migration, memo/todo/timer/calc, free positions, widget sizes, icon sizes, dock persistence, 3 IndexedDB uploads, brush erase/restore/undo/save, custom icon transparency/default restoration, reload, fold, retro theme; no page errors');await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
