/* OfficeTranslator — 회사어 번역기
   지금은 mock 이지만, translateOfficeText() 만 API 호출로 바꾸면 그대로 붙는다. */
(function (DESK) {
  'use strict';

  const { $, el, toast, copyText } = DESK.ui;

  const RELATIONS = ['상사', '동료', '후배', '거래처'];
  const INTENTS = ['확인', '요청', '재촉', '보고', '거절', '사과'];
  const TONES = [
    { key: 'soft', label: '부드럽게' },
    { key: 'base', label: '기본' },
    { key: 'firm', label: '단호하게' },
  ];
  // 대상에 따른 기본 말투
  const DEFAULT_TONE = { 상사: 'soft', 동료: 'base', 후배: 'base', 거래처: 'base' };
  // 저장 시 기본 카테고리
  const INTENT_CATEGORY = { 확인: '메신저', 요청: '메신저', 재촉: '메일', 보고: '보고', 거절: '메일', 사과: '메일' };

  const BODY = {
    확인: {
      soft: '해당 건 진행 상황이 어떻게 되고 있는지 확인 부탁드려도 될까요? 일정상 확인이 필요해 문의드립니다.',
      base: '해당 건 진행 상황 확인 부탁드립니다. 현재 어느 단계인지 알려주시면 일정 조율하겠습니다.',
      firm: '해당 건 진행 상황을 오늘 중으로 알려주시기 바랍니다. 이후 일정에 영향이 있어 확인이 필요합니다.',
    },
    요청: {
      soft: '혹시 괜찮으시면 이 부분 도움을 주실 수 있을까요? 일정은 맞춰서 조율하겠습니다.',
      base: '해당 작업 진행 부탁드립니다. 필요한 자료는 함께 전달드리겠습니다.',
      firm: '해당 작업 진행 부탁드립니다. 일정상 우선 처리가 필요합니다.',
    },
    재촉: {
      soft: '일정이 어떻게 되는지 한 번만 더 확인 부탁드려도 될까요? 기다리고 있어 여쭤봅니다.',
      base: '해당 건 회신이 아직 확인되지 않아 다시 안내드립니다. 가능한 일정 알려주시면 감사하겠습니다.',
      firm: '해당 건 아직 회신을 받지 못했습니다. 오늘 중으로 진행 일정 회신 부탁드립니다.',
    },
    보고: {
      soft: '말씀주신 내용 정리해서 공유드립니다. 확인 후 의견 주시면 반영하겠습니다.',
      base: '진행 상황 공유드립니다. 추가로 필요한 부분 있으면 말씀해주세요.',
      firm: '진행 상황 공유드립니다. 결정이 필요한 부분은 오늘 중으로 회신 부탁드립니다.',
    },
    거절: {
      soft: '말씀해주신 건 검토해봤는데 이번에는 일정상 어려울 것 같습니다. 가능한 범위에서 다른 방법을 찾아보겠습니다.',
      base: '해당 건은 현재 일정상 진행이 어렵습니다. 일정 조정이 가능해지면 다시 검토해보겠습니다.',
      firm: '해당 건은 진행이 어렵습니다. 현재 우선순위와 일정상 수용이 어려운 점 양해 부탁드립니다.',
    },
    사과: {
      soft: '확인이 늦어져 죄송합니다. 바로 확인해서 다시 안내드리겠습니다.',
      base: '늦어진 점 죄송합니다. 현재 상황 확인해서 빠르게 회신드리겠습니다.',
      firm: '늦어진 점 죄송합니다. 같은 일이 반복되지 않도록 일정 관리하겠습니다.',
    },
  };

  const SHORT = {
    확인: { soft: '해당 건 진행 상황 확인 부탁드려도 될까요?', base: '해당 건 현재 진행 상황 확인 부탁드립니다.', firm: '해당 건 진행 상황 오늘 중으로 회신 부탁드립니다.' },
    요청: { soft: '이 부분 도움 부탁드려도 될까요?', base: '해당 작업 진행 부탁드립니다.', firm: '해당 작업 우선 처리 부탁드립니다.' },
    재촉: { soft: '일정 한 번만 확인 부탁드려도 될까요?', base: '해당 건 일정 회신 부탁드립니다.', firm: '해당 건 오늘 중 회신 부탁드립니다.' },
    보고: { soft: '내용 정리해서 공유드립니다.', base: '진행 상황 공유드립니다.', firm: '진행 상황 공유드리며 회신 부탁드립니다.' },
    거절: { soft: '이번에는 일정상 어려울 것 같습니다.', base: '현재 일정상 진행이 어렵습니다.', firm: '해당 건은 진행이 어렵습니다.' },
    사과: { soft: '확인이 늦어져 죄송합니다.', base: '늦어진 점 죄송합니다.', firm: '늦어진 점 죄송합니다. 바로 조치하겠습니다.' },
  };

  const PREFIX = {
    상사: { soft: '바쁘신 중에 죄송합니다. ', base: '', firm: '' },
    동료: { soft: '혹시 괜찮으면 ', base: '', firm: '' },
    후배: { soft: '시간 괜찮을 때 ', base: '', firm: '' },
    거래처: { soft: '번거로우시겠지만 ', base: '', firm: '' },
  };
  const SUFFIX = {
    상사: '', 동료: '',
    후배: ' 막히는 부분 있으면 편하게 말해주세요.',
    거래처: ' 확인 후 회신 주시면 감사하겠습니다.',
  };

  const COMMENT = {
    soft: '조금 더 세게 말해볼까요?',
    base: '이 정도면 무난해요',
    firm: '확실하게 전달되겠어요',
  };

  /** 회사어 변환 (mock). API 연결 시 이 함수만 교체한다. */
  function translateOfficeText({ text, relation, intent, tone }) {
    const t = TONES.some((x) => x.key === tone) ? tone : 'base';
    const r = RELATIONS.includes(relation) ? relation : '동료';
    const i = INTENTS.includes(intent) ? intent : '확인';
    const prefix = PREFIX[r][t];
    const suffix = i === '사과' || i === '거절' ? '' : SUFFIX[r];

    return {
      recommended: (prefix + BODY[i][t] + suffix).trim(),
      short: (prefix + SHORT[i][t]).trim(),
      comment: COMMENT[t],
      source: String(text || '').trim(),
    };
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
      const intent = DESK.store.get().translator.intent;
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
    $('#tr-char').innerHTML = DESK.characters.draw(DESK.store.get().character, 'fine');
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
