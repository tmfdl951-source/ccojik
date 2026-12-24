/* 부분 복구 — 자동 배경 제거가 지워버린 곳을 붓으로 되살리고, 남은 배경을 지운다.
   캔버스를 셋으로 나눈다 (PART 24):
     base  = 원본 그림      (끝까지 안 바뀐다)
     mask  = 알파만 든 그림 (붓이 고치는 건 여기뿐)
     view  = base x mask    (화면에 보이는 것)
   붓질마다 원본을 다시 처리하지 않고 mask 만 고친다. */
(function (DESK) {
  'use strict';

  const WORK_MAX = 1024;      // 편집용 해상도. 위젯 캐릭터는 120px 남짓이라 충분하다.
  const BRUSH_MIN = 2, BRUSH_MAX = 120, BRUSH_DEFAULT = 44;
  const ZOOMS = [1, 1.5, 2, 3];
  const UNDO_MAX = 12;

  let ui = null;              // { scrim, sheet, canvas, ... }
  let base = null;            // 원본 캔버스
  let mask = null;            // 알파 캔버스
  let view = null;            // 화면 캔버스
  let undo = [];
  let tool = 'restore';
  let brush = BRUSH_DEFAULT;
  let zoom = 1;
  let compare = false;
  let drawing = false;
  let last = null;
  let onApply = null;

  function canvasOf(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    return cv;
  }

  function loadTo(blob, w, h) {
    return createImageBitmap(blob).then((bmp) => {
      const cv = canvasOf(w, h);
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return cv;
    });
  }

  /** 누끼본의 알파만 뽑아 마스크로 쓴다. 색은 base 에서 온다. */
  function maskFrom(cutCanvas, baseCanvas) {
    const { width: w, height: h } = cutCanvas;
    const px = cutCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const original = baseCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const img = new ImageData(w, h);
    const out = img.data;
    for (let i = 0; i < w * h; i += 1) {
      const o = i * 4;
      out[o] = 255; out[o + 1] = 255; out[o + 2] = 255;
      out[o + 3] = original[o+3] ? Math.min(255,Math.round(px[o+3]*255/original[o+3])) : 0;
    }
    const cv = canvasOf(w, h);
    // 붓질마다 알파를 읽어 가므로 미리 읽기 전용 힌트를 준다
    cv.getContext('2d', { willReadFrequently: true }).putImageData(img, 0, 0);
    return cv;
  }

  function paint() {
    const ctx = view.getContext('2d');
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(base, 0, 0);
    if (!compare) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  function snapshot() {
    const px = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height).data;
    const a = new Uint8Array(mask.width * mask.height);
    for (let i = 0; i < a.length; i += 1) a[i] = px[i * 4 + 3];
    undo.push(a);
    if (undo.length > UNDO_MAX) undo.shift();
    syncButtons();
  }

  function restore() {
    const a = undo.pop();
    if (!a) return;
    const img = new ImageData(mask.width, mask.height);
    const px = img.data;
    for (let i = 0; i < a.length; i += 1) {
      const o = i * 4;
      px[o] = 255; px[o + 1] = 255; px[o + 2] = 255;
      px[o + 3] = a[i];
    }
    mask.getContext('2d').putImageData(img, 0, 0);
    paint();
    syncButtons();
  }

  /** 붓 한 번. 복구는 알파를 더하고, 지우기는 덜어낸다. */
  const diameter = () => Math.max(1,brush*Math.max(mask.width,mask.height)/512);
  function stamp(x, y) {
    const ctx = mask.getContext('2d');
    const r = diameter() / 2;
    const g = ctx.createRadialGradient(x, y, r * 0.8, x, y, r);
    const on = tool === 'restore';
    g.addColorStop(0, on ? 'rgba(255,255,255,1)' : 'rgba(0,0,0,1)');
    g.addColorStop(1, on ? 'rgba(255,255,255,0)' : 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = on ? 'source-over' : 'destination-out';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 빠르게 그으면 점이 띄엄띄엄 찍히므로 두 점 사이를 채운다. */
  function stroke(x, y) {
    if (!last) { stamp(x, y); last = { x, y }; paint(); return; }
    const dx = x - last.x;
    const dy = y - last.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(1, diameter() / 5);
    const n = Math.ceil(dist / step);
    for (let i = 1; i <= n; i += 1) stamp(last.x + (dx * i) / n, last.y + (dy * i) / n);
    last = { x, y };
    paint();
  }

  function pointOf(e) {
    const r = view.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * view.width,
      y: ((e.clientY - r.top) / r.height) * view.height,
    };
  }

  function sizeView() {
    const wrap = ui.stage;
    const avail = wrap.clientWidth || 300;
    const w = Math.round(avail * zoom);
    view.style.width = w + 'px';
    view.style.height = Math.round((w * view.height) / view.width) + 'px';
    ui.zoomOut.textContent = '−';
    ui.zoomIn.textContent = '+';
    ui.zoomVal.textContent = Math.round(zoom * 100) + '%';
    brushCursor();
  }

  function brushCursor() {
    if (!view || !mask) return;
    if (compare) { view.style.cursor = 'default'; ui.ring.hidden = true; return; }
    const real = diameter()*view.getBoundingClientRect().width/view.width;
    if (real > 110) { view.style.cursor = 'crosshair'; return; }
    ui.ring.hidden = true;
    const d = Math.max(3,Math.round(real));
    const size = d+4, cv = canvasOf(size,size), ctx = cv.getContext('2d');
    ctx.beginPath(); ctx.arc(size/2,size/2,d/2,0,Math.PI*2);
    ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.stroke();ctx.lineWidth=1;ctx.strokeStyle=tool==='erase'?'#c5294c':'#167d5a';ctx.stroke();
    view.style.cursor='url('+cv.toDataURL()+') '+Math.floor(size/2)+' '+Math.floor(size/2)+', crosshair';
  }

  function chip(box, items, isOn, pick, label) {
    box.innerHTML = '';
    items.forEach((item) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = label(item);
      b.setAttribute('aria-pressed', isOn(item) ? 'true' : 'false');
      b.addEventListener('click', () => { pick(item); });
      box.appendChild(b);
    });
  }

  function syncBrush() {
    if (!mask) return;
    ui.size.value = String(brush);
    const px = Math.round(diameter());
    ui.sizeValue.textContent = px + 'px';
    ui.size.setAttribute('aria-valuetext', px + '픽셀');
    brushCursor();
  }

  function syncButtons() {
    chip(ui.tools, ['restore', 'erase'],
      (t) => t === tool,
      (t) => { tool = t; syncButtons(); },
      (t) => (t === 'restore' ? '복구' : '지우개'));
    syncBrush();
    ui.undo.disabled = !undo.length;
    ui.compare.setAttribute('aria-pressed', compare ? 'true' : 'false');
    ui.compare.textContent = compare ? '누끼 보기' : '원본 보기';
    ui.zoomVal.textContent = Math.round(zoom * 100) + '%';
    ui.zoomOut.disabled = zoom <= ZOOMS[0];
    ui.zoomIn.disabled = zoom >= ZOOMS[ZOOMS.length - 1];
    brushCursor();
  }

  function close() {
    if (!ui) return;
    ui.scrim.hidden = true;
    ui.ring.hidden = true;
    ui.sheet.hidden = true;
    ui.stage.innerHTML = '';
    base = null; mask = null; view = null; undo = []; last = null; onApply = null; drawing = false;
  }

  function apply() {
    if (!base || !mask) return;
    const out = canvasOf(base.width, base.height);
    const ctx = out.getContext('2d');
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const done = onApply;
    out.toBlob((blob) => {
      close();
      if (blob && done) done(blob);
    }, 'image/png');
  }

  function wire() {
    const $ = (id) => document.getElementById(id);
    ui = {
      scrim: $('rt-scrim'), sheet: $('rt-sheet'), stage: $('rt-stage'),
      tools: $('rt-tools'), size: $('rt-size'), sizeValue: $('rt-size-value'), ring: $('rt-brush-ring'),
      undo: $('rt-undo'), compare: $('rt-compare'),
      zoomIn: $('rt-zoom-in'), zoomOut: $('rt-zoom-out'), zoomVal: $('rt-zoom-val'),
      applyBtn: $('rt-apply'), cancel: $('rt-cancel'),
    };
    ui.size.min = String(BRUSH_MIN);
    ui.size.max = String(BRUSH_MAX);
    ui.size.addEventListener('input', () => {
      brush = Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, Number(ui.size.value) || BRUSH_DEFAULT));
      syncBrush();
    });
    ui.undo.addEventListener('click', restore);
    ui.compare.addEventListener('click', () => { compare = !compare; paint(); syncButtons(); });
    ui.zoomIn.addEventListener('click', () => {
      const i = ZOOMS.indexOf(zoom);
      zoom = ZOOMS[Math.min(ZOOMS.length - 1, i + 1)];
      sizeView(); syncButtons();
    });
    ui.zoomOut.addEventListener('click', () => {
      const i = ZOOMS.indexOf(zoom);
      zoom = ZOOMS[Math.max(0, i - 1)];
      sizeView(); syncButtons();
    });
    ui.applyBtn.addEventListener('click', apply);
    ui.cancel.addEventListener('click', close);
    ui.scrim.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ui && !ui.sheet.hidden) close();
    });
  }

  /**
   * baseBlob = 원본, cutBlob = 지금 쓰고 있는 누끼본.
   * 적용하면 onDone(새 PNG blob) 을 부른다. 원본은 절대 건드리지 않는다.
   */
  function open(baseBlob, cutBlob, onDone, options) {
    if (!ui) wire();
    return createImageBitmap(baseBlob).then((bmp) => {
      const k = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k));
      const h = Math.max(1, Math.round(bmp.height * k));
      if (bmp.close) bmp.close();
      return Promise.all([loadTo(baseBlob, w, h), loadTo(cutBlob, w, h)]);
    }).then((pair) => {
      base = pair[0];
      mask = maskFrom(pair[1],pair[0]);
      view = canvasOf(base.width, base.height);
      view.className = 'rt-canvas';
      undo = [];
      tool = options && options.initialTool === 'erase' ? 'erase' : 'restore';
      brush = BRUSH_DEFAULT;
      drawing = false;
      zoom = 1;
      compare = false;
      last = null;
      onApply = onDone;

      ui.stage.innerHTML = '';
      ui.stage.appendChild(view);
      paint();
      sizeView();
      syncButtons();
      ui.scrim.hidden = false;
      ui.sheet.hidden = false;
      sizeView();

      view.addEventListener('pointermove', (e) => {
        const d = diameter()*view.getBoundingClientRect().width/view.width;
        if (compare || d <= 110 || e.pointerType === 'touch') { ui.ring.hidden = true; return; }
        ui.ring.style.width = ui.ring.style.height = d + 'px';
        ui.ring.style.left = e.clientX + 'px'; ui.ring.style.top = e.clientY + 'px';
        ui.ring.style.borderColor = tool === 'erase' ? '#c5294c' : '#167d5a';
        ui.ring.hidden = false;
      });
      view.addEventListener('pointerleave', () => { ui.ring.hidden = true; });
      view.addEventListener('pointerdown', (e) => {
        if (compare) return;
        drawing = true;
        last = null;
        // 캡처가 안 되는 환경도 있다. 여기서 터지면 붓질 자체가 안 먹으니 감싼다.
        try { view.setPointerCapture(e.pointerId); } catch (err) { /* 그냥 진행 */ }
        snapshot();
        const p = pointOf(e);
        stroke(p.x, p.y);
        e.preventDefault();
      });
      view.addEventListener('pointermove', (e) => {
        if (!drawing) return;
        const p = pointOf(e);
        stroke(p.x, p.y);
        e.preventDefault();
      });
      const end = () => { drawing = false; last = null; };
      view.addEventListener('pointerup', end);
      view.addEventListener('pointercancel', end);
      view.addEventListener('pointerleave', end);
      return true;
    });
  }

  DESK.retouch = { open, close, ZOOMS };
})(window.DESK);
