// The 3D world: a snowy clearing, a tree made of light, memories hanging on it, presents beneath.
import * as THREE from './vendor/three.module.min.js';

export const THEMES = [
  { name: '松林金', deep: '#0c5a3c', tip: '#8fe0a4', light: '#ffd98a', balls: ['#d9a441', '#b3243b', '#f3e3c0'], sky: ['#050b18', '#17324a'], gift: ['#a8293c', '#1f6b4a', '#c99a3f'] },
  { name: '莓果红', deep: '#7a1534', tip: '#ff9db0', light: '#ffd0a8', balls: ['#ffd7c2', '#e04f6d', '#c9964a'], sky: ['#10081a', '#43213f'], gift: ['#c23a5b', '#e8c9a0', '#6d1f3e'] },
  { name: '冰湖蓝', deep: '#0f4c7a', tip: '#a5e6ff', light: '#e2f4ff', balls: ['#dff3ff', '#4fa7d8', '#b7c4e8'], sky: ['#040a1a', '#17406a'], gift: ['#2c6fa3', '#dbe9f2', '#6f8fc9'] },
  { name: '初雪白', deep: '#6d7a86', tip: '#ffffff', light: '#ffe6bd', balls: ['#e6c27a', '#f4efe6', '#c98f6b'], sky: ['#080c18', '#2f3950'], gift: ['#efe6d6', '#b98a52', '#8c3b3b'] },
];

const TAU = Math.PI * 2;
const TOP = 7.0, BOTTOM = 0.95;
const radiusAt = y => 2.55 * Math.pow(Math.max(0, 1 - (y - BOTTOM) / (TOP - BOTTOM)), 0.92) + 0.1;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);

// Deterministic randomness keeps the tree identical for giver and receiver.
function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const glowTexture = () => canvasTexture(128, 128, (x) => {
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)');
  g.addColorStop(0.45, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
});

const POINT_VERT = `
  attribute vec3 aHeart; attribute vec4 aData; // size, random, brightness, height 0..1
  uniform float uTime, uMorph, uLit, uScale, uBurst;
  varying float vRnd, vBright, vOn;
  void main() {
    float k = clamp(uMorph * 1.6 - aData.y * 0.6, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    vec3 p = mix(position, aHeart, k);
    float mid = sin(k * 3.14159);
    float a = mid * (1.2 + aData.y * 1.6);
    p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz * (1.0 + mid * 0.35);
    p.x += sin(uTime * 0.9 + p.y * 1.4 + aData.y * 6.0) * 0.012;
    p.xz *= 1.0 + uBurst * (0.25 + aData.y * 0.9);
    p.y += uBurst * (aData.y - 0.3) * 1.4;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vRnd = aData.y; vBright = aData.z;
    vOn = smoothstep(aData.w - 0.04, aData.w + 0.04, uLit * 1.1 - 0.04);
    gl_PointSize = max(1.0, aData.x * uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const NEEDLE_FRAG = `
  uniform vec3 uDeep, uTip, uLight; uniform float uTime, uMorph;
  varying float vRnd, vBright, vOn;
  void main() {
    // Each point is drawn as one thin needle at its own angle.
    float a = (vRnd - 0.5) * 2.5 + 1.57;
    vec2 q = gl_PointCoord - 0.5;
    q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    if (q.x * q.x * 4.2 + q.y * q.y * 270.0 > 1.0) discard;
    float tw = 0.85 + 0.15 * sin(uTime * (0.8 + vRnd * 2.2) + vRnd * 40.0);
    vec3 c = mix(uDeep * 0.22, uDeep, smoothstep(0.15, 0.75, vBright));
    c = mix(c, uTip, smoothstep(0.6, 1.0, vBright) * 0.55);
    c = mix(c, uLight, step(0.95, fract(vRnd * 57.0)) * vOn * 0.85);
    vec3 warm = mix(vec3(0.62, 0.03, 0.08), uLight, pow(fract(vRnd * 91.0), 2.5));
    c = mix(c, warm, uMorph);
    gl_FragColor = vec4(c * mix(0.34, 1.05, vOn) * tw, 1.0);
    #include <colorspace_fragment>
  }`;
const BULB_FRAG = `
  uniform vec3 uLight; uniform float uTime;
  varying float vRnd, vBright, vOn;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(0.34, 0.12, d);
    float halo = pow(max(0.0, 1.0 - d), 2.6);
    float tw = 0.72 + 0.28 * sin(uTime * 1.7 + vRnd * 30.0);
    vec3 c = mix(uLight, vec3(1.0), core * 0.75);
    float a = (core + halo * 0.75) * tw * mix(0.07, 1.0, vOn) * vBright;
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  }`;

function heartPoint(rand, shell) {
  const t = rand() * TAU;
  const s = shell ? 0.86 + rand() * 0.14 : Math.sqrt(rand());
  const x = 16 * Math.sin(t) ** 3;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  const depth = Math.sqrt(Math.max(0, 1 - s * s)) * 1.15 + 0.12;
  return [x * s * 0.172, y * s * 0.172 + 4.1, (rand() * 2 - 1) * depth];
}
function pointCloud(list, frag, uniforms, solidPoints = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(p => p.pos), 3));
  g.setAttribute('aHeart', new THREE.Float32BufferAttribute(list.flatMap(p => p.heart), 3));
  g.setAttribute('aData', new THREE.Float32BufferAttribute(list.flatMap(p => p.data), 4));
  const m = new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: frag, uniforms, ...(solidPoints ? {} : { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }) });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

export function createScene(canvas, { onPick = () => {}, reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#17324a', 26, 74);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 160);
  const glow = glowTexture();
  const rand = rng(1225);

  const U = {
    uTime: { value: 0 }, uMorph: { value: 0 }, uLit: { value: 0 }, uScale: { value: 1 }, uBurst: { value: 0 },
    uDeep: { value: new THREE.Color() }, uTip: { value: new THREE.Color() }, uLight: { value: new THREE.Color() },
  };

  // --- reflections for the glass and metal ornaments
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color('#0b1626');
    const panel = (color, k, x, y, z, w, h) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel('#ffe2b0', 9, 4, 4, 5, 3, 3); panel('#bcd8ff', 4, -6, 3, 3, 3, 5); panel('#ffffff', 3, 0, 7, -2, 6, 2); panel('#ffb98a', 2, 1, -4, 5, 6, 2);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.03).texture;
    pmrem.dispose();
  }
  const treeLight = new THREE.PointLight('#ffd98a', 0, 16, 1.4);
  treeLight.position.set(0, 2.4, 4.6);
  scene.add(treeLight, new THREE.HemisphereLight('#9cc4ff', '#1a2436', 0.55));

  // --- sky
  const skyU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 a,b; varying float h; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-0.02, 0.42, h)), 1.0);\n#include <colorspace_fragment>\n}',
  })));
  {
    const pos = [];
    for (let i = 0; i < 700; i++) {
      const a = rand() * TAU, y = 0.06 + rand() * 0.94, r = Math.sqrt(1 - y * y);
      pos.push(Math.cos(a) * r * 80, y * 80, Math.sin(a) * r * 80);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#dbe8ff', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.6, fog: false, depthWrite: false })));
  }

  // --- ground and distant forest
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshStandardMaterial({ color: '#5f7da3', roughness: 1, envMapIntensity: 0.12 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.02;
  scene.add(pool);
  {
    const cone = new THREE.ConeGeometry(1, 1, 7);
    const forest = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: '#23405a', roughness: 1, envMapIntensity: 0.3 }), 330);
    const o = new THREE.Object3D();
    for (let i = 0; i < 110; i++) {
      const a = (i / 110) * TAU + rand() * 0.05, r = 34 + rand() * 22, h = 5 + rand() * 6;
      for (let k = 0; k < 3; k++) {
        o.position.set(Math.cos(a) * r, h * (0.28 + k * 0.24), Math.sin(a) * r);
        o.scale.set(h * (0.27 - k * 0.065), h * 0.46, h * (0.27 - k * 0.065));
        o.updateMatrix(); forest.setMatrixAt(i * 3 + k, o.matrix);
      }
    }
    scene.add(forest);
  }

  // --- the tree
  const tree = new THREE.Group();
  scene.add(tree);
  const solid = new THREE.Group(); // everything that hides while the tree is a heart
  tree.add(solid);
  const bodyMat = new THREE.MeshBasicMaterial({ color: '#04120e' });
  const TIERS = 10;
  for (let k = 0; k < TIERS; k++) {
    const y = BOTTOM + (k / TIERS) * (TOP - BOTTOM), h = 1.15;
    const m = new THREE.Mesh(new THREE.ConeGeometry(radiusAt(y) * 0.6, h, 20, 1), bodyMat);
    m.position.y = y + h / 2 - 0.05;
    solid.add(m);
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.3, 14), new THREE.MeshStandardMaterial({ color: '#4a2f1f', roughness: 0.95 }));
  trunk.position.y = 0.6;
  solid.add(trunk);

  {
    const needles = [];
    for (let k = 0; k < 17; k++) {
      const y0 = BOTTOM + (k / 17) * (TOP - BOTTOM - 0.1), r = radiusAt(y0) * 1.06;
      const branches = Math.round(10 + r * 12);
      for (let b = 0; b < branches; b++) {
        const a = ((b + rand() * 0.7) / branches) * TAU + k * 0.4, len = r * (0.86 + rand() * 0.2);
        const n = Math.round(18 + len * 32);
        for (let i = 0; i < n; i++) {
          const s = 0.3 + 0.7 * Math.pow((i + rand()) / n, 0.8);
          const spread = 0.13 * (1.15 - s * 0.75) + 0.02;
          const x = len * s, side = (rand() - 0.5) * 2 * spread * 1.5;
          const y = y0 + 0.42 * (1 - s) - 0.2 * s * s + 0.13 * s ** 6 + (rand() - 0.65) * spread * 1.4;
          needles.push({
            pos: [Math.cos(a) * x - Math.sin(a) * side, y, Math.sin(a) * x + Math.cos(a) * side],
            heart: heartPoint(rand, rand() < 0.62),
            data: [0.15 + rand() * 0.1, rand(), clamp(0.2 + s * 0.65 + (rand() - 0.5) * 0.4, 0, 1), clamp((y - BOTTOM) / (TOP - BOTTOM), 0, 1)],
          });
        }
      }
    }
    tree.add(pointCloud(needles, NEEDLE_FRAG, U, true));

    const lights = [];
    const helix = (t, off = 0) => {
      const y = BOTTOM + 0.12 + t * (TOP - BOTTOM - 0.5), a = Math.pow(t, 0.86) * TAU * 7.2 + off, r = radiusAt(y) * 1.05 + 0.05;
      return [Math.cos(a) * r, y - 0.05 + Math.sin(a * 9) * 0.035, Math.sin(a) * r];
    };
    for (let i = 0; i < 250; i++) {
      const t = 1 - Math.pow(1 - (i + 0.5) / 250, 0.62);
      lights.push({ pos: helix(t), heart: heartPoint(rand, true), data: [0.3 + rand() * 0.12, rand(), 1, t] });
    }
    for (let i = 0; i < 2600; i++) {
      const t = 1 - Math.pow(1 - rand(), 0.62), p = helix(t, Math.PI * 0.5);
      lights.push({ pos: p.map(v => v + (rand() - 0.5) * 0.05), heart: heartPoint(rand, true), data: [0.05 + rand() * 0.05, rand(), 0.6, t] });
    }
    tree.add(pointCloud(lights, BULB_FRAG, U));
  }

  // --- small baubles
  const BAUBLES = 74;
  const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.22, envMapIntensity: 1.25 }), BAUBLES);
  {
    const o = new THREE.Object3D();
    for (let i = 0; i < BAUBLES; i++) {
      const t = 1 - Math.pow(1 - (i + 0.5) / BAUBLES, 0.6), y = BOTTOM + 0.05 + t * (TOP - BOTTOM - 0.9), a = i * 2.39996 + 0.9, r = radiusAt(y) * 0.99;
      o.position.set(Math.cos(a) * r, y - 0.06, Math.sin(a) * r);
      o.scale.setScalar(0.075 + rand() * 0.055);
      o.updateMatrix(); baubles.setMatrixAt(i, o.matrix);
    }
  }
  solid.add(baubles);

  // --- star
  const starMat = new THREE.MeshStandardMaterial({ color: '#d9a548', metalness: 0.75, roughness: 0.3, emissive: '#ffcf70', emissiveIntensity: 0 });
  const star = new THREE.Group();
  {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, r = i % 2 ? 0.17 : 0.4; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.07, bevelSegments: 2 });
    g.center();
    star.add(new THREE.Mesh(g, starMat));
  }
  star.position.y = TOP + 0.36;
  solid.add(star);
  const sprite = (size, opacity = 0) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size);
    return s;
  };
  const starGlow = sprite(3.6);
  starGlow.position.copy(star.position);
  solid.add(starGlow);

  // --- falling snow
  const snowU = { uTime: U.uTime, uScale: U.uScale };
  {
    const n = reduced ? 160 : 900, pos = [], seed = [];
    for (let i = 0; i < n; i++) { pos.push((rand() - 0.5) * 34, rand() * 16, (rand() - 0.5) * 34); seed.push(rand()); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const snow = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: snowU,
      vertexShader: `attribute float aSeed; uniform float uTime, uScale; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime * (0.35 + aSeed * 0.5), 16.0);
          p.x += sin(uTime * 0.5 + aSeed * 40.0) * 0.5; p.z += cos(uTime * 0.4 + aSeed * 30.0) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = (0.35 + aSeed * 0.5) * smoothstep(0.0, 1.0, p.y) * smoothstep(1.5, 5.0, -mv.z);
          gl_PointSize = min(14.0, (0.05 + aSeed * 0.07) * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(0.93, 0.96, 1.0, smoothstep(0.5, 0.1, d) * vA); }`,
    }));
    snow.frustumCulled = false;
    scene.add(snow);
  }

  // --- sparks for celebrations
  const SPARKS = 420, sparks = { pos: new Float32Array(SPARKS * 3), vel: new Float32Array(SPARKS * 3), life: 0 };
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparks.pos, 3));
  const sparkMat = new THREE.PointsMaterial({ map: glow, size: 0.34, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparkPts = new THREE.Points(sparkGeo, sparkMat);
  sparkPts.frustumCulled = false; sparkPts.visible = false;
  scene.add(sparkPts);
  function burst(at, power = 1) {
    for (let i = 0; i < SPARKS; i++) {
      const a = Math.random() * TAU, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), v = (0.6 + Math.random() * 2.6) * power;
      sparks.pos.set([at.x, at.y, at.z], i * 3);
      sparks.vel.set([Math.cos(a) * r * v, z * v + 0.8 * power, Math.sin(a) * r * v], i * 3);
    }
    sparks.life = 1;
  }

  // --- memories and presents (rebuilt whenever the gift changes)
  let theme = THEMES[0], memories = [], gifts = [];
  const hanging = new THREE.Group(), presents = new THREE.Group();
  solid.add(hanging);
  scene.add(presents);
  const capMat = new THREE.MeshStandardMaterial({ color: '#d8b468', metalness: 1, roughness: 0.3 });
  const free = root => root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== capMat) { if (o.material.map && o.material.map !== glow) o.material.map.dispose(); o.material.dispose(); } });

  function makeMemory(i, total, image) {
    const slot = total === 1 ? 0.35 : i / (total - 1);
    const y = 1.75 + slot * 3.1, yaw = 0.35 + i * 2.39996;
    const r = radiusAt(y) * 1.02 + 0.2;
    const root = new THREE.Group();
    root.position.set(Math.sin(yaw) * r, y, Math.cos(yaw) * r);
    root.rotation.y = yaw;
    const swing = new THREE.Group();
    root.add(swing);
    const item = { root, swing, yaw, y, lit: 0, target: 0, turn: null, ball: null, glow: sprite(1.5) };
    if (image) {
      const face = canvasTexture(256, 306, (x, w, h) => { x.fillStyle = '#fbf6ea'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(image, 16, 16, 224, 224); });
      const back = canvasTexture(256, 306, (x, w, h) => {
        x.fillStyle = '#c9a877'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f6e7c8'; x.lineWidth = 5; x.strokeRect(18, 18, w - 36, h - 36);
        x.fillStyle = '#fff4da'; x.font = '600 120px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', w / 2, h / 2 + 6);
      });
      const card = new THREE.Group(), g = new THREE.PlaneGeometry(0.74, 0.885);
      const a = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: back }));
      const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: face }));
      b.rotation.y = Math.PI; b.position.z = -0.012; a.position.z = 0.012;
      card.add(a, b); card.position.y = -0.42;
      swing.add(card);
      item.turn = card; item.faces = [a.material, b.material];
      item.glow.position.y = -0.4; item.glow.scale.setScalar(2.1); item.glow.position.z = -0.1;
    } else {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.29, 32, 24), new THREE.MeshPhysicalMaterial({ metalness: 0.15, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.3 }));
      ball.position.y = -0.36;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 14), capMat);
      cap.position.y = -0.05;
      swing.add(ball, cap);
      item.ball = ball; item.glow.position.y = -0.36; item.glow.position.z = 0.1;
    }
    swing.add(item.glow);
    return item;
  }

  function makeGift(i, total) {
    const root = new THREE.Group();
    const a = (i - (total - 1) / 2) * 0.62, r = 3.05 + (i % 2) * 0.12;
    root.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    root.rotation.y = a + (i % 2 ? 0.3 : -0.25);
    const s = [0.86, 0.72, 0.64][i] || 0.7;
    const paper = new THREE.MeshStandardMaterial({ color: theme.gift[i % 3], roughness: 0.55, metalness: 0.05 });
    const band = new THREE.MeshStandardMaterial({ color: i % 3 === 1 && theme !== THEMES[0] ? '#b06a5a' : '#f0d08a', roughness: 0.35, metalness: 0.45 });
    const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
    const h = s * 0.72;
    add(root, new THREE.BoxGeometry(s, h, s), paper, 0, h / 2, 0);
    add(root, new THREE.BoxGeometry(s * 0.16, h, s * 1.015), band, 0, h / 2, 0);
    add(root, new THREE.BoxGeometry(s * 1.015, h, s * 0.16), band, 0, h / 2, 0);
    const lid = new THREE.Group();
    lid.position.y = h;
    const lh = s * 0.17;
    add(lid, new THREE.BoxGeometry(s * 1.08, lh, s * 1.08), paper, 0, lh / 2, 0);
    add(lid, new THREE.BoxGeometry(s * 0.17, lh * 1.04, s * 1.095), band, 0, lh / 2, 0);
    add(lid, new THREE.BoxGeometry(s * 1.095, lh * 1.04, s * 0.17), band, 0, lh / 2, 0);
    for (const d of [-1, 1]) {
      const loop = add(lid, new THREE.TorusGeometry(s * 0.14, s * 0.035, 8, 20), band, d * s * 0.14, lh + s * 0.1, 0);
      loop.scale.set(1.25, 0.8, 1.6); loop.rotation.z = d * 0.45;
    }
    add(lid, new THREE.SphereGeometry(s * 0.06, 12, 10), band, 0, lh + s * 0.05, 0);
    root.add(lid);
    const g = sprite(2.2);
    g.position.y = h;
    root.add(g);
    return { root, lid, glow: g, h, ready: 0, target: 0, open: 0, openTarget: 0 };
  }

  function setTheme(i) {
    theme = THEMES[i] || THEMES[0];
    U.uDeep.value.set(theme.deep); U.uTip.value.set(theme.tip); U.uLight.value.set(theme.light);
    skyU.a.value.set(theme.sky[0]); skyU.b.value.set(theme.sky[1]);
    scene.fog.color.set(theme.sky[1]);
    ground.material.color.set(theme.sky[1]).lerp(new THREE.Color('#b9c6d8'), 0.28);
    treeLight.color.set(theme.light); pool.material.color.set(theme.light); sparkMat.color.set(theme.light); starGlow.material.color.set(theme.light);
    bodyMat.color.set(theme.deep).multiplyScalar(0.13);
    const c = new THREE.Color();
    for (let k = 0; k < BAUBLES; k++) baubles.setColorAt(k, c.set(theme.balls[k % 3]));
    baubles.instanceColor.needsUpdate = true;
  }

  // images: one decoded <img> or null per memory. lit: show everything already glowing.
  function setGift({ themeIndex = 0, images = [], giftCount = 0, lit = false }) {
    setTheme(themeIndex);
    for (const m of memories) { hanging.remove(m.root); free(m.root); }
    for (const g of gifts) { presents.remove(g.root); free(g.root); }
    memories = images.map((img, i) => makeMemory(i, images.length, img));
    gifts = Array.from({ length: giftCount }, (_, i) => makeGift(i, giftCount));
    memories.forEach(m => { hanging.add(m.root); if (lit) m.lit = m.target = 1; });
    gifts.forEach(g => { presents.add(g.root); if (lit) g.ready = g.target = 0.45; });
    state.litTarget = lit ? 1 : 0.02;
    state.starTarget = lit ? 1 : 0;
    if (lit) { U.uLit.value = 1; state.star = 1; }
  }

  // --- camera
  const state = { litTarget: 0, star: 0, starTarget: 0, morphTarget: 0, burst: 0, sway: false, auto: !reduced };
  const view = { yaw: 0.5, pitch: 0.1, zoom: 1, tx: 0, ty: 3.6, vYaw: 0 };
  let goal = null; // { yaw, pitch, zoom, ty }
  let insets = { left: 0, right: 0, top: 0, bottom: 0 }, inset = { ...insets };
  let W = 1, H = 1, quality = Math.min(devicePixelRatio || 1, 2), slow = 0;

  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(quality);
    renderer.setSize(W, H, false);
  }
  function placeCamera(w, h, ins, zoom, yaw, pitch, ty) {
    const aw = Math.max(120, w - ins.left - ins.right), ah = Math.max(160, h - ins.top - ins.bottom);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max((9.5 * h) / (2 * tan * ah), (6.5 * h) / (2 * tan * aw)) / zoom;
    camera.aspect = w / h;
    const dx = (ins.left - ins.right) / 2, dy = (ins.top - ins.bottom) / 2;
    camera.setViewOffset(w, h, -dx, -dy, w, h);
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.5, ty + Math.sin(pitch) * dist), Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, ty, 0);
    camera.updateMatrixWorld();
  }
  const near = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
  function look(g) { goal = { pitch: 0.1, zoom: 1, ty: 3.6, ...g, yaw: near(view.yaw, g.yaw ?? view.yaw) }; view.vYaw = 0; }

  // --- pointer
  const pointers = new Map();
  let moved = 0, pinch = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); if (pointers.size === 1) moved = 0; else { moved = 99; pinch = 0; } });
  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 7) return;
      goal = null;
      view.yaw -= dx * 0.0065; view.vYaw = -dx * 0.0065;
      view.pitch = clamp(view.pitch + dy * 0.003, -0.08, 0.7);
    } else {
      const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) { goal = null; view.zoom = clamp(view.zoom * (d / pinch), 0.8, 2.6); }
      pinch = d;
    }
  });
  const up = e => {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && moved < 7) pick(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); goal = null; view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.0012), 0.8, 2.6); }, { passive: false });

  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  function pick(cx, cy) {
    const box = canvas.getBoundingClientRect();
    let best = null, bestD = 44;
    const test = (kind, index, world, radius) => {
      v2.copy(world).project(camera);
      if (v2.z > 1) return;
      const d = Math.hypot(((v2.x + 1) / 2) * W + box.left - cx, ((1 - v2.y) / 2) * H + box.top - cy) - radius;
      if (d < bestD) { bestD = d; best = { kind, index }; }
    };
    if (state.morphTarget < 0.5) {
      memories.forEach((m, i) => {
        // Skip ornaments on the far side of the tree.
        if (Math.cos(m.yaw - view.yaw) < 0.12) return;
        m.root.getWorldPosition(v); v.y -= 0.36; test('memory', i, v, 0);
      });
      test('star', 0, v.set(0, TOP + 0.36, 0), 0);
    }
    gifts.forEach((g, i) => { if (Math.cos(g.root.rotation.y - view.yaw) > -0.1) { g.root.getWorldPosition(v); v.y += 0.35; test('gift', i, v, 10); } });
    onPick(best || { kind: 'none' });
  }

  // --- frame loop
  let last = performance.now(), running = true;
  const dim = new THREE.Color('#33404e'), tmp = new THREE.Color();
  function step(dt) {
    const t = (U.uTime.value += dt);
    const ease = (a, b, k) => a + (b - a) * (1 - Math.exp(-dt * k));
    for (const k in inset) inset[k] = ease(inset[k], insets[k], 6);
    if (goal) {
      for (const k of ['yaw', 'pitch', 'zoom', 'ty']) view[k] = ease(view[k], goal[k], 3.2);
      if (Math.abs(view.yaw - goal.yaw) < 0.002 && Math.abs(view.zoom - goal.zoom) < 0.002) goal = null;
    } else if (!pointers.size) {
      view.vYaw *= Math.exp(-dt * 3);
      view.yaw += view.vYaw;
      if (state.auto) view.yaw += dt * (state.sway ? Math.cos(t * 0.32) * 0.05 : 0.1);
    }
    U.uLit.value = ease(U.uLit.value, state.litTarget, 1.6);
    U.uMorph.value += clamp(state.morphTarget - U.uMorph.value, -dt * 0.5, dt * 0.5);
    state.burst = ease(state.burst, 0, 1.5);
    U.uBurst.value = smooth(clamp(state.burst, 0, 1));
    const keep = clamp(1 - U.uMorph.value * 4, 0, 1);
    solid.visible = keep > 0.01;
    solid.scale.setScalar(Math.max(0.01, smooth(keep)));

    state.star = ease(state.star, state.starTarget, 1.8);
    starMat.emissiveIntensity = state.star * 0.6;
    starGlow.material.opacity = state.star * (0.8 + Math.sin(t * 2.1) * 0.12);
    star.rotation.y = view.yaw + Math.sin(t * 0.6) * 0.5;
    const lit = U.uLit.value;
    treeLight.intensity = 2 + lit * 22;
    pool.material.opacity = 0.02 + lit * 0.17;

    memories.forEach((m, i) => {
      m.lit = ease(m.lit, m.target, 2.6);
      m.swing.rotation.z = Math.sin(t * 1.1 + i * 1.7) * 0.05;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + i);
      m.glow.material.color.set(theme.light);
      m.glow.material.opacity = 0.16 + pulse * 0.26 * (1 - m.lit) + m.lit * 0.3;
      if (m.ball) {
        tmp.set(theme.balls[i % 3]);
        m.ball.material.color.copy(dim).lerp(tmp, 0.25 + m.lit * 0.75);
        m.ball.material.emissive.set(theme.light); m.ball.material.emissiveIntensity = 0.05 + pulse * 0.1 * (1 - m.lit) + m.lit * 0.1;
      } else {
        m.turn.rotation.y = smooth(clamp(m.lit, 0, 1)) * Math.PI;
        m.faces[0].color.setScalar(0.55 + pulse * 0.2); m.faces[1].color.setScalar(0.92);
      }
    });
    gifts.forEach((g, i) => {
      g.ready = ease(g.ready, g.target, 2.5);
      g.open += clamp(g.openTarget - g.open, 0, dt * 0.9);
      const o = smooth(g.open), hop = g.target === 1 && !g.openTarget && !reduced ? Math.max(0, Math.sin(t * 3.2 + i * 1.1)) ** 6 : 0;
      g.root.position.y = hop * 0.13;
      g.lid.position.set(o * 0.62, g.h + Math.sin(o * Math.PI) * 1.1 - o * g.h * 0.92, -o * 0.1);
      g.lid.rotation.z = -o * 1.1;
      g.glow.material.color.set(theme.light);
      g.glow.material.opacity = g.ready * 0.28 + Math.sin(o * Math.PI) * 0.6 + o * 0.12;
    });

    if (sparks.life > 0) {
      sparks.life = Math.max(0, sparks.life - dt * 0.42);
      for (let i = 0; i < SPARKS * 3; i++) {
        sparks.vel[i] *= Math.exp(-dt * 0.9);
        if (i % 3 === 1) sparks.vel[i] -= dt * 0.9;
        sparks.pos[i] += sparks.vel[i] * dt;
      }
      sparkGeo.attributes.position.needsUpdate = true;
    }
    sparkPts.visible = sparks.life > 0;
    sparkMat.opacity = sparks.life;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    // Step the resolution down on phones that can't keep up.
    slow = now - last > 34 && !document.hidden ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 50 && quality > 1) { quality = Math.max(1, quality - 0.5); slow = 0; resize(); }
    last = now;
    if (!running || document.hidden) return;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
    step(dt);
    placeCamera(W, H, inset, view.zoom, view.yaw, view.pitch, view.ty);
    U.uScale.value = (H * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    renderer.render(scene, camera);
  }
  resize();
  setTheme(0);
  requestAnimationFrame(frame);

  return {
    setGift, setTheme, resize,
    setInsets(i) { insets = { left: 0, right: 0, top: 0, bottom: 0, ...i }; },
    wander(sway = false) { state.sway = sway; },
    lookHome(opts = {}) { look({ ...opts }); },
    lookAtMemory(i) { const m = memories[i]; if (m) look({ yaw: m.yaw, ty: 3.6 + (m.y - 3.6) * 0.62, zoom: 1.7, pitch: 0.06 }); },
    lookAtGifts() { look({ yaw: 0, ty: 2.5, zoom: 1.45, pitch: 0.2 }); },
    lookAtStar() { look({ yaw: view.yaw, ty: 5.2, zoom: 1.5, pitch: 0.02 }); },
    lightMemory(i, share) { memories[i].target = 1; state.litTarget = share * 0.92; memories[i].root.getWorldPosition(v); v.y -= 0.36; burst(v, 0.45); },
    lightStar() { state.litTarget = 1; state.starTarget = 1; state.burst = reduced ? 0 : 1; burst(v.set(0, TOP + 0.36, 0), 1.5); },
    readyGifts() { gifts.forEach(g => (g.target = 1)); },
    openGift(i) { const g = gifts[i]; g.openTarget = 1; g.root.getWorldPosition(v); v.y += 0.5; burst(v, 0.7); },
    setHeart(on) { state.morphTarget = on ? 1 : 0; state.sway = on; if (on) look({ yaw: 0, ty: 3.9 }); },
    get heart() { return state.morphTarget > 0.5; },
    // Renders the tree by itself at any size and hands back a 2D canvas.
    snapshot(w, h, ins) {
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const scale = U.uScale.value;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      placeCamera(w, h, { left: 0, right: 0, top: 0, bottom: 0, ...ins }, 1, 0.12, 0.08, 3.6);
      U.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      renderer.render(scene, camera);
      out.getContext('2d').drawImage(canvas, 0, 0);
      U.uScale.value = scale;
      resize();
      return out;
    },
    // Test hook: where a target sits on screen right now.
    screenOf(kind, i = 0) {
      if (kind === 'memory') { memories[i].root.getWorldPosition(v); v.y -= 0.36; } else if (kind === 'gift') { gifts[i].root.getWorldPosition(v); v.y += 0.35; } else v.set(0, TOP + 0.36, 0);
      v.project(camera);
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];
    },
  };
}
