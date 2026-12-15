import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const V = a => new THREE.Vector3(...a);
const TIERS = {
  rendah: {pr: .75, glb: 'denah_rendah.glb', floor: 'lantai_1024.ktx2', mat: 'lambert', shadow: false, extra: 'mobil_rendah.glb'},
  sedang: {pr: 1, glb: 'denah_sedang.glb', floor: 'lantai_2048.ktx2', mat: 'lambert', shadow: true, sm: 1024},
  tinggi: {pr: Math.min(devicePixelRatio, 2), glb: 'denah_tinggi.glb', floor: 'lantai_4096.ktx2', mat: 'std', shadow: true, sm: 2048}
};
const ORDER = ['rendah', 'sedang', 'tinggi'];
const RENDAH_TERANG = .95;
const FL = {x0: -66.8, x1: 67.2, z0: -37.6, z1: 38.4};
const store = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }};

const RML = window.RMLoader || {start() { $('load').hidden = false; }, setProgress() {}, finish(cb) { $('load').hidden = true; if (cb) cb(); }, hideNow() { $('load').hidden = true; }};
let renderer;
try {
  if (!document.createElement('canvas').getContext('webgl2')) throw 0;
  renderer = new THREE.WebGLRenderer({antialias: false, alpha: true, powerPreference: 'high-performance'});
} catch (e) {
  RML.hideNow(); $('bk').classList.remove('on'); $('msg').hidden = false;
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
function syncBlur() { $('bk').classList.toggle('on', anyPicker()); }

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
function setProgress(p) { const n = Math.round(p * 100); loadPct = n; RML.setProgress(p); }
/* berkas tambahan kecil per tingkat (mobil di grafik rendah); gagal dimuat tidak masalah */
function loadExtra(file, owner) {
  loader.load('./models/' + file, g => { if (model !== owner) { disposeModel(g.scene); return; } owner.add(g.scene); applyMaterials(); }, undefined, () => {});
}
function loadGlb(file) {
  return new Promise(res => loader.load('./models/' + file, g => {
    if (model) { scene.remove(model); disposeModel(model); }
    model = g.scene; scene.add(model); loadedGlb = file; const ex = Object.values(TIERS).find(c => c.glb === file)?.extra; if (ex) loadExtra(ex, model); res(true);
  }, e => { if (e.total) setProgress(e.loaded / e.total); }, () => res(false)));
}
function loadFloor(file) {
  return new Promise(res => ktx2.load('./models/' + file, t => { makeFloor(t); loadedFloor = file; res(true); }, undefined, () => res(false)));
}
async function setTier(t) {
  if (busy) return; busy = true; tier = t; document.documentElement.dataset.q = t; const c = TIERS[t];
  if (loadedGlb !== c.glb || loadedFloor !== c.floor) { RML.start(); $('m').classList.add('ld'); syncBlur(); }
  const ok1 = loadedGlb === c.glb || await loadGlb(c.glb);
  const ok2 = loadedFloor === c.floor || await loadFloor(c.floor);
  if (!ok1 && !model && !floor) { // berkas model belum ada: mode uji
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(134, 76).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0x9db38f})), new THREE.GridHelper(120, 24, 0x667766, 0x889988));
    model = g; scene.add(model); toast('models/*.glb belum ada: mode uji (lantai kosong)');
  } else if (!ok1 || !ok2) toast('Sebagian berkas model gagal dimuat');
  RML.finish(showNotice); catTalk(false); busy = false; syncBlur(); requestAnimationFrame(() => requestAnimationFrame(() => $('m').classList.remove('ld'))); applyMaterials();
  renderer.render(scene, camera);
  console.log('DENAH_SIAP', JSON.stringify({tier, panggilan: renderer.info.render.calls, segitiga: renderer.info.render.triangles, tekstur: renderer.info.memory.textures, geometri: renderer.info.memory.geometries}));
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
  if (dt >= 200 && dt < 1500) slow += dt; else slow = Math.max(0, slow - dt * 2);
  if (slow >= 1000 && tier !== 'rendah' && !busy && !location.search.includes('nodown')) downTo(ORDER[ORDER.indexOf(tier) - 1]);
  if (dt < 500) { acc += dt; frames++; }
  if (acc > 3000) {
    const fps = frames * 1000 / acc;
    if (fps < 24 && tier !== 'rendah' && !busy && !location.search.includes('nodown')) { const nt = ORDER[ORDER.indexOf(tier) - 1]; downTo(nt); }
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
  const list = $('list'); list.innerHTML = ''; buildCards();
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
function goHome() {
  $('sheet').classList.remove('on'); activeId = null; setTimeout(() => { if (!activeId) stackReset(); }, 400); showZone(null);
  flyTo(poseOf(data.home.target, data.home.jarak), V(data.home.target), 1200, undefined, 0);
}
let pd = null;
addEventListener('pointerdown', e => { pd = e.isPrimary ? {x: e.clientX, y: e.clientY, t: performance.now(), skip: !!e.target.closest('.pin,.cd,#tm,#tp,#lg,#gp')} : null; }, true);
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
function hideNotice() { clearTimeout(ntTimer); catHide(); }
let noticeDone = false;
function showNotice() { if (noticeDone) return; noticeDone = true; catSay('Ketuk logo untuk ganti grafik', 6000); }
addEventListener('pageshow', e => { if (e.persisted) { noticeDone = false; showNotice(); } });
const pickers = {};
function makePicker(id, anchorId, items, center, Rs, getKey, onSelect, onClose) {
  const root = $(id), btn = $(anchorId), N = items.length, keys = items.map(i => i.k), P = {root, open: false, timer: 0, idx: 0};
  let R = Rs[0], STEP = 32, pos = 0, tgt = 0, drag = false, mv = false, sx = 0, sy = 0, raf = 0, shown = -1;
  root.innerHTML = '<svg width="1" height="1" style="position:absolute;overflow:visible"><path class="e"/><path class="f"/></svg><div class="pcap"><b></b><small></small></div>';
  const cap = root.querySelector('.pcap'), slot = i => (center + (i - (N - 1) / 2) * STEP) * Math.PI / 180;
  function arc() {
    const m = mobUI(); R = m ? Rs[1] : Rs[0]; STEP = 2 * Math.asin(((m ? 36 : 48) + 6) / (2 * R)) * 180 / Math.PI;
    const half = (N - 1) / 2 * STEP, a0 = (center - half) * Math.PI / 180, a1 = (center + half) * Math.PI / 180;
    root.querySelectorAll('path.e,path.f').forEach(p => p.setAttribute('d', `M${Math.cos(a0) * R} ${Math.sin(a0) * R}A${R} ${R} 0 0 1 ${Math.cos(a1) * R} ${Math.sin(a1) * R}`));
  }
  function lay() {
    const sel = Math.round(pos);
    els.forEach((b, i) => {
      const a = slot(i), near = Math.max(0, 1 - Math.abs(i - pos));
      b.style.transform = `translate(${Math.cos(a) * R}px,${Math.sin(a) * R}px) translate(-50%,-50%) scale(${1 + .14 * near})`; b.classList.toggle('on', i === sel);
    });
    if (sel !== shown) { shown = sel; cap.firstChild.textContent = items[sel].l; cap.lastChild.textContent = items[sel].d || ''; }
    const a = slot(sel), rr = R + (mobUI() ? 30 : 40); cap.style.transform = `translate(${Math.cos(a) * rr}px,${Math.sin(a) * rr}px) translateY(-50%)`;
  }
  function spin(cb) { cancelAnimationFrame(raf); (function s() { pos += (tgt - pos) * .25; if (Math.abs(tgt - pos) < .01) { pos = tgt; lay(); if (cb) cb(); return; } lay(); raf = requestAnimationFrame(s); })(); }
  const els = items.map((it, i) => {
    const b = document.createElement('button'); b.className = 'it'; b.innerHTML = it.h; b.setAttribute('aria-label', it.l);
    b.onclick = () => { if (mv) return; P.idx = i; tgt = i; spin(); if (onSelect) onSelect(keys[i]); setTimeout(P.hide, 450); };
    root.appendChild(b); return b;
  });
  const angp = e => { const r = btn.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
  root.onpointerdown = e => { drag = true; mv = false; sx = e.clientX; sy = e.clientY; };
  root.onpointermove = e => {
    if (!drag) return; if (!mv && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { mv = true; root.setPointerCapture(e.pointerId); } if (!mv) return;
    let d = angp(e) - center; if (d > 180) d -= 360; if (d < -180) d += 360; pos = Math.max(0, Math.min(N - 1, d / STEP + (N - 1) / 2)); tgt = pos; P.idx = Math.round(pos); lay();
  };
  root.onpointerup = () => { if (!drag) return; drag = false; if (mv) { tgt = Math.round(pos); P.idx = tgt; spin(() => { if (onSelect) onSelect(keys[tgt]); }); setTimeout(() => mv = false, 50); } };
  P.show = () => {
    closeAllPickers(P); hideNotice(); arc(); const r = btn.getBoundingClientRect(); root.style.left = (r.left + r.width / 2) + 'px'; root.style.top = (r.top + r.height / 2) + 'px';
    root.hidden = false; P.open = true; P.idx = Math.max(0, keys.indexOf(getKey())); pos = tgt = P.idx; shown = -1; lay(); void root.offsetWidth; root.classList.add('o'); syncBlur();
  };
  P.hide = () => { if (!P.open) return; P.open = false; root.classList.remove('o'); setTimeout(() => { if (!P.open) root.hidden = true; }, 220); if (onClose) onClose(keys[P.idx]); syncBlur(); };
  pickers[id] = P; return P;
}
function closeAllPickers(except) { for (const k in pickers) if (pickers[k] !== except) pickers[k].hide(); }
const anyPicker = () => Object.values(pickers).some(p => p.open);
const bars = k => SV([['3', '14', '7'], ['9.8', '9', '12'], ['16.5', '4', '17']].map((b, i) => `<rect x="${b[0]}" y="${b[1]}" width="4.5" height="${b[2]}" rx="1.2" fill="currentColor" stroke="none" opacity="${i < k ? 1 : .3}"/>`).join(''));
const AUTO_ICON = SV('<circle cx="12" cy="12" r="9"/><text x="12" y="16.3" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor" stroke="none">A</text>');
makePicker('tp', 'tm', TIMES.map(k => ({k, l: k[0].toUpperCase() + k.slice(1), h: TIME_ICON[k]})), -45, [96, 70], () => timeNow, k => { if (k !== timeNow) setTime(k); });
makePicker('gp', 'lg', [{k: 'auto', l: 'Otomatis', d: 'Sesuai HP-mu', h: AUTO_ICON}, {k: 'rendah', l: 'Rendah', d: 'Hemat baterai', h: bars(1)}, {k: 'sedang', l: 'Sedang', d: 'Seimbang', h: bars(2)}, {k: 'tinggi', l: 'Tinggi', d: 'Paling detail', h: bars(3)}], 50, [112, 80], () => gfxMode, null, k => { if (k !== gfxMode) { gfxMode = k; setQuality(k); } });
$('tm').onclick = () => pickers.tp.open ? pickers.tp.hide() : pickers.tp.show();
$('lg').onclick = () => pickers.gp.open ? pickers.gp.hide() : pickers.gp.show();

/* ---------- v5: kartu kaca ringkas bertumpuk ---------- */
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), pick = a => a[Math.random() * a.length | 0];
const mobUI = () => matchMedia('(max-width:600px),(max-height:480px)').matches, SPC = () => (mobUI() ? 112 : 136) * .8;
let cards = [], sSel = 0, sPos = 0, sTgt = 0, sM = 0, sMt = 0, sRun = false, sDr = null, sLast = 0;
const CAT_COL = {Acara: '#2f6bff', Akses: '#0f9d8a', Area: '#7a4dff', Fasilitas: '#e08a00', Keamanan: '#d6402f', Kesehatan: '#e0457b', Kuliner: '#c9651b', Parkir: '#5b6b85'};
function buildCards() {
  const st = $('sheet'), N = data.titik.length; st.innerHTML = '';
  cards = data.titik.map((p, i) => {
    const e = document.createElement('div'); e.className = 'cd'; const acc = p.kategori === 'Area' && p.zona ? p.zona.warna : (CAT_COL[p.kategori] || '#2f6bff'); e.style.setProperty('--ac', acc); const hx = String(acc).replace('#', ''); if (hx.length === 6 && parseInt(hx.slice(0, 2), 16) * .3 + parseInt(hx.slice(2, 4), 16) * .59 + parseInt(hx.slice(4, 6), 16) * .11 > 190) e.style.setProperty('--tc', '#5b6b85');
    e.innerHTML = '<div class="ch"><span class="ic"></span><small></small><em></em></div><h2></h2><p class="cx"></p>';
    e.querySelector('.ic').innerHTML = CAT_ICON[p.kategori] || CAT_ICON.default; e.querySelector('small').textContent = p.kategori;
    e.querySelector('em').textContent = String(i + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0');
    e.querySelector('h2').textContent = p.judul; e.querySelector('.cx').textContent = p.deskripsi; st.appendChild(e); return e;
  });
  stackLay();
}
function stackLay() {
  const n = cards.length, sp = SPC(), L = (a, b) => a + (b - a) * sM;
  cards.forEach((el, i) => {
    const k = (i - sSel + n) % n, d = i - sPos, a = Math.abs(d), sg = k % 2 ? 1 : -1;
    const x = L(-k * 8, 0), y = L(-k * 12, d * sp), s = L(1 - k * .055, Math.max(.3, 1 - .2 * a)), r = L(k ? sg * (1.5 + k * 1.2) : 0, d * 3), o = L(k > 3 ? 0 : 1 - k * .2, cl(1.7 - a * .75, 0, 1));
    const st = el.style; st.transform = `translate(${x}px,${y}px) translateY(-50%) scale(${s}) rotate(${r}deg)`; st.opacity = o; st.zIndex = 100 - Math.round(L(k, a) * 10);
    st.setProperty('--v', L(Math.min(.5, k * .15), cl(a * .6, 0, .8)).toFixed(2)); st.pointerEvents = o > .25 ? 'auto' : 'none'; st.visibility = o > .01 ? 'visible' : 'hidden';
  });
}
function sFrame() {
  let go = false;
  if (Math.abs(sMt - sM) > .002) { sM += (sMt - sM) * .16; go = true; } else sM = sMt;
  if (!sDr) {
    if (Math.abs(sTgt - sPos) > .002) { sPos += (sTgt - sPos) * .18; go = true; }
    else { sPos = sTgt; if (sMt === 1 && sTgt !== sLast) { sLast = sTgt; openPoint(data.titik[sTgt], true); } }
  } else go = true;
  stackLay(); sRun = go; if (go) requestAnimationFrame(sFrame);
}
const sKick = () => { if (!sRun) { sRun = true; requestAnimationFrame(sFrame); } };
function stackSet(i, open) {
  if (open && sM > .5) { sSel = sLast = i; sTgt = i; sMt = 1; sKick(); return; }
  sSel = sLast = i; sPos = sTgt = i; sMt = open ? 1 : 0; sM = 0; stackLay(); if (open) sKick();
}
function stackReset() { sMt = sM = 0; sPos = sTgt = sSel; stackLay(); }
function sTap(i) {
  if (!sMt) { if (i === sSel) return; sMt = 1; sPos = sSel; sTgt = i; }
  else if (Math.round(sTgt) === i) return;
  else sTgt = i;
  sKick();
}
addEventListener('resize', () => { if (cards.length) stackLay(); });
const sheetEl = $('sheet');
sheetEl.onpointerdown = e => { sDr = {y: e.clientY, p: sPos, mv: false, ly: e.clientY, lt: performance.now(), v: 0, id: e.pointerId}; };
sheetEl.onpointermove = e => {
  if (!sDr) return; const dy = e.clientY - sDr.y;
  if (sMt === 1 && Math.abs(dy) > 8 && !sDr.mv) { sDr.mv = true; sheetEl.setPointerCapture(sDr.id); }
  if (!sDr.mv) return; const t = performance.now(); sDr.v = (e.clientY - sDr.ly) / Math.max(1, t - sDr.lt); sDr.ly = e.clientY; sDr.lt = t;
  sPos = cl(sDr.p - dy / SPC(), 0, cards.length - 1); sTgt = sPos; sKick();
};
sheetEl.onpointerup = e => {
  if (!sDr) return; const d = sDr; sDr = null;
  if (d.mv) sTgt = Math.round(cl(sPos - d.v * 220 / SPC(), 0, cards.length - 1));
  else { const c = e.target.closest('.cd'); if (c) sTap(cards.indexOf(c)); }
  sKick();
};
sheetEl.onpointercancel = () => { sDr = null; sTgt = Math.round(sPos); sKick(); };
sheetEl.addEventListener('wheel', e => { if (!sMt) return; e.preventDefault(); sTgt = cl(Math.round(sTgt + Math.sign(e.deltaY)), 0, cards.length - 1); sKick(); }, {passive: false});
function openPoint(p, fromStack) {
  activeId = p.id; $('list').classList.remove('on');
  if (!fromStack) stackSet(data.titik.indexOf(p), true);
  $('sheet').classList.add('on'); showZone(p);
  flyTo(poseOf(p.posisi, p.jarak), V(p.posisi), 1400, undefined, ($('sheet').offsetWidth + 16) / 2);
}
/* ---------- v5: kucing + balon kaca ringan (menunjuk ke kucing) ---------- */
let loadPct = 0, slow = 0, talkT = 0, talkI = 0, catT = 0;
const TALK = [[() => loadPct > 0 ? 'Memuat peta ' + Math.min(99, loadPct) + '%...' : 'Memuat peta...', 4000], [() => 'Sabar ya bos, dikit lagi...', 4000], [() => 'Ekhm... gajinya mana?', 2000]];
function bubbleShape(w, h, dx, dy, mob) {
  const r = Math.min(h / 2, 16), pad = 18, L = mob ? 9 : 11, hb = mob ? 6 : 7, S = 2;
  const lx = w - 2 * r, ly = h - 2 * r, arc = Math.PI * r / 2, tot = 2 * lx + 2 * ly + 4 * arc;
  const at = s => {
    s = ((s % tot) + tot) % tot;
    if (s < lx) return [r + s, 0];
    s -= lx; if (s < arc) { const t = s / r; return [w - r + Math.sin(t) * r, r - Math.cos(t) * r]; }
    s -= arc; if (s < ly) return [w, r + s];
    s -= ly; if (s < arc) { const t = s / r; return [w - r + Math.cos(t) * r, h - r + Math.sin(t) * r]; }
    s -= arc; if (s < lx) return [w - r - s, h];
    s -= lx; if (s < arc) { const t = s / r; return [r - Math.sin(t) * r, h - r + Math.cos(t) * r]; }
    s -= arc; if (s < ly) return [0, h - r - s];
    s -= ly; const t = s / r; return [r - Math.cos(t) * r, r - Math.sin(t) * r];
  };
  const ang = Math.atan2(dy, dx), n = Math.round(tot / S);
  const gap = (x, y) => { const q = x - y; return Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); };
  const nrm = s => { const p = at(s - .5), q = at(s + .5); return Math.atan2(-(q[0] - p[0]), q[1] - p[1]); };
  let best = 0, bd = 99;
  for (let i = 0; i < n; i++) {
    const s = i * tot / n, p = at(s), sc = gap(nrm(s), ang) + .15 * gap(Math.atan2(p[1] - h / 2, p[0] - w / 2), ang);
    if (sc < bd) { bd = sc; best = i; }
  }
  const s0 = best * tot / n, P = at(s0), A = at(s0 - hb), B = at(s0 + hb), ux = Math.cos(ang), uy = Math.sin(ang);
  const T = [P[0] + ux * L, P[1] + uy * L], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], ax = [M[0] + ux * L * .55, M[1] + uy * L * .55];
  const ctl = U => { const c = [(U[0] + T[0]) / 2, (U[1] + T[1]) / 2]; return [c[0] + (ax[0] - c[0]) * .5, c[1] + (ax[1] - c[1]) * .5]; };
  const f = p => (p[0] + pad).toFixed(1) + ' ' + (p[1] + pad).toFixed(1), total = tot - 2 * hb, m = Math.max(8, Math.round(total / S));
  let d = 'M' + f(B);
  for (let i = 1; i <= m; i++) d += 'L' + f(at(s0 + hb + i * total / m));
  d += 'Q' + f(ctl(A)) + ' ' + f(T) + 'Q' + f(ctl(B)) + ' ' + f(B) + 'Z';
  return {d, pad};
}
function say(t, ms = 3200, el) {
  const a = el || $('ct'), r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rc = Math.max(r.width, r.height) * .42;
  const b = document.createElement('div'); b.className = 'bb'; b.innerHTML = '<svg><path/></svg><span></span>'; b.lastChild.textContent = t; document.body.appendChild(b);
  const w = b.offsetWidth, h = b.offsetHeight, right = cx > innerWidth * .6, low = cy > innerHeight * .6;
  const AN = right ? [-165, -140, -115, -95, 175] : low ? [-150, -120, -90, -60, -30, 165] : [-150, -120, -90, -60, -30, 15, 165];
  const an = (pick(AN) + Math.random() * 16 - 8) * Math.PI / 180, ux = Math.cos(an), uy = Math.sin(an);
  const ext = (x, y) => Math.min(Math.abs(x) > 1e-3 ? w / 2 / Math.abs(x) : 1e9, Math.abs(y) > 1e-3 ? h / 2 / Math.abs(y) : 1e9), d = rc + ext(ux, uy) + 16;
  const bx = cl(cx + ux * d, w / 2 + 8, innerWidth - w / 2 - 8), by = cl(cy + uy * d, h / 2 + 8, innerHeight - h / 2 - 8);
  b.style.left = bx + 'px'; b.style.top = by + 'px';
  const sh = bubbleShape(w, h, cx - bx, cy - by, mobUI()), sv = b.firstChild;
  sv.style.cssText = `left:${-sh.pad}px;top:${-sh.pad}px;width:${w + 2 * sh.pad}px;height:${h + 2 * sh.pad}px`; sv.firstChild.setAttribute('d', sh.d);
  requestAnimationFrame(() => b.classList.add('in'));
  setTimeout(() => { if (!b.isConnected) return; b.classList.remove('in'); setTimeout(() => b.remove(), 300); }, ms);
}
function catTalk(on) {
  clearTimeout(talkT); talkT = 0; $('wl').classList.toggle('on', !!on); if (!on) { document.querySelectorAll('.bb').forEach(x => x.remove()); return; }
  const step = () => { if ($('load').hidden) { talkT = 0; return; } const m = TALK[talkI++ % TALK.length]; say(m[0](), m[1]); talkT = setTimeout(step, m[1] + 3000); };
  talkT = setTimeout(step, 300);
}
function catSay(t, ms) { const c = $('ct'); c.classList.add('on'); say(t, ms, c); clearTimeout(catT); catT = setTimeout(() => c.classList.remove('on'), ms + 700); }
function catHide() { clearTimeout(catT); $('ct').classList.remove('on'); document.querySelectorAll('.bb').forEach(x => x.remove()); }
function downTo(nt) {
  acc = frames = 0; slow = 0; const nm = nt[0].toUpperCase() + nt.slice(1);
  catSay(pick(['Agak berat, grafik turun ke ' + nm, 'Biar lancar, grafik turun ke ' + nm]), 4000); setTier(nt);
}

async function init() {
  data = await (await fetch('./titik.json')).json(); buildUI();
  const qs = new URLSearchParams(location.search).get('q'); const saved = qs || store.get('q') || 'auto'; 
  camera.position.copy(poseOf(data.home.target, data.home.jarak)); controls.target.copy(V(data.home.target));
  setTime(store.get('w') || 'siang', true); gfxMode = saved; resize(); setQuality(saved);
}
window.__app = {camera, controls, wake, renderer, scene, openPoint: i => openPoint(data.titik[i]), goHome, setTime, pk: pickers, st: () => ({waktu: timeNow, picker: anyPicker(), gfx: gfxMode, aktif: activeId, tier, awan: cloudsOn, geser: Math.round(shiftPx), panel: $('sheet').classList.contains('on')})};
catTalk(true);
init();
