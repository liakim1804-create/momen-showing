/* MOMEN 비행 정보 지구 — WebGL2, 외부 라이브러리 없음. 시작 화면 지구(momen-earth.js)와 같은 텍스처를 씀.
   먼저 momen-earth-data.js(텍스처)를 불러온 뒤:  MomenFlightGlobe.mount(canvas, { center: [x, y], radius, active })
   화면 좌표(1920×1080)의 정사영이라 지도 선 · 이름(d3.geoOrthographic)과 정확히 겹친다. 실패하면 null → 기존 2D 지도.
   색 · 빛 수식과 값은 Blender 씬 earth-3d/flight/build_flight_globe.py · params.json 과 같음. */
(() => {
  'use strict';
  const P = {"frame": [1920, 1080], "centerPx": [653.27, 718.74], "radiusPx": 826.61, "lon0": 64, "lat0": 44, "sunDir": [-0.66, 0.46, 0.34], "rimDir": [-0.5, 0.87, 0.0], "colors": {"navy": "#04070b", "ocean": "#060d19", "landLo": "#132133", "landHi": "#31465f", "cloudNight": "#364c68", "oceanDay": "#142e4b", "landDay": "#47607f", "cloudDay": "#b4c8de", "city": "#ffb866", "atmoCore": "#e4f0ff", "atmoMid": "#628fc4", "atmoFar": "#234168"}, "cityGain": 1.1, "atmoGain": 1.0, "dayMix": 0.46, "cloudNightMix": 0.42, "cloudDayMix": 0.6, "haloWide": 0.16, "cloudDriftDegPerSec": 0.11};

  const VERT = `#version 300 es
  void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

  const FRAG = `#version 300 es
  precision highp float;
  uniform vec2 uRes, uFrame, uCenter;
  uniform float uRadius, uLon0, uLat0, uDrift, uCityGain, uAtmoGain, uDayMix, uCloudNight, uCloudDayMix, uHaloWide;
  uniform vec3 uSun, uRim, uOcean, uLandLo, uLandHi, uCloudNightCol, uOceanDay, uLandDay, uCloudDay, uCity, uCore, uMid, uFar;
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
    vec2 q = vec2(px.x - uCenter.x, uCenter.y - px.y) / uRadius;
    float b = length(q);
    float aa = max(fwidth(b), 1e-6);
    float cover = clamp(0.5 - (b - 1.0) / aa, 0.0, 1.0);

    float bs = min(b, 0.999999);
    vec2 qs = q * (bs / max(b, 1e-6));
    vec3 N = vec3(qs, sqrt(1.0 - bs * bs));
    float qy = N.z * sin(uLat0) + N.y * cos(uLat0);
    float qz = N.z * cos(uLat0) - N.y * sin(uLat0);
    float u = (atan(N.x, qz) + uLon0) / (2.0 * PI) + 0.5;
    float v = asin(clamp(qy, -1.0, 1.0)) / PI + 0.5;

    float s = sampleSeamless(uSurf, u, v);
    float c = pow(sampleSeamless(uCloud, u + uDrift, v), 0.92);
    float L = sampleSeamless(uLights, u, v);

    float day = smoothstep(-0.12, 0.55, dot(N, uSun));
    float mu = clamp(N.z, 0.0, 1.0);
    float landm = smoothstep(0.12, 0.24, s);
    float landt = clamp((s - 0.26) / 0.6, 0.0, 1.0);

    vec3 night = mix(uOcean, mix(uLandLo, uLandHi, landt), landm);
    night = mix(night, uCloudNightCol, c * uCloudNight);
    vec3 lit = mix(uOceanDay, mix(uOcean, uLandDay, landt), landm);
    lit = mix(lit, uCloudDay, c * uCloudDayMix);
    vec3 col = mix(night, lit, day * uDayMix);
    col += uCity * (L * uCityGain * (1.0 - day) * (1.0 - c * 0.72));

    float rim = rimFactor(N);
    float f1 = pow(1.0 - mu, 2.6), f2 = pow(1.0 - mu, 9.0);
    col = mix(col, uMid, clamp(f1 * rim * 0.78 * uAtmoGain, 0.0, 1.0));
    col = mix(col, uCore, clamp(f2 * rim * 0.95 * uAtmoGain, 0.0, 1.0));
    col = min(col, vec3(1.0));

    float h = max(b - 1.0, 0.0);
    float inten = exp(-h / 0.0045) * 0.72 + exp(-h / 0.020) * 0.30 + exp(-h / 0.075) * uHaloWide;
    inten *= (1.0 - smoothstep(0.07, 0.15, h)) * rimFactor(vec3(q / max(b, 1e-6), 0.0)) * uAtmoGain;
    vec3 hc = mix(uCore, uMid, smoothstep(0.001, 0.012, h));
    hc = mix(hc, uFar, smoothstep(0.012, 0.06, h));
    vec3 halo = hc * clamp(inten, 0.0, 1.0);

    float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    float haloA = max(halo.r, max(halo.g, halo.b));
    vec4 o = mix(vec4(halo, haloA), vec4(col, 1.0), cover);
    outColor = vec4(clamp(o.rgb + dither * o.a, 0.0, 1.0), o.a);
  }`;

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const norm = (v) => { const n = Math.hypot(...v); return v.map((c) => c / n); };

  function mount(canvas, opts = {}) {
    const data = window.MOMEN_EARTH_DATA;
    if (!canvas || !data) return null;
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;
    const view = { center: opts.center || P.centerPx, radius: opts.radius || P.radiusPx, lon0: opts.lon0 ?? P.lon0, lat0: opts.lat0 ?? P.lat0 };
    const isActive = opts.active || (() => true);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let U, ready = false, images = null, last = 0;
    const t0 = performance.now();

    const compile = (prog, type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    };

    const init = () => {
      const prog = gl.createProgram();
      compile(prog, gl.VERTEX_SHADER, VERT); compile(prog, gl.FRAGMENT_SHADER, FRAG);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      U = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(prog, k))) });
      const f = (k, ...v) => gl[`uniform${v.length}f`](U[k], ...v);
      const rad = Math.PI / 180;
      f('uFrame', ...P.frame); applyView();
      f('uCityGain', P.cityGain); f('uAtmoGain', P.atmoGain); f('uDayMix', P.dayMix);
      f('uCloudNight', P.cloudNightMix); f('uCloudDayMix', P.cloudDayMix); f('uHaloWide', P.haloWide);
      f('uSun', ...norm(P.sunDir)); f('uRim', ...norm(P.rimDir));
      const C = P.colors;
      Object.entries({ uOcean: C.ocean, uLandLo: C.landLo, uLandHi: C.landHi, uCloudNightCol: C.cloudNight,
        uOceanDay: C.oceanDay, uLandDay: C.landDay, uCloudDay: C.cloudDay, uCity: C.city, uCore: C.atmoCore, uMid: C.atmoMid, uFar: C.atmoFar })
        .forEach(([k, v]) => f(k, ...hex(v)));
    };

    const applyView = () => {
      const rad = Math.PI / 180;
      gl.uniform2f(U.uCenter, ...view.center); gl.uniform1f(U.uRadius, view.radius);
      gl.uniform1f(U.uLon0, view.lon0 * rad); gl.uniform1f(U.uLat0, view.lat0 * rad);
    };

    const upload = () => {
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      ['uSurf', 'uCloud', 'uLights'].forEach((name, i) => {
        let src = images[i];
        if (src.width > max) {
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
      ready = true;
    };

    const draw = (now) => {
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      const w = Math.min(3840, Math.round(r.width * Math.min(devicePixelRatio || 1, 2))), h = Math.round(w * P.frame[1] / P.frame[0]);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uDrift, reduce ? 0 : -((now - t0) / 1000 * P.cloudDriftDegPerSec / 360) % 1);   // 구름만 천천히 흐름 (지도 위치는 고정)
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = (now) => {
      requestAnimationFrame(loop);
      if (!ready || !isActive() || now - last < 100) return;
      last = now; draw(now);
    };

    try { init(); } catch (e) { console.warn('MomenFlightGlobe:', e.message); return null; }
    Promise.all(['surface', 'clouds', 'lights'].map((k) => new Promise((ok, fail) => {
      const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = data.textures[k];
    }))).then((list) => { images = list; upload(); draw(performance.now()); canvas.classList.add('is-ready'); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { init(); upload(); });
    requestAnimationFrame(loop);
    /* 손으로 돌리거나 확대할 때: 값만 바꾸고 바로 다시 그림 */
    const setView = (next) => { Object.assign(view, next); applyView(); if (ready) draw(performance.now()); };
    return { canvas, setView };
  }

  window.MomenFlightGlobe = { mount };
})();
