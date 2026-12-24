// Execute on a dedicated Windows CI runner, not alongside a user's installed DESK.
const { _electron }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const electron=await _electron.launch({executablePath:require('electron'),args:[path.resolve(__dirname,'..')]});
 try {
  const page=await electron.firstWindow();
  await page.waitForSelector('#home-grid .home-tile');
  if(await page.locator('#onb').isVisible()) await page.locator('#onb-form button[type="submit"]').click();
  const snapshot=()=>electron.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];return {bounds:w.getBounds(),min:w.getMinimumSize(),resize:w.isResizable(),pin:w.isAlwaysOnTop(),minimized:w.isMinimized()};});
  const wait=async predicate=>{for(let i=0;i<40;i++){const s=await snapshot();if(predicate(s))return s;await new Promise(r=>setTimeout(r,150));}throw Error('window state did not change');};
  const full=await wait(s=>s.bounds.height<720&&s.min[1]===400);
  await page.locator('#home-dock-apps [data-id=memo]').click();await wait(s=>s.bounds.height>=600&&s.min[1]===600);
  await page.locator('#home-return').click();await wait(s=>s.bounds.height===full.bounds.height&&s.min[1]===400);
  await page.locator('#fold-btn').click();
  await wait(s=>s.bounds.width===270&&s.bounds.height===340&&!s.resize);
  await page.locator('#fold-btn').click();
  await wait(s=>s.bounds.width===full.bounds.width&&s.bounds.height===full.bounds.height&&s.resize&&s.min[0]===320);
  await page.locator('#desktop-pin-btn').click();await wait(s=>s.pin!==full.pin);
  await page.locator('#desktop-pin-btn').click();await wait(s=>s.pin===full.pin);
  await page.getByRole('button',{name:'최소화',exact:true}).click();await wait(s=>s.minimized);
  await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].restore());await wait(s=>!s.minimized);
  assert(await page.locator('#screen-home').isVisible());console.log('PASS Electron window controls');
 } finally {await electron.close();}
})().catch(e=>{console.error(e);process.exit(1)});
