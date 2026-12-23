/* 배경 제거 — 브라우저 안에서만 돈다. 서버로 이미지를 보내지 않는다.
   엔진: MediaPipe ImageSegmenter (Apache-2.0), selfie_multiclass_256x256.

   argmax 카테고리 마스크는 알파가 0 아니면 255 뿐이라, 모델이 흰 옷이나
   밝은 피부에서 조금만 흔들려도 그 자리가 통째로 날아간다.
   그래서 confidence 마스크(0~1 실수)를 받아 soft alpha 로 쓰고,
   구멍 메우기 / 닫기 / 페더만 후처리한다.
   밝기(RGB)로 알파를 깎는 로직은 쓰지 않는다 — 색은 합성에만 쓴다. */
(function (DESK) {
  'use strict';

  const VER = '1.5.0';
  const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER + '/+esm';
  const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER + '/wasm';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/' +
    'selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

  // 처리용 해상도. 원본 파일 자체는 건드리지 않는다.
  const QUALITY = { fast: 1024, fine: 1600 };
  const QUALITY_KEYS = ['fast', 'fine'];

  /* 강도 = 배경 바닥값에서 얼마나 띄워 자를지 + 1px 굵기 보정.
     모델이 내놓는 배경 신뢰도의 바닥이 사진마다 달라서(흰 배경 0.08, 복잡한 배경 0.38)
     고정 임계를 쓰면 어떤 사진은 전경이 날아가고 어떤 사진은 배경이 남는다.
     그래서 테두리에서 바닥값을 재고 거기서 띄운다. */
  const STRENGTH = {
    soft: { up: 0.04, span: 0.22, grow: 1 },
    normal: { up: 0.12, span: 0.33, grow: 0 },
    hard: { up: 0.30, span: 0.35, grow: -1 },
  };
  const STRENGTH_KEYS = ['soft', 'normal', 'hard'];
  const FLOOR_MAX = 0.45;   // 인물이 테두리까지 꽉 찬 사진에서 바닥값이 치솟는 걸 막는다
  const SPECK_FRAC = 0.002; // 이보다 작은 외딴 전경 조각은 지운다

  const ALPHA_HINT = 0.1;   // 이미 투명한 이미지로 볼 기준
  const MIN_KEPT = 0.015;   // 이보다 적게 남으면 사람을 못 찾은 것으로 본다
  // 이 크기보다 작은 구멍만 메운다. 3% 면 다리 사이 틈처럼 진짜 배경까지
  // '갇힌 구멍' 으로 보고 메워 흰 덩어리가 생긴다 (실측 0.73%).
  const HOLE_FRAC = 0.005;

  let segmenter = null;
  let loading = null;
  // Generic salient-object segmentation (U²-Net small, Apache-2.0).
  // ONNX runtime runs in the browser; only model/runtime files are downloaded.
  const ORT_ROOT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
  const OBJECT_MODEL = 'https://huggingface.co/nfa04/u2netp-onnx/resolve/8e72726f035efc3d1918c96b020d536f2b69ba0c/u2netp.onnx';
  const MODEL_SHA = '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8';
  let objectSession = null, objectLoading = null;
  const ENGINE_KEYS = ['auto', 'person', 'color'];

  function timeout(promise, ms, message) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]).finally(() => clearTimeout(timer));
  }

  function loadOrt() {
    if (window.ort && window.ort.InferenceSession) return Promise.resolve(window.ort);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let timer;
      const done = (err) => { clearTimeout(timer); script.onload = null; script.onerror = null;
        if (err) { script.remove(); reject(err); } else resolve(window.ort); };
      script.src = ORT_ROOT + 'ort.min.js'; script.async = true; script.crossOrigin = 'anonymous';
      script.onload = () => done(window.ort && window.ort.InferenceSession ? null : new Error('추론 엔진 초기화 실패'));
      script.onerror = () => done(new Error('추론 엔진 다운로드 실패'));
      timer = setTimeout(() => done(new Error('추론 엔진 다운로드 시간 초과')), 15000);
      document.head.appendChild(script);
    });
  }

  async function fetchModel() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const response = await fetch(OBJECT_MODEL, { signal: ctrl.signal });
      if (!response.ok) throw new Error('사물 모델 다운로드 실패');
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== 4574861) throw new Error('사물 모델 파일 크기 불일치');
      if (globalThis.crypto && crypto.subtle) {
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
        if (hex !== MODEL_SHA) throw new Error('사물 모델 검증 실패');
      }
      return bytes;
    } finally { clearTimeout(timer); }
  }

  function loadObject() {
    if (objectSession) return Promise.resolve(objectSession);
    if (objectLoading) return objectLoading;
    objectLoading = Promise.all([loadOrt(), fetchModel()]).then(([ort, bytes]) => {
      ort.env.wasm.wasmPaths = ORT_ROOT;
      ort.env.wasm.numThreads = 1;
      return timeout(ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }), 40000, '사물 모델 준비 시간 초과');
    }).then(s => { objectSession = s; return s; }).finally(() => { objectLoading = null; });
    return objectLoading;
  }

  async function objectAlpha(canvas) {
    const s = await loadObject();
    const n = 320, small = canvasOf(n, n);
    const ctx = small.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(canvas, 0, 0, n, n);
    const rgba = ctx.getImageData(0, 0, n, n).data, data = new Float32Array(n*n*3);
    const means = [0.485,0.456,0.406], std = [0.229,0.224,0.225];
    let max = 1;
    for (let i=0;i<rgba.length;i+=4) max=Math.max(max,rgba[i],rgba[i+1],rgba[i+2]);
    for(let i=0;i<n*n;i++) for(let c=0;c<3;c++) data[c*n*n+i]=(rgba[4*i+c]/max-means[c])/std[c];
    const input = new window.ort.Tensor('float32',data,[1,3,n,n]);
    const result = await timeout(s.run({[s.inputNames[0]]:input}), 45000, '사물 추론 시간 초과');
    const tensor = result[s.outputNames[0]];
    if (!tensor || !tensor.data || tensor.data.length !== n*n) throw new Error('사물 마스크 형식 오류');
    let min=Infinity, high=-Infinity;
    for (const v of tensor.data) { if(!Number.isFinite(v)) throw new Error('마스크 값 오류');min=Math.min(min,v);high=Math.max(high,v); }
    if (high-min < .035) throw new Error('뚜렷한 사물을 찾지 못했어요');
    const out=new Uint8ClampedArray(n*n);
    for(let i=0;i<out.length;i++) out[i]=255*(tensor.data[i]-min)/(high-min);
    return {data:out,w:n,h:n};
  }

  // Offline fallback: learn frequent edge/peripheral colours and softly remove their
  // matching pixels, preserving distinctive central subject colours. No network.
  function colorMask(rgba, w, h, strength='normal') {
    const buckets=new Map();
    const add=(r,g,b,weight)=>{const key=(r>>4)*256+(g>>4)*16+(b>>4);const a=buckets.get(key)||[0,0,0,0];a[0]+=weight;a[1]+=r*weight;a[2]+=g*weight;a[3]+=b*weight;buckets.set(key,a);};
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const edge=Math.min(x/(w-1||1),1-x/(w-1||1),y/(h-1||1),1-y/(h-1||1));
      if(edge>.25)continue;
      const i=(y*w+x)*4;
      if(rgba[i+3]<32)continue;
      add(rgba[i],rgba[i+1],rgba[i+2],edge<.07?3:1);
    }
    const palette=[...buckets.values()].sort((a,b)=>b[0]-a[0]).slice(0,14).map(a=>[a[1]/a[0],a[2]/a[0],a[3]/a[0]]);
    if(!palette.length)throw new Error('배경색을 찾지 못했어요');
    const threshold={soft:19,normal:32,hard:46}[strength]||32;
    const mask=new Uint8ClampedArray(w*h);
    for(let i=0;i<mask.length;i++){
      const o=i*4,r=rgba[o],g=rgba[o+1],b=rgba[o+2];
      let nearest=Infinity;
      for(const c of palette)nearest=Math.min(nearest,Math.hypot(r-c[0],g-c[1],b-c[2]));
      const q=Math.max(0,Math.min(1,(nearest-threshold*.55)/(threshold*.8)));
      mask[i]=Math.round(255*q*q*(3-2*q));
    }
    return {data:mask,w,h};
  }

  function localAlpha(canvas, strength, quality) {
    const s=fit(canvas.width,canvas.height,quality==='fine'?640:420), small=canvasOf(s.w,s.h);
    const ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,s.w,s.h);
    return colorMask(ctx.getImageData(0,0,s.w,s.h).data,s.w,s.h,strength);
  }

  function maskValid(mask) {
    const ratio=keptRatio(mask);
    return ratio>=MIN_KEPT && ratio<.985;
  }


  /** CDN 에서 모듈과 모델을 받아야 하므로 file:// 에서는 쓸 수 없다 */
  function supported() {
    if (typeof createImageBitmap !== 'function') return false;
    const p = location.protocol;
    return p === 'http:' || p === 'https:';
  }

  function create(ImageSegmenter, vision) {
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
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

  // ---------- 캔버스 ----------
  function canvasOf(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    return cv;
  }

  function fit(w, h, maxSide) {
    const k = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  function decode(blob, maxSide) {
    return createImageBitmap(blob).then((bmp) => {
      const s = fit(bmp.width, bmp.height, maxSide);
      const cv = canvasOf(s.w, s.h);
      cv.getContext('2d').drawImage(bmp, 0, 0, s.w, s.h);
      if (bmp.close) bmp.close();
      return cv;
    });
  }

  // ---------- 마스크 (Uint8ClampedArray + w/h) ----------
  /** confidence 마스크 한 장을 알파 0~255 로. 0번 클래스가 배경이다. */
  function segmentAlpha(seg, canvas) {
    const res = seg.segment(canvas);
    try {
      const masks = res.confidenceMasks;
      if (!masks || !masks.length) throw new Error('마스크를 받지 못했어요');
      const bg = masks[0];
      const w = bg.width;
      const h = bg.height;
      const conf = bg.getAsFloat32Array();
      const out = new Uint8ClampedArray(w * h);
      for (let i = 0; i < out.length; i += 1) {
        // 전경 신뢰도 = 1 - 배경 신뢰도
        const v = 1 - conf[i];
        out[i] = v <= 0 ? 0 : (v >= 1 ? 255 : Math.round(v * 255));
      }
      return { data: out, w, h };
    } finally {
      if (res && res.close) res.close();
    }
  }

  /**
   * 테두리 3% 띠에서 배경 바닥값을 잰다. 25 퍼센타일을 쓰는 이유는
   * 인물이 테두리에 걸쳐 있어도 띠의 대부분은 여전히 배경이기 때문.
   */
  function floorOf(mask) {
    const { data, w, h } = mask;
    const bw = Math.max(1, Math.round(w * 0.03));
    const bh = Math.max(1, Math.round(h * 0.03));
    const ring = [];
    for (let y = 0; y < h; y += 1) {
      const edgeRow = y < bh || y >= h - bh;
      for (let x = 0; x < w; x += 1) {
        if (edgeRow || x < bw || x >= w - bw) ring.push(data[y * w + x]);
      }
    }
    if (!ring.length) return 0;
    ring.sort((p, q) => p - q);
    return Math.min(FLOOR_MAX, ring[Math.floor(ring.length * 0.25)] / 255);
  }

  /** 바닥값 위 lo~hi 구간을 부드럽게 펴서 알파로. 바깥은 완전 배경/완전 전경. */
  function ramp(mask, s, floor) {
    const lo = (floor + s.up) * 255;
    const hi = (floor + s.up + s.span) * 255;
    const span = Math.max(1, hi - lo);
    const d = mask.data;
    for (let i = 0; i < d.length; i += 1) {
      const t = (d[i] - lo) / span;
      if (t <= 0) d[i] = 0;
      else if (t >= 1) d[i] = 255;
      else d[i] = Math.round(t * t * (3 - 2 * t) * 255);   // smoothstep
    }
    return mask;
  }

  /** 분리형 최대/최소 필터. mode 1 = 팽창, -1 = 침식. */
  function morph(mask, r, mode) {
    if (!r) return mask;
    const { w, h } = mask;
    const src = mask.data;
    const tmp = new Uint8ClampedArray(src.length);
    const pick = mode > 0 ? Math.max : Math.min;
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        let v = src[row + x];
        for (let k = -r; k <= r; k += 1) {
          const xx = x + k;
          if (xx >= 0 && xx < w) v = pick(v, src[row + xx]);
        }
        tmp[row + x] = v;
      }
    }
    for (let x = 0; x < w; x += 1) {
      for (let y = 0; y < h; y += 1) {
        let v = tmp[y * w + x];
        for (let k = -r; k <= r; k += 1) {
          const yy = y + k;
          if (yy >= 0 && yy < h) v = pick(v, tmp[yy * w + x]);
        }
        src[y * w + x] = v;
      }
    }
    return mask;
  }

  /** 닫기 = 팽창 후 침식. 전경 안쪽의 가는 틈을 메우되 전체 굵기는 그대로. */
  function close(mask, r) {
    morph(mask, r, 1);
    morph(mask, r, -1);
    return mask;
  }

  /**
   * 전경 안에 갇힌 작은 투명 구멍만 메운다 (얼굴·옷 안쪽이 뚫리는 현상).
   * 테두리에서 흘러들어오는 배경은 건드리지 않고,
   * 갇혀 있어도 너무 큰 구멍(팔과 몸 사이 같은)은 그대로 둔다.
   */
  function fillHoles(mask, maxFrac) {
    const { data, w, h } = mask;
    const n = w * h;
    const BG = 128;
    const outside = new Uint8Array(n);
    const stack = new Int32Array(n);
    let top = 0;

    const push = (i) => {
      if (!outside[i] && data[i] < BG) { outside[i] = 1; stack[top++] = i; }
    };
    for (let x = 0; x < w; x += 1) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y += 1) { push(y * w); push(y * w + w - 1); }

    while (top > 0) {
      const i = stack[--top];
      const x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < n - w) push(i + w);
    }

    // 갇힌 배경 덩어리를 하나씩 재서 작은 것만 채운다
    const seen = new Uint8Array(n);
    const limit = Math.max(16, Math.round(n * maxFrac));
    for (let start = 0; start < n; start += 1) {
      if (seen[start] || outside[start] || data[start] >= BG) continue;
      let count = 0;
      top = 0;
      stack[top++] = start;
      seen[start] = 1;
      const cells = [];
      while (top > 0) {
        const i = stack[--top];
        cells.push(i);
        count += 1;
        const x = i % w;
        const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1,
          i >= w ? i - w : -1, i < n - w ? i + w : -1];
        for (let k = 0; k < 4; k += 1) {
          const j = near[k];
          if (j >= 0 && !seen[j] && !outside[j] && data[j] < BG) {
            seen[j] = 1;
            stack[top++] = j;
          }
        }
      }
      if (count <= limit) for (let k = 0; k < cells.length; k += 1) data[cells[k]] = 255;
    }
    return mask;
  }

  /**
   * 어디에도 붙어 있지 않은 아주 작은 전경 조각을 지운다.
   * 모델이 사진 맨 위 같은 데서 머리카락을 잘못 집는 경우가 있다.
   */
  function dropSpecks(mask, maxFrac) {
    const { data, w, h } = mask;
    const n = w * h;
    const FG = 128;
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    const limit = Math.max(8, Math.round(n * maxFrac));
    for (let start = 0; start < n; start += 1) {
      if (seen[start] || data[start] < FG) continue;
      let top = 0;
      stack[top++] = start;
      seen[start] = 1;
      const cells = [];
      let over = false;
      // 중간에 멈추면 덜 훑은 자리가 다음 순회에서 작은 조각으로 잡혀 지워진다.
      // 끝까지 돌면서 seen 만 채우고, 담아두는 건 한도까지만 한다.
      while (top > 0) {
        const i = stack[--top];
        if (cells.length < limit) cells.push(i); else over = true;
        const x = i % w;
        const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1,
          i >= w ? i - w : -1, i < n - w ? i + w : -1];
        for (let k = 0; k < 4; k += 1) {
          const j = near[k];
          if (j >= 0 && !seen[j] && data[j] >= FG) { seen[j] = 1; stack[top++] = j; }
        }
      }
      if (!over) for (let k = 0; k < cells.length; k += 1) data[cells[k]] = 0;
    }
    return mask;
  }

  /** 분리형 박스 블러 — 경계를 1~2px 부드럽게. */
  function feather(mask, r) {
    if (!r) return mask;
    const { w, h } = mask;
    const src = mask.data;
    const tmp = new Float32Array(src.length);
    const win = r * 2 + 1;
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        for (let k = -r; k <= r; k += 1) {
          const xx = Math.min(w - 1, Math.max(0, x + k));
          sum += src[row + xx];
        }
        tmp[row + x] = sum / win;
      }
    }
    for (let x = 0; x < w; x += 1) {
      for (let y = 0; y < h; y += 1) {
        let sum = 0;
        for (let k = -r; k <= r; k += 1) {
          const yy = Math.min(h - 1, Math.max(0, y + k));
          sum += tmp[yy * w + x];
        }
        src[y * w + x] = Math.round(sum / win);
      }
    }
    return mask;
  }

  function maskToCanvas(mask) {
    const img = new ImageData(mask.w, mask.h);
    const px = img.data;
    for (let i = 0; i < mask.data.length; i += 1) {
      const o = i * 4;
      px[o] = 255; px[o + 1] = 255; px[o + 2] = 255;
      px[o + 3] = mask.data[i];
    }
    const cv = canvasOf(mask.w, mask.h);
    cv.getContext('2d').putImageData(img, 0, 0);
    return cv;
  }

  function canvasToMask(cv) {
    const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const out = new Uint8ClampedArray(cv.width * cv.height);
    for (let i = 0; i < out.length; i += 1) out[i] = px[i * 4 + 3];
    return { data: out, w: cv.width, h: cv.height };
  }

  function keptRatio(mask) {
    let on = 0;
    for (let i = 0; i < mask.data.length; i += 1) if (mask.data[i] > 128) on += 1;
    return mask.data.length ? on / mask.data.length : 0;
  }

  function bboxOf(mask, thr) {
    const { data, w, h } = mask;
    let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (data[y * w + x] > thr) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  /**
   * 정밀 모드 2차 패스.
   * 모델 입력은 어차피 256x256 이라, 인물이 사진의 일부만 차지하면
   * 머리카락 한 올에 배정되는 픽셀이 너무 적다.
   * 인물 범위만 잘라 다시 한 번 돌려 그 자리의 마스크를 더 촘촘히 받는다.
   */
  function refine(seg, canvas, mask, maxSide) {
    const box = bboxOf(mask, 40);
    if (!box) return mask;
    const cover = (box.w * box.h) / (mask.w * mask.h);
    if (cover > 0.62) return mask;           // 이미 꽉 차 있으면 2차 패스가 의미 없다

    // 마스크 좌표 -> 원본 캔버스 좌표
    const sx = canvas.width / mask.w;
    const sy = canvas.height / mask.h;
    const padX = box.w * sx * 0.1;
    const padY = box.h * sy * 0.1;
    const cx = Math.max(0, box.x * sx - padX);
    const cy = Math.max(0, box.y * sy - padY);
    const cw = Math.min(canvas.width - cx, box.w * sx + padX * 2);
    const ch = Math.min(canvas.height - cy, box.h * sy + padY * 2);
    if (cw < 48 || ch < 48) return mask;

    const s = fit(cw, ch, maxSide);
    const crop = canvasOf(s.w, s.h);
    crop.getContext('2d').drawImage(canvas, cx, cy, cw, ch, 0, 0, s.w, s.h);

    let second;
    try {
      second = segmentAlpha(seg, crop);
    } catch (err) {
      return mask;
    }

    // 2차 마스크를 1차 마스크 좌표계의 제자리에 얹는다
    const full = canvasOf(mask.w, mask.h);
    const fctx = full.getContext('2d');
    fctx.drawImage(maskToCanvas(second),
      cx / sx, cy / sy, cw / sx, ch / sy);
    const back = canvasToMask(full);

    // 둘 중 큰 값 — 어느 쪽이든 전경이라고 본 곳은 살린다
    for (let i = 0; i < mask.data.length; i += 1) {
      if (back.data[i] > mask.data[i]) mask.data[i] = back.data[i];
    }
    return mask;
  }

  function toPNG(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png');
    });
  }

  /** 알파 마스크를 그림에 곱해 PNG 로. 색은 원본 그대로, 알파만 바뀐다. */
  function composite(canvas, mask) {
    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(maskToCanvas(mask), 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    return toPNG(canvas);
  }

  /**
   * 원본 blob -> 배경을 지운 PNG blob.
   * opts: { quality: 'fast'|'fine', strength: 'soft'|'normal'|'hard' }
   */
  async function run(blob, opts) {
    if (!supported()) throw new Error('이 환경에서는 배경 제거를 쓸 수 없어요');
    const o=opts||{}, quality=QUALITY[o.quality]?o.quality:'fast';
    const strength=STRENGTH[o.strength]?o.strength:'normal', s=STRENGTH[strength];
    const engine=ENGINE_KEYS.includes(o.engine)?o.engine:'auto';
    const progress=typeof o.onProgress==='function'?o.onProgress:()=>{};
    const result=typeof o.onResult==='function'?o.onResult:()=>{};
    const canvas=await decode(blob,QUALITY[quality]);
    let mask, used=engine;
    try {
      if(engine==='person'){
        progress('인물 모델을 불러오는 중...');
        const seg=await timeout(load(),25000,'인물 모델 준비 시간 초과');
        mask=segmentAlpha(seg,canvas);
        if(quality==='fine')mask=refine(seg,canvas,mask,QUALITY[quality]);
      } else if(engine==='auto'){
        progress('캐릭터·사물 모델을 준비하는 중 (첫 실행은 오래 걸릴 수 있어요)...');
        mask=await objectAlpha(canvas);
      } else mask=localAlpha(canvas,strength,quality);
      if(engine!=='color')ramp(mask,s,floorOf(mask));
      if(!maskValid(mask))throw new Error('전경과 배경을 구분하지 못했어요');
    } catch(err) {
      if(engine==='color')throw err;
      progress('모델 사용 불가 · 색상 기반 제거로 다시 시도 중...');
      used='color';
      mask=localAlpha(canvas,strength,quality);
      if(!maskValid(mask))throw new Error('자동으로 구분하기 어려운 이미지예요. 직접 지우기를 사용해 주세요.');
    }
    progress('이미지 경계를 정리하는 중...');
    if(s.grow)morph(mask,Math.abs(s.grow),s.grow>0?1:-1);
    close(mask,1);fillHoles(mask,HOLE_FRAC);dropSpecks(mask,SPECK_FRAC);
    feather(mask,Math.max(1,Math.round(Math.max(mask.w,mask.h)/800)));
    if(!maskValid(mask))throw new Error('유효한 배경 제거 결과가 없어요. 직접 지우기를 사용해 주세요.');
    const out=await composite(canvas,mask);
    result(used);
    return out;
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

  DESK.cutout = {
    supported, run, alphaRatio,
    ALPHA_HINT, QUALITY, QUALITY_KEYS, STRENGTH_KEYS, ENGINE_KEYS, colorMask,
  };
})(window.DESK);
