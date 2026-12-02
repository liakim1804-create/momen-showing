/* MOMEN 3D 지구 — WebGL2, 외부 라이브러리 없음.
   먼저 momen-earth-data.js(텍스처 + 파라미터)를 불러온 뒤 사용:
     const earth = MomenEarth.mount(canvas, { active: () => boolean });
     if (!earth) { 기존 이미지를 그대로 둠 }
   색·구도 수식은 scripts/build_earth.py(Blender)와 같음. */
(() => {
  'use strict';

  const VERT = `#version 300 es
  void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

  const FRAG = `#version 300 es
  precision highp float;
  uniform vec2 uRes, uFrame, uCenter;
  uniform float uFocal, uDist, uTilt, uRoll, uLatShift, uSpin, uDrift, uCityGain, uAtmoGain, uDayMix, uCloudNight, uHaloWide, uOpaque;
  uniform vec3 uSun, uRim, uNavy, uOcean, uLandLo, uLandHi, uCloudNightCol, uOceanDay, uLandDay, uCloudDay, uCity, uCore, uMid, uFar;
  uniform sampler2D uSurf, uCloud, uLights;
  out vec4 outColor;
  const float PI = 3.141592653589793;

  float rimFactor(vec3 n) { float h = clamp(dot(n, uRim) * 0.5 + 0.5, 0.0, 1.0); return 0.22 + pow(h, 5.0); }

  /* 경도 이음매에서 밉맵이 깨지지 않도록 끊기지 않는 쪽의 미분값을 사용 */
  float sampleSeamless(sampler2D t, float u, float v) {
    float a = fract(u), b = fract(u + 0.5) - 0.5;
    float ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b);
    bool useA = abs(ax) + abs(ay) <= abs(bx) + abs(by);
    vec2 dx = vec2(useA ? ax : bx, dFdx(v)), dy = vec2(useA ? ay : by, dFdy(v));
    return textureGrad(t, vec2(a, v), dx, dy).r;
  }

  void main() {
    vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * uFrame;
    vec3 O = vec3(0.0, 0.0, uDist);
    vec3 d = normalize(vec3((px.x - uCenter.x) / uFocal, -(px.y - uCenter.y) / uFocal, -1.0));
    float tc = -dot(O, d);
    vec3 closest = O + d * tc;
    float b = length(closest);
    float aa = max(fwidth(b), 1e-6);
    float cover = clamp(0.5 - (b - 1.0) / aa, 0.0, 1.0);

    /* 지표 (가장자리 픽셀도 미분이 안정되도록 항상 계산) */
    float bs = min(b, 0.999999);
    vec3 cs = closest * (bs / max(b, 1e-6));
    vec3 N = normalize(cs - d * sqrt(1.0 - bs * bs));
    vec3 V = -d;
    float xr = N.x * cos(uRoll) + N.y * sin(uRoll);
    float yr = N.y * cos(uRoll) - N.x * sin(uRoll);
    float qy = yr * cos(uTilt) - N.z * sin(uTilt);
    float qz = yr * sin(uTilt) + N.z * cos(uTilt);
    float u = atan(xr, qz) / (2.0 * PI) + 0.5 + uSpin;
    float v = asin(clamp(qy, -1.0, 1.0)) / PI + 0.5 + uLatShift;

    float s = sampleSeamless(uSurf, u, v);
    float c = pow(sampleSeamless(uCloud, u + uDrift, v), 0.92);
    float L = sampleSeamless(uLights, u, v);

    float day = smoothstep(-0.12, 0.55, dot(N, uSun));
    float mu = clamp(dot(N, V), 0.0, 1.0);
    float landm = smoothstep(0.12, 0.24, s);
    float landt = clamp((s - 0.26) / 0.6, 0.0, 1.0);

    vec3 night = mix(uOcean, mix(uLandLo, uLandHi, landt), landm);
    night = mix(night, uCloudNightCol, c * uCloudNight);
    vec3 lit = mix(uOceanDay, mix(uOcean, uLandDay, landt), landm);
    lit = mix(lit, uCloudDay, c * 0.85);
    vec3 col = mix(night, lit, day * uDayMix);
    col += uCity * (L * uCityGain * (1.0 - day) * (1.0 - c * 0.72));

    float rim = rimFactor(N);
    float f1 = pow(1.0 - mu, 2.6), f2 = pow(1.0 - mu, 9.0);
    col = mix(col, uMid, clamp(f1 * rim * 0.78 * uAtmoGain, 0.0, 1.0));
    col = mix(col, uCore, clamp(f2 * rim * 0.95 * uAtmoGain, 0.0, 1.0));
    col = min(col, vec3(1.0));

    /* 바깥 대기 광채 */
    float h = max(b - 1.0, 0.0);
    float inten = exp(-h / 0.0045) * 0.72 + exp(-h / 0.020) * 0.30 + exp(-h / 0.075) * uHaloWide;
    inten *= (1.0 - smoothstep(0.07, 0.15, h)) * rimFactor(closest / max(b, 1e-6)) * uAtmoGain;
    vec3 hc = mix(uCore, uMid, smoothstep(0.001, 0.012, h));
    hc = mix(hc, uFar, smoothstep(0.012, 0.06, h));
    vec3 halo = hc * clamp(inten, 0.0, 1.0);

    float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    float haloA = max(halo.r, max(halo.g, halo.b));
    vec3 skyRgb = mix(halo, min(uNavy + halo, vec3(1.0)), uOpaque);
    float skyA = mix(haloA, 1.0, uOpaque);
    vec4 o = mix(vec4(skyRgb, skyA), vec4(col, 1.0), cover);
    outColor = vec4(clamp(o.rgb + dither * o.a, 0.0, 1.0), o.a);
  }`;

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const norm = (v) => { const n = Math.hypot(...v); return v.map((c) => c / n); };

  function mount(canvas, opts = {}) {
    const data = window.MOMEN_EARTH_DATA;
    if (!data) { console.warn('MomenEarth: momen-earth-data.js 를 먼저 불러오세요'); return null; }
    const P = data.params;
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;

    let speed = opts.speed ?? P.spinDegPerSec, spinDeg = null, driftDeg = null;
    const opaque = opts.opaque ? 1 : 0;
    const isActive = opts.active || (() => true);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const maxWidth = opts.maxWidth || 3840;
    let prog, U, raf = 0, ready = false, time = opts.time || 0, last = 0, dirty = true, dead = false;
    let images = null;

    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };

    const init = () => {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      U = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(prog, k))) });

      const f = (k, ...v) => gl[`uniform${v.length}f`](U[k], ...v);
      const rad = Math.PI / 180;
      f('uFrame', ...P.frame); f('uCenter', ...P.centerPx);
      f('uFocal', P.radiusPx / Math.tan(Math.asin(1 / P.camDist))); f('uDist', P.camDist);
      f('uTilt', P.tiltDeg * rad); f('uRoll', P.rollDeg * rad); f('uLatShift', P.latShiftDeg / 180);
      f('uCityGain', P.cityGain); f('uAtmoGain', P.atmoGain); f('uDayMix', P.dayMix);
      f('uCloudNight', P.cloudNightMix); f('uHaloWide', P.haloWide); f('uOpaque', opaque);
      f('uSun', ...norm(P.sunDir)); f('uRim', ...norm(P.rimDir));
      const C = P.colors;
      Object.entries({ uNavy: C.navy, uOcean: C.ocean, uLandLo: C.landLo, uLandHi: C.landHi, uCloudNightCol: C.cloudNight,
        uOceanDay: C.oceanDay, uLandDay: C.landDay, uCloudDay: C.cloudDay, uCity: C.city, uCore: C.atmoCore, uMid: C.atmoMid, uFar: C.atmoFar })
        .forEach(([k, v]) => f(k, ...hex(v)));
    };

    const upload = () => {
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      ['uSurf', 'uCloud', 'uLights'].forEach((name, i) => {
        let src = images[i];
        if (src.width > max) {   // 작은 GPU: 절반 크기로
          const c = document.createElement('canvas'); c.width = max; c.height = max / 2;
          c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); src = c;
        }
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        gl.uniform1i(U[name], i);
      });
      ready = true; dirty = true;
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      const w = Math.min(maxWidth, Math.round(r.width * Math.min(devicePixelRatio || 1, 2)));
      const h = Math.round(w * P.frame[1] / P.frame[0]);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true; }
    };

    const draw = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uSpin, spinDeg / 360 % 1);
      gl.uniform1f(U.uDrift, driftDeg / 360 % 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      dirty = false;
    };

    const loop = (t) => {
      if (dead) return;
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(t - last, 100) / 1000 : 0; last = t;
      if (!ready || !isActive()) return;
      if (!reduce) { time += dt; spinDeg -= speed * dt; driftDeg -= P.cloudDriftDegPerSec * dt; }
      resize();
      if (!reduce || dirty) draw();
    };

    const seek = (s) => { time = s; spinDeg = P.startLon - speed * s; driftDeg = -P.cloudDriftDegPerSec * s; };
    seek(time);

    try { init(); } catch (e) { console.warn('MomenEarth:', e.message); return null; }

    const whenReady = Promise.all(['surface', 'clouds', 'lights'].map((k) => new Promise((ok, fail) => {
      const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = data.textures[k];
    }))).then((list) => { if (dead) return; images = list; upload(); resize(); draw(); canvas.classList.add('is-ready'); });

    const onLost = (e) => { e.preventDefault(); ready = false; };
    const onRestored = () => { init(); upload(); };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    raf = requestAnimationFrame(loop);

    return {
      ready: whenReady,
      setTime(s) { seek(s); if (ready) { resize(); draw(); } },
      setSpeed(degPerSec) { speed = degPerSec; },
      destroy() { dead = true; cancelAnimationFrame(raf); canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored); },
    };
  }

  window.MomenEarth = { mount };
})();
