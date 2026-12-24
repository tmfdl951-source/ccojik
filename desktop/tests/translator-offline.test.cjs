const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const desk={ui:{$(){},el(){},toast(){},copyText(){} }};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../desk/js/translator.js'),'utf8'),{window:{DESK:desk}});
const convert=(text,tone)=>desk.translator.translateOfficeText({text,tone,relation:'동료',intent:'자동'});
test('delivery request produces three distinct workplace tones',()=>{
 const input='클린본 언제주시나요?';
 const results=['soft','base','firm'].map(t=>convert(input,t).recommended);
 assert.equal(new Set(results).size,3);
 assert.match(results[0],/번거로우시겠지만/);
 assert.match(results[0],/클린본 영상 파일/);
});
test('review request is phrased differently by tone',()=>{
 const a=convert('자료 확인해주세요','soft').recommended;
 const b=convert('자료 확인해주세요','firm').recommended;
 assert.notEqual(a,b);
 assert.match(a,/자료/);
});
test('unrecognized text retains original meaning',()=>{
 assert.equal(convert('기존 계약서의 3번 조항','base').recommended,'기존 계약서의 3번 조항');
});
