const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.resolve(__dirname,'../../desk/js/font-preference.js'),'utf8');
function load(storage=new Map()){
 const attrs={},props={};const select={value:'',addEventListener(){}};
 const document={documentElement:{dataset:attrs,style:{setProperty:(k,v)=>props[k]=v}},getElementById:id=>id==='desk-font-select'?select:null,addEventListener(){}};
 const window={};
 vm.runInNewContext(src,{window,document,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 return {f:window.CCOJIK_FONTS,attrs,props,storage,select};
}
test('Hyunok default while preserving unrelated user data',()=>{
 const db=new Map([['ccojik-desk-v1','existing']]);const {f,attrs,storage,props}=load(db);
 assert.equal(f.get(),'hyunok');assert.equal(attrs.deskFont,'hyunok');assert.match(props['--desk-font'],/KGE-Hyunok/);assert.equal(storage.get('ccojik-desk-v1'),'existing');
});
test('all choices persist, invalid values are ignored and reset restores Hyunok',()=>{
 const a=load();for(const id of a.f.list){assert.equal(a.f.set(id),true);assert.equal(load(a.storage).f.get(),id);}
 assert.equal(a.f.set('constructor'),false);assert.equal(a.f.get(),'system');
 assert.equal(a.f.reset(),true);assert.equal(load(a.storage).f.get(),'hyunok');
});
