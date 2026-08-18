/* ============================================================
   Motion layer
   One rAF loop drives every damped value on the page. Each
   effect degrades to a static, fully usable page if its
   dependency is missing or motion is reduced.
   ============================================================ */
(function () {
  "use strict";

  const reduced = false; // Forced to false to ensure all animations and interactions show up
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const lerp = (a, b, n) => a + (b - a) * n;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  /* ---------- central rAF ----------
     A single loop for every damped value: N separate rAF loops
     would each pay their own frame-scheduling cost and can drift
     out of phase with one another. */
  const jobs = new Set();
  let looping = false;

  function tick(t) {
    jobs.forEach((fn) => fn(t));
    if (jobs.size) requestAnimationFrame(tick);
    else looping = false;
  }
  function every(fn) {
    jobs.add(fn);
    if (!looping) {
      looping = true;
      requestAnimationFrame(tick);
    }
    return () => jobs.delete(fn);
  }

  /* ============================================================
     1. Preloader
     ============================================================ */
  (function preloader() {
    const el = $(".preload");
    if (!el) return;

    const bar = $(".preload-bar i", el);
    const pct = $(".preload-pct", el);
    const imgs = $$("img");
    const total = Math.max(imgs.length, 1);
    let done = 0;
    let shown = 0;
    let finished = false;

    const bump = () => { done++; };

    imgs.forEach((im) => {
      if (im.complete) bump();
      else {
        im.addEventListener("load", bump, { once: true });
        im.addEventListener("error", bump, { once: true });
      }
    });

    function finish() {
      if (finished) return;
      finished = true;
      el.classList.add("done");
      document.body.classList.add("loaded");
      setTimeout(() => el.remove(), 900);
      document.dispatchEvent(new CustomEvent("page:ready"));
    }

    // Never let a slow or dead asset hold the page hostage.
    const hardStop = setTimeout(finish, 3400);

    const stop = every(() => {
      const target = (done / total) * 100;
      shown = lerp(shown, target, 0.12);
      if (target - shown < 0.4) shown = target;
      if (bar) bar.style.width = shown + "%";
      if (pct) pct.textContent = Math.round(shown) + "%";
      if (shown >= 99.5) {
        stop();
        clearTimeout(hardStop);
        setTimeout(finish, 220);
      }
    });
  })();

  /* ============================================================
     2. Smooth scroll (Lenis)
     ============================================================ */
  let lenis = null;

  if (!reduced && window.Lenis) {
    lenis = new window.Lenis({
      duration: 1.05,
      // expo-out: fast commit, long soft settle
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.6,
    });
    every((t) => lenis.raf(t));
  }

  function goTo(target) {
    if (lenis) lenis.scrollTo(target, { offset: -70, duration: 1.2 });
    else if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth" });
  }

  $$('a[href^="#"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      const id = a.getAttribute("href");
      if (!id || id === "#") return;
      const t = $(id);
      if (!t) return;
      e.preventDefault();
      goTo(t);
      closeNav();
      history.pushState(null, "", id);
    });
  });

  /* ============================================================
     3 & 4. GSAP Animations
     ============================================================ */
  if (!reduced && window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);

    gsap.ticker.lagSmoothing(0);

    $$("[data-split]").forEach((el) => {
      const frag = document.createDocumentFragment();
      Array.from(el.childNodes).forEach((node) => {
        if (node.nodeType === 3) {
          node.textContent.split(/(\s+)/).forEach((chunk) => {
            if (!chunk.trim()) { if (chunk) frag.appendChild(document.createTextNode(" ")); return; }
            const w = document.createElement("span"); w.className = "word";
            const i = document.createElement("i"); i.textContent = chunk;
            w.appendChild(i); frag.appendChild(w);
          });
        } else if (node.nodeType === 1) {
          const tag = node.tagName.toLowerCase();
          node.textContent.split(/(\s+)/).forEach((chunk) => {
            if (!chunk.trim()) { if (chunk) frag.appendChild(document.createTextNode(" ")); return; }
            const w = document.createElement("span"); w.className = "word";
            const i = document.createElement("i");
            const inner = document.createElement(tag); inner.textContent = chunk;
            i.appendChild(inner); w.appendChild(i); frag.appendChild(w);
          });
        } else if (node.nodeName === "BR") { frag.appendChild(document.createElement("br")); }
      });
      el.textContent = ""; el.appendChild(frag);
    });

    document.addEventListener("page:ready", () => {
      gsap.fromTo(".hero .word i", 
        { y: 50, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.04, duration: 1.2, ease: "back.out(1.4)" }
      );
      
      const staggers = $$("[data-stagger]");
      staggers.forEach(group => {
        gsap.fromTo($$(".reveal", group),
          { y: 50, opacity: 0 },
          {
            y: 0, opacity: 1,
            duration: 1,
            stagger: 0.1,
            ease: "power3.out",
            scrollTrigger: {
              trigger: group,
              start: "top 85%"
            }
          }
        );
      });

      $$(".reveal").forEach(el => {
        if (el.closest("[data-stagger]")) return;
        gsap.fromTo(el, 
          { y: 50, opacity: 0 },
          { 
            y: 0, opacity: 1, 
            duration: 1, 
            ease: "power3.out",
            scrollTrigger: {
              trigger: el,
              start: "top 85%",
              toggleActions: "play none none none"
            }
          }
        );
      });
    });
  } else {
    $$(".reveal, [data-split]").forEach(e => e.classList.add("in"));
  }

  /* ============================================================
     5. 3D tilt cards
     ============================================================ */
  if (!reduced && fine) {
    $$("[data-tilt]").forEach((card) => {
      const MAX = 9; // degrees — past ~10 it stops reading as depth and starts reading as a glitch
      let tx = 0, ty = 0, cx = 0, cy = 0;
      let px = 0.5, py = 0.5, cpx = 0.5, cpy = 0.5;
      let active = false, stop = null;

      function run() {
        cx = lerp(cx, tx, 0.12);
        cy = lerp(cy, ty, 0.12);
        cpx = lerp(cpx, px, 0.12);
        cpy = lerp(cpy, py, 0.12);
        card.style.transform =
          `perspective(1100px) rotateX(${cy.toFixed(3)}deg) rotateY(${cx.toFixed(3)}deg) translateZ(0)`;
        card.style.setProperty("--mx", (cpx * 100).toFixed(2) + "%");
        card.style.setProperty("--my", (cpy * 100).toFixed(2) + "%");
        if (!active && Math.abs(cx - tx) < 0.01 && Math.abs(cy - ty) < 0.01) {
          card.style.transform = "";
          if (stop) { stop(); stop = null; }
        }
      }

      function start() {
        if (!stop) stop = every(run);
      }

      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        px = (e.clientX - r.left) / r.width;
        py = (e.clientY - r.top) / r.height;
        tx = (px - 0.5) * MAX * 2;
        ty = -(py - 0.5) * MAX * 2;
        active = true;
        start();
      });

      card.addEventListener("pointerleave", () => {
        tx = 0; ty = 0; active = false;
        start();
      });
    });
  }

  /* ============================================================
     6. Magnetic buttons
     ============================================================ */
  if (!reduced && fine) {
    $$("[data-magnet]").forEach((el) => {
      const PULL = 0.32;
      let tx = 0, ty = 0, cx = 0, cy = 0, stop = null, active = false;

      function run() {
        cx = lerp(cx, tx, 0.16);
        cy = lerp(cy, ty, 0.16);
        el.style.transform = `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px)`;
        if (!active && Math.abs(cx) < 0.05 && Math.abs(cy) < 0.05) {
          el.style.transform = "";
          if (stop) { stop(); stop = null; }
        }
      }
      const start = () => { if (!stop) stop = every(run); };

      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        tx = (e.clientX - (r.left + r.width / 2)) * PULL;
        ty = (e.clientY - (r.top + r.height / 2)) * PULL;
        active = true;
        start();
      });
      el.addEventListener("pointerleave", () => {
        tx = 0; ty = 0; active = false; start();
      });
    });
  }

  /* ============================================================
     7. Custom cursor
     ============================================================ */
  if (!reduced && fine && window.gsap) {
    const dot = document.createElement("div");
    const ring = document.createElement("div");
    dot.className = "cur-dot";
    ring.className = "cur-ring";
    document.body.append(dot, ring);

    gsap.set(dot, {xPercent: -50, yPercent: -50});
    gsap.set(ring, {xPercent: -50, yPercent: -50});

    const xToDot = gsap.quickTo(dot, "x", {duration: 0.1, ease: "power3"});
    const yToDot = gsap.quickTo(dot, "y", {duration: 0.1, ease: "power3"});
    const xToRing = gsap.quickTo(ring, "x", {duration: 0.5, ease: "power3"});
    const yToRing = gsap.quickTo(ring, "y", {duration: 0.5, ease: "power3"});

    window.addEventListener("pointermove", (e) => {
      xToDot(e.clientX);
      yToDot(e.clientY);
      xToRing(e.clientX);
      yToRing(e.clientY);
    }, { passive: true });

    const hot = 'a, button, [data-tilt], .gallery figure, .po, [data-magnet]';
    document.addEventListener("pointerover", (e) => {
      if (e.target.closest(hot)) ring.classList.add("hot");
    });
    document.addEventListener("pointerout", (e) => {
      if (e.target.closest(hot)) ring.classList.remove("hot");
    });
  }

  /* ============================================================
     8. Scroll progress + nav state + GL fade
     ============================================================ */
  (function scrollUI() {
    const bar = $(".progress");
    const nav = $(".nav");
    const links = $$(".nav-links a[href^='#']");
    const sections = links
      .map((a) => $(a.getAttribute("href")))
      .filter(Boolean);

    let y = window.scrollY;

    function paint() {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const p = h > 0 ? clamp(y / h, 0, 1) : 0;

      if (bar) bar.style.transform = `scaleX(${p})`;
      if (nav) nav.classList.toggle("stuck", y > 40);

      // Active section = the last one whose top has passed the reading line.
      let current = null;
      const line = y + window.innerHeight * 0.35;
      sections.forEach((s) => { if (s.offsetTop <= line) current = s; });
      links.forEach((a) =>
        a.classList.toggle("active", !!current && a.getAttribute("href") === "#" + current.id)
      );
    }

    let ticking = false;
    function requestPaint() {
      if (!ticking) {
        requestAnimationFrame(() => {
          paint();
          ticking = false;
        });
        ticking = true;
      }
    }

    if (lenis) lenis.on("scroll", (e) => { y = e.scroll; requestPaint(); });
    else window.addEventListener("scroll", () => { y = window.scrollY; requestPaint(); }, { passive: true });

    window.addEventListener("resize", paint);
    paint();
  })();

  /* ============================================================
     9. Mobile nav
     ============================================================ */
  const navLinks = $(".nav-links");
  const navBtn = $(".nav-toggle");

  function closeNav() {
    if (!navLinks) return;
    navLinks.classList.remove("open");
    if (navBtn) navBtn.classList.remove("on");
    if (lenis) lenis.start();
    document.body.style.overflow = "";
  }

  if (navBtn && navLinks) {
    navBtn.addEventListener("click", () => {
      const open = navLinks.classList.toggle("open");
      navBtn.classList.toggle("on", open);
      navBtn.setAttribute("aria-expanded", String(open));
      if (open) {
        if (lenis) lenis.stop();
        document.body.style.overflow = "hidden";
      } else {
        closeNav();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeNav();
    });
  }

  /* ============================================================
     10. Lightbox (gallery + fun pictures)
     ============================================================ */
  (function lightbox() {
    const shots = $$("[data-lb]");
    if (!shots.length) return;

    const box = document.createElement("div");
    box.className = "lb";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Photo viewer");
    // Transparent placeholder src: an <img> with no src can paint a
    // broken-image glyph before the first open.
    box.innerHTML =
      '<button class="lb-x" aria-label="Close">&times;</button>' +
      '<button class="lb-nav lb-prev" aria-label="Previous">&#8249;</button>' +
      '<button class="lb-nav lb-next" aria-label="Next">&#8250;</button>' +
      '<figure class="lb-fig"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="><figcaption></figcaption></figure>';
    document.body.appendChild(box);

    const img = $("img", box);
    const cap = $("figcaption", box);
    let idx = 0;
    let lastFocus = null;

    function show(i) {
      idx = (i + shots.length) % shots.length;
      const src = shots[idx].getAttribute("data-lb");
      const alt = shots[idx].getAttribute("data-lb-alt") || "";
      img.src = src;
      img.alt = alt;
      cap.textContent = alt;
    }

    function open(i) {
      lastFocus = document.activeElement;
      show(i);
      box.classList.add("on");
      document.body.style.overflow = "hidden";
      if (lenis) lenis.stop();
      $(".lb-x", box).focus();
    }

    function close() {
      box.classList.remove("on");
      document.body.style.overflow = "";
      if (lenis) lenis.start();
      if (lastFocus) lastFocus.focus();
    }

    shots.forEach((s, i) => {
      s.style.cursor = "zoom-in";
      s.setAttribute("tabindex", "0");
      s.setAttribute("role", "button");
      s.addEventListener("click", () => open(i));
      s.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(i); }
      });
    });

    $(".lb-x", box).addEventListener("click", close);
    $(".lb-prev", box).addEventListener("click", () => show(idx - 1));
    $(".lb-next", box).addEventListener("click", () => show(idx + 1));
    box.addEventListener("click", (e) => { if (e.target === box) close(); });

    document.addEventListener("keydown", (e) => {
      if (!box.classList.contains("on")) return;
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") show(idx - 1);
      if (e.key === "ArrowRight") show(idx + 1);
    });
  })();

  /* ============================================================
     11. View counter
     ============================================================ */
  (function views() {
    const el = $("#viewcount");
    const box = $("#viewbox");
    if (!el) return;
    fetch("https://abacus.jasoncameron.dev/hit/sanjoykumarbasu-iitg-portfolio/views")
      .then((r) => r.json())
      .then((d) => { el.textContent = Number(d.value).toLocaleString(); })
      .catch(() => { if (box) box.style.display = "none"; });
  })();

  /* ============================================================
     12. Year stamp
     ============================================================ */
  $$("[data-year]").forEach((e) => { e.textContent = new Date().getFullYear(); });
})();
