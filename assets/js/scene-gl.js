import * as THREE from "three";
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';

/* ============================================================
   Cinematic Research Domain Visualizations (3 Acts)
   Act 1: Drug Delivery (Nano-spheres in fluid)
   Act 2: 3D Bioprinting (Structured Lattice/Scaffold)
   Act 3: Mechanobiology (Tension Web / Cell mechanics)
   ============================================================ */

const NUM_PARTICLES = 3200;
const NEAR = 8;
const FADE = 40;

const VERT = /* glsl */ `
  attribute vec3 aPos1;
  attribute vec3 aPos2;
  attribute vec3 aPos3;
  
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  
  uniform float uTime;
  uniform float uScroll; // 0.0 to 1.0
  uniform float uDpr;
  uniform vec2  uMouse;
  
  varying float vFade;
  varying vec3 vColor;
  
  // Colors for the 3 acts
  const vec3 C1 = vec3(0.9, 0.3, 0.1); // Amber/Red (Drug Delivery)
  const vec3 C2 = vec3(0.1, 0.8, 0.9); // Teal (Bioprinting)
  const vec3 C3 = vec3(0.7, 0.2, 0.9); // Violet (Mechanobiology)
  
  void main() {
    vec3 targetPos;
    vec3 targetColor;
    
    // Smooth transitions based on scroll
    float t1 = smoothstep(0.1, 0.4, uScroll);
    float t2 = smoothstep(0.6, 0.9, uScroll);
    
    if (uScroll < 0.5) {
      targetPos = mix(aPos1, aPos2, t1);
      targetColor = mix(C1, C2, t1);
    } else {
      targetPos = mix(aPos2, aPos3, t2);
      targetColor = mix(C2, C3, t2);
    }
    
    // Ambient fluid drift
    vec3 p = targetPos;
    p.x += sin(uTime * aSpeed + aPhase) * 2.0;
    p.y += cos(uTime * aSpeed * 0.8 + aPhase * 1.3) * 2.0;
    p.z += sin(uTime * aSpeed * 0.5 + aPhase) * 1.5;
    
    // Act 3 (Mechanobiology) specific: Mouse tension repulsion
    if (uScroll > 0.5) {
        float tension = smoothstep(0.5, 1.0, uScroll);
        vec2 dXY = p.xy - (uMouse * 15.0); // Rough projection mapping
        float dist = length(dXY);
        float force = exp(-dist * dist * 0.05) * 5.0 * tension;
        p.xy += normalize(dXY) * force;
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = -mv.z;
    
    vFade = smoothstep(0.0, ${NEAR}.0, d) * (1.0 - smoothstep(${FADE}.0 * 0.5, ${FADE}.0, d));
    vColor = targetColor;
    
    // Adjust size slightly based on act
    float actSizeScale = mix(mix(1.5, 0.8, t1), mix(0.8, 1.2, t2), step(0.5, uScroll));
    gl_PointSize = aSize * actSizeScale * uDpr * (35.0 / max(d, 2.0));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  precision mediump float;
  varying float vFade;
  varying vec3 vColor;
  
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    
    // Soft circle with a slight glowing core
    float alpha = smoothstep(0.5, 0.1, d) * vFade;
    vec3 color = vColor + smoothstep(0.3, 0.0, d) * 0.5; // brighter center
    
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

function buildResearchSystem() {
  const pos1 = new Float32Array(NUM_PARTICLES * 3);
  const pos2 = new Float32Array(NUM_PARTICLES * 3);
  const pos3 = new Float32Array(NUM_PARTICLES * 3);
  
  const size = new Float32Array(NUM_PARTICLES);
  const phase = new Float32Array(NUM_PARTICLES);
  const speed = new Float32Array(NUM_PARTICLES);

  for (let i = 0; i < NUM_PARTICLES; i++) {
    // Act 1: Drug Delivery (Drifting Cloud/Liposomes)
    // Distributed in a large sphere
    const r1 = 30 * Math.cbrt(Math.random());
    const theta1 = Math.random() * 2 * Math.PI;
    const phi1 = Math.acos(2 * Math.random() - 1);
    pos1[i * 3]     = r1 * Math.sin(phi1) * Math.cos(theta1);
    pos1[i * 3 + 1] = r1 * Math.sin(phi1) * Math.sin(theta1);
    pos1[i * 3 + 2] = r1 * Math.cos(phi1);
    
    // Act 2: 3D Bioprinting (Structured Lattice Scaffold)
    // Points arranged in nested cylindrical layers
    const layer = Math.floor(Math.random() * 5);
    const r2 = 5 + layer * 4;
    const a2 = (Math.PI * 2 / 60) * Math.floor(Math.random() * 60); // discrete angles
    const y2 = (Math.random() - 0.5) * 40; 
    // Snap to grid for scaffold look
    const gridY = Math.round(y2 / 2) * 2;
    pos2[i * 3]     = Math.cos(a2) * r2;
    pos2[i * 3 + 1] = gridY;
    pos2[i * 3 + 2] = Math.sin(a2) * r2;
    
    // Act 3: Mechanobiology (Tension Web / Membrane)
    // A sweeping hyperbolic paraboloid (saddle) or rippling surface
    const u = (Math.random() - 0.5) * 50;
    const v = (Math.random() - 0.5) * 50;
    pos3[i * 3]     = u;
    pos3[i * 3 + 1] = (u*u - v*v) * 0.03; // Saddle shape
    pos3[i * 3 + 2] = v;
    
    // Shared attributes
    size[i] = Math.random() * 2.0 + 0.8; 
    phase[i] = Math.random() * Math.PI * 2;
    speed[i] = Math.random() * 0.15 + 0.05;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("aPos1", new THREE.BufferAttribute(pos1, 3));
  geo.setAttribute("aPos2", new THREE.BufferAttribute(pos2, 3));
  geo.setAttribute("aPos3", new THREE.BufferAttribute(pos3, 3));
  
  geo.setAttribute("position", new THREE.BufferAttribute(pos1, 3)); // Fallback bounding
  
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  geo.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uDpr: { value: Math.min(window.devicePixelRatio, 2) },
      uMouse: { value: new THREE.Vector2(0, 0) }
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending, // Kept for the payload glowing core, controlled by bloom
  });

  return new THREE.Points(geo, mat);
}

const reduced = false; // Forced to false to ensure 3D effects show up
const canvas = document.getElementById("gl-bg");

if (canvas && !reduced) {
  alert("scene-gl.js is executing!");
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true });
  renderer.setClearColor(0x05070a, 1); 

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070a, 0.02);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 25; // Pulled back to see the structures

  const system = buildResearchSystem();
  scene.add(system);

  // Post-Processing
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  
  // Subtle Bloom
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.7, 0.4, 0.7);
  composer.addPass(bloomPass);

  // Film Grain
  const filmPass = new FilmPass(0.35, 0.025, 648, false);
  composer.addPass(filmPass);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    system.material.uniforms.uDpr.value = renderer.getPixelRatio();
  }
  resize();
  window.addEventListener("resize", resize);

  // Mouse interaction
  let mX = 0, mY = 0, tX = 0, tY = 0;
  window.addEventListener("pointermove", (e) => {
    tX = (e.clientX / window.innerWidth) * 2 - 1;
    tY = -(e.clientY / window.innerHeight) * 2 + 1;
  }, { passive: true });

  const clock = new THREE.Clock();

  function frame() {
    requestAnimationFrame(frame);
    const time = clock.getElapsedTime();

    mX += (tX - mX) * 0.05;
    mY += (tY - mY) * 0.05;

    // Calculate scroll progress (0.0 to 1.0)
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1.0, Math.max(0.0, scrollY / maxScroll));
    system.material.uniforms.uScroll.value = progress;

    // Camera Parallax and Scroll Journey (Flythrough)
    camera.position.x = mX * 5.0;
    camera.position.y = mY * 5.0;
    // Travel forward through the scene based on scroll
    const startZ = 40.0;
    const endZ = -10.0;
    camera.position.z = startZ + (endZ - startZ) * progress;
    camera.lookAt(scene.position);

    system.material.uniforms.uTime.value = time;
    system.material.uniforms.uMouse.value.set(mX, mY);

    // HUD Update Logic
    const STRATA = [
      { act: "Pharmacy",  era: "B.Pharm - 2018-22",  scale: "10 mm",  name: "tablet",               tint: "#FF3366" },
      { act: "Pharmacy",  era: "M.Pharm - 2023-24",  scale: "500 um", name: "floating microsphere", tint: "#FF0055" },
      { act: "The turn",  era: "2024",               scale: "-",      name: "medicines -> materials",tint: "#B900FF" },
      { act: "Engineering", era: "M.Tech - 2025",    scale: "1 mm",   name: "pseudostem fibre",     tint: "#7700FF" },
      { act: "Engineering", era: "M.Tech",           scale: "100 um", name: "cast film",            tint: "#0066FF" },
      { act: "Engineering", era: "M.Tech",           scale: "5 nm",   name: "nanocellulose fibril", tint: "#00B8C4" },
      { act: "Engineering", era: "M.Tech",           scale: "3 nm",   name: "carbon quantum dot",   tint: "#00F0FF" },
      { act: "Structure",   era: "-",                scale: "0.1 nm", name: "molecular bonds",      tint: "#00FFAA" }
    ];

    const hud = document.querySelector("[data-depth]");
    const elAct = hud && hud.querySelector(".depth-act");
    const elEra = hud && hud.querySelector(".depth-era");
    const elVal = hud && hud.querySelector(".depth-val");
    const elName = hud && hud.querySelector(".depth-name");
    const elFill = hud && hud.querySelector(".depth-track i");

    const activeIndex = Math.min(STRATA.length - 1, Math.floor(progress * STRATA.length));
    const S = STRATA[activeIndex];
    
    // Only update DOM if the active index changed (we attach it to window to persist state)
    if (window._currentStratum !== activeIndex && hud) {
      window._currentStratum = activeIndex;
      if (elAct) elAct.textContent = S.act;
      if (elEra) elEra.textContent = S.era;
      if (elVal) elVal.textContent = S.scale;
      if (elName) elName.textContent = S.name;
      document.documentElement.style.setProperty("--depth-tint", S.tint);
    }
    if (elFill) {
      const prog = (activeIndex / Math.max(STRATA.length - 1, 1)) * 100;
      elFill.style.height = `${prog}%`;
    }

    composer.render();
  }
  
  frame();

  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
  });
}
