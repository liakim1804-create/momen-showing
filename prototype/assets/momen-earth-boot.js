/* MOMEN 3D 지구를 온보딩에 연결 — momen-earth-data.js · momen-earth.js 다음에 불러온다. */
(() => {
  const before = document.getElementById('ob-globe');
  if (!before || !window.MomenEarth) return;
  const style = document.createElement('style');
  style.textContent = `
  #onboarding .ob-earth3d { left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none; opacity: 0; transition: opacity .8s ease; }
  #onboarding .ob-earth3d.is-ready { opacity: 1; }
  /* 3D 지구가 준비되면 기존 사진 · 2D 흐름 캔버스는 숨기고 딤드를 얕게 */
  #onboarding:has(.ob-earth3d.is-ready) .ob-earth,
  #onboarding:has(.ob-earth3d.is-ready) .ob-globe { visibility: hidden; }
  #onboarding:has(.ob-earth3d.is-ready) .ob-shade {
    background:
      linear-gradient(180deg, rgb(4,7,11) 0%, rgba(4,7,11,.7) 28%, rgba(4,7,11,0) 46%),
      linear-gradient(180deg, rgba(4,6,9,0) 78%, rgba(4,6,9,.85) 100%);
  }
  `;
  document.head.append(style);
  const cvs = Object.assign(document.createElement('canvas'), { className: 'abs ob-earth3d', id: 'ob-earth3d', width: 1920, height: 1080 });
  cvs.setAttribute('aria-hidden', 'true');
  before.after(cvs);   // 딤드(.ob-shade) 아래, 글 · 버튼 아래
  MomenEarth.mount(cvs, { opaque: true, active: () => document.getElementById('onboarding').classList.contains('is-active') });
})();
