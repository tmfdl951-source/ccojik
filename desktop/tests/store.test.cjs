const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desk/js/store.js'),'utf8');
function load(saved, quotaError=false) {
  const data=new Map(saved?[['ccojik-desk-v1',JSON.stringify(saved)]]:[]);
  const window={DESK:{}};
  vm.runInNewContext(source,{window,URL,localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>{if(quotaError)throw Error('quota');data.set(k,v);},removeItem:k=>data.delete(k)}});
  const store=window.DESK.store;
  return {store,state:JSON.parse(JSON.stringify(store.load())),data};
}
test('v8 preserves employee data, existing theme, favorites and collapsed state',()=>{
  const legacy={schemaVersion:8,onboarded:true,theme:'mint',salary:{monthly:4560000,taxMode:'net'},work:{start:'08:00',end:'17:00'},widgetMode:'collapsed',favorites:[{id:'fav-dog',name:'내 최애',originalImageId:'char-original',processedImageId:'char-cut',activeVersion:'processed',quotes:['hi']}],favoriteSettings:{activeFavoriteId:'fav-dog'},ddays:[{id:'d1',title:'휴가'}],leaveByYear:{2026:{total:15,entries:[]}},clipboard:[{id:'c1',text:'기존 문구'}]};
  const {state}=load(legacy);
  assert.equal(state.schemaVersion,15);assert.equal(state.theme,'mint');assert.equal(state.salary.monthly,4560000);assert.equal(state.work.start,'08:00');assert.equal(state.widgetMode,'collapsed');assert.equal(state.favorites[0].processedImageId,'char-cut');assert.equal(state.favorites[0].activeVersion,'processed');assert.deepEqual(state.ddays,legacy.ddays);assert.deepEqual(state.leaveByYear,legacy.leaveByYear);assert.equal(state.clipboard[0].text,'기존 문구');assert.equal(state.home.order.length,14);
});
test('new profile defaults to creator appearance with 14 unique tiles',()=>{const {state}=load();assert.equal(state.theme,'mocha');assert.equal(state.home.photoFrame,'none');assert.equal(new Set(state.home.order).size,14);assert.equal(state.tools.timer.remaining,1500);});
test('v9 order migration repairs invalid and duplicate ids, retains valid customizations',()=>{const {state}=load({schemaVersion:9,home:{order:['memo','memo','bogus'],icons:{memo:'image1'},photoFrame:'flower',wallpaperId:'image2'},tools:{memo:'memo text',todos:[{id:'t',text:'task',done:true}]}});assert.equal(state.home.order[0],'memo');assert.equal(state.home.order.length,14);assert.equal(state.home.icons.memo,'image1');assert.equal(state.home.wallpaperId,'image2');assert.equal(state.tools.memos[0].text,'memo text');assert.equal(state.tools.todos[0].done,true);});
test('legacy v2 leave, custom character import, existing onboarding',()=>{const {state}=load({schemaVersion:2,leave:13.5,characterSettings:{type:'custom',selectedId:'old'}});assert.equal(state.onboarded,true);assert.equal(state.favoriteSettings.pendingImport,true);assert.equal(state.favoriteSettings.importSelectedId,'old');assert.equal(state.leaveByYear[String(new Date().getFullYear())].total,13.5);});
test('saved home settings reload and reset',()=>{const {store,data}=load();store.update(s=>{s.home.photoId='photo';});assert(store.memoWrite(null,'','hello').ok);const saved=JSON.parse(data.get('ccojik-desk-v1'));assert.equal(load(saved).state.home.photoId,'photo');assert.equal(load(saved).state.tools.memos[0].text,'hello');assert.equal(store.reset().home.photoId,null);});

test('v9 default heart migrates to frameless, intentional frames persist after v10',()=>{const old=load({schemaVersion:9,home:{photoFrame:'heart',photoId:'image-1'}}).state;assert.equal(old.home.photoFrame,'none');assert.equal(old.home.photoId,'image-1');assert.equal(load({schemaVersion:9,home:{photoFrame:'circle'}}).state.home.photoFrame,'circle');assert.equal(load({schemaVersion:10,home:{photoFrame:'heart'}}).state.home.photoFrame,'heart');assert.equal(load({schemaVersion:10,home:{photoFrame:'none'}}).state.home.photoFrame,'none');});

test('wallpaper settings preserve image and validate fit and veil',()=>{const s=load({schemaVersion:10,home:{wallpaperId:'wall',wallpaperFit:'contain',wallpaperVeil:27}}).state;assert.equal(s.home.wallpaperId,'wall');assert.equal(s.home.wallpaperFit,'contain');assert.equal(s.home.wallpaperVeil,27);const invalid=load({schemaVersion:10,home:{wallpaperFit:'bad',wallpaperVeil:99}}).state;assert.equal(invalid.home.wallpaperFit,'cover');assert.equal(invalid.home.wallpaperVeil,60);});

test('icon auto mode defaults on and original image references survive reload',()=>{assert.equal(load().state.home.iconAuto,true);const s=load({schemaVersion:10,home:{icons:{memo:'edited'},iconOriginals:{memo:'original',calendar:'orphan'},iconAuto:false}}).state;assert.equal(s.home.iconAuto,false);assert.equal(s.home.iconOriginals.memo,'original');assert.equal(s.home.iconOriginals.calendar,undefined);});
test('launcher layout validates dock, size and coordinates; placements do not overlap',()=>{
 const {state,store}=load({schemaVersion:10,home:{dock:['memo','memo','work','todo','calc','settings','theme'],sizes:{photo:'wide',work:'compact',memo:'large'},positions:{photo:{col:3,row:2},memo:{col:9,row:1}},icons:{memo:'custom'}}});
 assert.deepEqual(state.home.dock,['memo','todo','calc','settings']);assert.equal(state.home.icons.memo,'custom');assert.equal(state.home.sizes.memo,undefined);
 const plan=store.layoutPlan(state.home);assert.equal(plan.photo.w,4);assert.equal(plan.photo.col,1);
 assert(store.placeTile(state.home,'calendar',4,8));assert.deepEqual(JSON.parse(JSON.stringify(state.home.positions.calendar)),{col:4,row:8});
 assert(store.placeTile(state.home,'memo',2,9));assert(!state.home.dock.includes('memo'));
 const cells=new Set();for(const p of Object.values(store.layoutPlan(state.home)))for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){const key=(p.row+y)+':'+(p.col+x);assert(!cells.has(key));cells.add(key);}
});

test('v12 adds both apps without discarding custom positions and validates shortcut URLs and menus',()=>{
 const {state,store}=load({schemaVersion:11,home:{positions:{memo:{col:3,row:8}},dock:['calendar'],icons:{memo:'old','link-good':'pic'}},tools:{memo:'keep',shortcuts:[{id:'link-good',name:'Notion',url:'https://notion.so',pinned:true},{id:'link-bad',name:'bad',url:'javascript:alert(1)',pinned:true}],lunch:{menus:['국밥','국밥','샐러드'],last:'국밥'}}});
 assert.equal(state.tools.memos[0].text,'keep');assert.equal(state.home.positions.memo.row,8);assert.equal(state.home.icons.memo,'old');assert.deepEqual(state.home.dock,['calendar']);assert(state.home.order.includes('shortcuts'));assert(state.home.order.includes('lunch'));assert(state.home.order.includes('link-good'));assert(!state.home.order.includes('link-bad'));assert.equal(state.home.icons['link-good'],'pic');
 assert.deepEqual(state.tools.lunch.menus,['국밥','샐러드']);assert.equal(state.tools.lunch.last,'국밥');assert.equal(store.shortcutUrl('notion.so'),'https://notion.so/');assert.equal(store.shortcutUrl('file:///etc/passwd'),null);assert.equal(store.shortcutUrl('https://user:pass@example.com'),null);
});

test('v13 default shortcut is editable and removable; existing shortcut does not duplicate',()=>{const fresh=load().state;assert.deepEqual(fresh.tools.shortcuts,[{id:'link-ccojik',name:'꼬직',url:'https://www.instagram.com/ccojik.dh/',pinned:false}]);assert.deepEqual(fresh.home.dock,['calendar','memo','settings','timer']);const migrated=load({schemaVersion:12,tools:{shortcuts:[{id:'link-custom',name:'내 꼬직',url:'https://www.instagram.com/ccojik.dh/',pinned:true}]}}).state;assert.equal(migrated.tools.shortcuts.length,1);assert.equal(migrated.tools.shortcuts[0].name,'내 꼬직');assert.equal(load({schemaVersion:13,tools:{shortcuts:[]}}).state.tools.shortcuts.length,0);});

test('first-run creator preset is complete and old profiles are never overwritten',()=>{
 const fresh=load().state;
 assert.equal(fresh.home.wallpaperId,'preset-v1-wallpaper');
 assert.equal(Object.keys(fresh.home.icons).length,12);
 assert.equal(fresh.home.icons.calendar,fresh.home.icons.timer);
 assert.deepEqual(fresh.home.dock,['calendar','memo','settings','timer']);
 assert.equal(fresh.favorites[0].accentColor,'#d0e6f2');
 assert.equal(fresh.favoriteSettings.decoration,'heart');
 assert.equal(fresh.tools.memos.length,0);
 assert.equal(fresh.ddays.length,0);
 const existing=load({schemaVersion:13,onboarded:true,theme:'mono',home:{wallpaperId:null,icons:{memo:'user-icon'},dock:['memo'],photoFrame:'heart'},tools:{memo:'private',shortcuts:[]},favoriteSettings:{decoration:'star'}}).state;
 assert.equal(existing.theme,'mono');assert.equal(existing.home.wallpaperId,null);assert.deepEqual(existing.home.icons,{memo:'user-icon'});
 assert.deepEqual(existing.home.dock,['memo']);assert.equal(existing.home.photoFrame,'heart');assert.equal(existing.tools.memos[0].text,'private');assert.equal(existing.favoriteSettings.decoration,'star');assert.equal(existing.tools.shortcuts.length,0);
});
test('all creator image ids resolve to bundled original image bytes offline',async()=>{
 const window={DESK:{}}, context={window,URL,Blob,Uint8Array,atob,localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}};
 for(let i=1;i<=5;i++) vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../desk/js/preset-images-'+i+'.js'),'utf8'),context);
 vm.runInNewContext(source,context);
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../desk/js/db.js'),'utf8'),context);
 const s=window.DESK.store.load();
 for(const id of new Set([s.home.wallpaperId,...Object.values(s.home.icons)])){
  const row=await window.DESK.db.get(id);
  assert.equal(row.type,'preset-image');
  assert(row.blob.size>0);
  assert.equal(Buffer.from(await row.blob.arrayBuffer()).toString('base64'),window.DESK_PRESET_IMAGES[id].split(',')[1]);
 }
});
test('invalid salary, shift and timer values cannot leak Infinity or invalid dates',()=>{
 const s=load({schemaVersion:13,salary:{monthly:-100,workDays:0,payday:99},work:{start:'25:00',end:'05:00',lunchStart:'15:00',lunchEnd:'12:00'},tools:{timer:{duration:0,remaining:2.5,deadline:'invalid'}}}).state;
 assert.equal(s.salary.monthly,0);assert.equal(s.salary.workDays,1);assert.equal(s.salary.payday,31);
 assert.deepEqual(s.work,{start:'09:00',end:'18:00',lunchStart:'00:00',lunchEnd:'00:00'});
 assert.equal(s.tools.timer.duration,1500);assert.equal(s.tools.timer.remaining,3);assert.equal(s.tools.timer.deadline,null);
});

test('v14 independent home photo: migrate only a previously linked image, preserve explicit photo and reset',()=>{
 const old={schemaVersion:13,favorites:[{id:'f',originalImageId:'original',processedImageId:'cut',editedImageId:'edited',activeVersion:'edited'}],favoriteSettings:{activeFavoriteId:'f'},characterSettings:{type:'favorite'}};
 assert.equal(load(old).state.home.photoId,'edited');
 assert.equal(load({...old,home:{photoId:'custom'}}).state.home.photoId,'custom');
 assert.equal(load({...old,characterSettings:{type:'none'}}).state.home.photoId,null);
 assert.equal(load({...old,schemaVersion:14,home:{photoId:null}}).state.home.photoId,null);
});

test('v15 migrates the former single memo exactly once, preserving text and active selection',()=>{
 const original='회의 자료\n월요일에 전달\n\n끝';
 const {state,data}=load({schemaVersion:14,tools:{memo:original},theme:'mint'});
 assert.equal(state.schemaVersion,15);assert.equal(state.tools.memos.length,1);assert.equal(state.tools.memos[0].text,original);
 assert.equal(state.tools.activeMemoId,state.tools.memos[0].id);assert.equal(state.theme,'mint');
 const reopened=load(JSON.parse(data.get('ccojik-desk-v1'))).state;
 assert.deepEqual(reopened.tools.memos,state.tools.memos);
 assert.equal(load({schemaVersion:15,tools:{memo:original,memos:[],activeMemoId:null}}).state.tools.memos.length,0);
});
test('multi-note create, edit, select, delete and reload never overwrite another note',()=>{
 const {store,data}=load({schemaVersion:14,tools:{memo:'first'}});
 const first=store.get().tools.activeMemoId;
 const second=store.memoWrite(null,'업무','second');
 assert(second.ok);assert.notEqual(first,second.id);assert.equal(store.get().tools.memos.length,2);
 assert(store.memoSelect(first));assert(store.memoWrite(first,'수정','first edited').ok);
 assert.equal(store.get().tools.memos.find(n=>n.id===second.id).text,'second');
 const reopened=load(JSON.parse(data.get('ccojik-desk-v1')));
 assert.equal(reopened.state.tools.activeMemoId,first);assert.equal(reopened.state.tools.memos.find(n=>n.id===first).text,'first edited');
 assert.equal(reopened.state.tools.memos.find(n=>n.id===second.id).title,'업무');
 assert(reopened.store.memoRemove(first));assert.equal(reopened.store.get().tools.activeMemoId,null);
 assert.equal(reopened.store.get().tools.memos.length,1);assert(reopened.store.memoRemove(second.id));
 assert.equal(reopened.store.get().tools.memos.length,0);
 assert(reopened.store.memoWrite(null,'','   ').ok);assert.equal(reopened.store.get().tools.memos.length,0);
});
test('memo storage failure leaves previously saved notes and active selection intact',()=>{
 const {store}=load({schemaVersion:15,tools:{memos:[{id:'a',title:'old',text:'keep',updatedAt:0}],activeMemoId:'a'}},true);
 assert.equal(store.memoWrite('a','changed','not saved').ok,false);
 assert.equal(store.memoWrite(null,'new','not saved').ok,false);
 assert.equal(store.memoSelect(null),false);assert.equal(store.memoRemove('a'),false);
 assert.equal(store.get().tools.memos[0].text,'keep');assert.equal(store.get().tools.memos.length,1);assert.equal(store.get().tools.activeMemoId,'a');
});

test('appearance reset restores creator preset and retains work and favorite data on reload',()=>{
 const fresh=load().state;
 const {store,data}=load();
 store.update(s=>{
   s.onboarded=true;s.theme='retro98';s.home.wallpaperId='wall';s.home.icons={memo:'custom'};s.home.photoId='photo';s.home.photoFrame='heart';s.home.dock=['todo'];s.home.positions={memo:{col:1,row:1}};s.home.sizes={photo:'wide'};s.home.iconScales={memo:0.75};
   s.salary.monthly=4500000;s.work.start='08:00';s.ddays=[{id:'d1',title:'휴가'}];s.leaveByYear={2026:{total:12,entries:[]}};
   s.tools.todos=[{id:'t',text:'task',done:true}];s.tools.lunch={menus:['국밥'],last:'국밥'};s.tools.timer={duration:600,remaining:300,deadline:null};s.tools.shortcuts.push({id:'link-work',name:'업무',url:'https://example.com/',pinned:true});s.home.order.push('link-work');
   s.favorites.push(store.blankFavorite({id:'fav-user',name:'내 최애',originalImageId:'my-photo'}));s.favoriteSettings.activeFavoriteId='fav-user';s.favoriteSettings.rotationMode='daily';s.characterSettings.scale=1.2;
 });
 assert(store.memoWrite(null,'','private memo').ok);
 const before=JSON.parse(JSON.stringify(store.get()));
 assert(store.restoreAppearance());
 const after=load(JSON.parse(data.get('ccojik-desk-v1'))).state;
 assert.deepEqual(after.home,fresh.home);assert.equal(after.theme,fresh.theme);assert.deepEqual(after.characterSettings,fresh.characterSettings);
 assert.equal(after.favoriteSettings.activeFavoriteId,fresh.favoriteSettings.activeFavoriteId);assert.equal(after.favoriteSettings.rotationMode,'fixed');
 assert.deepEqual(after.favorites[1],before.favorites[1]);assert.equal(after.favorites[0].accentColor,fresh.favorites[0].accentColor);
 for(const k of ['salary','work','ddays','leaveByYear','clipboard','onboarded'])assert.deepEqual(after[k],before[k]);
 for(const k of ['memos','todos','lunch','timer','activeMemoId'])assert.deepEqual(after.tools[k],before.tools[k]);
 assert.deepEqual(after.tools.shortcuts,before.tools.shortcuts.map(x=>({...x,pinned:false})));
});
test('failed appearance save keeps existing settings',()=>{
 const {store}=load(null,true);store.get().theme='retro98';store.get().home.wallpaperId='custom';const prev=JSON.stringify(store.get());
 assert.equal(store.restoreAppearance(),false);assert.equal(JSON.stringify(store.get()),prev);
});
