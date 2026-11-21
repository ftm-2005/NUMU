/**
 * The Karak Shop Office in 3D (Three.js).
 *
 * Built entirely in code: geometry, lights and canvas-painted textures (wood, rug, Arabic geometric
 * wall pattern, the West Bay skyline). Clickable things glow on hover; clicking flies the camera
 * in. The game logic stays in escape.js; this file only draws and reports picks.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const HOME = { pos: new THREE.Vector3(.22, 1.5, 2.85), target: new THREE.Vector3(.22, 1.12, -1.7) };

/* ------------------------------------------------------------------ painted textures */

function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

const paint = {
  wood(ctx, w, h, base = '#8a5a33') {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      ctx.strokeStyle = `rgba(${rnd() > .5 ? '60,35,15' : '170,120,75'},${0.05 + rnd() * 0.08})`;
      ctx.lineWidth = 1 + rnd() * 2;
      const y = rnd() * h; ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 40) ctx.lineTo(x, y + Math.sin(x / 90 + i) * 3);
      ctx.stroke();
    }
  },
  floor(ctx, w, h) {
    paint.wood(ctx, w, h, '#a8764a');
    ctx.strokeStyle = 'rgba(50,28,12,.45)'; ctx.lineWidth = 3;
    for (let y = 0; y < h; y += h / 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let r = 0; r < 8; r++) for (let k = 0; k < 3; k++) {
      const x = ((r * 197) % w) + k * w / 3; ctx.beginPath(); ctx.moveTo(x % w, r * h / 8); ctx.lineTo(x % w, (r + 1) * h / 8); ctx.stroke();
    }
  },
  wall(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f3e4c6'); g.addColorStop(1, '#ead6b0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // faint eight-point star lattice
    ctx.strokeStyle = 'rgba(160,120,70,.13)'; ctx.lineWidth = 2;
    const s = 64;
    for (let y = s / 2; y < h; y += s) for (let x = s / 2; x < w; x += s) {
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (Math.PI / 8) * k, r = k % 2 ? s * .2 : s * .36;
        ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath(); ctx.stroke();
    }
  },
  rug(ctx, w, h) {
    ctx.fillStyle = '#7a1f2b'; ctx.fillRect(0, 0, w, h);
    const band = (m, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(m, m, w - 2 * m, h - 2 * m); };
    band(18, '#e2b45c', 10); band(44, '#1e2a52', 26); band(72, '#e2b45c', 4);
    ctx.fillStyle = '#1e2a52';
    ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * .22, h * .3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e2b45c'; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = '#e2b45c';
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * w * .12, h / 2 + Math.sin(a) * h * .16, 10, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#c94a3c'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 26, 0, 7); ctx.fill();
    for (let i = 0; i < 3000; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * .06})`; ctx.fillRect(rnd() * w, rnd() * h, 2, 2); }
  },
  skyline(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#152a4a'); g.addColorStop(.55, '#3f5585'); g.addColorStop(.8, '#d98c6a'); g.addColorStop(1, '#f2b77a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 40; i++) ctx.fillRect(rnd() * w, rnd() * h * .35, 1.5, 1.5);
    const towers = [[.04, .5, .08], [.13, .36, .07], [.21, .22, .06, 'torch'], [.3, .42, .09], [.41, .18, .07, 'spire'], [.5, .32, .08],
      [.6, .25, .06, 'tornado'], [.69, .4, .08], [.79, .3, .07], [.88, .46, .09]];
    for (const [x, top, tw, kind] of towers) {
      const X = x * w, Y = top * h, TW = tw * w;
      ctx.fillStyle = '#101c33';
      if (kind === 'torch') { ctx.beginPath(); ctx.moveTo(X, h); ctx.lineTo(X + TW * .2, Y + 20); ctx.quadraticCurveTo(X + TW / 2, Y - 30, X + TW * .8, Y + 20); ctx.lineTo(X + TW, h); ctx.fill(); }
      else if (kind === 'spire') { ctx.beginPath(); ctx.moveTo(X, h); ctx.lineTo(X, Y + 40); ctx.lineTo(X + TW / 2, Y - 40); ctx.lineTo(X + TW, Y + 40); ctx.lineTo(X + TW, h); ctx.fill(); }
      else if (kind === 'tornado') { ctx.beginPath(); ctx.moveTo(X, h); ctx.bezierCurveTo(X - 10, Y + 100, X + 10, Y + 30, X + TW * .1, Y); ctx.lineTo(X + TW * .9, Y); ctx.bezierCurveTo(X + TW - 10, Y + 30, X + TW + 10, Y + 100, X + TW, h); ctx.fill(); }
      else ctx.fillRect(X, Y, TW, h - Y);
      for (let wy = Y + 18; wy < h - 6; wy += 13) for (let wx = X + 6; wx < X + TW - 6; wx += 10) {
        if (rnd() < .38) { ctx.fillStyle = rnd() < .8 ? '#ffd88a' : '#9fd8ff'; ctx.fillRect(wx, wy, 4, 6); }
      }
    }
    ctx.fillStyle = '#0d1a2e'; ctx.fillRect(0, h * .94, w, h * .06);
    for (let i = 0; i < 26; i++) { ctx.fillStyle = 'rgba(255,214,140,.7)'; ctx.fillRect(rnd() * w, h * .95, 6, 2); }
  },
  screen(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0e3b2c'); g.addColorStop(1, '#0a2a21');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2ef5c0'; ctx.fillRect(18, 16, 90, 10);
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(18, 34, 140, 6); ctx.fillRect(18, 46, 110, 6);
    ctx.strokeStyle = '#2ef5c0'; ctx.lineWidth = 5; ctx.beginPath();
    [[20, 150], [70, 120], [110, 132], [160, 90], [210, 100], [262, 60], [300, 70]].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.stroke();
    ctx.fillStyle = 'rgba(46,245,192,.15)'; ctx.fillRect(18, 170, 280, 8);
  },
  phone(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2b4fd9'); g.addColorStop(1, '#122a7a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.roundRect(10, 30 + i * 46, w - 20, 36, 8); ctx.fill(); }
    ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(w - 22, 120, 9, 0, 7); ctx.fill();
  },
  paper(ctx, w, h) {
    ctx.fillStyle = '#fbfaf5'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d2a47'; ctx.fillRect(20, 22, w * .55, 10);
    ctx.fillStyle = 'rgba(29,42,71,.35)';
    for (let y = 56; y < h - 20; y += 22) ctx.fillRect(20, y, (y / 22) % 3 ? w - 40 : w * .6, 5);
  },
  calendar(ctx, w, h, month) {
    ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d8433f'; ctx.fillRect(0, 0, w, h * .2);
    ctx.fillStyle = '#fff'; ctx.font = `800 ${h * .085}px Figtree, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(month, w / 2, h * .1);
    ctx.fillStyle = '#e9e1d0';
    for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) ctx.fillRect(14 + c * (w - 28) / 7, h * .26 + r * h * .13, (w - 28) / 7 - 6, h * .1);
    ctx.save(); ctx.translate(w * .64, h * .66); ctx.rotate(.08);
    ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(-w * .22 + 4, -h * .15 + 5, w * .44, h * .3);
    ctx.fillStyle = '#ffe36e'; ctx.fillRect(-w * .22, -h * .15, w * .44, h * .3);
    ctx.fillStyle = 'rgba(60,40,0,.55)'; for (let i = 0; i < 3; i++) ctx.fillRect(-w * .18, -h * .09 + i * h * .07, w * (.3 - i * .05), 5);
    ctx.restore();
  },
  sign(ctx, w, h, text, rtl) {
    ctx.fillStyle = '#1d6e48'; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 26); ctx.fill();
    ctx.strokeStyle = '#e7c36a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(10, 10, w - 20, h - 20, 18); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = rtl ? `700 ${h * .42}px "Noto Kufi Arabic", Arial` : `900 ${h * .46}px Nunito, Arial, sans-serif`;
    ctx.fillText(text, w / 2, h * .54);
  },
  glow(ctx, w, h) {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  },
  check(ctx, w, h) {
    ctx.fillStyle = '#1d8a50'; ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2 - 4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = w * .12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(w * .28, h * .52); ctx.lineTo(w * .44, h * .68); ctx.lineTo(w * .74, h * .34); ctx.stroke();
  },
};

/* ------------------------------------------------------------------ the scene */

export function supports3D() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createOffice3D(host, { onPick = () => {}, onHover = () => {}, lang = 'en' } = {}) {
  const small = Math.min(host.clientWidth || 800, window.innerWidth) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'er-canvas';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2a2420');
  scene.fog = new THREE.Fog('#2a2420', 9, 16);
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 50);
  camera.position.copy(HOME.pos);
  const lookAt = HOME.target.clone();

  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, metalness: 0, ...extra });
  const brass = std('#c9a050', { metalness: .85, roughness: .32 });
  const steel = std('#4d5560', { metalness: .7, roughness: .38 });
  const box = (w, h, d, mat, x, y, z, parent = scene) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };

  /* ---- room ---- */
  const floorTex = tex(1024, 1024, paint.floor, [3, 2]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 6), std('#ffffff', { map: floorTex, roughness: .55 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.3), std('#ffffff', { map: tex(1024, 660, paint.rug), roughness: .95 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(-.1, .006, .1); rug.receiveShadow = true; scene.add(rug);

  const wallTex = tex(1024, 512, paint.wall, [3, 1.2]);
  const wallMat = std('#ffffff', { map: wallTex, roughness: .9 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.2), wallMat); back.position.set(0, 1.6, -2.5); back.receiveShadow = true; scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.2), wallMat); left.position.set(-4.5, 1.6, 0.5); left.rotation.y = Math.PI / 2; left.receiveShadow = true; scene.add(left);
  const right = left.clone(); right.position.x = 4.5; right.rotation.y = -Math.PI / 2; scene.add(right);
  box(9, .14, .06, std('#c9a77a'), 0, .07, -2.47);                    // skirting
  box(9, .05, .05, std('#d9bd8f'), 0, .95, -2.47);                    // dado rail
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(9, 6), std('#f1e4cc')); ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 3.2; scene.add(ceiling);

  /* ---- hotspots registry ---- */
  const spots = {};
  function spot(id, group, view, hit) {
    group.userData.hs = id;
    const mats = [];
    group.traverse(o => {
      if (o.isMesh && o.material?.isMeshStandardMaterial) { o.material = o.material.clone(); mats.push(o.material); }
    });
    const hb = new THREE.Mesh(new THREE.BoxGeometry(...hit.size), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hb.position.set(...hit.pos); hb.userData.hs = id; scene.add(hb);
    spots[id] = { group, mats, view, hb, glow: 0, target: 0 };
  }

  /* ---- window + skyline ---- */
  const win = new THREE.Group(); scene.add(win);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.45), new THREE.MeshBasicMaterial({ map: tex(1400, 966, paint.skyline), toneMapped: false }));
  sky.position.set(-2.35, 1.78, -2.49); win.add(sky);
  const frameMat = std('#6b4a2e', { roughness: .6 });
  box(2.3, .1, .14, frameMat, -2.35, 2.55, -2.44, win); box(2.3, .12, .2, frameMat, -2.35, 1.02, -2.4, win);
  box(.1, 1.6, .14, frameMat, -3.45, 1.78, -2.44, win); box(.1, 1.6, .14, frameMat, -1.25, 1.78, -2.44, win);
  box(.05, 1.45, .06, frameMat, -2.35, 1.78, -2.45, win); box(2.1, .05, .06, frameMat, -2.35, 1.95, -2.45, win);

  /* ---- calendar ---- */
  const calTex = tex(512, 640, (c, w, h) => paint.calendar(c, w, h, lang === 'ar' ? 'نوفمبر 2026' : 'NOVEMBER 2026'));
  const cal = new THREE.Group();
  box(.5, .62, .012, std('#ffffff', { map: calTex, roughness: .85 }), 0, 0, 0, cal);
  const pin = new THREE.Mesh(new THREE.SphereGeometry(.018, 12, 12), std('#d8433f')); pin.position.set(0, .3, .02); cal.add(pin);
  cal.position.set(-.72, 1.98, -2.485); scene.add(cal);
  spot('calendar', cal, { pos: [-.72, 1.95, -1.25], target: [-.72, 1.95, -2.5] }, { size: [.6, .72, .2], pos: [-.72, 1.98, -2.4] });

  /* ---- noticeboard with the board's letter ---- */
  const board = new THREE.Group();
  box(1.15, .82, .04, std('#c48e57', { roughness: .95 }), 0, 0, 0, board);
  box(1.23, .06, .06, frameMat, 0, .43, .01, board); box(1.23, .06, .06, frameMat, 0, -.43, .01, board);
  box(.06, .9, .06, frameMat, -.6, 0, .01, board); box(.06, .9, .06, frameMat, .6, 0, .01, board);
  const note = (w, h, col, x, y, r) => { const m = box(w, h, .004, std(col, { roughness: .9 }), x, y, .025, board); m.rotation.z = r; return m; };
  note(.24, .2, '#fff6d8', -.38, .2, -.06); note(.22, .18, '#bfe4ff', .38, .22, .07); note(.2, .2, '#ffd1dc', .36, -.2, -.05);
  const env = box(.34, .24, .006, std('#fbfaf5', { roughness: .8 }), -.04, -.05, .03, board); env.rotation.z = .03;
  const flap = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.17, .12, 0), new THREE.Vector3(.17, .12, 0), new THREE.Vector3(0, -.02, 0)]), std('#e6e1d3', { side: THREE.DoubleSide }));
  flap.geometry.setIndex([0, 1, 2]); flap.geometry.computeVertexNormals(); flap.position.set(-.04, -.05, .035); board.add(flap);
  [[-.04, .08, '#d8433f'], [-.38, .29, '#2b5fd9'], [.38, .3, '#1d8a50'], [.36, -.11, '#df8209']].forEach(([x, y, c]) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(.02, 12, 12), std(c, { roughness: .4 })); p.position.set(x, y, .05); board.add(p);
  });
  board.position.set(.58, 1.95, -2.47); scene.add(board);
  spot('board', board, { pos: [.58, 1.9, -1.0], target: [.58, 1.92, -2.5] }, { size: [1.25, .9, .2], pos: [.58, 1.95, -2.4] });

  /* ---- sign + door ---- */
  const signTex = tex(640, 160, (c, w, h) => paint.sign(c, w, h, lang === 'ar' ? 'شركة الكرك' : 'Karak Co.', lang === 'ar'));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(.95, .24), new THREE.MeshStandardMaterial({ map: signTex, roughness: .5, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: .25 }));
  sign.position.set(2.95, 2.62, -2.48); scene.add(sign);

  const doorPivot = new THREE.Group(); doorPivot.position.set(2.45, 0, -2.44); scene.add(doorPivot);
  const doorMat = std('#ffffff', { map: tex(512, 1024, (c, w, h) => paint.wood(c, w, h, '#6e4426')), roughness: .55 });
  const door = new THREE.Group(); doorPivot.add(door);
  box(1.0, 2.2, .07, doorMat, .5, 1.1, 0, door);
  box(.78, .82, .02, std('#5c381d', { roughness: .6 }), .5, 1.62, .04, door); box(.78, .86, .02, std('#5c381d', { roughness: .6 }), .5, .62, .04, door);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .16, 16), brass); handle.rotation.z = Math.PI / 2; handle.position.set(.86, 1.08, .09); door.add(handle);
  const pad = box(.12, .18, .03, std('#22262d', { roughness: .4 }), .86, 1.3, .06, door);
  const led = new THREE.Mesh(new THREE.SphereGeometry(.014, 12, 12), new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false })); led.position.set(.86, 1.37, .085); door.add(led);
  const frameD = std('#4a2e18'); box(.08, 2.3, .12, frameD, 2.41, 1.15, -2.44); box(.08, 2.3, .12, frameD, 3.49, 1.15, -2.44); box(1.16, .08, .12, frameD, 2.95, 2.27, -2.44);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.2), new THREE.MeshBasicMaterial({ color: '#fff2c8', toneMapped: false })); outside.position.set(2.95, 1.1, -2.495); scene.add(outside);
  spot('door', door, { pos: [2.6, 1.45, -.2], target: [2.95, 1.2, -2.5] }, { size: [1.1, 2.3, .3], pos: [2.95, 1.12, -2.38] });

  /* ---- desk ---- */
  const deskMat = std('#ffffff', { map: tex(1024, 512, (c, w, h) => paint.wood(c, w, h, '#7c4f2c')), roughness: .5 });
  box(2.4, .07, .95, deskMat, -.35, .8, -1.92);
  box(2.3, .66, .05, deskMat, -.35, .44, -1.47);
  box(.06, .76, .9, deskMat, -1.52, .4, -1.92); box(.06, .76, .9, deskMat, .82, .4, -1.92);
  const drawer = new THREE.Group();
  box(.62, .2, .04, deskMat, 0, 0, 0, drawer);
  const dh = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, .2, 12), brass); dh.rotation.z = Math.PI / 2; dh.position.set(0, 0, .04); drawer.add(dh);
  drawer.position.set(.42, .62, -1.43); scene.add(drawer);
  box(.62, .2, .04, deskMat, .42, .36, -1.43);
  const dh2 = dh.clone(); dh2.position.set(.42, .36, -1.39); scene.add(dh2);
  spot('drawer', drawer, { pos: [.42, 1.0, -.45], target: [.42, .58, -1.45] }, { size: [.68, .26, .2], pos: [.42, .62, -1.38] });

  /* ---- laptop ---- */
  const laptop = new THREE.Group();
  box(.46, .022, .32, std('#c4ccd6', { metalness: .6, roughness: .35 }), 0, 0, 0, laptop);
  const lid = new THREE.Group(); lid.position.set(0, .011, -.16); lid.rotation.x = -0.32; laptop.add(lid);
  box(.46, .3, .014, std('#b9c2cd', { metalness: .6, roughness: .35 }), 0, .15, 0, lid);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.42, .26), new THREE.MeshBasicMaterial({ map: tex(320, 200, paint.screen), toneMapped: false }));
  scr.position.set(0, .15, .008); lid.add(scr);
  laptop.position.set(-.82, .845, -1.88); laptop.rotation.y = .12; scene.add(laptop);
  spot('laptop', laptop, { pos: [-.78, 1.18, -1.2], target: [-.82, .98, -2.0] }, { size: [.55, .4, .45], pos: [-.82, 1.0, -1.88] });

  /* ---- clipboard ---- */
  const clip = new THREE.Group();
  box(.25, .012, .34, std('#a06a3c', { roughness: .6 }), 0, 0, 0, clip);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(.21, .28), std('#ffffff', { map: tex(256, 340, paint.paper), roughness: .9 }));
  sheet.rotation.x = -Math.PI / 2; sheet.position.set(0, .008, .02); clip.add(sheet);
  box(.1, .02, .04, steel, 0, .012, -.15, clip);
  clip.position.set(-.22, .84, -1.78); clip.rotation.y = -.22; scene.add(clip);
  spot('clipboard', clip, { pos: [-.2, 1.42, -1.28], target: [-.22, .84, -1.8] }, { size: [.32, .12, .4], pos: [-.22, .86, -1.78] });

  /* ---- karak cup ---- */
  const cup = new THREE.Group();
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(.09, .07, .012, 32), std('#f4efe6', { roughness: .3 })); cup.add(saucer);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(.045, .036, .1, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .05, transmission: .9, thickness: .01, transparent: true, opacity: .5, side: THREE.DoubleSide }));
  glass.position.y = .056; cup.add(glass);
  const tea = new THREE.Mesh(new THREE.CylinderGeometry(.042, .035, .08, 32), std('#b9773a', { roughness: .3 })); tea.position.y = .046; cup.add(tea);
  cup.position.set(.12, .84, -1.72); scene.add(cup);
  spot('karak', cup, { pos: [.12, 1.12, -1.35], target: [.12, .88, -1.72] }, { size: [.2, .24, .2], pos: [.12, .92, -1.72] });
  const steamTex = tex(64, 64, paint.glow);
  const steam = Array.from({ length: 6 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }));
    s.userData.phase = i / 6; scene.add(s); return s;
  });

  /* ---- phone ---- */
  const phone = new THREE.Group();
  box(.085, .01, .17, std('#1b1f27', { roughness: .3, metalness: .3 }), 0, 0, 0, phone);
  const pscr = new THREE.Mesh(new THREE.PlaneGeometry(.075, .155), new THREE.MeshBasicMaterial({ map: tex(140, 280, paint.phone), toneMapped: false }));
  pscr.rotation.x = -Math.PI / 2; pscr.position.y = .0055; phone.add(pscr);
  phone.position.set(.38, .84, -1.72); phone.rotation.y = -.35; scene.add(phone);
  const ping = new THREE.PointLight('#5c8cff', 0, .4, 2); ping.position.set(.38, .9, -1.72); scene.add(ping);
  spot('phone', phone, { pos: [.36, 1.12, -1.38], target: [.38, .84, -1.74] }, { size: [.16, .1, .24], pos: [.38, .86, -1.72] });

  /* ---- lamp ---- */
  const lamp = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, .025, 24), brass); lamp.add(base);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .42, 12), brass); arm.position.set(0, .21, -.02); arm.rotation.x = -.15; lamp.add(arm);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.12, .16, 32, 1, true), std('#1f5a3e', { side: THREE.DoubleSide, roughness: .5 }));
  shade.position.set(0, .43, .05); shade.rotation.x = -.5; lamp.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.022, 16, 16), new THREE.MeshBasicMaterial({ color: '#ffe2a0' })); bulb.position.set(0, .39, .09); lamp.add(bulb);
  lamp.position.set(.62, .84, -2.15); scene.add(lamp);

  /* ---- safe ---- */
  const safe = new THREE.Group();
  box(.56, .62, .52, std('#3e454f', { metalness: .55, roughness: .45 }), 0, .31, 0, safe);
  const safeDoorPivot = new THREE.Group(); safeDoorPivot.position.set(-.24, .31, .27); safe.add(safeDoorPivot);
  const safeDoor = new THREE.Group(); safeDoorPivot.add(safeDoor);
  box(.48, .54, .04, std('#59616d', { metalness: .6, roughness: .4 }), .24, 0, 0, safeDoor);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .03, 32), std('#a8b0ba', { metalness: .8, roughness: .3 })); dial.rotation.x = Math.PI / 2; dial.position.set(.24, .08, .035); safeDoor.add(dial);
  box(.16, .09, .015, std('#15181d', { roughness: .3 }), .24, -.13, .03, safeDoor);
  const safeLed = new THREE.Mesh(new THREE.SphereGeometry(.012, 12, 12), new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false })); safeLed.position.set(.37, -.13, .04); safeDoor.add(safeLed);
  const keyMesh = new THREE.Group();
  const bow = new THREE.Mesh(new THREE.TorusGeometry(.03, .009, 12, 24), brass); keyMesh.add(bow);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(.11, .012, .006), brass); blade.position.x = .08; keyMesh.add(blade);
  keyMesh.position.set(0, .3, .05); keyMesh.visible = false; safe.add(keyMesh);
  safe.position.set(1.32, 0, -1.95); safe.rotation.y = -.25; scene.add(safe);
  spot('safe', safe, { pos: [1.15, .95, -.75], target: [1.32, .35, -1.95] }, { size: [.66, .72, .62], pos: [1.32, .34, -1.9] });

  /* ---- plant ---- */
  const plant = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(.24, .18, .42, 24), std('#d9c3a0', { roughness: .8 })); pot.position.y = .21; plant.add(pot);
  const leafMat = std('#2f7d53', { roughness: .6, side: THREE.DoubleSide });
  for (let i = 0; i < 11; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 8), leafMat);
    leaf.scale.set(.35, 1.6 + rnd() * .8, .12);
    const a = (i / 11) * Math.PI * 2; leaf.position.set(Math.cos(a) * .1, .7 + rnd() * .2, Math.sin(a) * .1);
    leaf.rotation.set(Math.sin(a) * .5, a, Math.cos(a) * .5); leaf.castShadow = true; plant.add(leaf);
  }
  plant.position.set(-3.7, 0, -1.9); scene.add(plant);

  /* ---- lights ---- */
  scene.add(new THREE.HemisphereLight('#fff0d8', '#4a3826', .85));
  const duskLight = new THREE.DirectionalLight('#9ab6ff', 1.1); duskLight.position.set(-3.5, 3, 2); duskLight.castShadow = true;
  duskLight.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); duskLight.shadow.camera.left = -5; duskLight.shadow.camera.right = 5; duskLight.shadow.camera.top = 4; duskLight.shadow.camera.bottom = -2; duskLight.shadow.bias = -.0005;
  scene.add(duskLight);
  const lampLight = new THREE.PointLight('#ffc77a', 2.6, 5, 1.8); lampLight.position.set(.62, 1.3, -1.95); lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -.002; scene.add(lampLight);
  const ceilingLight = new THREE.PointLight('#fff0d6', 5, 10, 1.5); ceilingLight.position.set(0, 3, 0); scene.add(ceilingLight);
  const windowGlow = new THREE.SpotLight('#ffb27a', 4, 6, .9, .7, 1.4); windowGlow.position.set(-2.35, 1.8, -2.3); windowGlow.target.position.set(-1.6, .8, 0); scene.add(windowGlow, windowGlow.target);
  const doorLight = new THREE.PointLight('#ffe7b0', 0, 4, 1.5); doorLight.position.set(2.95, 1.2, -2.2); scene.add(doorLight);

  /* ---- done markers ---- */
  const checkTex = tex(128, 128, paint.check);
  const markers = {};
  const markerAt = { calendar: [-.72, 2.38, -2.4], board: [.58, 2.45, -2.4], drawer: [.42, .82, -1.38], laptop: [-.82, 1.36, -1.9], clipboard: [-.22, 1.02, -1.78], phone: [.38, .98, -1.72], safe: [1.32, .82, -1.9] };
  for (const [id, p] of Object.entries(markerAt)) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: checkTex, depthTest: false, transparent: true }));
    s.scale.set(.11, .11, 1); s.position.set(...p); s.visible = false; s.renderOrder = 10; scene.add(s); markers[id] = s;
  }

  /* ---- post-processing ---- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .32, .4, .9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---- camera moves ---- */
  const cam = { from: null, to: null, t: 1, dur: .9 };
  function flyTo(pos, target, dur = .9) {
    cam.from = { pos: camera.position.clone(), target: lookAt.clone() };
    cam.to = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) };
    cam.t = 0; cam.dur = dur;
  }
  const easeIO = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* ---- picking ---- */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), mouse = { x: 0, y: 0 };
  let hovered = null, focused = null, enabled = true;
  const hitboxes = Object.values(spots).map(s => s.hb);
  function pickAt(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    return ray.intersectObjects(hitboxes, false)[0]?.object.userData.hs || null;
  }
  renderer.domElement.addEventListener('pointermove', ev => {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.x = ((ev.clientX - r.left) / r.width) * 2 - 1; mouse.y = ((ev.clientY - r.top) / r.height) * 2 - 1;
    const id = enabled && !focused ? pickAt(ev) : null;
    if (id !== hovered) { hovered = id; renderer.domElement.style.cursor = id ? 'pointer' : ''; onHover(id, ev); }
    else if (id) onHover(id, ev);
  });
  renderer.domElement.addEventListener('pointerleave', () => { hovered = null; onHover(null); });
  renderer.domElement.addEventListener('click', ev => { if (!enabled || focused) return; const id = pickAt(ev); if (id) onPick(id); });

  /* ---- animation ---- */
  const state = { safeOpen: 0, safeTarget: 0, doorOpen: 0, doorTarget: 0, key: false };
  const clock = new THREE.Clock();
  let raf = 0, running = false;
  function frame() {
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
    if (cam.t < 1) {
      cam.t = Math.min(1, cam.t + dt / cam.dur); const k = easeIO(cam.t);
      camera.position.lerpVectors(cam.from.pos, cam.to.pos, k); lookAt.lerpVectors(cam.from.target, cam.to.target, k);
    } else if (!focused) {
      // gentle parallax with the mouse while looking around the room
      camera.position.x += ((HOME.pos.x + mouse.x * .18) - camera.position.x) * .04;
      camera.position.y += ((HOME.pos.y - mouse.y * .08) - camera.position.y) * .04;
    }
    camera.lookAt(lookAt);
    for (const [id, s] of Object.entries(spots)) {
      s.target = id === hovered ? 1 : 0;
      s.glow += (s.target - s.glow) * .18;
      const v = s.glow * (.32 + Math.sin(t * 5) * .06);
      for (const m of s.mats) { m.emissive.set('#ffcf6b'); m.emissiveIntensity = v; }
    }
    steam.forEach(s => {
      const p = (t * .35 + s.userData.phase) % 1;
      s.position.set(.12 + Math.sin(p * 6 + s.userData.phase * 9) * .02, .93 + p * .22, -1.72);
      s.scale.setScalar(.04 + p * .09); s.material.opacity = Math.sin(p * Math.PI) * .32;
    });
    ping.intensity = (Math.sin(t * 3.2) > .6 ? .25 : 0);
    lampLight.intensity = 2.6 + Math.sin(t * 7.3) * .08 + Math.sin(t * 13.1) * .05;
    state.safeOpen += (state.safeTarget - state.safeOpen) * .06; safeDoorPivot.rotation.y = -state.safeOpen * 1.9;
    keyMesh.visible = state.safeOpen > .3 && !state.key; keyMesh.rotation.y = t * 1.5; keyMesh.position.y = .3 + Math.sin(t * 2) * .02;
    state.doorOpen += (state.doorTarget - state.doorOpen) * .035; doorPivot.rotation.y = state.doorOpen * 1.45;
    doorLight.intensity = state.doorOpen * 12;
    composer.render();
    if (running) raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = host.clientWidth || 800, h = host.clientHeight || 450;
    renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
    camera.aspect = w / h;
    // keep the desktop width of view on narrower screens (the door and sign stay in shot)
    camera.fov = Math.min(62, Math.max(42, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) * 1.75 / camera.aspect))));
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(host);
  resize();

  return {
    start() { if (!running) { running = true; clock.getDelta(); raf = requestAnimationFrame(frame); } },
    stop() { running = false; cancelAnimationFrame(raf); },
    focus(id) { const s = spots[id]; if (!s) return 0; focused = id; hovered = null; onHover(null); flyTo(s.view.pos, s.view.target); return 900; },
    reset() { focused = null; flyTo([HOME.pos.x, HOME.pos.y, HOME.pos.z], [HOME.target.x, HOME.target.y, HOME.target.z], .8); },
    setEnabled(v) { enabled = v; if (!v) { hovered = null; onHover(null); renderer.domElement.style.cursor = ''; } },
    update({ done = {}, key = false, safe = false }) {
      for (const [id, s] of Object.entries(markers)) s.visible = !!done[id];
      led.material.color.set(key ? '#2ef5c0' : '#ff3b3b');
      safeLed.material.color.set(safe ? '#2ef5c0' : '#ff3b3b');
      state.safeTarget = safe ? 1 : 0; state.key = key;
    },
    openDoor() { state.doorTarget = 1; flyTo([2.7, 1.5, .3], [2.95, 1.2, -2.6], 1.6); focused = 'door'; },
    resetDoor() { state.doorTarget = 0; state.doorOpen = 0; },
    setLang(l) {
      paint.sign(signTex.image.getContext('2d'), 640, 160, l === 'ar' ? 'شركة الكرك' : 'Karak Co.', l === 'ar'); signTex.needsUpdate = true;
      paint.calendar(calTex.image.getContext('2d'), 512, 640, l === 'ar' ? 'نوفمبر 2026' : 'NOVEMBER 2026'); calTex.needsUpdate = true;
    },
    element: renderer.domElement,
  };
}
