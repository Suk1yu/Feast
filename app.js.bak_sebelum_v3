import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const V = a => new THREE.Vector3(...a);
const TIERS = {
  rendah: {pr: .75, glb: 'denah_rendah.glb', floor: 'lantai_1024.ktx2', mat: 'lambert', shadow: false},
  sedang: {pr: 1, glb: 'denah_sedang.glb', floor: 'lantai_2048.ktx2', mat: 'lambert', shadow: true, sm: 1024},
  tinggi: {pr: Math.min(devicePixelRatio, 2), glb: 'denah_tinggi.glb', floor: 'lantai_4096.ktx2', mat: 'std', shadow: true, sm: 2048}
};
const ORDER = ['rendah', 'sedang', 'tinggi'];
const RENDAH_TERANG = .95;
const FL = {x0: -66.8, x1: 67.2, z0: -37.6, z1: 38.4};
const store = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }};

let renderer;
try {
  if (!document.createElement('canvas').getContext('webgl2')) throw 0;
  renderer = new THREE.WebGLRenderer({antialias: false, alpha: true, powerPreference: 'high-performance'});
} catch (e) {
  $('load').hidden = true; $('bk').classList.remove('on'); $('msg').hidden = false;
  $('msg').textContent = 'Browser/HP ini tidak mendukung WebGL2, jadi peta 3D tidak bisa dibuka.';
  throw e;
}
document.body.prepend(renderer.domElement);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.touches = {ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN};
controls.screenSpacePanning = false; controls.maxPolarAngle = 1.45; controls.minDistance = 8; controls.maxDistance = 120;
const hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.2);
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-40, 70, 30);
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {left: -70, right: 70, top: 50, bottom: -50, near: 10, far: 200});
scene.add(hemi, sun);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const ktx2 = new KTX2Loader().setTranscoderPath('./vendor/basis/').detectSupport(renderer);
loader.setKTX2Loader(ktx2);

let data, model = null, floor = null, tier = 'rendah', pins = [], detail = null, activeId = null, loadedGlb = '', loadedFloor = '', busy = false;
const matCache = new Map();
function syncBlur() { $('bk').classList.toggle('on', !$('load').hidden || anyPicker()); }

/* ---------- tingkat grafik ---------- */
function detectTier() {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  if (/Adreno.*\b[345]\d\d\b|Mali-(4|T|G3|G51|G52)|PowerVR|SwiftShader/i.test(gpu)) return 'rendah'; // termasuk Snapdragon 439 (Adreno 505)
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  return mem >= 8 && cores >= 8 ? 'tinggi' : (mem <= 3 ? 'rendah' : 'sedang');
}
/* tekstur halus rumput pulau (diambil dari pola rumput lantai) */
const detU = { uDet: { value: null }, uDetOn: { value: 0 }, uDetAmp: { value: 1 }, uDetGain: { value: 1 } };
new THREE.TextureLoader().load('models/detail_rumput.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; detU.uDet.value = t; detU.uDetOn.value = 1; if (data) wake(); });
function detailify(m) {
  if (m.userData.det) return; m.userData.det = 1;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, detU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDetUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetUv = (modelMatrix * vec4(transformed, 1.0)).xz * 0.02985;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDetUv;uniform sampler2D uDet;uniform float uDetOn,uDetAmp,uDetGain;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uDetGain * mix(vec3(1.0), texture2D(uDet, vDetUv).rgb * 2.0, uDetOn * uDetAmp);');
  };
  m.customProgramCacheKey = () => 'det1'; m.needsUpdate = true;
}
function convert(m, kind) {
  if (kind === 'std') return m;
  const k = kind + m.uuid; if (matCache.has(k)) return matCache.get(k);
  const o = {map: m.map, color: m.userData.c0 || m.color, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors};
  if (kind === 'lambert') o.normalMap = m.normalMap;
  const n = kind === 'basic' ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o);
  matCache.set(k, n); return n;
}
function applyMaterials() {
  const c = TIERS[tier];
  renderer.setPixelRatio(c.pr); renderer.shadowMap.enabled = c.shadow; const sm = c.sm || 2048; if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } sun.shadow.normalBias = sm < 2048 ? 0.1 : 0; detU.uDetAmp.value = tier === 'tinggi' ? .7 : 1; detU.uDetGain.value = tier === 'tinggi' ? 1.06 : 1;
  sun.castShadow = c.shadow; sun.visible = tier !== 'rendah';
  const apply = o => { if (!o.isMesh) return; o.userData.m0 ||= o.material; o.material = convert(o.userData.m0, c.mat); if (/^M_pulau/.test(o.userData.m0.name)) detailify(o.material); o.castShadow = c.shadow; o.receiveShadow = c.shadow; };
  if (model) model.traverse(apply);
  if (floor) { floor.material = convert(floor.userData.m0, c.mat); floor.receiveShadow = c.shadow; }
  setClouds(tier === 'tinggi'); applyTod(); resize(); wake();
}
function disposeModel(root) {
  root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); const ms = [o.userData.m0 || o.material]; ms.forEach(m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); } });
  matCache.forEach(m => m.dispose()); matCache.clear();
}
function makeFloor(tex) {
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  if (!floor) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([FL.x0, 0, FL.z0, FL.x1, 0, FL.z0, FL.x1, 0, FL.z1, FL.x0, 0, FL.z1], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    floor = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); floor.name = 'lantai'; floor.userData.m0 = new THREE.MeshStandardMaterial({side: THREE.DoubleSide, roughness: 1, metalness: 0});
    scene.add(floor);
  } else floor.userData.m0.map?.dispose();
  floor.userData.m0.map = tex; floor.userData.m0.needsUpdate = true; matCache.forEach((m, k) => { if (k.endsWith(floor.userData.m0.uuid)) { m.dispose(); matCache.delete(k); } });
}
function setProgress(p) { const n = Math.round(p * 100); $('pct').textContent = n + '%'; $('load').style.setProperty('--p', n + '%'); }
function loadGlb(file) {
  return new Promise(res => loader.load('./models/' + file, g => {
    if (model) { scene.remove(model); disposeModel(model); }
    model = g.scene; scene.add(model); loadedGlb = file; res(true);
  }, e => { if (e.total) setProgress(e.loaded / e.total); }, () => res(false)));
}
function loadFloor(file) {
  return new Promise(res => ktx2.load('./models/' + file, t => { makeFloor(t); loadedFloor = file; res(true); }, undefined, () => res(false)));
}
async function setTier(t) {
  if (busy) return; busy = true; tier = t; const c = TIERS[t];
  if (loadedGlb !== c.glb || loadedFloor !== c.floor) { $('load').hidden = false; $('m').classList.add('ld'); setProgress(0); syncBlur(); }
  const ok1 = loadedGlb === c.glb || await loadGlb(c.glb);
  const ok2 = loadedFloor === c.floor || await loadFloor(c.floor);
  if (!ok1 && !model && !floor) { // berkas model belum ada: mode uji
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(134, 76).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0x9db38f})), new THREE.GridHelper(120, 24, 0x667766, 0x889988));
    model = g; scene.add(model); toast('models/*.glb belum ada: mode uji (lantai kosong)');
  } else if (!ok1 || !ok2) toast('Sebagian berkas model gagal dimuat');
  $('load').hidden = true; busy = false; syncBlur(); requestAnimationFrame(() => requestAnimationFrame(() => $('m').classList.remove('ld'))); applyMaterials();
  renderer.render(scene, camera);
  console.log('DENAH_SIAP', JSON.stringify({tier, panggilan: renderer.info.render.calls, segitiga: renderer.info.render.triangles, tekstur: renderer.info.memory.textures, geometri: renderer.info.memory.geometries})); showNotice();
}
function setQuality(v) { store.set('q', v); setTier(v === 'auto' ? detectTier() : v); }

/* ---------- ukuran & loop (render hanya saat perlu) ---------- */
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyShift(); }
addEventListener('resize', () => { resize(); wake(); });
let run = false, tween = null, last = 0, acc = 0, frames = 0, clamping = false, lastMove = 0, tween_done = null;
function wake() { if (!run) { run = true; last = performance.now(); acc = frames = 0; requestAnimationFrame(tick); } }
controls.addEventListener('change', () => {
  lastMove = performance.now(); if (clamping || !data) return;
  const [x0, x1, z0, z1] = data.batas, t = controls.target;
  const nx = THREE.MathUtils.clamp(t.x, x0, x1), nz = THREE.MathUtils.clamp(t.z, z0, z1);
  if (nx !== t.x || nz !== t.z) { clamping = true; const d = new THREE.Vector3(nx - t.x, 0, nz - t.z); t.add(d); camera.position.add(d); clamping = false; }
  wake();
});
function tick(now) {
  const dt = now - last; last = now;
  if (tween) {
    const k = Math.min((now - tween.t0) / tween.dur, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.s0, tween.s1, e); shiftPx = tween.h0 + (tween.h1 - tween.h0) * e; applyShift();
    if (k >= 1) { tween = null; controls.enabled = true; tween_done && tween_done(); }
  }
  if (todTo) stepTod(now); if (cloudsOn) updateClouds(dt); updateZone(now); controls.update(); renderer.render(scene, camera); placePins();
  if (dt < 500) { acc += dt; frames++; }
  if (acc > 3000) {
    const fps = frames * 1000 / acc;
    if (fps < 24 && tier !== 'rendah' && !busy && !location.search.includes('nodown')) { const nt = ORDER[ORDER.indexOf(tier) - 1]; toast('Grafik diturunkan ke ' + nt + ' agar lancar'); setTier(nt); }
    acc = frames = 0;
  }
  if (tween || cloudsOn || todTo || zoneActive() || controls.enabled && now - lastMove < 400) requestAnimationFrame(tick); else run = false;
}
let shiftPx = 0;
function applyShift() { if (shiftPx > 0.5) camera.setViewOffset(innerWidth, innerHeight, shiftPx, 0, innerWidth, innerHeight); else if (camera.view && camera.view.enabled) camera.clearViewOffset(); }
function flyTo(pos, target, dur = 1400, done, sh = 0) {
  controls.enabled = false; tween_done = done;
  tween = {t0: performance.now(), dur, p0: camera.position.clone(), p1: pos, s0: controls.target.clone(), s1: target, h0: shiftPx, h1: sh}; wake();
}
const poseOf = (t, dist) => V(t).add(new THREE.Vector3(0, .75, 1).normalize().multiplyScalar(dist));

/* ---------- efek petak area (VIP / Festival) ---------- */
const zones = []; let zoneBuilt = false;
const hexRgb = h => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
function buildZones() {
  zoneBuilt = true;
  data.titik.filter(p => p.zona && p.zona.poligon).forEach(p => {
    const poly = p.zona.poligon, xs = poly.map(q => q[0]), zs = poly.map(q => q[1]), M = 1.5;
    const x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, z0 = Math.min(...zs) - M, z1 = Math.max(...zs) + M, W = x1 - x0, H = z1 - z0;
    const ZS = 1024 / Math.max(W, H), cw = Math.max(64, Math.round(W * ZS)), ch = Math.max(64, Math.round(H * ZS));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d'), P = poly.map(q => [(q[0] - x0) / W * cw, (q[1] - z0) / H * ch]);
    const path = () => { g.beginPath(); P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); };
    g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch); g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgb(255,0,0)'; path(); g.fill();
    g.strokeStyle = 'rgb(0,255,0)'; g.lineWidth = Math.max(4, .3 * ZS); g.lineJoin = 'round'; g.shadowColor = 'rgb(0,255,0)'; g.shadowBlur = Math.max(10, .94 * ZS); path(); g.stroke(); path(); g.stroke();
    const tex = new THREE.CanvasTexture(cv); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uMask: { value: tex }, uCol: { value: new THREE.Vector3(...hexRgb(p.zona.warna || '#ffd23f')) }, uT: { value: 0 }, uF: { value: 0 }, uAsp: { value: W / H } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 vUv;uniform sampler2D uMask;uniform vec3 uCol;uniform float uT,uF,uAsp;void main(){vec4 m=texture2D(uMask,vUv);float st=.5+.5*sin((vUv.x*uAsp+vUv.y)*70.-uT*2.2);float fill=m.r*(.16+.12*st);float edge=m.g*(.65+.35*sin(uT*3.));float a=clamp(fill+edge,0.,1.)*uF;gl_FragColor=vec4(uCol*(.85+edge*.5),a);}'
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat);
    mesh.position.set((x0 + x1) / 2, .22, (z0 + z1) / 2); mesh.renderOrder = 4; mesh.visible = false; mesh.frustumCulled = false;
    scene.add(mesh); zones.push({ id: p.id, kat: p.kategori, mesh, mat, f: 0, to: 0 });
  });
}
function showZone(p) {
  if (!zoneBuilt) buildZones();
  zones.forEach(z => { z.to = p && p.zona ? (z.id === p.id ? 1 : z.kat === p.kategori ? .3 : 0) : 0; if (z.to) z.mesh.visible = true; });
  wake();
}
const zoneActive = () => zones.some(z => z.mesh.visible);
function updateZone(now) {
  zones.forEach(z => {
    if (!z.mesh.visible) return;
    z.f += (z.to - z.f) * .12; if (Math.abs(z.to - z.f) < .01) z.f = z.to;
    z.mat.uniforms.uF.value = z.f * (.88 + .12 * Math.sin(now / 600)); z.mat.uniforms.uT.value = now / 1000;
    if (z.f === 0 && z.to === 0) z.mesh.visible = false;
  });
}
/* ---------- penanda & panel ---------- */
function buildUI() {
  const list = $('list'); list.innerHTML = '';
  data.titik.forEach(p => {
    const b = document.createElement('button'); b.className = 'pin' + (p.zona ? ' zn' : '') + ({ ekor: ' tl', bulat: ' bl' }[p.penanda] || ''); if (p.zona) b.style.setProperty('--zc', p.zona.warna || '#ffd23f'); b.innerHTML = '<i></i>'; b.setAttribute('aria-label', p.judul);
    b.onclick = () => openPoint(p); $('m').appendChild(b); pins.push(b);
    const li = document.createElement('button'); li.textContent = p.judul + ' · ' + p.kategori;
    li.onclick = () => { list.classList.remove('on'); openPoint(p); }; list.appendChild(li);
  });
}
const PIN_HIDE = 45, PIN_SHOW = 50;
let pinsHid = false;
function updatePinVisibility() {
  const d = camera.position.distanceTo(controls.target);
  const hid = pinsHid ? d < PIN_SHOW : d < PIN_HIDE;
  if (hid === pinsHid) return;
  pinsHid = hid; $('m').classList.toggle('hid', hid);
}
const tmp = new THREE.Vector3();
function placePins() {
  updatePinVisibility();
  data.titik.forEach((p, i) => {
    tmp.set(...p.posisi).project(camera);
    const s = pins[i].style, ok = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    s.display = ok ? '' : 'none';
    if (ok) s.transform = `translate(${(tmp.x * .5 + .5) * innerWidth}px,${(-tmp.y * .5 + .5) * innerHeight}px)`;
  });
}
function openPoint(p) {
  activeId = p.id; $('list').classList.remove('on');
  $('sj').textContent = p.judul; $('sk').textContent = p.kategori; $('sd').textContent = p.deskripsi; $('sic').innerHTML = CAT_ICON[p.kategori] || CAT_ICON.default; $('sheet').classList.add('on');
  showZone(p);
  flyTo(poseOf(p.posisi, p.jarak), V(p.posisi), 1400, undefined, ($('sheet').offsetWidth + 16) / 2);
}
function goHome() {
  $('sheet').classList.remove('on'); activeId = null; showZone(null);
  flyTo(poseOf(data.home.target, data.home.jarak), V(data.home.target), 1200, undefined, 0);
}
let pd = null;
addEventListener('pointerdown', e => { pd = e.isPrimary ? {x: e.clientX, y: e.clientY, t: performance.now(), skip: !!e.target.closest('.pin,#tm,#tp,#lg,#gp')} : null; }, true);
addEventListener('pointerup', e => {
  const q = pd; pd = null; if (!q || !e.isPrimary) return;
  if (Math.hypot(e.clientX - q.x, e.clientY - q.y) > 8 || performance.now() - q.t > 600 || q.skip) return;
  if (anyPicker()) closeAllPickers(); else if (activeId) goHome();
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape') { if (anyPicker()) closeAllPickers(); else if (activeId) goHome(); } });
let tt; function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }

/* ---------- awan (tingkat Tinggi) ---------- */
let cloudGroup = null, shadowMesh = null, cloudsOn = false;
function blobTex(draw) { const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function lcg(seed) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }
function setClouds(on) {
  if (on === cloudsOn) return; cloudsOn = on;
  if (!on) { [cloudGroup, shadowMesh].forEach(o => { if (!o) return; scene.remove(o); o.traverse(x => { if (x.material) { x.material.map?.dispose(); x.material.dispose(); } x.geometry?.dispose(); }); }); cloudGroup = shadowMesh = null; return; }
  const puff = blobTex(g => {
    for (const [x, y, r] of [[128, 140, 78], [86, 152, 56], [172, 152, 60], [118, 102, 50], [152, 106, 46], [60, 170, 40], [202, 170, 38]]) {
      const gr = g.createRadialGradient(x, y, r * .1, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.6, 'rgba(248,251,255,.7)'); gr.addColorStop(1, 'rgba(244,249,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(0, 110, 0, 210); sh.addColorStop(0, 'rgba(120,140,175,0)'); sh.addColorStop(1, 'rgba(120,140,175,.38)'); g.fillStyle = sh; g.fillRect(0, 0, 256, 256);
  });
  const R = lcg(7); cloudGroup = new THREE.Group(); cloudGroup.name = 'awan';
  for (let i = 0; i < 20; i++) {
    const cl = new THREE.Group(), n = 5 + Math.floor(R() * 4), base = 15 + R() * 14;
    cl.userData = {a: R() * 6.2832, rad: 106 + R() * 70, spd: (R() < .5 ? -1 : 1) * (.002 + R() * .003)}; cl.position.y = -30 + R() * 42;
    for (let k = 0; k < n; k++) {
      const m = new THREE.SpriteMaterial({map: puff, transparent: true, depthWrite: false, opacity: .92}); m.rotation = (R() - .5) * .5; const s = new THREE.Sprite(m), sc = base * (.7 + R() * .8);
      s.scale.set(sc * 1.7, sc, 1); s.position.set((k - n / 2) * base * .55 + R() * 4, (R() - .5) * base * .25, (R() - .5) * base * .6); cl.add(s);
    }
    cloudGroup.add(cl);
  }
  scene.add(cloudGroup);
  const stex = blobTex(g => { for (const [x, y, r] of [[60, 70, 70], [190, 60, 60], [140, 180, 80], [40, 200, 50], [220, 160, 55]]) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(30,45,70,.9)'); gr.addColorStop(1, 'rgba(30,45,70,0)'); g.fillStyle = gr; for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { g.save(); g.translate(dx, dy); g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); g.restore(); } } });
  stex.wrapS = stex.wrapT = THREE.RepeatWrapping; stex.repeat.set(2.6, 1.5);
  shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(FL.x1 - FL.x0, FL.z1 - FL.z0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({map: stex, transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
  shadowMesh.position.set((FL.x0 + FL.x1) / 2, .1, (FL.z0 + FL.z1) / 2); scene.add(shadowMesh);
}
function updateClouds(dt) {
  const s = dt / 1000;
  cloudGroup.children.forEach(c => { const u = c.userData; u.a += u.spd * s; c.position.x = Math.cos(u.a) * u.rad; c.position.z = Math.sin(u.a) * u.rad * .75; });
  const t = shadowMesh.material.map; t.offset.x += s * .004; t.offset.y += s * .0015;
}

/* ---------- waktu: pagi / siang / malam ---------- */
const TOD = {
  pagi:  {tint: [1, .9, .8],     hemi: [0xffe2c4, 0x8f9db5, 1.0], sun: [0xffb680, 1.2, [-70, 26, 26]], cloud: [1, .9, .85], shadow: .22},
  siang: {tint: [1, 1, 1],       hemi: [0xffffff, 0x8899aa, 1.2], sun: [0xffffff, 1.6, [-40, 70, 30]], cloud: [1, 1, 1], shadow: .30},
  malam: {tint: [.32, .38, .62], hemi: [0x5d6fb0, 0x1d2535, .75], sun: [0x9db4ff, .55, [45, 60, -30]], cloud: [.42, .48, .68], shadow: .10}
};
const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const TODS = Object.fromEntries(Object.entries(TOD).map(([k, v]) => [k, {tint: v.tint, hs: rgb(v.hemi[0]), hg: rgb(v.hemi[1]), hi: v.hemi[2], sc: rgb(v.sun[0]), si: v.sun[1], sp: v.sun[2], ct: v.cloud, sh: v.shadow}]));
const clone = o => JSON.parse(JSON.stringify(o)), mix = (a, b, t) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : a + (b - a) * t;
const TIMES = ['pagi', 'siang', 'malam'], ROW = 52;
let tod = clone(TODS.siang), todFrom = null, todTo = null, todT0 = 0, timeNow = 'siang', tpOpen = false, tpTimer = 0;
function setTime(name, instant) {
  if (!TODS[name]) return; timeNow = name; store.set('w', name); $('tmi').innerHTML = TIME_ICON[name];
  document.querySelectorAll('#sky i').forEach(e => e.classList.toggle('on', e.dataset.t === name));
  todFrom = clone(tod); todTo = TODS[name]; todT0 = performance.now();
  if (instant) { tod = clone(todTo); todTo = null; applyTod(); }
  wake();
}
function stepTod(now) {
  const t = Math.min(1, (now - todT0) / 800), e = t * t * (3 - 2 * t);
  for (const k in todTo) tod[k] = mix(todFrom[k], todTo[k], e);
  applyTod(); if (t >= 1) todTo = null;
}
function applyTod() {
  const lit = tier !== 'rendah', k = .4, tn = tod.tint.map(v => 1 + (v - 1) * k);
  hemi.color.setRGB(...tod.hs); hemi.groundColor.setRGB(...tod.hg); hemi.intensity = lit ? tod.hi : (tod.hi + tod.si * .8) * RENDAH_TERANG;
  sun.color.setRGB(...tod.sc); sun.intensity = lit ? tod.si : 0; sun.position.set(...tod.sp); renderer.shadowMap.needsUpdate = true;
  const set = m => { if (!m || !m.color) return; if (!m.userData.c0) m.userData.c0 = m.color.clone(); m.color.setRGB(m.userData.c0.r * tn[0], m.userData.c0.g * tn[1], m.userData.c0.b * tn[2]); };
  if (model) model.traverse(o => { if (o.isMesh) set(o.material); });
  if (floor) set(floor.material);
  if (cloudGroup) cloudGroup.traverse(o => { if (o.isSprite) o.material.color.setRGB(...tod.ct); });
  if (shadowMesh) shadowMesh.material.opacity = tod.sh;
}
/* ---------- ikon, pemilih gulir, petunjuk ---------- */
const SV = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TIME_ICON = {
  pagi: SV('<path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M2.5 17h19M12 4.5v2.6M4.9 8.7l1.8 1.8M19.1 8.7l-1.8 1.8M8 20.5h8"/>'),
  siang: SV('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.9 1.9M16.8 16.8l1.9 1.9M18.7 5.3l-1.9 1.9M7.2 16.8l-1.9 1.9"/>'),
  malam: SV('<path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z"/><path d="M17.5 3.5v3M16 5h3"/>')
};
const CAT_ICON = {
  Acara: SV('<path d="M12 3l2.4 5.2 5.6.7-4.1 3.9 1 5.6L12 15.7 7.1 18.4l1-5.6L4 8.9l5.6-.7z"/>'),
  Akses: SV('<path d="M14 4h5v16h-5M10 8l4 4-4 4M14 12H4"/>'),
  Fasilitas: SV('<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6"/>'),
  Kesehatan: SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>'),
  Keamanan: SV('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>'),
  Kuliner: SV('<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 3c-2 2-3 5-3 8h3v10"/>'),
  Parkir: SV('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3.2a2.4 2.4 0 0 1 0 4.8H10"/>'),
  Area: SV('<circle cx="12" cy="8" r="3.2"/><path d="M6.2 20v-1.2a4.3 4.3 0 0 1 4.3-4.3h3a4.3 4.3 0 0 1 4.3 4.3V20"/><circle cx="4.6" cy="10" r="2"/><path d="M1.6 19v-.8a3 3 0 0 1 3-3"/><circle cx="19.4" cy="10" r="2"/><path d="M22.4 19v-.8a3 3 0 0 0-3-3"/>'),
  default: SV('<circle cx="8" cy="8" r="2"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/>')
};
const GFX = ['auto', 'rendah', 'sedang', 'tinggi']; let gfxMode = 'auto', ntTimer = 0;
function hideNotice() { clearTimeout(ntTimer); $('nt').classList.remove('on'); }
let noticeDone = false;
function showNotice() { if (noticeDone) return; noticeDone = true; clearTimeout(ntTimer); $('nt').classList.add('on'); ntTimer = setTimeout(hideNotice, 6000); }
addEventListener('pageshow', e => { if (e.persisted) { noticeDone = false; showNotice(); } });
const pickers = {};
function makePicker(id, wid, keys, getKey, onSelect, onClose) {
  const root = $(id), wrap = $(wid), els = [...wrap.querySelectorAll('.ti')], P = {root, open: false, timer: 0, idx: 0};
  const mark = i => els.forEach((e, j) => e.classList.toggle('sel', j === i));
  P.show = () => { closeAllPickers(P); hideNotice(); root.hidden = false; P.open = true; P.idx = Math.max(0, keys.indexOf(getKey())); wrap.scrollTop = P.idx * ROW; mark(P.idx); syncBlur(); };
  P.hide = () => { if (!P.open) return; root.hidden = true; P.open = false; clearTimeout(P.timer); if (onClose) onClose(keys[P.idx]); syncBlur(); };
  wrap.addEventListener('scroll', () => { const i = Math.max(0, Math.min(keys.length - 1, Math.round(wrap.scrollTop / ROW))); P.idx = i; mark(i); clearTimeout(P.timer); P.timer = setTimeout(() => { if (onSelect) onSelect(keys[i]); }, 120); });
  els.forEach((el, i) => el.onclick = () => { P.idx = i; wrap.scrollTo({top: i * ROW, behavior: 'smooth'}); mark(i); if (onSelect) onSelect(keys[i]); setTimeout(P.hide, 450); });
  pickers[id] = P; return P;
}
function closeAllPickers(except) { for (const k in pickers) if (pickers[k] !== except) pickers[k].hide(); }
const anyPicker = () => Object.values(pickers).some(p => p.open);
makePicker('tp', 'tpw', TIMES, () => timeNow, k => { if (k !== timeNow) setTime(k); });
makePicker('gp', 'gpw', GFX, () => gfxMode, null, k => { if (k !== gfxMode) { gfxMode = k; setQuality(k); } });
$('tm').onclick = () => pickers.tp.open ? pickers.tp.hide() : pickers.tp.show();
$('lg').onclick = () => pickers.gp.open ? pickers.gp.hide() : pickers.gp.show();

async function init() {
  data = await (await fetch('./titik.json')).json(); buildUI();
  const qs = new URLSearchParams(location.search).get('q'); const saved = qs || store.get('q') || 'auto'; 
  camera.position.copy(poseOf(data.home.target, data.home.jarak)); controls.target.copy(V(data.home.target));
  setTime(store.get('w') || 'siang', true); gfxMode = saved; resize(); setQuality(saved);
}
window.__app = {camera, controls, wake, renderer, scene, openPoint: i => openPoint(data.titik[i]), goHome, setTime, pk: pickers, st: () => ({waktu: timeNow, picker: anyPicker(), gfx: gfxMode, aktif: activeId, tier, awan: cloudsOn, geser: Math.round(shiftPx), panel: $('sheet').classList.contains('on')})};
init();
