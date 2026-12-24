const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.resolve(__dirname,'../../desk/js/font-preference.js'),'utf8');
function load(storage=new Map()){
 const attrs={},props={};const select={value:'',addEventListener(){}};
 const document={documentElement:{dataset:attrs,style:{setProperty:(k,v)=>props[k]=v}},getElementById:id=>id==='desk-font-select'?select:null,addEventListener(){}};
 const window={};
 vm.runInNewContext(src,{window,document,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 return {f:window.CCOJIK_FONTS,attrs,props,storage,select};
}
test('Modu Bold default while preserving unrelated user data',()=>{
 const db=new Map([['ccojik-desk-v1','existing']]);const {f,attrs,storage,props}=load(db);
 assert.equal(f.get(),'moduBold');assert.equal(attrs.deskFont,'moduBold');assert.match(props['--desk-font'],/KGE-ModuBold/);assert.equal(storage.get('ccojik-desk-v1'),'existing');
});
test('all choices persist, invalid values are ignored and reset restores Modu Bold',()=>{
 const a=load();for(const id of a.f.list){assert.equal(a.f.set(id),true);assert.equal(load(a.storage).f.get(),id);}
 assert.equal(a.f.set('constructor'),false);assert.equal(a.f.get(),'system');
 assert.equal(a.f.reset(),true);assert.equal(load(a.storage).f.get(),'moduBold');
});

test('one-time upgrade changes the former default, keeps other custom fonts and employee data',()=>{
 const old=new Map([['ccojik-desk-font','hyunok'],['ccojik-desk-v1','existing']]);
 const a=load(old);assert.equal(a.f.get(),'moduBold');assert.equal(old.get('ccojik-desk-v1'),'existing');
 a.f.set('hyunok');assert.equal(load(old).f.get(),'hyunok');
 const custom=new Map([['ccojik-desk-font','saeum']]);assert.equal(load(custom).f.get(),'saeum');
});
