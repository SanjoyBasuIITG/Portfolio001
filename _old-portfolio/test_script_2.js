
    /* ============================================================
   Material objects
   Three interactive 3D pieces, one per material Sanjoy actually
   makes: a cellulose nanofibril, a carbon quantum dot, and a
   drug-loaded microsphere.

   Each stage gets its own small renderer. One shared context with
   scissored viewports would save contexts, but the cards reflow to
   a single column on narrow screens and per-card canvases keep the
   object locked to its own caption without re-deriving layout every
   frame. Four contexts total (with the hero) is well inside limits,
   and stages only render while on screen.
   ============================================================ */

import * as THREE from "three";

/* ---------- shared GLSL ---------- */

// Ashima simplex noise — drives surface displacement. Cheap enough at
// these vertex counts and far less regular-looking than layered sines
// on a closed surface, where sine banding reads as obvious stripes.
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}`;

const VERT = /* glsl */ `
uniform float uTime, uDisp, uHover, uFreq, uSpeed;
varying vec3 vN;
varying vec3 vView;
varying float vD;
${NOISE}
void main() {
  float d = snoise(position * uFreq + vec3(0.0, 0.0, uTime * uSpeed));
  // Hover pushes the surface out slightly — reads as the object
  // energising rather than merely spinning faster.
  float amt = uDisp * (1.0 + uHover * 0.85);
  vec3 p = position + normal * d * amt;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  vD = d;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3  uCore, uRim;
uniform float uHover, uOpacity;
varying vec3 vN;
varying vec3 vView;
varying float vD;
void main() {
  // Fresnel: grazing angles glow, face-on stays dark. This single term
  // is what gives the glassy edge-lit look; without it the mesh reads
  // as flat plastic.
  float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0), 2.6);
  vec3 col = mix(uCore, uRim, f);
  col += uRim * vD * 0.25;          // noise crests catch extra light
  col *= 0.55 + f * 1.75 + uHover * 0.45;
  float a = clamp(uOpacity + f * 0.9, 0.0, 1.0);
  gl_FragColor = vec4(col, a);
}`;

/* ---------- object recipes ---------- */
const RECIPES = {
  // Twisted bundle: a nanofibril is a long, coiled cellulose chain.
  fibril: {
    geo: () => new THREE.TorusKnotGeometry(1.0, 0.30, 180, 24, 2, 3),
    core: 0x11655e, rim: 0x5fe3d2,
    disp: 0.055, freq: 1.5, speed: 0.32, opacity: 0.18, spin: 0.26,
  },
  // Faceted and emissive: quantum dots fluoresce cyan-blue under UV.
  dot: {
    geo: () => new THREE.IcosahedronGeometry(1.28, 4),
    core: 0x1d4f86, rim: 0x8fd4ff,
    disp: 0.12, freq: 1.1, speed: 0.5, opacity: 0.2, spin: 0.2,
  },
  // Soft, swollen shell: a polymer bead holding drug, floating.
  // 72 segments (~10k tris) is indistinguishable from 96 at this size
  // and noticeably kinder to low-end phones.
  sphere: {
    geo: () => new THREE.SphereGeometry(1.32, 72, 72),
    core: 0x7a3d12, rim: 0xf2a65a,
    disp: 0.16, freq: 0.95, speed: 0.26, opacity: 0.16, spin: 0.16,
  },
};

function mount(host, kind) {
  const R = RECIPES[kind];
  if (!R) throw new Error("unknown object: " + kind);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.z = 5.2;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const uniforms = {
    uTime:    { value: Math.random() * 40 },   // desync the three stages
    uDisp:    { value: R.disp },
    uHover:   { value: 0 },
    uFreq:    { value: R.freq },
    uSpeed:   { value: R.speed },
    uCore:    { value: new THREE.Color(R.core) },
    uRim:     { value: new THREE.Color(R.rim) },
    uOpacity: { value: R.opacity },
  };

  const geo = R.geo();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  // Outer wireframe shell, sharing the same uniforms so it breathes in
  // lockstep with the solid rather than sliding against it.
  const shell = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      wireframe: true,
    })
  );
  shell.scale.setScalar(1.07);

  const group = new THREE.Group();
  group.add(mesh, shell);
  scene.add(group);

  /* ---------- sizing ---------- */
  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();

  // Both, not either: ResizeObserver catches layout changes the window
  // never sees (a column reflow at constant viewport width), but its
  // callbacks are delivered during the rendering steps, so a throttled
  // or non-compositing tab can stall them. The window listener is the
  // cheap backstop. resize() is idempotent.
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(host);
  window.addEventListener("resize", resize);

  /* ---------- interaction ---------- */
  let hoverT = 0, hoverC = 0;          // target / current
  let dragging = false;
  let lastX = 0, lastY = 0;
  let velX = 0, velY = 0;              // carried spin from a flick
  let manX = 0, manY = 0;              // accumulated manual rotation

  host.addEventListener("pointerenter", () => { hoverT = 1; });
  host.addEventListener("pointerleave", () => { hoverT = 0; });

  host.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    host.setPointerCapture(e.pointerId);
    host.classList.add("grabbing");
  });

  host.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    velX = dx * 0.006;
    velY = dy * 0.006;
    manX += velX;
    manY += velY;
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    if (e && e.pointerId !== undefined && host.hasPointerCapture(e.pointerId)) {
      host.releasePointerCapture(e.pointerId);
    }
    host.classList.remove("grabbing");
  }
  host.addEventListener("pointerup", endDrag);
  host.addEventListener("pointercancel", endDrag);

  /* ---------- visibility gate ---------- */
  let visible = false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      ([e]) => { visible = e.isIntersecting; },
      { rootMargin: "160px" }
    ).observe(host);
  } else {
    visible = true;
  }

  let hidden = document.hidden;
  document.addEventListener("visibilitychange", () => { hidden = document.hidden; });

  /* ---------- loop ---------- */
  renderer.compile(scene, camera);   // link before the first draw, not during it

  const clock = new THREE.Clock();
  let acc = 0;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (hidden || !visible) return;

    hoverC += (hoverT - hoverC) * 0.09;
    uniforms.uHover.value = hoverC;

    // Hover speeds the surface animation as well as the spin.
    acc += dt * (1 + hoverC * 1.1);
    uniforms.uTime.value += dt * (1 + hoverC * 1.1);

    if (!dragging) {
      // Flick momentum bleeds off, then idle spin takes back over.
      velX *= 0.94;
      velY *= 0.94;
      manX += velX;
      manY += velY;
    }

    group.rotation.y = acc * R.spin + manX;
    group.rotation.x = Math.sin(acc * 0.35) * 0.16 + manY;
    shell.rotation.z = acc * 0.05;

    renderer.render(scene, camera);
  }
  frame();

  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    console.warn("[obj] context lost:", kind);
  });

  host.classList.add("gl-ready");
}

/* ---------- bootstrap ----------
   Must run after RECIPES/VERT/FRAG are initialised: mount() reads them,
   and `const` bindings are in the temporal dead zone until their
   declaration is evaluated, so calling mount() from the top of the
   module throws ReferenceError on every stage. */
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const stages = Array.from(document.querySelectorAll("[data-obj]"));

if (stages.length && !reduced) {
  stages.forEach((el) => {
    try {
      mount(el, el.getAttribute("data-obj"));
    } catch (err) {
      console.warn("[obj] skipped", el.getAttribute("data-obj"), err);
      el.classList.add("gl-failed");
    }
  });
}

    /* ============================================================
   Pharmacy → Biomedical engineering
   A scroll-driven descent through Sanjoy's actual career.

   Two acts and the pivot between them. His pharmacy work lived at
   the microsphere scale; his engineering work lives at the nano
   scale — so descending through scale IS the career transition.

     ACT I — PHARMACY
       10 mm   tablet              B.Pharm  2018-22
      500 um   floating microsphere M.Pharm 2023-24
     ---- the turn: medicines to materials, 2024 ----
     ACT II — BIOMEDICAL ENGINEERING
        1 mm   pseudostem fibre    M.Tech   2025
      100 um   cast film           M.Tech
        5 nm   nanocellulose fibril M.Tech
        3 nm   carbon quantum dot  M.Tech
      0.1 nm   molecular bonds

   Scale steps back up at the fibre: Act II restarts from raw farm
   waste. That is deliberate — the gauge reads era, not magnification,
   because this is a journey rather than a zoom.

   Strata anchor to real sections, so the layer behind the reader
   matches the text they are on. The turn lands on "About", whose
   first line is "I started with medicines, then moved to materials."
   ============================================================ */

import * as THREE from "three";
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/* ---------- geometry of the descent ---------- */
const START_Z = 12;
// SPREAD must exceed SPACING, or the camera falls into empty space between
// strata and the screen goes black. Overlapping them also puts two colours
// on screen at once, which is what stops the descent reading as monotone.
const SPACING = 54;      // distance between strata
const SPREAD = 58;       // half-thickness of a stratum (deliberately > SPACING)
const FADE = 118;        // distance over which a stratum dissolves
const NEAR = 6;          // fade-in distance; must stay far below SPREAD

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

/* ============================================================
   Shaders
   ============================================================ */

/* Solid instanced bodies: tablets, microspheres, quantum dots, nodes.
   Fresnel rim is what makes these read as lit volumes rather than
   flat silhouettes. */
const SOLID_VERT = /* glsl */ `
  // Per-instance tint. A stratum painted one flat colour reads as a
  // monotone wash however bright it is; spreading each layer across a
  // small hue range is what gives it depth.
  attribute vec3 aTint;
  uniform float uTime, uRise, uWobble, uSpan;
  varying vec3  vN;
  varying vec3  vView;
  varying vec3  vTint;
  varying float vFade;
  varying float vSeed;

  void main() {
    vTint = aTint;
    vec3 p = position;

    #ifdef USE_INSTANCING
      vec4 world = instanceMatrix * vec4(p, 1.0);
      vec3 nrm   = normalize(mat3(instanceMatrix) * normal);
      float seed = instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 1.3;
    #else
      vec4 world = vec4(p, 1.0);
      vec3 nrm   = normal;
      float seed = 0.0;
    #endif

    // Microspheres float. Wrapped with mod so the column never empties.
    world.y = mod(world.y + uTime * uRise + uSpan, uSpan * 2.0) - uSpan;
    world.x += sin(uTime * 0.5 + seed) * uWobble;

    vec4 mv = modelViewMatrix * world;
    float d = -mv.z;

    // Dissolve on approach and on exit — the camera flies through these
    vFade = smoothstep(0.0, ${NEAR}.0, d) * (1.0 - smoothstep(${FADE}.0 * 0.42, ${FADE}.0, d));
    vN    = normalize(normalMatrix * nrm);
    vView = normalize(-mv.xyz);
    vSeed = seed;

    gl_Position = projectionMatrix * mv;
  }`;

const SOLID_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3  uCore, uRim;
  uniform float uOpacity, uEmissive;
  varying vec3  vN;
  varying vec3  vView;
  varying vec3  vTint;
  varying float vFade;
  varying float vSeed;

  void main() {
    float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0), 2.4);
    vec3 col = mix(uCore, uRim, f) * vTint;
    col *= 0.75 + f * 2.1 + uEmissive;
    float a = (uOpacity + f * 0.95) * vFade;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }`;

/* Point clouds */
const POINT_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3  aTint;
  uniform float uTime, uDpr, uDrift, uTwinkle;
  varying float vFade;
  varying float vTw;
  varying vec3  vTint;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.30 + aPhase) * uDrift;
    p.y += cos(uTime * 0.26 + aPhase * 1.3) * uDrift;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = -mv.z;
    vFade = smoothstep(0.0, ${NEAR}.0, d) * (1.0 - smoothstep(${FADE}.0 * 0.42, ${FADE}.0, d));
    vTw   = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * 1.9 + aPhase * 3.3));
    vTint = aTint;

    gl_PointSize = aSize * uDpr * (150.0 / max(d, 1.0));
    gl_Position = projectionMatrix * mv;
  }`;

const POINT_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  varying float vTw;
  varying vec3  vTint;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = pow(smoothstep(0.5, 0.0, d), 2.6);
    float a = glow * vFade * vTw * uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * vTint * (0.5 + glow * 1.6), a);
  }`;

/* Line work: fibres, film grids, fibril web, bonds */
const LINE_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aPhase;
  attribute vec3  aTint;
  uniform float uTime, uDrift;
  varying float vFade;
  varying vec3  vTint;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.24 + aPhase) * uDrift;
    p.y += cos(uTime * 0.21 + aPhase * 1.2) * uDrift;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = -mv.z;
    vFade = aAlpha * smoothstep(0.0, ${NEAR}.0, d) * (1.0 - smoothstep(${FADE}.0 * 0.42, ${FADE}.0, d));
    vTint = aTint;
    gl_Position = projectionMatrix * mv;
  }`;

const LINE_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  varying vec3 vTint;
  void main() {
    float a = vFade * uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * vTint, a);
  }`;

/* ============================================================
   Builders — each returns an array of THREE objects centred on z=0
   ============================================================ */

function solidMat(core, rim, opacity, emissive, shared) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uCore: { value: new THREE.Color(core) },
      uRim: { value: new THREE.Color(rim) },
      uOpacity: { value: opacity },
      uEmissive: { value: emissive || 0 },
    }, shared),
    vertexShader: SOLID_VERT,
    fragmentShader: SOLID_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function scatter(count, radius, yScale) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = radius * Math.sqrt(rand(0.08, 1));
    const a = Math.random() * Math.PI * 2;
    out.push(new THREE.Vector3(
      Math.cos(a) * r,
      Math.sin(a) * r * (yScale === undefined ? 0.78 : yScale),
      rand(-SPREAD, SPREAD)
    ));
  }
  return out;
}

/* tintPair: two colours each instance is randomly mixed between, so a
   stratum spans a hue range instead of being one flat colour. */
function instanced(geo, mat, places, scaleRange, tintPair) {
  const m = new THREE.InstancedMesh(geo, mat, places.length);
  const o = new THREE.Object3D();
  const tints = new Float32Array(places.length * 3);
  const A = new THREE.Color(tintPair ? tintPair[0] : 0xffffff);
  const B = new THREE.Color(tintPair ? tintPair[1] : 0xffffff);
  const c = new THREE.Color();

  places.forEach((p, i) => {
    o.position.copy(p);
    o.rotation.set(rand(0, 6.28), rand(0, 6.28), rand(0, 6.28));
    o.scale.setScalar(rand(scaleRange[0], scaleRange[1]));
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);

    c.copy(A).lerp(B, Math.random());
    const b = rand(0.78, 1.28);            // brightness spread as well as hue
    tints[i * 3] = c.r * b;
    tints[i * 3 + 1] = c.g * b;
    tints[i * 3 + 2] = c.b * b;
  });

  m.instanceMatrix.needsUpdate = true;
  m.geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(tints, 3));
  m.frustumCulled = false;   // instances drift in the shader, so CPU bounds lie
  return m;
}

/* --- ACT I --- */

// Compressed discs, tumbling. The first thing he learned to make.
function tablets(shared) {
  const geo = new THREE.CylinderGeometry(1, 1, 0.4, 26, 1);
  const mat = solidMat(0x8a7d66, 0xfff4d8, 0.30, 0.25, shared);
  mat.uniforms.uRise.value = 0.0;
  return [instanced(geo, mat, scatter(62, 44), [1.6, 3.6], [0xfff0cf, 0xd8b48a])];
}

// Buoyant beads with a denser drug core — his M.Pharm dissertation.
// They rise, because floating in the stomach was the entire point.
function microspheres(shared) {
  // 20×14 rather than 26×18: this is the heaviest stratum (two instanced
  // meshes over ~48 beads) and the silhouette is identical at this size.
  const shellGeo = new THREE.SphereGeometry(1, 20, 14);
  const coreGeo = new THREE.SphereGeometry(1, 12, 9);
  const places = scatter(60, 44);

  const shell = instanced(shellGeo, solidMat(0x8a4d18, 0xf0b070, 0.15, 0.06, shared), places, [2.0, 4.4],
                          [0xffc078, 0xe8845f]);

  // Same centres, smaller radius: the payload inside the bead
  const coreMat = solidMat(0xba6520, 0xffdca8, 0.34, 0.30, shared);
  const core = new THREE.InstancedMesh(coreGeo, coreMat, places.length);
  const o = new THREE.Object3D();
  const tmp = new THREE.Matrix4();
  for (let i = 0; i < places.length; i++) {
    shell.getMatrixAt(i, tmp);
    o.position.setFromMatrixPosition(tmp);
    const s = new THREE.Vector3().setFromMatrixScale(tmp).x;
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(s * 0.42);
    o.updateMatrix();
    core.setMatrixAt(i, o.matrix);
  }
  core.instanceMatrix.needsUpdate = true;
  // Hand-built instances still need aTint, or the attribute reads zero
  // and every core renders black.
  const ct = new Float32Array(places.length * 3);
  const cA = new THREE.Color(0xffe6bb), cB = new THREE.Color(0xffb066), cc = new THREE.Color();
  for (let i = 0; i < places.length; i++) {
    cc.copy(cA).lerp(cB, Math.random());
    const b = rand(0.85, 1.25);
    ct[i * 3] = cc.r * b; ct[i * 3 + 1] = cc.g * b; ct[i * 3 + 2] = cc.b * b;
  }
  core.geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(ct, 3));
  core.frustumCulled = false;
  return [shell, core];
}

// The pivot. A threshold disc whose colour crosses amber to teal with
// radius, plus spokes — warm dispersing, cool cohering.
function turn(shared) {
  const N = 3200;
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const tint = new Float32Array(N * 3);
  const warm = new THREE.Color(0xf2a65a);
  const cool = new THREE.Color(0x5fe3d2);
  const c = new THREE.Color();

  for (let i = 0; i < N; i++) {
    const t = Math.pow(Math.random(), 0.55);
    const r = 6 + t * 34;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.sin(a) * r * 0.78;
    pos[i * 3 + 2] = rand(-SPREAD * 0.5, SPREAD * 0.5);
    c.copy(warm).lerp(cool, clamp(t * 1.25, 0, 1));
    tint[i * 3] = c.r; tint[i * 3 + 1] = c.g; tint[i * 3 + 2] = c.b;
    size[i] = rand(1.5, 5.2);
    phase[i] = Math.random() * Math.PI * 2;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  g.setAttribute("aTint", new THREE.BufferAttribute(tint, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uColor: { value: new THREE.Color(0xffffff) },
      uOpacity: { value: 1.0 },
      uDrift: { value: 0.7 },
      uTwinkle: { value: 0.45 },
    }, shared),
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });

  // radial spokes crossing the same gradient
  const lp = [], la = [], lph = [], lt = [];
  for (let s = 0; s < 46; s++) {
    const a = (s / 46) * Math.PI * 2;
    const ph = Math.random() * 6.28;
    for (let k = 0; k < 8; k++) {
      const r0 = 7 + (k / 8) * 32;
      const r1 = 7 + ((k + 1) / 8) * 32;
      const t0 = k / 8;
      c.copy(warm).lerp(cool, clamp(t0 * 1.25, 0, 1));
      lp.push(Math.cos(a) * r0, Math.sin(a) * r0 * 0.78, 0,
              Math.cos(a) * r1, Math.sin(a) * r1 * 0.78, 0);
      const w = Math.sin((k / 8) * Math.PI) * 0.5;
      la.push(w, w); lph.push(ph, ph);
      lt.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
  }
  return [new THREE.Points(g, mat), lineObj(lp, la, lph, lt, 0xffffff, 0.5, 0.4, shared)];
}

/* --- ACT II --- */

function fibres(shared) {
  const pos = [], alpha = [], phase = [], tint = [];
  const cA = new THREE.Color(0xb8d98f), cB = new THREE.Color(0x6fa86a), c = new THREE.Color();
  for (let s = 0; s < 92; s++) {
    c.copy(cA).lerp(cB, Math.random());
    const r = 38 * Math.sqrt(rand(0.1, 1));
    const a = Math.random() * Math.PI * 2;
    let p = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.78, rand(-SPREAD, SPREAD));
    const dir = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-0.35, 0.35)).normalize();
    const ph = Math.random() * 6.28;
    for (let i = 0; i < 16; i++) {
      const from = p.clone();
      dir.x += rand(-0.12, 0.12); dir.y += rand(-0.12, 0.12);
      dir.normalize();
      p = p.clone().addScaledVector(dir, 5.4);
      const w = Math.sin((i / 15) * Math.PI);
      pos.push(from.x, from.y, from.z, p.x, p.y, p.z);
      alpha.push(w, w); phase.push(ph, ph);
      tint.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
  }
  return [lineObj(pos, alpha, phase, tint, 0x9dc47e, 1.0, 0.5, shared)];
}

function filmLayers(shared) {
  const pos = [], alpha = [], phase = [], tint = [];
  const cA = new THREE.Color(0x5fe0c4), cB = new THREE.Color(0x3a94b8), c = new THREE.Color();
  const span = 72, half = span / 2, cells = 17, sheets = 6;
  for (let s = 0; s < sheets; s++) {
    const z = -SPREAD + (s / (sheets - 1)) * SPREAD * 2;
    const ph = s * 1.7;
    const f = 0.4 + 0.6 * (1 - Math.abs(s / (sheets - 1) - 0.5) * 2);
    c.copy(cA).lerp(cB, s / Math.max(sheets - 1, 1));
    for (let i = 0; i <= cells; i++) {
      const t = -half + (i / cells) * span;
      pos.push(-half, t, z, half, t, z);
      pos.push(t, -half, z, t, half, z);
      alpha.push(f, f, f, f); phase.push(ph, ph, ph, ph);
      for (let k = 0; k < 4; k++) tint.push(c.r, c.g, c.b);
    }
  }
  return [lineObj(pos, alpha, phase, tint, 0x46c7b2, 0.95, 0.25, shared)];
}

function web(shared) {
  const pts = scatter(280, 38);
  const pos = [], alpha = [], phase = [], tint = [];
  const cA = new THREE.Color(0x8ff0e2), cB = new THREE.Color(0x3fa8d8), c = new THREE.Color();
  pts.forEach((p, i) => {
    c.copy(cA).lerp(cB, Math.random());
    const near = pts.map((q, j) => ({ j, d: p.distanceTo(q) }))
      .filter((x) => x.j !== i).sort((a, b) => a.d - b.d).slice(0, 3);
    const ph = Math.random() * 6.28;
    near.forEach(({ j, d }) => {
      if (j < i) return;
      const w = clamp(1 - d / 22, 0.05, 1);
      pos.push(p.x, p.y, p.z, pts[j].x, pts[j].y, pts[j].z);
      alpha.push(w, w); phase.push(ph, ph);
      tint.push(c.r, c.g, c.b, c.r, c.g, c.b);
    });
  });
  return [lineObj(pos, alpha, phase, tint, 0x5fe3d2, 1.0, 0.55, shared)];
}

// Faceted crystals — quantum dots are crystalline, so low-poly is honest
function qdots(shared) {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = solidMat(0x2f6fae, 0xc4ecff, 0.42, 0.75, shared);
  return [instanced(geo, mat, scatter(160, 38), [0.9, 2.6], [0x9fe0ff, 0x9d8bf0])];
}

// Ball and stick. The last stop is order, not chaos.
function lattice(shared) {
  const n = 7, gap = 13;
  const half = ((n - 1) * gap) / 2;
  const at = (i, j, k) => new THREE.Vector3(i * gap - half, j * gap - half, k * gap - half);

  const pos = [], alpha = [], phase = [], tint = [], nodes = [];
  const cA = new THREE.Color(0xd9b4f2), cB = new THREE.Color(0x8f7ae0), c = new THREE.Color();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const p = at(i, j, k);
    nodes.push(p);
    c.copy(cA).lerp(cB, (i + j + k) / (3 * (n - 1)));
    const ph = (i + j + k) * 0.6;
    const link = (q) => {
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      alpha.push(0.9, 0.9); phase.push(ph, ph);
      tint.push(c.r, c.g, c.b, c.r, c.g, c.b);
    };
    if (i < n - 1) link(at(i + 1, j, k));
    if (j < n - 1) link(at(i, j + 1, k));
    if (k < n - 1) link(at(i, j, k + 1));
  }

  const nodeMat = solidMat(0x7d52a8, 0xf0dcff, 0.50, 0.55, shared);
  const balls = instanced(new THREE.SphereGeometry(1, 12, 8), nodeMat, nodes, [1.05, 1.3],
                          [0xe8c8ff, 0xf0a0d8]);

  return [lineObj(pos, alpha, phase, tint, 0xc79be8, 0.9, 0.2, shared), balls];
}

function lineObj(pos, alpha, phase, tint, color, opacity, drift, shared) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aAlpha", new THREE.Float32BufferAttribute(alpha, 1));
  g.setAttribute("aPhase", new THREE.Float32BufferAttribute(phase, 1));
  g.setAttribute("aTint", new THREE.Float32BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uDrift: { value: drift },
    }, shared),
    vertexShader: LINE_VERT, fragmentShader: LINE_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const o = new THREE.LineSegments(g, mat);
  o.frustumCulled = false;
  return o;
}

/* ============================================================
   The strata
   ============================================================ */
const STRATA = [
  { act: "Pharmacy",  era: "B.Pharm · 2018–22",  scale: "10 mm",  name: "tablet",               tint: "#FF3366", anchor: "#top",         at: 0.00, build: tablets },
  { act: "Pharmacy",  era: "M.Pharm · 2023–24",  scale: "500 µm", name: "floating microsphere", tint: "#FF0055", anchor: null,           at: 0.11, build: microspheres },
  { act: "The turn",  era: "2024",               scale: "—",      name: "medicines → materials",tint: "#B900FF", anchor: "#about",       at: 0.21, build: turn },
  { act: "Engineering", era: "M.Tech · 2025",    scale: "1 mm",   name: "pseudostem fibre",     tint: "#7700FF", anchor: "#research",    at: 0.34, build: fibres },
  { act: "Engineering", era: "M.Tech",           scale: "100 µm", name: "cast film",            tint: "#0066FF", anchor: "#toolkit",     at: 0.47, build: filmLayers },
  { act: "Engineering", era: "M.Tech",           scale: "5 nm",   name: "nanocellulose fibril", tint: "#00B8C4", anchor: "#materials",   at: 0.60, build: web },
  { act: "Engineering", era: "M.Tech",           scale: "3 nm",   name: "carbon quantum dot",   tint: "#00F0FF", anchor: "#journey",     at: 0.74, build: qdots },
  { act: "Structure",   era: "—",                scale: "0.1 nm", name: "molecular bonds",      tint: "#00FFAA", anchor: "#recognition", at: 0.88, build: lattice },
];

/* ============================================================
   Boot
   ============================================================ */
function boot(host) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.z = START_Z;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const renderScene = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
  bloomPass.threshold = 0.1;
  bloomPass.strength = 1.2;
  bloomPass.radius = 0.8;

  const composer = new EffectComposer(renderer);
  composer.addPass(renderScene);
  composer.addPass(bloomPass);

  const dprU = { value: Math.min(window.devicePixelRatio, 2) };
  const layers = [];

  STRATA.forEach((S, i) => {
    // Each stratum owns its clock so they never pulse in unison
    const shared = {
      uTime: { value: Math.random() * 30 },
      uDpr: dprU,
      uRise: { value: S.name.indexOf("microsphere") >= 0 ? 1.9 : 0.0 },
      uWobble: { value: 0.5 },
      uSpan: { value: 54 },
    };
    const group = new THREE.Group();
    S.build(shared).forEach((o) => group.add(o));
    group.position.z = -i * SPACING;
    scene.add(group);
    layers.push({ group, shared, z: group.position.z, spin: rand(-0.018, 0.018), def: S });
  });

  /* ---------- anchors: tie strata to real sections ---------- */
  let P = [], Z = [];
  function rebuildPath() {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    const pts = STRATA.map((S, i) => {
      let p = S.at;
      if (S.anchor) {
        const el = document.querySelector(S.anchor);
        if (el) p = clamp((el.offsetTop + el.offsetHeight * 0.3) / max, 0, 1);
      }
      return { p, z: -i * SPACING };
    });
    // Enforce a minimum gap, not just monotonic order. Sections are not
    // evenly tall: measured straight, the two Pharmacy strata land ~1%
    // of scroll apart and flash past while Act II gets most of the page.
    // MIN_GAP guarantees every stratum gets real scroll time; it is small
    // enough that each still lands on the section it belongs to.
    const MIN_GAP = 0.06;
    for (let i = 1; i < pts.length; i++) {
      pts[i].p = Math.max(pts[i].p, pts[i - 1].p + MIN_GAP);
    }
    // If pushing overflowed the track, compress back into range.
    const span = pts[pts.length - 1].p;
    if (span > 0.93) pts.forEach((q) => { q.p *= 0.93 / span; });

    P = [0, ...pts.map((q) => q.p), 1];
    // Small overshoot only. A large one flies the camera out the far side
    // of the last stratum and the screen goes black at the foot of the page.
    Z = [START_Z, ...pts.map((q) => q.z), -(STRATA.length - 1) * SPACING - 14];
  }
  rebuildPath();

  function camZAt(p) {
    for (let i = 1; i < P.length; i++) {
      if (p <= P[i]) {
        const t = (p - P[i - 1]) / Math.max(P[i] - P[i - 1], 1e-6);
        return lerp(Z[i - 1], Z[i], clamp(t, 0, 1));
      }
    }
    return Z[Z.length - 1];
  }

  /* ---------- HUD ---------- */
  const hud = document.querySelector("[data-depth]");
  const elAct = hud && hud.querySelector(".depth-act");
  const elEra = hud && hud.querySelector(".depth-era");
  const elVal = hud && hud.querySelector(".depth-val");
  const elName = hud && hud.querySelector(".depth-name");
  const elFill = hud && hud.querySelector(".depth-track i");
  let shown = -1;

  // Seed the tint now rather than on the first frame, so the ambient wash
  // is already correct on the very first paint.
  document.documentElement.style.setProperty("--depth-tint", STRATA[0].tint);

  /* ---------- input ---------- */
  const ptr = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };
  let target = 0, cur = 0;

  window.addEventListener("pointermove", (e) => {
    ptr.x = (e.clientX / window.innerWidth) * 2 - 1;
    ptr.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  function readScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    target = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
  }
  window.addEventListener("scroll", readScroll, { passive: true });
  window.addEventListener("resize", () => { rebuildPath(); readScroll(); }, { passive: true });
  readScroll();
  cur = target;

  let hidden = document.hidden;
  document.addEventListener("visibilitychange", () => { hidden = document.hidden; });

  /* ---------- loop ---------- */
  // Compile up front. Browsers link shaders in parallel, so the first draw
  // can otherwise reach a program before it has finished linking — one
  // INVALID_OPERATION and a dropped opening frame.
  layers.forEach((L) => { L.group.visible = true; });
  renderer.compile(scene, camera);

  const clock = new THREE.Clock();

  function frame() {
    requestAnimationFrame(frame);
    if (hidden) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.getElapsedTime();

    // Damped follow: the lag between wheel and camera is what gives the
    // descent weight instead of pinning it rigidly to the scrollbar.
    cur += (target - cur) * 0.055;

    const camZ = camZAt(cur);
    camera.position.z = camZ;
    camera.position.x = eased.x * 3.2 + Math.sin(t * 0.13) * 0.7;
    camera.position.y = -eased.y * 2.2 + Math.cos(t * 0.11) * 0.5;
    camera.rotation.z = eased.x * 0.03;

    eased.x += (ptr.x - eased.x) * 0.04;
    eased.y += (ptr.y - eased.y) * 0.04;

    let near = 0, nearD = Infinity;
    layers.forEach((L, i) => {
      const d = Math.abs(camZ - L.z);
      const live = d < FADE + SPREAD + 14;
      L.group.visible = live;
      if (live) {
        L.shared.uTime.value += dt;
        L.group.rotation.z += L.spin * dt;
      }
      if (d < nearD) { nearD = d; near = i; }
    });

    if (hud && near !== shown) {
      shown = near;
      const S = STRATA[near];
      if (elAct) elAct.textContent = S.act;
      if (elEra) elEra.textContent = S.era;
      if (elVal) elVal.textContent = S.scale;
      if (elName) elName.textContent = S.name;
      document.documentElement.style.setProperty("--depth-tint", S.tint);
    }
    if (elFill) elFill.style.transform = `scaleY(${cur.toFixed(3)})`;

    composer.render();
  }
  frame();

  /* ---------- resize ---------- */
  let rid;
  window.addEventListener("resize", () => {
    clearTimeout(rid);
    rid = setTimeout(() => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
      dprU.value = dpr;
      rebuildPath();
    }, 160);
  });

  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    console.warn("[scene] context lost");
  });

  host.classList.add("gl-on");
}

/* ---------- bootstrap: last, so every const above is initialised ---------- */
const host = document.getElementById("gl");
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (host && !reduced) {
  try {
    boot(host);
  } catch (err) {
    console.warn("[scene] disabled:", err);
    host.style.display = "none";
  }
}

  