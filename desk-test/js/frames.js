/* 캐릭터 주변 장식. 프레임(포토카드/폴라로이드/아크릴)은 걷어냈다 —
   최애 이미지를 박스 없이 그대로 보여준다. */
(function (DESK) {
  'use strict';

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

  DESK.frames = { DECOR, DECOR_KEYS, LEVELS, LEVEL_LABELS, decorate };
})(window.DESK);
