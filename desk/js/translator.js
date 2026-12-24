/* OfficeTranslator — 원문 보존 우선, 오프라인 한국어 업무 표현 변환 */
(function (DESK) {
  'use strict';

  const { $, el, toast, copyText } = DESK.ui;

  const RELATIONS = ['상사', '동료', '후배', '거래처'];
  const INTENTS = ['자동', '확인', '요청', '재촉', '보고', '거절', '사과'];
  const TONES = [
    { key: 'soft', label: '부드럽게' },
    { key: 'base', label: '기본' },
    { key: 'firm', label: '단호하게' },
  ];
  // 대상에 따른 기본 말투
  const DEFAULT_TONE = { 상사: 'soft', 동료: 'base', 후배: 'base', 거래처: 'base' };
  // 저장 시 기본 카테고리
  const INTENT_CATEGORY = { 확인: '메신저', 요청: '메신저', 재촉: '메일', 보고: '보고', 거절: '메일', 사과: '메일' };

  function detect(text) {
    if (/(죄송|미안|사과)/.test(text)) return '사과';
    if (/(못\s*(?:해|하|할|가|보내|했)|어려(?:워|울|움)|불가능|안\s*될\s*것)/.test(text)) return '거절';
    if (/(왜\s*아직|아직도|언제까지|언제\s*(?:돼|되|끝|보내)|빨리|회신.*없|답장.*없)/.test(text)) return '재촉';
    if (/(완료|진행\s*중|했어|했어요|했습니다|보냈|전달했|공유했|할게|보낼게|보내줄게|하겠)/.test(text)) return '보고';
    if (/(맞아|맞나요|확인됐|어떻게\s*됐|됐어\?|되나요|가능해\?)/.test(text)) return '확인';
    return '요청';
  }

  function clean(input) {
    return input.trim().replace(/[ㅋㅎㅠㅜ]{2,}/g,'').replace(/[!！]{2,}/g,'!')
      .replace(/이거(?=를|는|가|도|\s|$)/g,'이 부분')
      .replace(/이 부분를/g,'이 부분을').replace(/이 부분는/g,'이 부분은').replace(/이 부분가/g,'이 부분이')
      .replace(/그거(?=\s|$)/g,'해당 건').replace(/빨리/g,'가능한 한 빠르게')
      .replace(/좀\s+/g,'').replace(/걍\s*/g,'그냥 ').replace(/\s+([,.!?])/g,'$1').trim();
  }
  function request(stem, tone) {
    stem=stem.trim();
    if (!stem) return '';
    return tone==='soft' ? stem+' 주실 수 있을까요?' : tone==='firm' ? stem+' 주시기 바랍니다.' : stem+' 주세요.';
  }
  function transform(raw, tone, relation, intent) {
    const s=clean(raw).replace(/[.!?。！？]+$/,'').trim();
    let m, out='';
    const soft=tone==='soft';
    if (!s) return {text:raw,matched:false};
    if ((m=s.match(/^(.*?)왜\s*아직(?:도)?\s*안\s*(?:했(?:어|어요|나요)?|됐(?:어|어요|나요)?|되(?:었나요|나요)?|하(?:셨어요|셨나요)?)$/))) {
      out=(m[1].trim()?m[1].trim().replace(/이 부분$/, '이 부분의')+' ':'')+'현재 진행 상황을 '+(soft?'알려주실 수 있을까요?':'공유 부탁드립니다.');
    } else if ((m=s.match(/^(.*?)언제(?:까지)?\s*(?:돼|되나요|되는지|되(?:어|었)요|끝나|끝나요|끝나요요|보내(?:줘|줄\s*수\s*있어)?|가능해|가능할까요)$/))) {
      out=(m[1].trim()?m[1].trim()+' ':'')+'완료 가능 일정을 '+(soft?'알려주실 수 있을까요?':'공유 부탁드립니다.');
    } else if ((m=s.match(/^(.*?)(?:미안(?:해요|해|합니다)?|죄송(?:해요|합니다|해)?|죄송)$/))) {
      let prefix=m[1].trim().replace(/해서$/,'한 점').replace(/되어서$|돼서$/,'된 점');
      if (/늦었|늦어서|늦어진/.test(m[1])) prefix=m[1].trim().replace(/늦었(?:어)?$|늦어서$|늦어진$/,'늦어진 점');
      out=(prefix?prefix+' ':'')+'죄송합니다.';
    } else if ((m=s.match(/^(.*?)(?:못\s*할\s*것\s*같아(?:요)?|못\s*하겠(?:어|어요)|못\s*해(?:요)?|하기\s*어려워(?:요)?|어려워(?:요)?|안\s*될\s*것\s*같아(?:요)?)$/))) {
      out=(m[1].trim()?m[1].trim()+' ':'')+(soft?'진행하기 어려울 것 같습니다.':'진행이 어렵습니다.');
    } else if ((m=s.match(/^(.*?)(?:보내|전달해|공유해|확인해|검토해|수정해|알려|말해|정리해|작성해|처리해|해|봐|주)[ ]*(?:줘(?:요)?|주라|줄래(?:요)?|주실래요|주면\s*안\s*돼(?:요)?|줄\s*수\s*있어(?:요)?|주실\s*수\s*있나요)$/))) {
      const verb=s.slice(m[1].length).match(/^(보내|전달해|공유해|확인해|검토해|수정해|알려|말해|정리해|작성해|처리해|해|봐|주)/)[0];
      out=request(m[1]+verb,tone);
    } else if ((m=s.match(/^(.*?)(?:부탁해(?:요)?|부탁드립니다|부탁)$/))) {
      out=m[1].trim()+' '+(soft?'부탁드려도 될까요?':tone==='firm'?'부탁드립니다.':'부탁드립니다.');
    } else if ((m=s.match(/^(.*?)(?:했어(?:요)?|했음|했습니다|완료했(?:어|어요|습니다)?)$/))) {
      out=m[1].trim()+(s.includes('완료했')?' 완료했습니다.':'했습니다.');
    } else if ((m=s.match(/^(.*?)(?:보냈어(?:요)?|보냈음)$/))) {
      out=m[1]+'보냈습니다.';
    } else if ((m=s.match(/^(.*?)(?:할게(?:요)?|할께(?:요)?)$/))) {
      out=m[1]+'하겠습니다.';
    } else if ((m=s.match(/^(.*?)(?:보낼게(?:요)?|보내줄게(?:요)?)$/))) {
      out=m[1]+'보내드리겠습니다.';
    } else if ((m=s.match(/^(.*?)(?:맞아(?:요)?|맞나요)$/))) {
      out=m[1].trim()+' 맞는지 확인 부탁드립니다.';
    } else if ((m=s.match(/^(.*?)(?:가능해(?:요)?|가능할까(?:요)?|가능한가요)$/))) {
      out=m[1].trim()+' '+ '가능한지 '+(soft?'확인해 주실 수 있을까요?':'확인 부탁드립니다.');
    } else if ((m=s.match(/^(.*?)(?:했나요|됐나요|됐어(?:요)?|되나요|돼요)$/))) {
      const ending=s.slice(m[1].length);
      out=m[1]+(/했/.test(ending)?'했는지':'되었는지')+' 확인 부탁드립니다.';
    } else if ((m=s.match(/^(.*?)(?:하는\s*중이야|하는\s*중이에요|중이야|중이에요|중임)$/))) {
      out=m[1]+(s.includes('하는 중')?'진행 중입니다.':'중입니다.');
    } else if ((m=s.match(/^(.*?)(?:해야\s*해(?:요)?|해야\s*함)$/))) {
      out=m[1]+'해야 합니다.';
    } else if (/(?:습니다|입니다|드립니다|겠습니다|세요|까요|나요|습니까)$/.test(s)) {
      out=s+(/[까요나]요$|습니까$/.test(s)||/[?？]$/.test(raw)?'?':'.');
    }
    if (!out) return {text:raw.trim(),matched:false};
    return {text:out.replace(/\s{2,}/g,' ').trim(),matched:true};
  }
  // Offline patterns: no network, no invented commitments or dates.
  function contextualRewrite(source, tone, relation, intent) {
    const raw=clean(source).replace(/[.!?。！？]+$/,'').trim();
    const subject=value=>value.trim().replace(/(?:은|는|을|를)$/,'').trim()
      .replace(/클린본(?!\s*(?:영상|파일))/g,'클린본 영상 파일');
    const topic=s=>{const c=s.charCodeAt(s.length-1);return s+((c>=0xac00&&c<=0xd7a3&&(c-0xac00)%28!==0)?'은':'는');};
    const ending=s=>s? s+' ':'';
    let m, kind, item, verb;
    if((m=raw.match(/^(.+?)\s*언제(?:쯤)?\s*(?:주(?:시나요|실\s*수\s*있나요|세요|실까요|나요|는지|는\s*건가요)|보내(?:주(?:시나요|실까요|실\s*수\s*있나요|세요)|세요|나요|줄래요?)|받을\s*수\s*있(?:을까요|나요)|전달\s*가능(?:할까요|한가요)|가능할까요)$/))) {
      kind='delivery';item=subject(m[1]);
    }else if((m=raw.match(/^(.*?)\s*(?:왜\s*아직(?:도)?\s*안\s*(?:됐(?:어|어요|나요)|했(?:어|어요|나요)|돼요)|진행\s*(?:어떻게\s*됐(?:어|어요|나요)|상황\s*(?:어때요|알려주세요|공유해주세요))|진행\s*상황\s*어떻게\s*됐(?:어|어요|나요)|언제(?:까지)?\s*(?:완료(?:돼|되나요|되나요요|될까요)|돼|되나요|끝나(?:요)?))$/))) {
      kind=/언제/.test(raw)?'completion':'status';item=subject(m[1]);
    }else if((m=raw.match(/^(.*?)\s*(확인|검토|수정|반영|정리|작성|처리|공유|전달|보내|회신|답변|알려|다시\s*해)\s*(?:해\s*)?(?:주(?:세요|실\s*수\s*있(?:나요|을까요)|실까요|시겠어요|시기\s*바랍니다)|줘(?:요)?|줄래(?:요)?|줄\s*수\s*있어(?:요)?|부탁(?:해(?:요)?|드립니다)?)$/))) {
      kind='action';item=subject(m[1]);verb=({보내:'전달',알려:'안내','다시 해':'재작업'})[m[2]]||m[2];
    }else return null;
    if(kind==='delivery'){
      return {
        soft:{recommended:'번거로우시겠지만, '+item+' 언제쯤 받아볼 수 있을까요?',short:item+' 전달 가능 일정을 알려주실 수 있을까요?'},
        base:{recommended:topic(item)+' 언제쯤 전달 가능하신지 확인 부탁드립니다.',short:item+' 전달 예정일 공유 부탁드립니다.'},
        firm:{recommended:item+' 전달 가능 일정을 확인하시어 회신해 주시기 바랍니다.',short:item+' 전달 예정일 회신 부탁드립니다.'}
      }[tone];
    }
    if(kind==='status'||kind==='completion'){
      const what=kind==='completion'?'완료 가능 일정':'현재 진행 상황';
      const target=ending(item)+what;
      return {
        soft:{recommended:'혹시 '+target+'을 공유해 주실 수 있을까요?',short:target+' 공유 가능하실까요?'},
        base:{recommended:target+'을 확인 부탁드립니다.',short:target+' 공유 부탁드립니다.'},
        firm:{recommended:target+'을 확인하여 회신해 주시기 바랍니다.',short:target+' 회신 부탁드립니다.'}
      }[tone];
    }
    const target=ending(item)+verb;
    const deadline=/(?:까지|오늘|내일|오전|오후|금일|익일|\d{1,2}시|빠르게)/.test(item);
    const prefix=deadline?'':relation==='상사'||relation==='거래처'?'번거로우시겠지만, ':'가능하실 때 ';
    return {
      soft:{recommended:prefix+target+'해'+' 주실 수 있을까요?',short:target+' 부탁드려도 될까요?'},
      base:{recommended:target+' 부탁드립니다.',short:target+' 부탁드립니다.'},
      firm:{recommended:target+'해 주시기 바랍니다.',short:target+'해 주세요.'}
    }[tone];
  }

  function translateOfficeText({ text, relation, intent, tone }) {
    const source=String(text||'').trim();
    const r=RELATIONS.includes(relation)?relation:'동료';
    const t=TONES.some(x=>x.key===tone)?tone:DEFAULT_TONE[r];
    const i=INTENTS.includes(intent)&&intent!=='자동'?intent:detect(source);
    const sentences=source.split(/(?<=[!?。！？])\s*|(?<=\.)\s+|\n+/).filter(x=>x.trim());
    const pieces=sentences.map(x=>{
      const contextual=contextualRewrite(x,t,r,i);
      if(contextual)return {...contextual,matched:true};
      const p=transform(x,t,r,i);
      let recommended=p.text;
      if(p.matched&&t==='soft'&&['요청','확인','재촉'].includes(i)&&/[?？]$/.test(p.text)){
        if(r==='상사'||r==='거래처')recommended='번거로우시겠지만, '+p.text;
        else if(!/가능한 한 빠르게|까지|오늘|내일/.test(p.text))recommended='혹시 '+p.text;
      }else if(p.matched&&['요청','확인','재촉'].includes(i)&&/(?:주세요|부탁드립니다|주시기 바랍니다)\.$/.test(p.text)){
        if(t==='firm')recommended=p.text.replace(/부탁드립니다\.$/,'해 주시기 바랍니다.').replace(/주세요\.$/,'주시기 바랍니다.');
        if(t==='soft')recommended=p.text.replace(/부탁드립니다\.$/,'부탁드려도 될까요?').replace(/주세요\.$/,'주실 수 있을까요?');
      }
      return {recommended,short:p.text,matched:p.matched};
    });
    const short=pieces.map(x=>x.short).join(' '),recommended=pieces.map(x=>x.recommended).join(' ');
    const all=pieces.length>0&&pieces.every(x=>x.matched);
    return {recommended,short,source,intent:i,comment:all?'업무 상황과 말투에 맞춰 원문의 일정·내용을 유지했어요.':'일부 표현은 뜻이 바뀌지 않도록 원문을 유지했어요. 발송 전 확인해 주세요.'};
  }

  // ---- UI ----
  let current = null; // 마지막 변환 결과
  let onlyShort = false;

  function chip(label, pressed) {
    const b = el('button', 'chip', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    return b;
  }

  function paintChips(box, items, selected, onPick) {
    box.innerHTML = '';
    items.forEach((item) => {
      const key = typeof item === 'string' ? item : item.key;
      const label = typeof item === 'string' ? item : item.label;
      const b = chip(label, key === selected);
      b.addEventListener('click', () => onPick(key));
      box.appendChild(b);
    });
  }

  function paintAllChips() {
    const tr = DESK.store.get().translator;
    paintChips($('#chips-relation'), RELATIONS, tr.relation, (key) => {
      DESK.store.update((s) => {
        s.translator.relation = key;
        s.translator.tone = DEFAULT_TONE[key]; // 대상에 맞는 기본 말투 자동 선택
      });
      paintAllChips();
    });
    paintChips($('#chips-intent'), INTENTS, tr.intent, (key) => {
      DESK.store.update((s) => { s.translator.intent = key; });
      paintAllChips();
    });
    paintChips($('#chips-tone'), TONES, tr.tone, (key) => {
      DESK.store.update((s) => { s.translator.tone = key; });
      paintAllChips();
      if(current)run(onlyShort);
    });
  }

  function resultCard(tag, text) {
    const box = el('div', 'result');
    box.appendChild(el('span', 'result-tag', tag));
    box.appendChild(el('p', 'result-text', text));

    const actions = el('div', 'result-actions');

    const copyBtn = el('button', 'btn btn-ghost btn-sm', '복사');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(text);
      toast(ok ? '회사어 장전 완료 ✓' : '복사하지 못했어요');
    });

    const saveBtn = el('button', 'btn btn-ghost btn-sm', '복붙함에 저장');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      const intent = current ? current.intent : DESK.store.get().translator.intent;
      DESK.clipboard.add(text, INTENT_CATEGORY[intent] || '보고', false);
      toast('복붙 보관함에 저장했어요');
    });

    actions.appendChild(copyBtn);
    actions.appendChild(saveBtn);
    box.appendChild(actions);
    return box;
  }

  function paintResults() {
    const box = $('#tr-results');
    box.innerHTML = '';
    if (!current) {
      box.appendChild(el('p', 'empty-state', '하고 싶은 말을 입력해보세요'));
      $('#tr-after').hidden = true;
      return;
    }
    if (!onlyShort) box.appendChild(resultCard('추천', current.recommended));
    box.appendChild(resultCard('짧게', current.short));

    $('#tr-after').hidden = false;
    DESK.ui.setText($('#tr-comment'), current.comment);
    DESK.characters.insert($('#tr-char'), 'working');
  }

  function run(shorter) {
    const input = $('#tr-input');
    const text = input.value.trim();
    const err = $('#tr-error');
    if (!text) {
      err.hidden = false;
      current = null;
      paintResults();
      input.focus();
      return;
    }
    err.hidden = true;
    onlyShort = !!shorter;
    const tr = DESK.store.get().translator;
    current = translateOfficeText({ text, relation: tr.relation, intent: tr.intent, tone: tr.tone });
    paintResults();
  }

  function init() {
    paintAllChips();
    paintResults();

    $('#tr-run').addEventListener('click', () => run(false));
    $('#tr-input').addEventListener('input', () => { $('#tr-error').hidden = true; });

    $('#tr-after').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-refine]');
      if (!btn) return;
      const kind = btn.dataset.refine;
      if (kind === 'short') {
        run(true);
        return;
      }
      DESK.store.update((s) => { s.translator.tone = kind === 'soft' ? 'soft' : 'firm'; });
      paintAllChips();
      run(false);
    });
  }

  DESK.translator = { init, translateOfficeText, repaintChar: () => { if (current) paintResults(); } };
})(window.DESK);
