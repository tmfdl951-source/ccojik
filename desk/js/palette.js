/* 이미지 대표 색 뽑기 + 대비 계산.
   전부 브라우저 안에서 끝난다 — 서버도 AI API 도 쓰지 않는다 (PART 22). */
(function (DESK) {
  'use strict';

  const SIZE = 40;        // 이만큼으로 줄여서 픽셀을 훑는다
  const MAX_COLORS = 5;
  const MIN_DIST = 56;    // 추천 색끼리 너무 비슷하면 버린다

  const clamp255 = (v) => Math.min(255, Math.max(0, Math.round(v)));
  const hex2 = (v) => clamp255(v).toString(16).padStart(2, '0');
  const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);

  function parseHex(hex) {
    const s = String(hex || '').replace('#', '').trim();
    const full = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
    };
  }

  /** sRGB 상대 휘도 (WCAG) */
  function luminance(hex) {
    const c = parseHex(hex);
    if (!c) return 0.5;
    const f = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }

  /** 그 색 위에 올릴 글자색 — 밝으면 어둡게, 어두우면 하얗게 (PART 27) */
  function inkFor(hex) {
    return luminance(hex) > 0.45 ? '#2f2938' : '#ffffff';
  }

  /** 배경에 아주 옅게 깔 때 쓰는 색 */
  function softFor(hex, dark) {
    const c = parseHex(hex);
    if (!c) return hex;
    const base = dark ? 36 : 255;
    const mix = (v) => v * 0.2 + base * 0.8;
    return toHex(mix(c.r), mix(c.g), mix(c.b));
  }

  function rgba(hex, alpha) {
    const c = parseHex(hex);
    if (!c) return 'rgba(0,0,0,' + alpha + ')';
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  function toHsl(r, g, b) {
    const R = r / 255;
    const G = g / 255;
    const B = b / 255;
    const max = Math.max(R, G, B);
    const min = Math.min(R, G, B);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) / 6;
    else if (max === G) h = ((B - R) / d + 2) / 6;
    else h = ((R - G) / d + 4) / 6;
    return { h, s, l };
  }

  /** 흰색/검정/회색은 뒤로 미루고, 또렷한 색을 앞으로 (PART 23) */
  function score(hsl) {
    if (hsl.l > 0.94) return 0.06;
    if (hsl.l < 0.07) return 0.06;
    if (hsl.s < 0.08) return 0.15;
    const mid = 1 - Math.abs(hsl.l - 0.52) * 1.2;   // 너무 밝거나 어두우면 감점
    return (0.45 + hsl.s * 0.85) * Math.max(0.25, mid);
  }

  const dist = (a, b) =>
    Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);

  /**
   * 이미지에서 추천 색을 뽑는다.
   * @param {HTMLImageElement} img 이미 로드된 이미지
   * @returns {string[]} 3~5개 hex (못 뽑으면 빈 배열)
   */
  function extract(img) {
    if (!img || !img.naturalWidth) return [];
    let data;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return [];
      ctx.drawImage(img, 0, 0, SIZE, SIZE);
      data = ctx.getImageData(0, 0, SIZE, SIZE).data;
    } catch (err) {
      return [];   // 타 도메인 이미지 등으로 canvas 가 막히면 조용히 포기
    }

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 130) continue;                    // 투명 PNG 의 빈 영역 (PART 14)
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const hsl = toHsl(r, g, b);
      const w = score(hsl);
      const key = Math.round(hsl.h * 18) + '|' + Math.round(hsl.s * 4) + '|' + Math.round(hsl.l * 6);
      const cur = buckets.get(key);
      if (cur) {
        cur.r += r * w; cur.g += g * w; cur.b += b * w; cur.w += w; cur.n += 1;
      } else {
        buckets.set(key, { r: r * w, g: g * w, b: b * w, w, n: 1 });
      }
    }
    if (!buckets.size) return [];

    const cand = [...buckets.values()]
      .map((v) => ({
        r: v.r / v.w, g: v.g / v.w, b: v.b / v.w, weight: v.w * Math.sqrt(v.n),
      }))
      .sort((a, b) => b.weight - a.weight);

    const out = [];
    cand.forEach((c) => {
      if (out.length >= MAX_COLORS) return;
      if (out.some((o) => dist(o, c) < MIN_DIST)) return;
      out.push(c);
    });
    return out.map((c) => toHex(c.r, c.g, c.b));
  }

  /** 이미지 주소로 바로 뽑기 */
  function extractFromSrc(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(extract(img));
      img.onerror = () => resolve([]);
      img.src = src;
    });
  }

  DESK.palette = {
    extract, extractFromSrc, luminance, inkFor, softFor, rgba, parseHex, toHex,
  };
})(window.DESK);
