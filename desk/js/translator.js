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
    if (/(왜\s*아직|아직(?:도|\s*안)|빨리|재촉|급하게|회신.*없|답장.*없|독촉)/.test(text)) return '재촉';
    if (/(?:언제|몇\s*시|어떻게|왜|얼마|어디|무엇|뭐)/.test(text)&&/(?:요|까|야|지|나|어|\?)$/.test(text.trim())) return '확인';
    if (/(완료|진행\s*중|했어|했어요|했습니다|보냈|전달했|공유했|할게|보낼게|보내줄게|하겠|예정입니다|예정이에요|예정이야|(?:하지|되지)\s*않았습니다)/.test(text)) return '보고';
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
    } else if ((m=s.match(/^(.*?)(?:아직\s*안\s*(?:왔(?:어|어요|습니다)|도착했(?:어|어요|습니다))|아직\s*(?:오지|도착하지)\s*않(?:았어|았어요|았습니다))$/))) {
      out=(m[1].trim()?m[1].trim()+' ':'')+'아직 도착하지 않았습니다.';
    } else if ((m=s.match(/^(.*?)(?:어려울\s*것\s*같(?:아(?:요)?|습니다)|어려울\s*듯(?:해요|합니다))$/))) {
      out=(m[1].trim()?m[1].trim()+' ':'')+(soft?'어려울 것 같습니다.':'어렵습니다.');
    } else if ((m=s.match(/^(.*?)(?:못\s*할\s*것\s*같아(?:요)?|못\s*하겠(?:어|어요)|못\s*해(?:요)?|하기\s*어려워(?:요)?|어려워(?:요)?|안\s*될\s*것\s*같아(?:요)?)$/))) {
      const prefix=m[1].trim().replace(/진행이$/,'진행하기');
      const action=/(?:기|하는 것)$/.test(prefix);
      out=(prefix?prefix.replace(/진행하기$/,soft?'진행하기':'진행이')+' ':'')+(action?(soft?'어려울 것 같습니다.':'어렵습니다.'):(soft?'진행하기 어려울 것 같습니다.':'진행이 어렵습니다.'));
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
  // A situation is a speech act, not an optional prefix. These forms operate
  // on the parsed clause (question, requested action or noun) rather than
  // inventing dates, completion status, promises or specific reasons.
  const INTENT_FORMS = {
    확인:{
      상사:[['번거로우시겠지만, ',' 확인해 주실 수 있을까요?',' 확인 부탁드려도 될까요?'],['',' 확인 부탁드립니다.',' 확인 요청드립니다.'],['',' 정확히 확인해 주시기 바랍니다.',' 확인 결과 부탁드립니다.']],
      동료:[['혹시 ',' 확인해 주실 수 있을까요?',' 확인 가능할까요?'],['',' 확인 부탁드려요.',' 확인해 주세요.'],['',' 확인 후 알려 주세요.',' 확인 결과 알려 주세요.']],
      후배:[['',' 한번 확인해서 알려 줄 수 있을까요?',' 확인해서 알려 줄래요?'],['',' 확인해 주세요.',' 확인 부탁해요.'],['',' 정확히 확인해 주세요.',' 확인 후 결과 알려 주세요.']],
      거래처:[['안녕하세요. ',' 확인해 주시면 감사하겠습니다.',' 확인 가능하실까요?'],['',' 확인 요청드립니다.',' 확인 부탁드립니다.'],['',' 확인 결과 회신해 주시기 바랍니다.',' 확인 결과 회신 바랍니다.']]
    },
    재촉:{
      상사:[['번거로우시겠지만, ',' 확인되는 대로 알려주시면 감사하겠습니다.',' 빠른 확인 부탁드려도 될까요?'],['',' 가능한 한 빠른 회신 부탁드립니다.',' 신속한 확인 부탁드립니다.'],['',' 우선 확인하시어 회신 부탁드립니다.',' 우선 확인 및 회신 부탁드립니다.']],
      동료:[['혹시 ',' 확인되는 대로 바로 공유해 주실 수 있을까요?',' 확인되면 바로 알려 주실래요?'],['',' 빠른 확인 후 공유 부탁드려요.',' 빠른 공유 부탁드려요.'],['',' 우선 확인 후 바로 공유해 주세요.',' 신속히 공유해 주세요.']],
      후배:[['',' 확인되는 대로 바로 알려 줄 수 있을까요?',' 확인되면 바로 알려 줄래요?'],['',' 가능한 한 빠르게 확인해서 알려 주세요.',' 빠르게 알려 주세요.'],['',' 우선 확인 후 바로 알려 주시기 바랍니다.',' 신속히 확인 후 알려 주세요.']],
      거래처:[['안녕하세요. ',' 확인되는 대로 빠른 회신 주시면 감사하겠습니다.',' 빠른 안내 부탁드려도 될까요?'],['',' 신속한 회신 부탁드립니다.',' 빠른 회신 요청드립니다.'],['',' 우선 확인하시어 신속히 회신해 주시기 바랍니다.',' 신속한 회신 바랍니다.']]
    },
    보고:{
      상사:[['말씀드릴 사항이 있습니다. ',' 확인이 필요한 상황입니다.',' 확인이 필요한 건으로 보고드립니다.'],['보고드립니다. ',' 확인이 필요한 사항입니다.',' 관련 확인 사항 보고드립니다.'],['',' 확인이 필요하여 보고드립니다.',' 확인 필요 사항 보고드립니다.']],
      동료:[['참고로 공유드려요. ',' 확인이 필요한 내용이에요.',' 확인 필요 내용 공유드려요.'],['',' 확인이 필요한 사항으로 공유드립니다.',' 확인 사항 공유드립니다.'],['',' 확인이 필요한 사항입니다. 참고해 주세요.',' 확인 필요 사항 전달드립니다.']],
      후배:[['참고로 ',' 확인이 필요한 내용이에요.',' 참고할 확인 사항이에요.'],['',' 확인이 필요한 내용입니다.',' 확인 필요 내용 공유해요.'],['',' 확인이 필요한 사항임을 공유합니다.',' 확인 필요 사항입니다.']],
      거래처:[['안녕하세요. ',' 확인이 필요한 내용으로 안내드립니다.',' 관련 확인 사항 안내드립니다.'],['',' 확인이 필요한 사항임을 안내드립니다.',' 확인 필요 사항 전달드립니다.'],['',' 확인이 필요한 사항임을 말씀드립니다.',' 관련 확인 사항 공유드립니다.']]
    },
    거절:{
      상사:[['',' 바로 확답드리기 어려울 것 같습니다.',' 확답드리기 어려운 점 양해 부탁드립니다.'],['',' 확답드리기 어렵습니다.',' 확답이 어려운 상황입니다.'],['',' 확답드리기 어려운 상황임을 말씀드립니다.',' 확답이 어렵다는 점 말씀드립니다.']],
      동료:[['',' 바로 확답드리기는 어려울 것 같아요.',' 확답드리기 어려워요.'],['',' 확답드리기 어려울 것 같습니다.',' 확답하기 어렵습니다.'],['',' 확답드리기는 어렵습니다.',' 확답은 어렵습니다.']],
      후배:[['',' 아직 확답하기는 어려울 것 같아요.',' 확답하기는 어려워요.'],['',' 확답하기 어려운 상황입니다.',' 확답하기 어려운 상황이에요.'],['',' 확답하기 어려운 점 참고해 주세요.',' 확답은 어려운 점 참고해 주세요.']],
      거래처:[['',' 즉시 확답드리기 어려운 점 양해 부탁드립니다.',' 확답이 어려운 점 양해 부탁드립니다.'],['',' 확답드리기 어려운 점 안내드립니다.',' 확답이 어려운 점 안내드립니다.'],['',' 확답드리기 어렵다는 점 말씀드립니다.',' 확답이 어렵다는 점 안내드립니다.']]
    },
    사과:{
      상사:[['번거롭게 해 드려 죄송합니다. ',' 확인 부탁드려도 될까요?',' 확인 부탁드리며 죄송합니다.'],['죄송합니다만, ',' 확인 부탁드립니다.',' 확인 요청드려 죄송합니다.'],['',' 확인을 요청드리는 점 사과드립니다.',' 확인 요청에 대해 사과드립니다.']],
      동료:[['번거롭게 해서 미안해요. ',' 확인해 주실 수 있을까요?',' 확인 부탁드려 미안해요.'],['미안합니다만, ',' 확인 부탁드려요.',' 확인 부탁드려 미안합니다.'],['',' 확인을 요청드리는 점 미안합니다.',' 확인 부탁드리는 점 양해 바랍니다.']],
      후배:[['번거롭게 해서 미안해요. ',' 확인해 줄 수 있을까요?',' 확인 부탁해서 미안해요.'],['미안하지만, ',' 확인해 주세요.',' 확인 부탁해요. 미안합니다.'],['',' 확인을 요청하는 점 사과합니다.',' 확인 요청에 대해 사과합니다.']],
      거래처:[['번거롭게 해 드려 죄송합니다. ',' 확인해 주시면 감사하겠습니다.',' 확인 요청드려 송구합니다.'],['죄송합니다. ',' 확인 요청드립니다.',' 확인 요청에 대해 사과드립니다.'],['',' 확인을 요청드리는 점 정중히 사과드립니다.',' 확인 요청에 대해 양해 부탁드립니다.']]
    }
  };
  const toneIndex=t=>['soft','base','firm'].indexOf(t);
  function purposeClause({clause,brief,intent,relation,tone}){
    const [prefix,end,shortEnd]=INTENT_FORMS[intent][relation][toneIndex(tone)];
    const c=clause.trim(),b=(brief||c).trim();
    return {recommended:prefix+c+end,short:b+shortEnd};
  }
  function purposeForInquiry({clause,brief,intent,relation,tone}){
    // For rejecting a question, preserve the subject and express inability
    // to give a definite answer rather than falsely claiming a task failed.
    const c=intent==='거절'?(brief||clause)+'에 대해':clause;
    const b=intent==='거절'?c:brief||clause;
    return purposeClause({clause:c,brief:b,intent,relation,tone});
  }
  // Action requests need different wording than an inquiry. Follow-up asks
  // for execution promptly, even when an explicit deadline is already present.
  function purposeForAction({stem,brief,intent,relation,tone}){
    const b=(brief||stem).trim(),v=stem.trim();
    if(intent==='확인'){
      const check=brief&&/(?:확인|검토|재검토)$/.test(b);
      const c=check?b+' 결과를':v+(relation==='후배'?' 줄 수 있는지':' 주실 수 있는지');
      return purposeClause({clause:c,brief:check?b+' 결과':brief?b+' 가능 여부':c,intent,relation,tone});
    }
    if(intent==='재촉'){
      const prefix={
        상사:['번거로우시겠지만, ','',''],동료:['혹시 ','',''],후배:['','',''],거래처:['안녕하세요. ','','']
      }[relation][toneIndex(tone)];
      const forms={
        상사:[[' 주시면 감사하겠습니다.',' 빠른 처리 부탁드려도 될까요?'],[' 주시기를 부탁드립니다.',' 신속한 처리 부탁드립니다.'],[' 주시기를 부탁드립니다. 회신 부탁드립니다.',' 우선 처리 부탁드립니다.']],
        동료:[[' 주실 수 있을까요?',' 빠르게 부탁드려도 될까요?'],[' 주시면 좋겠습니다.',' 빠른 처리 부탁드려요.'],[' 주세요.',' 신속히 처리해 주세요.']],
        후배:[[' 줄 수 있을까요?',' 빠르게 해 줄래요?'],[' 주세요.',' 빠르게 처리해 주세요.'],[' 주시기 바랍니다.',' 우선 처리해 주시기 바랍니다.']],
        거래처:[[' 주시면 감사하겠습니다.',' 빠른 처리 부탁드립니다.'],[' 주시기를 요청드립니다.',' 신속한 처리 요청드립니다.'],[' 주시기를 바랍니다.',' 우선 처리 요청드립니다.']]
      }[relation][toneIndex(tone)];
      const deadline=/(?:까지|오늘|내일|금일|익일|오전|오후|\d+시|\d+일)/.test(v);
      const urgency=deadline||/(?:가능한 한 빠르게|신속히|우선|되도록 빠르게)/.test(v)?'':tone==='firm'?'우선 ':'가능한 한 빠르게 ';
      // A supplied deadline remains verbatim; no new deadline is added.
      const reply={상사:' 확인되는 대로 회신 부탁드립니다.',동료:' 처리되는 대로 알려 주세요.',후배:' 처리되면 바로 알려 주세요.',거래처:' 처리되는 대로 회신 부탁드립니다.'}[relation];
      const full=prefix+urgency+v+forms[0]+(deadline?reply:'');
      return {recommended:full,short:brief?b+forms[1]:full};
    }
    const nominal=brief||v+' 달라는 요청';
    if(intent==='보고')return purposeClause({clause:nominal+' 건은',brief:nominal+' 건은',intent,relation,tone});
    if(intent==='거절'){const draft=purposeClause({clause:nominal+' 요청 건은',brief:nominal+' 요청 건은',intent,relation,tone});return {recommended:draft.recommended.replace(/확답드리/g,'진행하').replace(/확답/g,'진행'),short:draft.short.replace(/확답드리/g,'진행하').replace(/확답/g,'진행')};}
    // An apology attached to a request keeps the requested action.
    const [prefix,end]={
      상사:[['번거롭게 해 드려 죄송합니다. ',' 주실 수 있을까요?'],['죄송합니다만, ',' 주시면 감사하겠습니다.'],['',' 주시기를 부탁드리는 점 사과드립니다.']],
      동료:[['번거롭게 해서 미안해요. ',' 주실 수 있을까요?'],['미안합니다만, ',' 주시면 고맙겠습니다.'],['',' 주셨으면 합니다. 번거롭게 해서 미안합니다.']],
      후배:[['번거롭게 해서 미안해요. ',' 줄 수 있을까요?'],['미안하지만, ',' 주세요.'],['',' 주시기 바랍니다. 요청드리는 점 사과합니다.']],
      거래처:[['번거롭게 해 드려 죄송합니다. ',' 주시면 감사하겠습니다.'],['죄송합니다만, ',' 주시기를 부탁드립니다.'],['',' 주시기를 요청드리는 점 정중히 사과드립니다.']]
    }[relation][toneIndex(tone)];
    const shortEnd={상사:[' 요청드려 죄송합니다.',' 부탁드리는 점 죄송합니다.',' 요청드리는 점 사과드립니다.'],동료:[' 부탁드려 미안해요.',' 부탁드려 미안합니다.',' 부탁드리는 점 양해 바랍니다.'],후배:[' 부탁해서 미안해요.',' 부탁해요. 미안합니다.',' 요청하는 점 사과합니다.'],거래처:[' 요청드려 송구합니다.',' 요청에 대해 사과드립니다.',' 요청드리는 점 정중히 사과드립니다.']}[relation][toneIndex(tone)];
    return {recommended:prefix+v+end,short:brief?b+shortEnd:prefix+v+end};
  }
  // Address and tone are independent axes. The same parsed meaning is rendered
  // with a relationship-specific speech level, vocabulary and response request.
  function renderInquiry({clause,question,brief,intent,relation,tone}) {
    if(intent!=='요청')return purposeForInquiry({clause,brief,intent,relation,tone});
    const c=clause.trim(),q=question||c+' 알려주실 수 있을까요?';
    const named=brief?brief.trim()+' ':c+' ';
    // Follow-up asks for a timely response without fabricating a missed deadline.
    const prompt=intent==='재촉'?'확인되는 대로 ':'';
    const matrix={
      상사:{
        soft:{recommended:'번거로우시겠지만, '+q,short:c+' 여쭤봐도 될까요?'},
        base:{recommended:c+' 확인해 주시면 감사하겠습니다.',short:named+'확인 부탁드립니다.'},
        firm:{recommended:c+' 명확히 확인 부탁드립니다.',short:named+'정확한 확인 부탁드립니다.'}
      },
      동료:{
        soft:{recommended:'혹시 '+q,short:c+' 공유해 주실 수 있을까요?'},
        base:{recommended:c+' 공유 부탁드려요.',short:named+'공유 부탁드려요.'},
        firm:{recommended:c+' 확인 후 '+prompt+'공유해 주세요.',short:named+'공유해 주세요.'}
      },
      후배:{
        soft:{recommended:c+' 한번 확인해 줄 수 있을까요?',short:c+' 확인해 줄래요?'},
        base:{recommended:c+' 확인해서 알려 주세요.',short:named+'알려 주세요.'},
        firm:{recommended:c+' 확인 후 '+prompt+'알려 주시기 바랍니다.',short:named+'확인 후 알려 주세요.'}
      },
      거래처:{
        soft:{recommended:'안녕하세요. '+c+' 안내해 주시면 감사하겠습니다.',short:named+'안내 부탁드려도 될까요?'},
        base:{recommended:c+' 회신 부탁드립니다.',short:named+'회신 부탁드립니다.'},
        firm:{recommended:c+' 확인 후 '+prompt+'회신해 주시기 바랍니다.',short:named+'회신 요청드립니다.'}
      }
    };
    return matrix[relation][tone];
  }

  function renderAction({stem,brief,intent,relation,tone}) {
    if(intent!=='요청')return purposeForAction({stem,brief,intent,relation,tone});
    const v=stem.trim(),b=brief?brief.trim():null;
    // The chosen "follow up" intent may add urgency, but must not override an actual deadline.
    const urgent=intent==='재촉'&&!/(?:까지|오늘|내일|금일|익일|오전|오후|빠르게|\d+시|\d+일)/.test(v);
    const action=urgent?'가능한 한 빠르게 '+v:v;
    const short=(suffix,stemSuffix)=>b?(urgent?'가능한 한 빠르게 ':'')+b+(/^해\s/.test(suffix)?'':' ')+suffix:action+' '+stemSuffix;
    const matrix={
      상사:{
        soft:{recommended:'번거로우시겠지만, '+action+' 주실 수 있을까요?',short:short('부탁드려도 될까요?','주실 수 있을까요?')},
        base:{recommended:action+' 주시면 감사하겠습니다.',short:short('부탁드립니다.','주시면 감사하겠습니다.')},
        firm:{recommended:action+' 주시기를 부탁드립니다.',short:short('부탁드리겠습니다.','주시기를 부탁드립니다.')}
      },
      동료:{
        soft:{recommended:'혹시 '+action+' 주실 수 있을까요?',short:short('가능하실까요?','주시겠어요?')},
        base:{recommended:action+' 주시면 고맙겠습니다.',short:short('부탁드려요.','주세요.')},
        firm:{recommended:action+' 주세요.',short:short('부탁합니다.','주세요.')}
      },
      후배:{
        soft:{recommended:action+' 줄 수 있을까요?',short:short('해 줄래요?','줄래요?')},
        base:{recommended:action+' 주세요.',short:short('해 주세요.','주세요.')},
        firm:{recommended:action+' 주시기 바랍니다.',short:short('해 주시기 바랍니다.','주시기 바랍니다.')}
      },
      거래처:{
        soft:{recommended:'안녕하세요. '+action+' 주시면 감사하겠습니다.',short:short('가능 여부 확인 부탁드립니다.','주시면 감사하겠습니다.')},
        base:{recommended:action+' 주시기를 부탁드립니다.',short:short('요청드립니다.','주시기를 부탁드립니다.')},
        firm:{recommended:action+' 주시기를 요청드립니다.',short:short('요청드리겠습니다.','주시기를 요청드립니다.')}
      }
    };
    // If a short imperative already contains the action verb, preserve that exact verb.
    return matrix[relation][tone];
  }

  function renderNounRequest(noun,relation,tone,intent) {
    if(intent!=='요청')return purposeForAction({stem:noun+' 건을 처리해',brief:noun,intent,relation,tone});
    const forms={
      상사:{soft:['번거로우시겠지만, ',' 부탁드려도 될까요?'],base:['',' 부탁드리겠습니다.'],firm:['',' 요청드리오니 확인 부탁드립니다.']},
      동료:{soft:['혹시 ',' 부탁해도 될까요?'],base:['',' 부탁드려요.'],firm:['',' 부탁합니다.']},
      후배:{soft:['',' 부탁해도 괜찮을까요?'],base:['',' 부탁해요.'],firm:['',' 부탁드리니 확인해 주세요.']},
      거래처:{soft:['안녕하세요. ',' 부탁드리겠습니다.'],base:['',' 요청드립니다.'],firm:['',' 정식으로 요청드립니다.']}
    };
    const [prefix,suffix]=forms[relation][tone];
    return {recommended:prefix+noun+suffix,short:noun+suffix};
  }

  // Reports, apologies and refusals retain facts/commitments and their original subject.
  // They are not turned into requests simply because another intent was selected.
  function renderStatement(text,relation,tone) {
    const apology=/죄송합니다\.$/.test(text),refusal=/어렵습니다\.$|어려울 것 같습니다\.$/.test(text);
    let recommended=text,short=text;
    if(apology){
      const stem=text.replace(/죄송합니다\.$/,'');
      if(relation==='상사'){
        recommended=tone==='soft'?stem+'진심으로 죄송합니다.':tone==='base'?text:stem+'사과드립니다.';
      }else if(relation==='동료'){
        recommended=stem+(tone==='soft'?'정말 미안합니다.':tone==='base'?'미안한 마음입니다.':'미안합니다.');
        short=stem+'미안합니다.';
      }else if(relation==='후배'){
        recommended=stem+(tone==='soft'?'미안해요.':tone==='base'?'미안합니다.':'사과합니다.');
        short=stem+'미안해요.';
      }else{
        recommended=stem+(tone==='soft'?'깊이 사과드립니다.':tone==='base'?'사과의 말씀을 드립니다.':'정중히 사과드립니다.');
        short=stem+'사과드립니다.';
      }
    }else if(refusal){
      const generic=/(?:진행하기 어려울 것 같습니다|진행이 어렵습니다)\.$/.test(text);
      const stem=text.replace(/(?:진행하기 어려울 것 같습니다|진행이 어렵습니다|어려울 것 같습니다|어렵습니다)\.$/,'');
      const forms={
        상사:{soft:['진행하기 어려울 것 같습니다.','진행하기 어려울 것 같습니다.'],base:['진행이 어려운 상황입니다.','진행이 어렵겠습니다.'],firm:['진행이 어렵습니다.','진행이 어렵습니다.']},
        동료:{soft:['진행하기는 어려울 것 같아요.','진행하기 어려워요.'],base:['진행이 어려울 것 같아요.','진행이 어려워요.'],firm:['진행하기 어렵습니다.','진행하기 어렵습니다.']},
        후배:{soft:['진행은 어려울 것 같아요.','진행은 어려워요.'],base:['진행이 어려운 부분이 있습니다.','진행이 어려운 상황이에요.'],firm:['진행은 어렵습니다.','진행은 어렵습니다.']},
        거래처:{soft:['진행하기 어려운 점 너른 양해 부탁드립니다.','진행이 어려울 것 같습니다.'],base:['진행이 어려운 점 양해 부탁드립니다.','진행이 어려운 점 양해 바랍니다.'],firm:['진행이 어려운 점 안내드립니다.','진행이 어렵다는 점 안내드립니다.']}
      };
      const pair=forms[relation][tone];
      // The old refusal rule always emits one of these two exact endings.
      if(stem!==text){const suffix=v=>generic?v:v.replace(/^진행(?:하기는?|은|이)\s*/,'');recommended=stem+suffix(pair[0]);short=stem+suffix(pair[1]);}
    }else{
      const casual=text.replace(/했습니다\.$/,'했어요.').replace(/보냈습니다\.$/,'보냈어요.').replace(/진행 중입니다\.$/,'진행 중이에요.');
      const forms={
        상사:{soft:[text,text],base:['보고드립니다. '+text,'보고드립니다. '+text],firm:[text+' 이상 보고드립니다.',text+' 이상입니다.']},
        동료:{soft:[casual+' 내용 공유드려요.',casual],base:['업무 내용 공유드립니다. '+text,'공유드립니다. '+text],firm:['진행 내용 공유드립니다. '+text,'내용 공유합니다. '+text]},
        후배:{soft:['참고로 '+casual,'참고로 '+casual],base:['참고로 '+text,'참고해 주세요. '+text],firm:['업무 현황을 공유합니다. '+text,'업무 현황: '+text]},
        거래처:{soft:['안녕하세요. '+text,'안녕하세요. '+text],base:['안내드립니다. '+text,'안내드립니다. '+text],firm:[text+' 관련 내용 안내드립니다.',text+' 안내드립니다.']}
      };
      [recommended,short]=forms[relation][tone];
    }
    return {recommended,short};
  }

  // Parse flexible Korean timing phrases, including omitted spaces and polite variants.
  // Timing and subject stay intact; no dates, amounts, or commitments are inferred.
  function timingRewrite(raw, tone, relation, intent) {
    const match=raw.match(/^(.*?)\s*(언제\s*(?:까지|쯤|정도)?|몇\s*시\s*(?:까지|쯤)?)\s*(.*)$/);
    if(!match)return null;
    let item=match[1].trim().replace(/(?:은|는|을|를)$/,'').trim();
    item=item.replace(/(파일|자료|소재|일정|작업|수정본|클린본)(?:이|가)$/,'$1').replace(/클린본(?!\s*(?:영상|파일))/g,'클린본 영상 파일');
    const marker=match[2].replace(/\s+/g,''),tail=match[3].trim();
    if(!item&&!tail)return null;
    const when=marker.startsWith('몇시')?(marker.includes('까지')?'몇 시까지':'몇 시쯤'):(marker.includes('까지')?'언제까지':'언제쯤');
    let action, label;
    if(/^(?:인가요|이에요|예요|인지|입니까|일까요|인가|예정인가요)$/.test(tail)){
      const name=item?item+' ':'';
      const clause=name+(marker.includes('까지')?'언제까지':marker.startsWith('몇시')?'몇 시':'언제')+'인지';
      return renderInquiry({clause,relation,tone,intent});
    }
    // Delivery, production readiness and publication are different intents.
    if(/^(?:받|주|보내|전달|공유|회신|답변|발송|도착|수령)/.test(tail)){
      action='받아볼 수 있';label='전달 가능 일정';
      if(/^회신|^답변/.test(tail)){action='답변을 받아볼 수 있';label='회신 가능 일정';}
      if(/^도착/.test(tail)){action='도착할 예정이';label='도착 예정 일정';}
      if(/^발송/.test(tail)){action='발송될 수 있';label='발송 가능 일정';}
    } else if(/^(?:나오|나와|나올|확인|볼\s*수)/.test(tail)){
      action='확인할 수 있';label='확인 가능 일정';
    } else if(/^가능/.test(tail)){
      action='가능할지';label='가능 일정';
    } else if(/^(?:완료|끝|돼|되|제작|마무리|처리|작업)/.test(tail)){
      action='완료될 수 있';label='완료 가능 일정';
    } else if(/^(?:업로드|올라|올려|공개|게시|오픈|출시|입고|시작)/.test(tail)){
      const verb=tail.match(/^(업로드|공개|게시|오픈|출시|입고|시작)/)?.[1]||'게시';
      action=verb+'될 예정이';label=verb+' 예정 일정';
    } else if(!tail||/^(?:예정|쯤|인지|인가요|일까요)/.test(tail)){
      action='가능할지';label='예상 일정';
    } else return null;
    // Unknown or contradictory long tails must not be silently discarded.
    if(tail&& !/(?:요|까|줘|주라|줄래|돼|끝나|나와|받아|가능|예정|나오|있어|없어|알려|해|\?|주세요|나|지)$/.test(tail))return null;
    if(/(?:않|못|아닌|말고|제외|인데|하지만|하고|이후|이전|부터|\d)/.test(tail))return null;
    const name=item?item+' ':'', timeLabel=marker.includes('까지')?(label.replace(/(?: 가능| 예정)? 일정$/,'')+' 가능 기한'):marker.startsWith('몇시')?(label.replace(/ 일정$/,' 시간')):label;
    const requested=name+when+' '+(action==='가능할지'?'가능한지':action.endsWith('있')?action+'는지':action.slice(0,-1)+'인지');
    const indirect=action.endsWith('이')?name+when+' '+action.slice(0,-1)+'인지':requested;
    const question=action==='가능할지'?name+when+' 가능할까요?':action.endsWith('있')?name+when+' '+action+'을까요?':name+when+' '+action.slice(0,-1)+'일까요?';
    const naturalQuestion=action.endsWith('이')?name+when+' '+action.slice(0,-1)+'일까요?':question;
    const deadline=marker.includes('까지')?name+when+' '+(action.endsWith('있')?action+'는지':action.endsWith('이')?action.slice(0,-1)+'인지':'가능한지'):indirect;
    return renderInquiry({clause:deadline,question:naturalQuestion,brief:name+timeLabel,relation,tone,intent});
  }

  // Open-ended question endings become an indirect question before applying tone.
  // The complete source clause is retained instead of guessing the subject.
  function inquiryRewrite(raw,tone,relation,intent) {
    const rules=[
      [/된\s*거(?:에요|예요|야|죠)$|된\s*건가요$/,'된 건지'],[/하는\s*거(?:에요|예요|야)$|하는\s*건가요$/,'하는 건지'],[/인가요$|인\s*건가요$/,'인지'],[/일까요$/,'일지'],
      [/있나요$|있어요$|있습니까$/,'있는지'],[/없나요$|없어요$|없습니까$/,'없는지'],
      [/할까요$|하실까요$/,'할지'],[/될까요$|되겠어요$/,'될지'],
      [/됐나요$|됐어요$|되었나요$/,'되었는지'],[/했나요$|했어요$/,'했는지'],
      [/나와요$|나오나요$|나올까요$/,'나오는지'],
      [/돼요$|되나요$|됩니까$/,'되는지'],[/맞나요$|맞아요$/,'맞는지'],
      [/가능해요$|가능한가요$|가능할까요$|가능해$/,'가능한지'],
      [/주시나요$|주세요\?$/,'주시는지'],[/보내나요$|보내요$/,'보내는지'],
      [/올까요$/,'올지'],[/가나요$|가요$/,'가는지'],
      [/어때요$|어떤가요$/,'어떤지'],[/뭔가요$|뭐예요$|뭐야$/,'무엇인지'],
      [/어디예요$|어디인가요$/,'어디인지'],[/왜 그래요$/,'어떤 사유인지'],
      [/하나요$/,'하는지'],[/되었습니까$/,'되었는지'],[/했습니까$/,'했는지']
    ];
    const hit=rules.find(([pattern])=>pattern.test(raw));
    if(!hit)return null;
    const clause=raw.replace(hit[0],hit[1]).replace(/^왜\s+/,'어떤 사유로 ');
    if(!clause.trim())return null;
    return renderInquiry({clause,relation,tone,intent});
  }

  // Separate a colloquial waiting preamble from the actual delivery subject.
  // Only match general waiting language; a concrete date/time or condition
  // is not stripped, and other question/statement types use the normal parser.
  function waitingDeliveryRewrite(raw,tone,relation,intent) {
    const m=raw.match(/^(?:아까부터|계속|한참(?:\s*동안)?)\s*기다리고\s*있(?:는데|습니다만)\s*[,，]?\s*(.+?)\s*(언제\s*(?:까지|쯤)?|몇\s*시\s*(?:까지|쯤)?)\s*(?:주(?:시나요|실까요|실\s*수\s*있(?:나요|을까요)|나요|는지|세요)|보내\s*(?:주(?:시나요|실까요|실\s*수\s*있(?:나요|을까요)|세요)|나요|요|줄래요?)|받을\s*수\s*있(?:나요|을까요|어요)|전달(?:해\s*주실\s*수\s*있(?:나요|을까요)|\s*가능(?:한가요|할까요)))$/);
    if(!m)return null;
    let item=m[1].trim().replace(/(?:은|는|을|를)$/,'').trim()
      .replace(/클린본(?!\s*(?:영상|파일))/g,'클린본 영상 파일');
    if(!item||/[,.!?;:]/.test(item)||/(?:인데|지만|말고|제외|않고|기다리)/.test(item))return null;
    const last=item.charCodeAt(item.length-1);
    const object=item+(last>=0xac00&&last<=0xd7a3&&(last-0xac00)%28!==0?'을':'를');
    const mark=m[2].replace(/\s+/g,'');
    const when=mark.startsWith('몇시')?(mark.includes('까지')?'몇 시까지':'몇 시쯤'):(mark.includes('까지')?'언제까지':'언제쯤');
    const honor=relation==='후배'?'요청한':'요청드린';
    const target=/^(?:요청(?:한|드린|했던)|부탁(?:한|드린|했던))\s/.test(item)?object:honor+' '+object;
    const clause=target+' '+when+' 전달받을 수 있을지';
    const brief=item+' 전달 가능 '+(mark.includes('까지')?'기한':mark.startsWith('몇시')?'시간':'일정');
    if(intent==='확인'&&relation==='상사'&&tone==='soft'){
      return {recommended:'바쁘시겠지만, '+clause+' 확인 부탁드립니다.',short:clause+' 확인 부탁드려도 될까요?'};
    }
    return renderInquiry({clause,question:target+' '+when+' 전달받을 수 있을까요?',brief,relation,tone,intent});
  }

  // Offline patterns: no network, no invented commitments or dates.
  function contextualRewrite(source, tone, relation, intent) {
    const raw=clean(source).replace(/[.!?。！？]+$/,'').trim();
    const waiting=waitingDeliveryRewrite(raw,tone,relation,intent);if(waiting)return waiting;
    const timing=timingRewrite(raw,tone,relation,intent);if(timing)return timing;
    const subject=value=>value.trim().replace(/(?:은|는|을|를)$/,'').trim()
      .replace(/클린본(?!\s*(?:영상|파일))/g,'클린본 영상 파일');
    const topic=s=>{const c=s.charCodeAt(s.length-1);return s+((c>=0xac00&&c<=0xd7a3&&(c-0xac00)%28!==0)?'은':'는');};
    const ending=s=>s? s+' ':'';
    let m, kind, item, verb;
    if((m=raw.match(/^(.+?)\s*언제(?:쯤)?\s*(?:주(?:시나요|실\s*수\s*있나요|세요|실까요|나요|는지|는\s*건가요)|보내(?:주(?:시나요|실까요|실\s*수\s*있나요|세요)|세요|나요|줄래요?)|받을\s*수\s*있(?:을까요|나요)|전달\s*가능(?:할까요|한가요)|가능할까요)$/))) {
      kind='delivery';item=subject(m[1]);
    }else if((m=raw.match(/^(.*?)\s*(?:왜\s*아직(?:도)?\s*안\s*(?:됐(?:어|어요|나요)|했(?:어|어요|나요)|돼요)|진행\s*(?:어떻게\s*됐(?:어|어요|나요)|상황\s*(?:어때요|알려주세요|공유해주세요))|진행\s*상황\s*어떻게\s*됐(?:어|어요|나요)|언제(?:까지)?\s*(?:완료(?:돼|되나요|되나요요|될까요)|돼|되나요|끝나(?:요)?))$/))) {
      kind=/언제/.test(raw)?'completion':'status';item=subject(m[1]);
    }else if((m=raw.match(/^(.*?)\s*(확인|재검토|검토|수정|반영|정리|작성|처리|공유|전달|발송|첨부|업로드|등록|공개|취소|결제|입금|제출|조율|완료|보내|회신|답변|알려|다시\s*해)\s*(?:해\s*)?(?:주(?:세요|실\s*수\s*있(?:나요|을까요)|실까요|시겠어요|시기\s*바랍니다)|줘(?:요)?|줄래(?:요)?|줄\s*수\s*있어(?:요)?|부탁(?:해(?:요)?|드립니다)?)$/))) {
      kind='action';item=subject(m[1]);verb=({보내:'전달',알려:'안내','다시 해':'재작업'})[m[2]]||m[2];
    }else return /[?？]$/.test(source)||/(?:인가요|나요|까요|있어요|없어요|어때요|가능해요|돼요|나와요)$/.test(raw)?inquiryRewrite(raw,tone,relation,intent):null;
    if(kind==='delivery'){
      const clause=topic(item)+' 언제쯤 전달 가능하신지';
      return renderInquiry({clause,question:item+' 언제쯤 받아볼 수 있을까요?',brief:item+' 전달 가능 일정',relation,tone,intent});
    }
    if(kind==='status'||kind==='completion'){
      const what=kind==='completion'?'완료 가능 일정':'현재 진행 상황';
      const target=ending(item)+what;
      return renderAction({stem:target+'을 공유해',brief:target+' 공유',relation,tone,intent});
    }
    const target=ending(item)+verb;
    return renderAction({stem:target+'해',brief:target,relation,tone,intent});
  }

  function statementForIntent(text,relation,tone,intent,source){
    const natural=detect(source),rendered=renderStatement(text,relation,tone);
    if(intent===natural){
      if(intent==='보고'&&rendered.recommended.replace(/[.!?。！？]+$/,'')===source.trim().replace(/[.!?。！？]+$/,''))return {recommended:'보고드립니다. '+rendered.recommended,short:rendered.short+' 이상입니다.'};
      return rendered;
    }
    // Keep original completed/negative facts, then communicate the chosen
    // purpose. Add no specific cause, deadline or completed work.
    const suffix={
      확인:'위 내용이 맞는지',
      요청:'위 내용에 대한 검토와 의견을',
      재촉:'위 내용에 대한 확인 결과를',
      보고:'위 내용과 관련하여',
      거절:'위 내용에 관한 추가 요청에 대해서는',
      사과:'위 내용으로 불편을 드렸다면'
    }[intent];
    let frame;
    if(intent==='요청')frame=renderAction({stem:'위 내용에 대한 의견을 전달해',brief:'위 내용 관련 의견 전달',relation,tone,intent});
    else if(intent==='재촉')frame=purposeForAction({stem:'위 내용에 대한 확인 결과를 알려',brief:'위 내용 확인 결과',relation,tone,intent});
    else if(intent==='확인')frame=purposeClause({clause:suffix,brief:suffix,intent,relation,tone});
    else if(intent==='보고'){const end={상사:'이상 보고드립니다.',동료:'해당 내용 공유드립니다.',후배:'위 내용 참고해 주세요.',거래처:'위와 같이 안내드립니다.'}[relation];frame={recommended:end,short:end};}
    else if(intent==='거절')frame=purposeClause({clause:suffix,brief:suffix,intent,relation,tone});
    else {
      const apology=renderStatement('불편을 드렸다면 죄송합니다.',relation,tone);
      frame=apology;
    }
    return {recommended:rendered.recommended+' '+frame.recommended,short:rendered.short+' '+frame.short};
  }
  function purposeForFragment(source,relation,tone,intent){
    const raw=source.trim().replace(/[.!?。！？]+$/,'');
    // A fragment lacks a verb: refer to it as a topic, not a made-up fact.
    const topic='“'+raw+'”';
    if(intent==='요청')return renderAction({stem:topic+' 관련 내용을 공유해',brief:topic+' 관련 내용 공유',relation,tone,intent});
    if(intent==='재촉')return purposeForAction({stem:topic+' 관련 내용을 공유해',brief:topic+' 관련 내용 공유',relation,tone,intent});
    if(intent==='거절')return purposeClause({clause:topic+' 건에 대해서는',brief:topic+' 건에 대해서는',intent,relation,tone});
    if(intent==='보고')return purposeClause({clause:topic+' 건은',brief:topic+' 건은',intent,relation,tone});
    return purposeClause({clause:topic+' 관련 내용을',brief:topic+' 관련 내용',intent,relation,tone});
  }

  function translateOfficeText({ text, relation, intent, tone }) {
    const source=String(text||'').trim();
    const r=RELATIONS.includes(relation)?relation:'동료';
    const t=TONES.some(x=>x.key===tone)?tone:DEFAULT_TONE[r];
    const i=INTENTS.includes(intent)&&intent!=='자동'?intent:detect(source);
    const sentences=source.split(/(?<=[!?。！？])\s*|(?<=\.)\s+|\n+/).filter(x=>x.trim());
    const explicit=INTENTS.includes(intent)&&intent!=='자동';
    const pieces=sentences.map(x=>{
      const chosen=explicit?i:detect(x);
      const contextual=contextualRewrite(x,t,r,chosen);
      if(contextual)return {...contextual,matched:true};
      const p=transform(x,t,r,chosen);
      if((!p.matched||p.text.replace(/[.!?。！？]+$/,'')===x.trim().replace(/[.!?。！？]+$/,''))&&(/[?？]$/.test(x.trim())||/(?:언제|어떻게|왜|어디|무엇|뭐|몇|얼마).*(?:요|까|야|지|나|어)$/.test(x.trim()))){
        const raw=clean(x).replace(/[?？]+$/,'').trim();
        const direct='“'+raw+'”';
        const framed=renderAction({stem:direct+'에 대해 답변해',brief:direct+' 관련 답변',relation:r,tone:t,intent:chosen});
        return {...framed,matched:false,framed:true};
      }
      if(p.matched){
        const imperative=p.text.match(/^(.*?)(?:\s*주실 수 있을까요\?|\s*주시기 바랍니다\.|\s*주세요\.|\s*부탁드려도 될까요\?|\s*부탁드립니다\.)$/);
        if(imperative&&imperative[1]){
          let stem=imperative[1].trim();
          if(/(?:확인|검토|요청|공유|전달|회신|답변|수정|처리|안내|정리|작성)$/.test(stem))stem+='해';
          else if(/부탁/.test(p.text)&&!/(?:해|보내|알려|봐|말해|주)$/.test(stem))return {...renderNounRequest(stem,r,t,chosen),matched:true};
          return {...renderAction({stem,relation:r,tone:t,intent:chosen}),matched:true};
        }
        if(!/[?？]$/.test(p.text)&&p.text.replace(/[.!?。！？]+$/,'')!==x.trim().replace(/[.!?。！？]+$/,''))return {...statementForIntent(p.text,r,t,chosen,x),matched:true};
      }
      if(p.matched&&!/[?？]$/.test(p.text))return {...statementForIntent(p.text,r,t,chosen,x),matched:true};
      if(explicit&&x.trim())return {...purposeForFragment(x,r,t,chosen),matched:false};
      return {recommended:p.text,short:p.text,matched:p.matched};
    });
    const short=pieces.map(x=>x.short).join(' '),recommended=pieces.map(x=>x.recommended).join(' ');
    const all=pieces.length>0&&pieces.every(x=>x.matched);
    const changed=recommended.replace(/[.!?。！？\s]+$/,'')!==source.replace(/[.!?。！？\s]+$/,'');
    const caution=explicit&&['보고','거절','사과'].includes(i)&&sentences.some(x=>detect(x)!==i);
    return {recommended,short,source,intent:i,changed,comment:!changed?'원문의 의미를 확실히 판단하지 못했어요. 업무 대상과 요청 내용을 문장으로 입력해 주세요.':caution?'선택한 상황에 맞춘 초안이에요. 실제 보고 내용·거절 의사·사과 사유가 맞는지 확인한 뒤 보내주세요.':all?'선택한 대상·상황·말투에 맞춰 원문의 일정·내용을 유지했어요.':'일부 문장은 의미 보존을 위해 원문을 포함했어요. 발송 전에 확인해 주세요.'};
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
        // 대상과 말투는 독립적인 설정이다. 기존 말투 선택을 유지한다.
      });
      paintAllChips();if(current)run(onlyShort);
    });
    paintChips($('#chips-intent'), INTENTS, tr.intent, (key) => {
      DESK.store.update((s) => { s.translator.intent = key; });
      paintAllChips();if(current)run(onlyShort);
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
    if(!current.changed){
      box.appendChild(el('p','empty-state','변환할 문장의 뜻을 정확히 파악하지 못했어요. 요청 내용이나 상황을 조금 더 구체적으로 입력해 주세요.'));
    }else{
      if(!onlyShort)box.appendChild(resultCard('추천',current.recommended));
      box.appendChild(resultCard('짧게',current.short));
    }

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
