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
 assert.match(results[0],/혹시/);
 assert.match(desk.translator.translateOfficeText({text:input,tone:"soft",relation:"상사",intent:"자동"}).recommended,/번거로우시겠지만/);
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

test('common workplace requests respond to all three tone settings',()=>{
 for(const input of ['클린본 언제 주실 수 있나요','자료 보내줘','계약서 검토해주세요','수정본 수정 부탁해요','진행 상황 어떻게 됐나요','오늘 3시까지 50만원 입금 확인해줘']){
  const results=['soft','base','firm'].map(t=>convert(input,t).recommended);
  assert.equal(new Set(results).size,3,input+': '+results.join(' / '));
  if(input.includes('50만원'))for(const result of results){assert.match(result,/오늘 3시까지/);assert.match(result,/50만원/);}
 }
});
test('multiple sentences preserve facts and change requests',()=>{
 const result=convert('자료 보내주세요. 내일 확인할게요','soft').recommended;
 assert.match(result,/자료/);assert.match(result,/내일 확인하겠습니다/);
});

test('customer screenshots: spaced and unspaced timing questions, selected follow-up intent, distinct actual rewrites',()=>{
 const input=['오늘 라이브쿠지 소재 언제나와요?','클린본 언제까지 받을 수 있나요','클린본 언제쯤 받을 수 있을까요?','소재 언제 나오나요','수정본 언제 보내주실 수 있을까요','자료 언제 나올까','자료 몇 시까지 공유되나요?','광고 소재 언제 완료돼요?','마감 일정이 언제인가요?','오늘 소재 언제 나오는지 알려주세요','자료 전달 언제까지 가능해요','수정본 언제 올려줘?','회의 일정 언제로 잡으면 될까요?','오늘 광고 소재 나와요?','내일 오후 3시까지 제출 가능할까요?','지금 어디까지 진행됐나요?','왜 이렇게 된거에요?','자료 언제 받을 수 있어?','오늘 오전 11시 자료 언제 받을 수 있나요?','회의 일정 공유해주세요','검수 결과 확인 부탁해요','오늘 3시까지 50만원 입금 확인해줘'];
 for(const source of input){
   const results=['soft','base','firm'].map(tone=>desk.translator.translateOfficeText({text:source,tone,relation:'상사',intent:'재촉'}));
   assert(results.every(r=>r.changed&&r.recommended!==source&&r.short!==source),source+' :: '+JSON.stringify(results));
   assert.equal(new Set(results.map(r=>r.recommended)).size,3,source+' :: '+JSON.stringify(results));
   if(source.includes('라이브쿠지'))for(const r of results){assert.match(r.recommended,/오늘 라이브쿠지 소재/);assert.doesNotMatch(r.recommended,/언제나와요/);}
   if(source.includes('클린본'))for(const r of results)assert.match(r.recommended,/클린본 영상 파일/);
   for(const v of source.match(/\d+(?:\.\d+)?(?:만원|시|일|원)/g)||[])for(const r of results)assert(r.recommended.includes(v),source+' lost '+v);
 }
});
test('unknown fragments are explicitly marked instead of presenting unchanged text as converted',()=>{
 const r=convert('기존 계약서의 3번 조항','base');
 assert.equal(r.changed,false);assert.match(r.comment,/문장으로 입력/);
 const q=convert('이 금액이 차이 나는 이유가 뭐예요?','firm');
 assert(q.changed);assert.notEqual(q.recommended,q.source);assert.match(q.recommended,/금액/);
});

test('recipient and tone independently change recommended and brief workplace messages',()=>{
 const recipients=['상사','동료','후배','거래처'];
 const tones=['soft','base','firm'];
 const samples=[
 ['클린본 언제까지 받을 수 있나요','요청'],
 ['오늘 라이브쿠지 소재 언제나와요?','재촉'],
 ['계약서 확인해주세요','요청'],
 ['오늘 3시까지 50만원 입금 확인해줘','요청'],
 ['자료 보내줘','요청'],
 ['이 건 진행 상황 어떻게 됐나요','확인'],
 ['비용이 얼마인가요?','확인'],
 ['자료 부탁드립니다','요청'],
 ['보고서 작업 완료했어','보고'],
 ['회신 늦어서 미안해','사과'],
 ['이번에는 진행이 어려워요','거절']
 ];
 for(const [text,intent] of samples){
  const matrix=tones.map(tone=>recipients.map(relation=>desk.translator.translateOfficeText({text,tone,relation,intent})));
  for(const row of matrix)for(const field of ['recommended','short']){
   assert.equal(new Set(row.map(r=>r[field])).size,4,text+' '+field+' '+JSON.stringify(row));
   for(const r of row){assert(r.changed,text);assert.notEqual(r[field],text);if(text.includes('50만원')){assert.match(r[field],/50만원/);assert.match(r[field],/오늘 3시까지/);}}
  }
  for(let i=0;i<recipients.length;i++)assert.equal(new Set(matrix.map(row=>row[i].recommended)).size,3,text+' '+recipients[i]);
 }
 const phrases=recipients.map(relation=>desk.translator.translateOfficeText({text:samples[0][0],relation,tone:'soft',intent:'요청'}).recommended);
 [/번거로우시겠지만/,/혹시/,/확인해 줄/,/안내해 주시면/].forEach((pattern,i)=>assert.match(phrases[i],pattern));
});

test('all six explicit situations change the same message independently for every recipient and tone',()=>{
 const cases=['클린본 언제까지 받을 수 있나요','계약서 검토해주세요','오늘 3시까지 50만원 입금 확인해줘','자료 부탁드립니다','보고서 작업 완료했어','자료 아직 안왔어요','내일까지 보내기 어려울 것 같아','회신 늦어서 미안해','수정본은 금요일까지 발송할 예정입니다','회의 일정','광고 소재 언제 완료돼요?','파일 업로드해주세요','이 건 진행 상황 어떻게 됐나요','일정이 맞나요?'];
 const intents=['확인','요청','재촉','보고','거절','사과'];
 for(const text of cases)for(const relation of ['상사','동료','후배','거래처'])for(const tone of ['soft','base','firm']){
  const results=intents.map(intent=>desk.translator.translateOfficeText({text,relation,tone,intent}));
  for(const field of ['recommended','short']){
   assert.equal(new Set(results.map(r=>r[field])).size,6,text+' '+relation+' '+tone+' '+field+' '+JSON.stringify(results));
   for(const r of results){assert(r.changed,text);assert(r[field].trim());if(text.includes('50만원')){assert.match(r[field],/50만원/);assert.match(r[field],/오늘 3시까지/);}}
  }
  for(let j=0;j<intents.length;j++)assert.equal(results[j].intent,intents[j]);
 }
});
test('situations express their actual purpose and automatic detection separates a normal date inquiry from urgency',()=>{
 const text='클린본 언제까지 받을 수 있나요';
 const get=(intent,source=text)=>desk.translator.translateOfficeText({text:source,relation:'동료',tone:'base',intent});
 assert.match(get('확인').recommended,/확인 부탁/);
 assert.match(get('요청').recommended,/공유 부탁/);
 assert.match(get('재촉').recommended,/빠른|신속|바로/);
 assert.match(get('보고').recommended,/확인이 필요한 사항/);
 assert.match(get('거절').recommended,/확답.*어려/);
 assert.match(get('사과').recommended,/미안|죄송/);
 assert.equal(get('자동').intent,'확인');
 assert.equal(get('자동','자료 아직 안왔어요').intent,'재촉');
 assert.equal(get('자동','금요일까지 발송할 예정입니다').intent,'보고');
 for(const intent of ['확인','요청','재촉','보고','거절','사과']){
  const r=get(intent);
  assert(!/완료했습니다|받았습니다|전달했습니다/.test(r.recommended));
  assert.match(r.recommended,/클린본/);
 }
 assert.match(get('요청','금요일까지 발송할 예정입니다').recommended,/금요일까지 발송할 예정입니다/);
 assert.doesNotMatch(get('거절','이번에는 진행이 어려워요').recommended,/진행이 진행/);
 assert.match(get('거절','내일까지 보내기 어려울 것 같아').recommended,/내일까지 보내기/);
 assert.match(get('거절','자료 보내줘').comment,/초안/);
});

test('waiting for requested deliverables uses a natural receipt inquiry, not the literal waiting preamble',()=>{
 const text='아까부터 기다리고 있는데 자료 언제 주시나요?';
 const expected='바쁘시겠지만, 요청드린 자료를 언제쯤 전달받을 수 있을지 확인 부탁드립니다.';
 const get=(source=text,relation='상사',tone='soft',intent='자동')=>desk.translator.translateOfficeText({text:source,relation,tone,intent});
 assert.equal(get().recommended,expected);
 assert.equal(get().intent,'확인');
 assert.equal(get(text,'상사','soft','확인').recommended,expected);
 assert.match(get('계속 기다리고 있는데 수정본 언제까지 보내주실 수 있나요?').recommended,/요청드린 수정본을 언제까지 전달받을 수 있을지/);
 assert.match(get('한참 기다리고 있는데 계약서 몇 시쯤 받을 수 있나요?').recommended,/계약서를 몇 시쯤/);
 for(const relation of ['상사','동료','후배','거래처'])for(const tone of ['soft','base','firm']){
   const outputs=['확인','요청','재촉','보고','거절','사과'].map(intent=>get(text,relation,tone,intent));
   for(const result of outputs){assert(result.changed);assert.match(result.recommended,/자료/);assert.doesNotMatch(result.recommended,/아까부터 기다리고 있는데/);}
   for(const field of ['recommended','short'])assert.equal(new Set(outputs.map(x=>x[field])).size,6);
 }
 assert.match(get('아까부터 기다리고 있는데 오늘 3시까지 자료 언제 주시나요?').recommended,/오늘 3시까지/);
});
