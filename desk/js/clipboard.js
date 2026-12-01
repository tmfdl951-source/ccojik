/* ClipboardWidget — 복붙 보관함 */
(function (DESK) {
  'use strict';

  const { $, el, toast, copyText, setText } = DESK.ui;

  const FILTERS = ['전체', '즐겨찾기', '보고', '메일', '메신저', '일정'];
  let filter = '전체';

  const starIcon = (on) =>
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="' + (on ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 4.5l2.3 4.7 5.2.8-3.8 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1L4.5 10l5.2-.8L12 4.5Z"/></svg>';

  const trashIcon =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" ' +
    'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 7h14M10 7V5.5A1.5 1.5 0 0 1 11.5 4h1A1.5 1.5 0 0 1 14 5.5V7"/>' +
    '<path d="M7 7l.8 11.2A1.8 1.8 0 0 0 9.6 20h4.8a1.8 1.8 0 0 0 1.8-1.8L17 7"/></svg>';

  function visibleItems() {
    const items = DESK.store.get().clipboard.slice();
    items.sort((a, b) => b.useCount - a.useCount || b.createdAt - a.createdAt);
    if (filter === '전체') return items;
    if (filter === '즐겨찾기') return items.filter((i) => i.favorite);
    return items.filter((i) => i.category === filter);
  }

  function paintChips() {
    const box = $('#chips-category');
    box.innerHTML = '';
    FILTERS.forEach((name) => {
      const b = el('button', 'chip', name);
      b.type = 'button';
      b.setAttribute('aria-pressed', name === filter ? 'true' : 'false');
      b.addEventListener('click', () => {
        filter = name;
        paintChips();
        paintList();
      });
      box.appendChild(b);
    });
  }

  function itemNode(item) {
    const li = el('li', 'clip-item');
    li.dataset.id = item.id;

    const main = el('div', 'clip-main');
    main.appendChild(el('p', 'clip-text', item.text));
    main.appendChild(el('p', 'clip-meta', item.category + ' · 이번 달 ' + item.useCount + '회'));
    li.appendChild(main);

    const actions = el('div', 'clip-actions');

    const star = el('button', 'icon-btn star' + (item.favorite ? ' is-on' : ''));
    star.type = 'button';
    star.innerHTML = starIcon(item.favorite);
    star.setAttribute('aria-label', item.favorite ? '즐겨찾기 해제' : '즐겨찾기 추가');
    star.setAttribute('aria-pressed', item.favorite ? 'true' : 'false');
    star.addEventListener('click', () => {
      DESK.store.update((s) => {
        const target = s.clipboard.find((x) => x.id === item.id);
        if (target) target.favorite = !target.favorite;
      });
      paintList();
    });

    const copy = el('button', 'btn btn-ghost btn-sm', '복사');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      const ok = await copyText(item.text);
      if (!ok) { toast('복사하지 못했어요'); return; }
      DESK.store.update((s) => {
        const target = s.clipboard.find((x) => x.id === item.id);
        if (target) target.useCount += 1;
      });
      // 바뀐 줄만 갱신한다
      const fresh = DESK.store.get().clipboard.find((x) => x.id === item.id);
      if (fresh) setText(main.lastChild, fresh.category + ' · 이번 달 ' + fresh.useCount + '회');
      toast('회사어 장전 완료 ✓');
    });

    const del = el('button', 'icon-btn');
    del.type = 'button';
    del.innerHTML = trashIcon;
    del.setAttribute('aria-label', '문구 삭제');
    del.addEventListener('click', () => {
      DESK.store.update((s) => {
        s.clipboard = s.clipboard.filter((x) => x.id !== item.id);
      });
      paintList();
      toast('삭제했어요');
    });

    actions.appendChild(star);
    actions.appendChild(copy);
    actions.appendChild(del);
    li.appendChild(actions);
    return li;
  }

  function paintList() {
    const list = $('#clip-list');
    list.innerHTML = '';
    const items = visibleItems();
    if (!items.length) {
      const empty = el('li');
      empty.appendChild(el('p', 'empty-state', '아직 저장한 문구가 없어요'));
      list.appendChild(empty);
      return;
    }
    items.forEach((item) => list.appendChild(itemNode(item)));
  }

  function add(text, category, favorite) {
    const value = String(text || '').trim();
    if (!value) return false;
    DESK.store.update((s) => {
      s.clipboard.push({
        id: DESK.store.makeId(),
        text: value,
        category: category || '보고',
        favorite: !!favorite,
        useCount: 0,
        createdAt: Date.now(),
      });
    });
    paintList();
    return true;
  }

  function init() {
    paintChips();
    paintList();

    const form = $('#clip-form');
    const toggle = $('#clip-add-toggle');

    toggle.addEventListener('click', () => {
      form.hidden = !form.hidden;
      toggle.textContent = form.hidden ? '+ 문구 추가' : '닫기';
      if (!form.hidden) $('#clip-text').focus();
    });

    $('#clip-cancel').addEventListener('click', () => {
      form.hidden = true;
      toggle.textContent = '+ 문구 추가';
      $('#clip-error').hidden = true;
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('#clip-text').value;
      if (!text.trim()) {
        $('#clip-error').hidden = false;
        return;
      }
      add(text, $('#clip-cat').value, $('#clip-fav').checked);
      $('#clip-text').value = '';
      $('#clip-fav').checked = false;
      $('#clip-error').hidden = true;
      form.hidden = true;
      toggle.textContent = '+ 문구 추가';
      toast('문구를 추가했어요');
    });
  }

  DESK.clipboard = { init, add, repaint: paintList };
})(window.DESK);
