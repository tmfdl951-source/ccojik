const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const DESK={ui:{}};
for (const name of ['translator','cutout']) vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../desk/js',name+'.js'),'utf8'),{window:{DESK}});
const translate=(text,tone='soft',relation='상사')=>DESK.translator.translateOfficeText({text,tone,relation,intent:'자동'});
test('translator preserves dates, amounts, work item, and does not invent a deadline',()=>{
 const short=translate('오늘 3시까지 50만원 입금 확인해줘').short;
 for(const word of ['오늘','3시까지','50만원','입금 확인'])assert(short.includes(word));
 assert(!translate('수정본 보내줘').short.includes('오늘'));
 assert(translate('1.5만원 입금 확인해줘').short.includes('1.5만원'));
});
test('request, report, refusal, apology, follow-up use source meaning',()=>{
 assert.match(translate('보고서 작업 완료했어').recommended,/보고서 작업 완료했습니다/);
 assert.match(translate('이번 주 금요일까지는 못 할 것 같아').short,/이번 주 금요일.*어려울/);
 assert.equal(translate('회신 늦어서 미안해').short,'회신 늦어진 점 죄송합니다.');
 assert.match(translate('이거 왜 아직 안 했어요?').short,/진행 상황/);
 assert.match(translate('내일 자료 보낼게').recommended,/^내일 자료 보내드리겠습니다/);
 assert.notEqual(translate('수정본 보내줘','soft').short,translate('수정본 보내줘','firm').short);
 assert.equal(translate('일정: 25일 / 비용: 10만원').short,'일정: 25일 / 비용: 10만원');
});
test('offline colour fallback differentiates stripe background and contrasting foreground',()=>{
 const w=120,h=120,rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;rgba.set(x>39&&x<81&&y>31&&y<90?[210,15,110,255]:[250,y%12<3?215:185,25,255],i);}
 const m=DESK.cutout.colorMask(rgba,w,h,'hard').data;
 assert(m[60*w+60]>240);assert(m[5*w+5]<15);assert(m[100*w+110]<15);
});
