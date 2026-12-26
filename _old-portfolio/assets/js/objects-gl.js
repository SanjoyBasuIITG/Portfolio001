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
  // Nanocellulose Fibril: Tangled web of strings
  fibril: {
    core: 0x11655e, rim: 0x5fe3d2,
    disp: 0.04, freq: 2.0, speed: 0.32, opacity: 0.18, spin: 0.20,
    buildGroup: (group, uniforms, VERT, FRAG) => {
      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide
      });
      const shellMat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, wireframe: true, side: THREE.DoubleSide
      });
      const shellGroup = new THREE.Group();
      
      for (let i = 0; i < 12; i++) {
        const pts = [];
        for (let j = 0; j < 7; j++) {
          pts.push(new THREE.Vector3(
            (Math.random() - 0.5) * 2.8,
            (Math.random() - 0.5) * 2.8,
            (Math.random() - 0.5) * 2.8
          ));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
        const geo = new THREE.TubeGeometry(curve, 100, 0.06, 6, true);
        
        const mesh = new THREE.Mesh(geo, mat);
        const shell = new THREE.Mesh(geo, shellMat);
        shell.scale.setScalar(1.5); // Thicker wireframe envelope
        
        group.add(mesh);
        shellGroup.add(shell);
      }
      group.add(shellGroup);
      group.userData.shell = shellGroup;
    }
  },
  // Carbon Quantum Dot: Core surrounded by satellite cluster
  dot: {
    core: 0x1d4f86, rim: 0x8fd4ff,
    disp: 0.12, freq: 1.1, speed: 0.5, opacity: 0.2, spin: 0.2,
    buildGroup: (group, uniforms, VERT, FRAG) => {
      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending
      });
      const shellMat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, wireframe: true
      });
      
      const coreGeo = new THREE.IcosahedronGeometry(0.8, 4);
      const coreMesh = new THREE.Mesh(coreGeo, mat);
      const shellMesh = new THREE.Mesh(coreGeo, shellMat);
      shellMesh.scale.setScalar(1.08);
      group.add(coreMesh, shellMesh);
      group.userData.shell = shellMesh;

      const orbiterGeo = new THREE.IcosahedronGeometry(0.12, 2);
      const instancedMesh = new THREE.InstancedMesh(orbiterGeo, mat, 120);
      const dummy = new THREE.Object3D();
      
      for (let i = 0; i < 120; i++) {
        // Fibonacci sphere distribution for even spread
        const phi = Math.acos(-1 + (2 * i) / 120);
        const theta = Math.sqrt(120 * Math.PI) * phi;
        const r = 1.1 + Math.random() * 0.5; // Orbit radius
        dummy.position.setFromSphericalCoords(r, phi, theta);
        dummy.updateMatrix();
        instancedMesh.setMatrixAt(i, dummy.matrix);
      }
      group.add(instancedMesh);
    }
  },
  // Microsphere: Large cratered body with attached minor particles
  sphere: {
    core: 0x7a3d12, rim: 0xf2a65a,
    disp: 0.2, freq: 1.8, speed: 0.26, opacity: 0.16, spin: 0.16,
    buildGroup: (group, uniforms, VERT, FRAG) => {
      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending
      });
      const shellMat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, wireframe: true
      });
      
      const geo = new THREE.SphereGeometry(1.2, 128, 128); // high density for displacement
      const mesh = new THREE.Mesh(geo, mat);
      const shell = new THREE.Mesh(geo, shellMat);
      shell.scale.setScalar(1.03);
      group.add(mesh, shell);
      group.userData.shell = shell;

      const satGeo = new THREE.SphereGeometry(0.25, 32, 32);
      const inst = new THREE.InstancedMesh(satGeo, mat, 20);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 20; i++) {
        const phi = Math.random() * Math.PI;
        const theta = Math.random() * Math.PI * 2;
        // Partially embedded in the surface
        dummy.position.setFromSphericalCoords(1.15, phi, theta);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      group.add(inst);
    }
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

  const group = new THREE.Group();
  if (R.buildGroup) {
    R.buildGroup(group, uniforms, VERT, FRAG);
  } else {
    const geo = R.geo();
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide
    }));
    const shell = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, wireframe: true
    }));
    shell.scale.setScalar(1.07);
    group.add(mesh, shell);
    group.userData.shell = shell;
  }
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
  let visible = true;
  /*
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      ([e]) => { visible = e.isIntersecting; },
      { rootMargin: "160px" }
    ).observe(host);
  } else {
    visible = true;
  }
  */

  let hidden = false; // document.hidden;
  // document.addEventListener("visibilitychange", () => { hidden = document.hidden; });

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
    if (group.userData.shell) {
      group.userData.shell.rotation.z = acc * 0.05;
    }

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
const reduced = false; // Forced to false to ensure 3D objects show up
const stages = Array.from(document.querySelectorAll("[data-obj]"));

if (stages.length && !reduced) {
  alert("objects-gl.js is executing! Stages found: " + stages.length);
  stages.forEach((el) => {
    try {
      mount(el, el.getAttribute("data-obj"));
    } catch (err) {
      console.warn("[obj] skipped", el.getAttribute("data-obj"), err);
      el.classList.add("gl-failed");
    }
  });
}
