/* 캐릭터 프레임(포토카드 / 폴라로이드 / 아크릴)과 장식.
   stage(=.character-img) 엘리먼트는 그대로 두고 그 주변만 다시 그린다 —
   characters.stage() 가 그 엘리먼트를 붙들고 있어서 새로 만들면 안 된다. */
(function (DESK) {
  'use strict';

  const LABELS = {
    none: '기본', photocard: '포토카드', polaroid: '폴라로이드', acrylic: '아크릴',
  };
  const VARIANT_LABELS = { white: '화이트', accent: '최애 컬러', transparent: '투명' };
  const CAPTION_LABELS = { name: '이름', quote: '한마디', date: '날짜', none: '없음' };

  // 장식 — preset 위치에만 놓는다. 자유 배치/드래그는 하지 않는다 (PART 34)
  const DECOR = {
    heart: { label: '하트', path: 'M8 13.4 3 8.7a3 3 0 1 1 4.3-4.2L8 5.2l.7-.7A3 3 0 1 1 13 8.7z' },
    star: { label: '별', path: 'M8 2.2l1.7 3.7 4 .5-2.9 2.7.7 4L8 11.2l-3.5 1.9.7-4L2.3 6.4l4-.5z' },
    ribbon: { label: '리본', path: 'M8 8.2 3.4 4.6a2 2 0 0 1 2.3-3.2L8 3.1l2.3-1.7a2 2 0 0 1 2.3 3.2zM6.6 8.6h2.8l1.5 5.8L8 12.6l-2.9 1.8z' },
    ticket: { label: '티켓', path: 'M2.3 5.3h11.4v1.9a1.3 1.3 0 0 0 0 2.6v1.9H2.3V9.8a1.3 1.3 0 0 0 0-2.6z' },
  };
  const DECOR_KEYS = Object.keys(DECOR);
  const LEVELS = { none: 0, few: 1, normal: 2 };
  const LEVEL_LABELS = { none: '없음', few: '적게', normal: '보통' };
  const SPOTS = ['is-tr', 'is-bl'];   // 오른쪽 위, 왼쪽 아래

  function slot() {
    return '<div class="fr-slot"></div>';
  }

  function chrome(spec) {
    const cap = spec.captionText
      ? '<span class="fr-cap" data-fr-text>' + '</span>'
      : '';
    if (spec.type === 'photocard') {
      return '<div class="fr fr-card" data-variant="' + spec.variant + '">' +
        '<div class="fr-shot">' + slot() + '</div>' + cap + '</div>';
    }
    if (spec.type === 'polaroid') {
      return '<div class="fr fr-polaroid">' +
        '<div class="fr-shot">' + slot() + '</div>' +
        '<span class="fr-cap" data-fr-text></span></div>';
    }
    if (spec.type === 'acrylic') {
      return '<div class="fr fr-acrylic">' +
        '<div class="fr-figure character-float">' + slot() + '</div>' +
        '<span class="fr-base" data-variant="' + spec.base + '" data-fr-text></span></div>';
    }
    return '<div class="fr fr-none">' +
      '<div class="fr-figure character-float">' + slot() + '</div>' +
      (spec.captionText ? '<span class="fr-name" data-fr-text></span>' : '') + '</div>';
  }

  /**
   * 프레임을 그리고 그 안에 stage 엘리먼트를 끼워 넣는다.
   * 모양이 그대로면 글자만 갈아 끼운다 (매초 다시 그리지 않도록).
   */
  function build(frameEl, stageBox, spec) {
    if (!frameEl || !stageBox) return;
    const type = LABELS[spec.type] ? spec.type : 'none';
    const s = {
      type,
      variant: VARIANT_LABELS[spec.variant] ? spec.variant : 'white',
      base: VARIANT_LABELS[spec.base] ? spec.base : 'white',
      rotation: Number(spec.rotation) || 0,
      captionText: spec.captionText || '',
    };
    const sig = [s.type, s.variant, s.base, s.captionText ? 1 : 0].join('|');

    if (frameEl.dataset.sig !== sig) {
      frameEl.dataset.sig = sig;
      frameEl.dataset.frame = s.type;
      // stage 를 잠시 빼뒀다가 새 뼈대 안에 그대로 돌려놓는다
      if (stageBox.parentNode) stageBox.parentNode.removeChild(stageBox);
      frameEl.innerHTML = chrome(s);
      const holder = frameEl.querySelector('.fr-slot');
      if (holder && holder.parentNode) holder.parentNode.replaceChild(stageBox, holder);
      else frameEl.appendChild(stageBox);
    }
    const text = frameEl.querySelector('[data-fr-text]');
    if (text && text.textContent !== s.captionText) text.textContent = s.captionText;
    frameEl.style.setProperty('--fr-rot', (s.type === 'polaroid' ? s.rotation : 0) + 'deg');
  }

  /** 장식 레이어. 레벨에 따라 0~2개, 정해진 자리에만. */
  function decorate(layerEl, kind, level) {
    if (!layerEl) return;
    const count = DECOR[kind] ? (LEVELS[level] != null ? LEVELS[level] : 1) : 0;
    const sig = kind + '|' + count;
    if (layerEl.dataset.sig === sig) return;
    layerEl.dataset.sig = sig;
    if (!count) { layerEl.innerHTML = ''; return; }
    let html = '';
    for (let i = 0; i < count; i += 1) {
      html += '<span class="deco-item ' + SPOTS[i] + '">' +
        '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
        '<path d="' + DECOR[kind].path + '"/></svg></span>';
    }
    layerEl.innerHTML = html;
  }

  DESK.frames = {
    LABELS, VARIANT_LABELS, CAPTION_LABELS,
    DECOR, DECOR_KEYS, LEVELS, LEVEL_LABELS,
    build, decorate,
  };
})(window.DESK);
