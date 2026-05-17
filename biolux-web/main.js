/* ============================================================
   BIO-LUX · MISE UC3M
   main.js — Phases 1 + 2
   - i18n EN/ES with localStorage
   - procedural starfield backdrop
   - Three.js procedural CubeSat (drag to rotate)
   - GSAP hero entrance + ScrollTrigger reveals
     (hero, problem, solution, spacecraft)
   ============================================================ */

/* Apply the .js class to <html> as early as possible so the CSS
   can hide elements that will be animated in, avoiding FOUC. */
document.documentElement.classList.add("js");

/* ------------------------------------------------------------
   1. i18n
   ------------------------------------------------------------ */
const I18N_KEY = "biolux.lang";
const DEFAULT_LANG = "en";
let dictionary = null;
let currentLang = DEFAULT_LANG;

// Resolve i18n.json relative to main.js so subpages (e.g. /subsystems/ttc.html)
// fetch the same dictionary as the home page.
const I18N_URL = (() => {
  const el = document.currentScript ||
             document.querySelector('script[src*="main.js"]');
  if (el && el.src) return el.src.replace(/main\.js(\?.*)?$/, "i18n.json");
  return "i18n.json";
})();

async function loadDictionary() {
  try {
    const res = await fetch(I18N_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(`i18n.json HTTP ${res.status}`);
    dictionary = await res.json();
  } catch (err) {
    console.error("[BIO-LUX] Failed to load i18n.json:", err);
    dictionary = { en: {}, es: {} };
  }
}

function resolvePath(obj, path) {
  return path.split(".").reduce((acc, k) => (acc != null ? acc[k] : undefined), obj);
}

function applyLang(lang) {
  if (!dictionary || !dictionary[lang]) return;
  currentLang = lang;
  document.documentElement.lang = lang;

  // text nodes
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    // Skip counters that are currently animating to avoid clobbering them
    if (el.dataset.counting === "true") return;
    const key = el.getAttribute("data-i18n");
    const val = resolvePath(dictionary[lang], key);
    if (val !== undefined) el.textContent = val;
  });

  // attribute targets, e.g. data-i18n-attr="title:hero.tag"
  document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    const spec = el.getAttribute("data-i18n-attr");
    spec.split(",").forEach((pair) => {
      const [attr, key] = pair.split(":").map((s) => s.trim());
      const val = resolvePath(dictionary[lang], key);
      if (val !== undefined && attr) el.setAttribute(attr, val);
    });
  });

  // <title> and meta description (per-page keys via data attributes on <html>)
  const titleKey = document.documentElement.dataset.metaTitleKey || "meta.title";
  const descKey  = document.documentElement.dataset.metaDescKey  || "meta.description";
  const metaTitle = resolvePath(dictionary[lang], titleKey);
  if (metaTitle) document.title = metaTitle;
  const metaDesc = resolvePath(dictionary[lang], descKey);
  if (metaDesc) {
    const mEl = document.querySelector('meta[name="description"]');
    if (mEl) mEl.setAttribute("content", metaDesc);
  }

  // update lang button to show the "other" language
  const langBtn = document.querySelector("[data-lang-toggle]");
  if (langBtn) {
    const labelEl = langBtn.querySelector("[data-lang-label]");
    if (labelEl) labelEl.textContent = lang === "en" ? "ES" : "EN";
    langBtn.setAttribute("aria-label", lang === "en" ? "Cambiar a español" : "Switch to English");
  }

  // remember
  try { localStorage.setItem(I18N_KEY, lang); } catch (_) {}
}

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(I18N_KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch (_) {}
  return DEFAULT_LANG;
}

function initLangToggle() {
  const btn = document.querySelector("[data-lang-toggle]");
  if (!btn) return;
  btn.addEventListener("click", () => {
    applyLang(currentLang === "en" ? "es" : "en");
  });
}

/* ------------------------------------------------------------
   2. STARFIELD (canvas backdrop)
   ------------------------------------------------------------ */
function initStarfield() {
  const cv = document.getElementById("starfield");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = 0, h = 0, stars = [];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    cv.width = w * dpr;
    cv.height = h * dpr;
    cv.style.width = w + "px";
    cv.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const density = Math.floor((w * h) / 4500);
    stars = new Array(density).fill(0).map(() => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.2 + 0.2,
      a: Math.random() * 0.6 + 0.2,
      tw: Math.random() * 0.02 + 0.004, // twinkle speed
      ph: Math.random() * Math.PI * 2,
    }));
  }

  function frame(t) {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const alpha = reduce ? s.a : s.a * (0.7 + 0.3 * Math.sin(t * s.tw + s.ph));
      ctx.beginPath();
      ctx.fillStyle = `rgba(220, 230, 255, ${alpha.toFixed(3)})`;
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!reduce) requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize, { passive: true });
  resize();
  if (reduce) {
    // draw once
    requestAnimationFrame(frame);
  } else {
    requestAnimationFrame(frame);
  }
}

/* ------------------------------------------------------------
   3. THREE.JS CUBESAT (procedural 6U)
   ------------------------------------------------------------ */
function initCubeSat() {
  const mount = document.getElementById("cubesat-viewport");
  if (!mount || typeof THREE === "undefined") return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // sizes (relative units; 1U ~= 1)
  // 6U layout: 3U long × 2U wide × 1U tall
  const U = 1;
  const bodyW = 3 * U;
  const bodyH = 2 * U;
  const bodyD = 1 * U;

  const scene = new THREE.Scene();
  scene.background = null;

  // Camera
  const aspect = mount.clientWidth / mount.clientHeight;
  const camera = new THREE.PerspectiveCamera(35, aspect, 0.1, 100);
  camera.position.set(6.5, 3.8, 7.5);
  camera.lookAt(0, 0, 0);

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  mount.appendChild(renderer.domElement);

  // Lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(5, 6, 4);
  scene.add(key);
  const cyanRim = new THREE.DirectionalLight(0x00e5ff, 0.6);
  cyanRim.position.set(-6, 2, -3);
  scene.add(cyanRim);
  const magentaRim = new THREE.DirectionalLight(0xff2ec2, 0.35);
  magentaRim.position.set(2, -5, -4);
  scene.add(magentaRim);

  // Sat group
  const sat = new THREE.Group();
  scene.add(sat);

  // --- main body (aluminium) ---
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xc8c9cc,
    metalness: 0.7,
    roughness: 0.35,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), bodyMat);
  sat.add(body);

  // --- panel rails (slight darker frame on top/bottom edges) ---
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x8a8a92,
    metalness: 0.85,
    roughness: 0.3,
  });
  [
    [0, bodyH / 2 + 0.04, 0, bodyW + 0.05, 0.08, bodyD + 0.05],
    [0, -bodyH / 2 - 0.04, 0, bodyW + 0.05, 0.08, bodyD + 0.05],
  ].forEach(([x, y, z, sx, sy, sz]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), railMat);
    m.position.set(x, y, z);
    sat.add(m);
  });

  // --- solar panels (3 wings on top, 1 on each side, deployed) ---
  // To match real BIO-LUX renders: 3 panels in-line on top forming a long wing
  // Plus one panel below as backup or main bottom face
  const panelW = bodyW;
  const panelH = bodyH;
  const panelGroup = new THREE.Group();

  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x0b1320,
    metalness: 0.2,
    roughness: 0.5,
  });
  const cellsTexCanvas = makeSolarCellsCanvas();
  const cellsTex = new THREE.CanvasTexture(cellsTexCanvas);
  cellsTex.colorSpace = THREE.SRGBColorSpace;
  cellsTex.wrapS = THREE.RepeatWrapping;
  cellsTex.wrapT = THREE.RepeatWrapping;
  const cellsMat = new THREE.MeshStandardMaterial({
    map: cellsTex,
    metalness: 0.55,
    roughness: 0.35,
  });

  // helper to build a panel: thin box with cells on one face
  function makePanel(w, h) {
    const g = new THREE.Group();
    const sub = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, h), new THREE.MeshStandardMaterial({
      color: 0x96b9a5, metalness: 0.4, roughness: 0.55,
    }));
    g.add(sub);
    const cells = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.94), cellsMat);
    cells.rotation.x = -Math.PI / 2;
    cells.position.y = 0.021;
    g.add(cells);
    return g;
  }

  // Left wing
  const wingL = makePanel(panelW, panelH);
  wingL.position.set(-bodyW, 0, 0);
  panelGroup.add(wingL);
  // Right wing
  const wingR = makePanel(panelW, panelH);
  wingR.position.set(bodyW, 0, 0);
  panelGroup.add(wingR);
  // Top integrated panel (on top of body, slightly above)
  const topPanel = makePanel(panelW, panelH);
  topPanel.position.set(0, bodyH / 2 + 0.03, 0);
  panelGroup.add(topPanel);

  sat.add(panelGroup);

  // --- propulsion thruster (yellow nozzle on +Z top) ---
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0xf2c200,
    metalness: 0.3,
    roughness: 0.4,
    emissive: 0x110d00,
  });
  const thrusterBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 24), thrusterMat);
  thrusterBase.position.set(bodyW * 0.32, bodyH / 2 + 0.1, 0);
  sat.add(thrusterBase);
  const thrusterNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.28, 24, 1, true), thrusterMat);
  thrusterNozzle.position.set(bodyW * 0.32, bodyH / 2 + 0.32, 0);
  sat.add(thrusterNozzle);
  const thrusterInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.28, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x222, side: THREE.BackSide, metalness: 0.2, roughness: 0.8 })
  );
  thrusterInner.position.copy(thrusterNozzle.position);
  sat.add(thrusterInner);

  // --- antennas (two thin rods) ---
  const antMat = new THREE.MeshStandardMaterial({ color: 0x222, metalness: 0.6, roughness: 0.5 });
  for (const off of [-0.6, 0.6]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.4, 8), antMat);
    ant.position.set(off, bodyH / 2 + 0.7, -bodyD / 2 + 0.1);
    sat.add(ant);
  }

  // --- payload aperture (small disc on -Y face) ---
  const aperture = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.02, 24),
    new THREE.MeshStandardMaterial({ color: 0x111, metalness: 0.6, roughness: 0.4 })
  );
  aperture.position.set(-bodyW * 0.25, -bodyH / 2 - 0.01, 0);
  sat.add(aperture);

  // Initial tilt
  sat.rotation.x = 0.18;
  sat.rotation.y = -0.5;

  // --- interaction: drag to rotate ---
  let isDown = false, lastX = 0, lastY = 0;
  let autoRotate = true;

  const dom = renderer.domElement;
  function onDown(e) {
    isDown = true; autoRotate = false;
    const p = e.touches ? e.touches[0] : e;
    lastX = p.clientX; lastY = p.clientY;
  }
  function onMove(e) {
    if (!isDown) return;
    const p = e.touches ? e.touches[0] : e;
    const dx = p.clientX - lastX;
    const dy = p.clientY - lastY;
    sat.rotation.y += dx * 0.008;
    sat.rotation.x += dy * 0.006;
    sat.rotation.x = Math.max(-1.2, Math.min(1.2, sat.rotation.x));
    lastX = p.clientX; lastY = p.clientY;
  }
  function onUp() { isDown = false; }
  dom.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  dom.addEventListener("touchstart", onDown, { passive: true });
  window.addEventListener("touchmove", onMove, { passive: true });
  window.addEventListener("touchend", onUp);

  // --- resize ---
  function onResize() {
    const w = mount.clientWidth, h = mount.clientHeight;
    if (!w || !h) return false;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    return true;
  }
  window.addEventListener("resize", onResize, { passive: true });

  // Defensive: if the mount has no size yet at boot (layout not
  // settled), retry on the next animation frame, and keep watching
  // for size changes via ResizeObserver.
  if (!onResize()) {
    requestAnimationFrame(() => {
      if (!onResize()) requestAnimationFrame(onResize);
    });
  }
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => onResize());
    ro.observe(mount);
  }

  // --- animation loop ---
  function loop() {
    if (autoRotate && !reduce) sat.rotation.y += 0.0035;
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();

  // Public API for GSAP ScrollTrigger hooks (Phase 2)
  return {
    sat,
    camera,
    setAutoRotate(v) { autoRotate = !!v; },
    reduce,
  };
}

function makeSolarCellsCanvas() {
  // 4 rows × 12 cols pattern echoing the renders
  const cols = 12, rows = 4;
  const cellW = 64, cellH = 64;
  const gap = 4;
  const c = document.createElement("canvas");
  c.width = cols * cellW;
  c.height = rows * cellH;
  const ctx = c.getContext("2d");
  // base
  ctx.fillStyle = "#9bbfa9";
  ctx.fillRect(0, 0, c.width, c.height);
  // cells
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      const x = i * cellW + gap;
      const y = r * cellH + gap;
      const w = cellW - gap * 2;
      const h = cellH - gap * 2;
      const grd = ctx.createLinearGradient(x, y, x + w, y + h);
      grd.addColorStop(0, "#0d1530");
      grd.addColorStop(1, "#1a2440");
      ctx.fillStyle = grd;
      ctx.fillRect(x, y, w, h);
      // bus bars
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fillRect(x, y + h * 0.32, w, 1);
      ctx.fillRect(x, y + h * 0.65, w, 1);
    }
  }
  return c;
}

/* ------------------------------------------------------------
   4. HERO ENTRANCE (page load)
   ------------------------------------------------------------ */
function initHeroEntrance() {
  if (typeof gsap === "undefined") return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduce) {
    gsap.set([
      ".hero__tag", ".hero__lede", ".hero__ctas .btn",
      ".hero__scroll-hint", ".hero__corner",
      ".hero__h1 .l1", ".hero__h1 .l2", ".hero__h1 .l3",
    ], { clearProps: "all", opacity: 1 });
    return;
  }

  const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

  // 1. corner brackets snap into place
  tl.to(".hero__corner", {
    opacity: 0.5,
    duration: 0.6,
    stagger: 0.08,
    ease: "expo.out",
  }, 0);

  // 2. tag line above the title
  tl.to(".hero__tag", {
    opacity: 1,
    duration: 0.8,
  }, 0.15);

  // 3. headline reveals line by line (clip-path wipe)
  tl.to(".hero__h1 .l1", {
    opacity: 1,
    clipPath: "inset(0 0% 0 0)",
    duration: 1.1,
    ease: "expo.out",
  }, 0.35);
  tl.to(".hero__h1 .l2", {
    opacity: 1,
    clipPath: "inset(0 0% 0 0)",
    duration: 1.1,
    ease: "expo.out",
  }, 0.5);
  tl.to(".hero__h1 .l3", {
    opacity: 1,
    clipPath: "inset(0 0% 0 0)",
    duration: 1.3,
    ease: "expo.out",
  }, 0.65);

  // 4. lede fade up
  tl.to(".hero__lede", {
    opacity: 1,
    duration: 0.9,
  }, 1.1);

  // 5. CTAs stagger in
  tl.to(".hero__ctas .btn", {
    opacity: 1,
    duration: 0.7,
    stagger: 0.12,
  }, 1.3);

  // 6. scroll hint at the very end
  tl.to(".hero__scroll-hint", {
    opacity: 1,
    duration: 0.7,
  }, 1.7);

  // looping float of the scroll hint
  gsap.to(".hero__scroll-hint", {
    y: 8,
    duration: 1.6,
    ease: "sine.inOut",
    yoyo: true,
    repeat: -1,
    delay: 2.6,
  });
}

/* ------------------------------------------------------------
   5. SCROLL-TRIGGERED REVEALS (Phase 2)
   ------------------------------------------------------------ */
function initScrollTriggers(cubesatApi) {
  if (typeof gsap === "undefined") return;
  if (typeof ScrollTrigger === "undefined") return;
  gsap.registerPlugin(ScrollTrigger);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    // clear all initial states; nothing animates
    gsap.set([
      ".problem .kicker", ".solution .kicker", ".spacecraft .kicker",
      ".problem .section-title", ".solution .section-title", ".spacecraft .section-title",
      ".spacecraft .section-lede",
      ".problem__text p", ".solution__intro p",
      ".payload", ".spacecraft__viewport", ".spec",
      ".phases .kicker", ".phases .section-title", ".phase",
      ".numbers .kicker", ".number",
      ".subsystems .kicker", ".subsystems .section-title", ".subsystems .section-lede", ".subsys",
      ".team .kicker", ".team .section-title", ".team .section-lede", ".member",
      ".footer__top", ".footer__bottom",
    ], { clearProps: "all", opacity: 1 });
    return;
  }

  /* ---------- PROBLEM ---------- */
  const tlProblem = gsap.timeline({
    scrollTrigger: {
      trigger: ".problem",
      start: "top 78%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlProblem
    .to(".problem .kicker", {
      opacity: 1, y: 0, duration: 0.7,
    }, 0)
    .to(".problem .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1)
    .to(".problem__text p", {
      opacity: 1, y: 0,
      duration: 0.8,
      stagger: 0.15,
    }, 0.5);

  /* ---------- SOLUTION ---------- */
  // Heading band
  const tlSolutionHead = gsap.timeline({
    scrollTrigger: {
      trigger: ".solution",
      start: "top 78%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlSolutionHead
    .to(".solution .kicker", {
      opacity: 1, y: 0, duration: 0.7,
    }, 0)
    .to(".solution .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1)
    .to(".solution__intro p", {
      opacity: 1, y: 0,
      duration: 0.8,
    }, 0.5);

  // Payload cards: separate trigger, stagger from below
  gsap.to(".payload", {
    opacity: 1,
    y: 0,
    duration: 0.85,
    stagger: 0.1,
    ease: "power3.out",
    scrollTrigger: {
      trigger: ".solution__payloads",
      start: "top 82%",
      toggleActions: "play none none none",
    },
  });

  /* ---------- SPACECRAFT ---------- */
  // Heading band
  const tlSpaceHead = gsap.timeline({
    scrollTrigger: {
      trigger: ".spacecraft",
      start: "top 75%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlSpaceHead
    .to(".spacecraft .kicker", {
      opacity: 1, y: 0, duration: 0.7,
    }, 0)
    .to(".spacecraft .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1)
    .to(".spacecraft .section-lede", {
      opacity: 1, y: 0,
      duration: 0.8,
    }, 0.5);

  // 3D viewport + spec cards (separate trigger so it fires when the
  // stage actually enters the screen, not when the heading does)
  const tlSpaceStage = gsap.timeline({
    scrollTrigger: {
      trigger: ".spacecraft__stage",
      start: "top 78%",
      toggleActions: "play none none none",
      onEnter: () => {
        // Bonus: when the stage appears, perform a one-time
        // "presentation" rotation of the CubeSat from a frontal
        // angle to its resting isometric pose.
        if (!cubesatApi || cubesatApi.reduce) return;
        cubesatApi.setAutoRotate(false);
        gsap.fromTo(cubesatApi.sat.rotation,
          { y: -Math.PI * 1.15 },
          {
            y: -0.5,
            duration: 2.2,
            ease: "expo.out",
            onComplete: () => cubesatApi.setAutoRotate(true),
          });
        gsap.fromTo(cubesatApi.sat.rotation,
          { x: 0.55 },
          { x: 0.18, duration: 2.2, ease: "expo.out" });
      },
    },
    defaults: { ease: "power3.out" },
  });
  tlSpaceStage
    .to(".spacecraft__viewport", {
      opacity: 1,
      scale: 1,
      duration: 1.2,
      ease: "expo.out",
    }, 0)
    .to(".spec", {
      opacity: 1,
      x: 0,
      duration: 0.7,
      stagger: 0.09,
      ease: "power3.out",
    }, 0.4);

  /* ---------- HERO PARALLAX & FADE-OUT ---------- */
  // The hero content drifts up slower than the scroll and dims as
  // the next section pushes it out. Pure cinematic feel.
  gsap.to(".hero__h1", {
    yPercent: -16,
    ease: "none",
    scrollTrigger: {
      trigger: ".hero",
      start: "top top",
      end: "bottom top",
      scrub: 0.5,
    },
  });
  gsap.to(".hero__lede, .hero__ctas, .hero__tag", {
    yPercent: -8,
    opacity: 0.2,
    ease: "none",
    scrollTrigger: {
      trigger: ".hero",
      start: "top top",
      end: "bottom 20%",
      scrub: 0.5,
    },
  });
  gsap.to(".hero__corner", {
    opacity: 0,
    ease: "none",
    scrollTrigger: {
      trigger: ".hero",
      start: "top top",
      end: "bottom 50%",
      scrub: true,
    },
  });

  /* ---------- PHASES ---------- */
  // Heading reveals on entry
  const tlPhasesHead = gsap.timeline({
    scrollTrigger: {
      trigger: ".phases",
      start: "top 78%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlPhasesHead
    .to(".phases .kicker", { opacity: 1, y: 0, duration: 0.7 }, 0)
    .to(".phases .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1);

  // 5 phase nodes stagger in
  gsap.to(".phase", {
    opacity: 1,
    y: 0,
    duration: 0.7,
    stagger: 0.12,
    ease: "power3.out",
    scrollTrigger: {
      trigger: ".phases__rail",
      start: "top 80%",
      toggleActions: "play none none none",
    },
  });

  // Progress line scrubs with scroll across the rail, and as it passes
  // each phase we add an `is-lit` class to fade the phase from dim to
  // bright and fill its dot.
  gsap.to(".phases__rail", {
    "--rail-progress": "92%",
    ease: "none",
    scrollTrigger: {
      trigger: ".phases__rail",
      start: "top 70%",
      end: "bottom 60%",
      scrub: 0.6,
      onUpdate: (self) => {
        const phases = document.querySelectorAll(".phase");
        const n = phases.length;
        if (!n) return;
        phases.forEach((p, i) => {
          // Position of phase i along the rail, normalised 0..1
          const threshold = n > 1 ? i / (n - 1) : 0;
          // Light up a tad before the bar mathematically reaches the dot
          // so the visual feels in sync rather than lagging.
          const lit = self.progress >= Math.max(0, threshold - 0.04);
          p.classList.toggle("is-lit", lit);
        });
      },
    },
  });

  /* ---------- KEY NUMBERS (counters from 0) ---------- */
  document.querySelectorAll(".number").forEach((card) => {
    const valueEl = card.querySelector(".number__value");
    if (!valueEl) return;
    const original = valueEl.textContent.trim();
    // Parse value respecting both EN ("8.113") and ES ("8,113") formats.
    // Heuristic: a single dot or comma followed by 1–3 digits → decimal.
    let cleaned = original.replace(/\s/g, "");
    let isDecimal = false;
    if (/^\d+[.,]\d{1,3}$/.test(cleaned)) {
      isDecimal = true;
      cleaned = cleaned.replace(",", ".");
    } else {
      cleaned = cleaned.replace(/[.,]/g, "");
    }
    const target = parseFloat(cleaned);
    if (!isFinite(target)) return;
    const decimals = isDecimal ? (cleaned.split(".")[1] || "").length : 0;

    const counter = { v: 0 };
    valueEl.dataset.counting = "true";

    gsap.to(card, {
      opacity: 1,
      y: 0,
      duration: 0.8,
      ease: "power3.out",
      scrollTrigger: {
        trigger: card,
        start: "top 85%",
        toggleActions: "play none none none",
        onEnter: () => {
          gsap.to(counter, {
            v: target,
            duration: 1.6,
            ease: "power2.out",
            onUpdate: () => {
              let txt = counter.v.toFixed(decimals);
              if (currentLang === "es" && decimals > 0) {
                txt = txt.replace(".", ",");
              }
              valueEl.textContent = txt;
            },
            onComplete: () => {
              delete valueEl.dataset.counting;
              // Restore exact original formatting from i18n dictionary
              const key = valueEl.getAttribute("data-i18n");
              if (key && dictionary && dictionary[currentLang]) {
                const final = resolvePath(dictionary[currentLang], key);
                if (final !== undefined) valueEl.textContent = final;
              }
            },
          });
        },
      },
    });
  });

  // Numbers kicker
  gsap.to(".numbers .kicker", {
    opacity: 1, y: 0, duration: 0.7,
    ease: "power3.out",
    scrollTrigger: { trigger: ".numbers", start: "top 80%", toggleActions: "play none none none" },
  });

  /* ---------- SUBSYSTEMS ---------- */
  const tlSubsHead = gsap.timeline({
    scrollTrigger: {
      trigger: ".subsystems",
      start: "top 78%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlSubsHead
    .to(".subsystems .kicker", { opacity: 1, y: 0, duration: 0.7 }, 0)
    .to(".subsystems .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1)
    .to(".subsystems .section-lede", { opacity: 1, y: 0, duration: 0.8 }, 0.5);

  gsap.to(".subsys", {
    opacity: 1,
    y: 0,
    duration: 0.7,
    stagger: 0.07,
    ease: "power3.out",
    scrollTrigger: {
      trigger: ".subsys__grid",
      start: "top 82%",
      toggleActions: "play none none none",
    },
  });

  /* ---------- TEAM ---------- */
  const tlTeamHead = gsap.timeline({
    scrollTrigger: {
      trigger: ".team",
      start: "top 78%",
      toggleActions: "play none none none",
    },
    defaults: { ease: "power3.out" },
  });
  tlTeamHead
    .to(".team .kicker", { opacity: 1, y: 0, duration: 0.7 }, 0)
    .to(".team .section-title", {
      opacity: 1,
      clipPath: "inset(0 0% 0 0)",
      duration: 1.1,
      ease: "expo.out",
    }, 0.1)
    .to(".team .section-lede", { opacity: 1, y: 0, duration: 0.8 }, 0.5);

  // Photos rise like curtains with stagger
  gsap.to(".member", {
    opacity: 1,
    clipPath: "inset(0 0 0% 0)",
    duration: 1,
    stagger: 0.08,
    ease: "expo.out",
    scrollTrigger: {
      trigger: ".team__grid",
      start: "top 82%",
      toggleActions: "play none none none",
    },
  });

  /* ---------- FOOTER ---------- */
  gsap.to(".footer__top", {
    opacity: 1, y: 0, duration: 0.9,
    ease: "power3.out",
    scrollTrigger: { trigger: ".footer", start: "top 90%", toggleActions: "play none none none" },
  });
  gsap.to(".footer__bottom", {
    opacity: 1, y: 0, duration: 0.9,
    ease: "power3.out",
    scrollTrigger: { trigger: ".footer", start: "top 80%", toggleActions: "play none none none" },
  });
}

/* ------------------------------------------------------------
   6. NAV SCROLL STATE
   ------------------------------------------------------------ */
function initNavState() {
  const nav = document.querySelector(".nav");
  if (!nav) return;
  const onScroll = () => {
    nav.classList.toggle("is-scrolled", window.scrollY > 24);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

/* ------------------------------------------------------------
   7. BOOTSTRAP
   ------------------------------------------------------------ */
document.addEventListener("DOMContentLoaded", async () => {
  await loadDictionary();
  applyLang(detectInitialLang());
  initLangToggle();
  initNavState();
  initStarfield();
  const cubesatApi = initCubeSat();
  initHeroEntrance();
  initScrollTriggers(cubesatApi);
});
