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
  const snapshot=()=>electron.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];return {bounds:w.getBounds(),min:w.getMinimumSize(),resize:w.isResizable(),pin:w.isAlwaysOnTop(),minimized:w.isMinimized()};});
  const wait=async predicate=>{for(let i=0;i<40;i++){const s=await snapshot();if(predicate(s))return s;await new Promise(r=>setTimeout(r,150));}throw Error('window state did not change: '+JSON.stringify(await snapshot()));};
  const full=await wait(s=>s.bounds.height<720&&s.min[1]===400);
  await page.locator('#home-dock-apps [data-id=memo]').click();await wait(s=>s.bounds.height>=600&&s.min[1]===600);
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
  await page.locator('.mini-bubble').click();
  await wait(s=>s.bounds.width===full.bounds.width&&s.bounds.height===full.bounds.height&&s.resize&&s.min[0]===320);
  assert(await page.locator('.desk-resize').isVisible());
  await page.locator('#desktop-pin-btn').click();await wait(s=>s.pin!==full.pin);
  await page.locator('#desktop-pin-btn').click();await wait(s=>s.pin===full.pin);
  await page.getByRole('button',{name:'최소화',exact:true}).click();await wait(s=>s.minimized);
  await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].restore());await wait(s=>!s.minimized);
  assert(await page.locator('#screen-home').isVisible());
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
