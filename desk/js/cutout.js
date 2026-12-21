/* 배경 제거 — 브라우저 안에서만 돈다. 서버로 이미지를 보내지 않는다.
   엔진: MediaPipe ImageSegmenter (Apache-2.0). 모델은 selfie_multiclass_256x256 —
   머리카락을 따로 잡아줘서 사람 사진(최애)에 강하다.
   버튼을 처음 누를 때 CDN 에서 lazy import 한다 — 앱 첫 로딩은 건드리지 않는다. */
(function (DESK) {
  'use strict';

  const VER = '1.5.0';
  const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER + '/+esm';
  const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER + '/wasm';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/' +
    'selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

  // 처리용으로만 줄인다 — 원본 파일 자체는 그대로 둔다
  const MAX_SIDE = 1600;
  // 투명 픽셀이 이만큼이면 이미 배경이 지워진 이미지로 본다
  const ALPHA_HINT = 0.1;
  // 남은 영역이 이보다 작으면 사람을 못 찾은 것으로 보고 실패 처리한다 (원본 보존)
  const MIN_KEPT = 0.02;

  let segmenter = null;
  let loading = null;

  /** CDN 에서 모듈과 모델을 받아와야 하므로 file:// 에서는 쓸 수 없다 */
  function supported() {
    if (typeof createImageBitmap !== 'function') return false;
    const p = location.protocol;
    return p === 'http:' || p === 'https:';
  }

  function create(ImageSegmenter, vision) {
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'IMAGE',
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    });
    // GPU 가 막힌 환경(헤드리스 등)에서는 CPU 로 떨어진다
    return ImageSegmenter.createFromOptions(vision, opts('GPU'))
      .catch(() => ImageSegmenter.createFromOptions(vision, opts('CPU')));
  }

  /** 모델은 한 번만 받는다. 두 번째부터는 브라우저 캐시 + 이 인스턴스를 재사용. */
  function load() {
    if (segmenter) return Promise.resolve(segmenter);
    if (loading) return loading;
    loading = import(LIB)
      .then((mod) => mod.FilesetResolver.forVisionTasks(WASM)
        .then((vision) => create(mod.ImageSegmenter, vision)))
      .then((seg) => { segmenter = seg; loading = null; return seg; })
      .catch((err) => { loading = null; throw err; });
    return loading;
  }

  function canvasOf(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return cv;
  }

  /** blob -> 긴 변 MAX_SIDE 이하로 줄인 캔버스 */
  function decode(blob) {
    return createImageBitmap(blob).then((bmp) => {
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k));
      const h = Math.max(1, Math.round(bmp.height * k));
      const cv = canvasOf(w, h);
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return cv;
    });
  }

  /** 카테고리 마스크 -> 피사체만 불투명한 캔버스. 0 번이 배경, 나머지(머리카락·피부·옷·소품)는 남긴다. */
  function maskCanvas(mask) {
    const w = mask.width;
    const h = mask.height;
    const cats = mask.getAsUint8Array();
    const img = new ImageData(w, h);
    const px = img.data;
    let kept = 0;
    for (let i = 0; i < cats.length; i += 1) {
      const on = cats[i] !== 0;
      if (on) kept += 1;
      const o = i * 4;
      px[o] = 255;
      px[o + 1] = 255;
      px[o + 2] = 255;
      px[o + 3] = on ? 255 : 0;
    }
    const cv = canvasOf(w, h);
    cv.getContext('2d').putImageData(img, 0, 0);
    return { cv, ratio: cats.length ? kept / cats.length : 0 };
  }

  function toPNG(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png');
    });
  }

  /** 원본 blob -> 배경을 지운 PNG blob. JPG 로 올렸어도 결과는 항상 PNG. */
  function run(blob) {
    if (!supported()) return Promise.reject(new Error('이 환경에서는 배경 제거를 쓸 수 없어요'));
    return Promise.all([decode(blob), load()]).then((pair) => {
      const canvas = pair[0];
      const seg = pair[1];
      let m = null;
      const res = seg.segment(canvas);
      try {
        if (!res.categoryMask) throw new Error('마스크를 받지 못했어요');
        m = maskCanvas(res.categoryMask);
      } finally {
        if (res.close) res.close();
      }
      if (m.ratio < MIN_KEPT) throw new Error('지울 배경을 찾지 못했어요');

      // 마스크를 원본 크기로 늘려 알파만 곱한다 — 늘리는 과정에서 가장자리가 부드러워진다
      const ctx = canvas.getContext('2d');
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(m.cv, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      return toPNG(canvas);
    });
  }

  /** 이미 투명 배경인지 대충 본다 — 64x64 로 줄여 완전 투명 픽셀 비율만 센다. */
  function alphaRatio(blob) {
    return createImageBitmap(blob).then((bmp) => {
      const n = 64;
      const cv = canvasOf(n, n);
      const ctx = cv.getContext('2d');
      ctx.drawImage(bmp, 0, 0, n, n);
      if (bmp.close) bmp.close();
      const px = ctx.getImageData(0, 0, n, n).data;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] < 16) clear += 1;
      return clear / (n * n);
    }).catch(() => 0);
  }

  DESK.cutout = { supported, run, alphaRatio, ALPHA_HINT };
})(window.DESK);
