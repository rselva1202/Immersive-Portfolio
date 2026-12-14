import "./styles/main.css";
import { SceneManager } from "./webgl/SceneManager.js";
import { initDotsIcon } from "./ui/dotsIcon.js";
import {
  createScrollEngine,
  runPreloader,
  initChoreography,
} from "./motion/choreography.js";

async function bootstrap() {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
  const isMobile = window.innerWidth <= 1024 || isTouch;

  document.documentElement.classList.toggle("touch", isTouch);
  document.documentElement.classList.toggle("no-touch", !isTouch);

  const yearEl = document.getElementById("footerYear");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  const canvas = document.getElementById("webgl-canvas");
  const sceneManager = new SceneManager(canvas, { isMobile, isTouch, reducedMotion });

  // Pause WebGL render loop when page/tab is hidden
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) sceneManager.pause();
    else sceneManager.resume();
  });

  // Pause offscreen rendering if canvas leaves viewport
  const io = new IntersectionObserver((entries) => {
    if (entries[0]?.isIntersecting) sceneManager.resume();
    else sceneManager.pause();
  });
  io.observe(canvas);

  window.addEventListener("resize", () => {
    sceneManager.resize();
  });

  if (!reducedMotion && !isTouch) {
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -(e.clientY / window.innerHeight) * 2 + 1;
      sceneManager.setMouse(nx, ny);
      sceneManager.setPointer(e.clientX, e.clientY, false);
    });
    document.addEventListener("mouseleave", () => sceneManager.clearPointer());
    window.addEventListener("blur", () => sceneManager.clearPointer());
  } else if (!reducedMotion && isTouch) {
    const handleTouch = (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      sceneManager.setPointer(t.clientX, t.clientY, true);
    };
    window.addEventListener("touchstart", handleTouch, { passive: true });
    window.addEventListener("touchmove", handleTouch, { passive: true });
    window.addEventListener("touchend", () => sceneManager.clearPointer(), { passive: true });
    window.addEventListener("touchcancel", () => sceneManager.clearPointer(), { passive: true });
  }

  // Real loading promise: shader compilation + fonts (capped at 900ms so slow font CDNs never stall preloader)
  const fontsOrTimeout = Promise.race([
    document.fonts.ready,
    new Promise((resolve) => setTimeout(resolve, 900)),
  ]);
  const readyPromise = Promise.all([
    fontsOrTimeout,
    sceneManager.compile().catch(() => {}),
  ]);

  sceneManager.start();

  const scrollEngine = createScrollEngine(sceneManager, reducedMotion);

  // Corner HUD smooth scroll anchors
  const hudWorkLink = document.getElementById("hudWorkLink");
  if (hudWorkLink) {
    hudWorkLink.addEventListener("click", (e) => {
      e.preventDefault();
      scrollEngine.scrollTo("#work");
    });
  }

  const statusHudBtn = document.getElementById("statusHudBtn");
  if (statusHudBtn) {
    statusHudBtn.addEventListener("click", () => scrollEngine.scrollTo("#contact"));
  }

  // Animated dot-cluster canvas icon next to "See all projects"
  initDotsIcon(document.getElementById("dotsIconCanvas"), hudWorkLink);

  // Copy email to clipboard interaction
  const copyBtn = document.getElementById("copyEmailBtn");
  const copyHint = document.getElementById("copyEmailHint");
  if (copyBtn && copyHint) {
    copyBtn.addEventListener("click", async () => {
      const email = copyBtn.getAttribute("data-email") || "rselva1204@gmail.com";
      try {
        await navigator.clipboard.writeText(email);
      } catch {
        // Fallback if clipboard API blocked in non-HTTPS contexts
      }
      copyHint.textContent = "Copied to clipboard";
      copyHint.classList.add("is-copied");
      setTimeout(() => {
        copyHint.textContent = "Copy to clipboard";
        copyHint.classList.remove("is-copied");
      }, 2200);
    });
  }

  const isRepeatVisit = sessionStorage.getItem("sr_seen") === "1";

  // Run Preloader (~1.3s max first visit, instant on repeat / reduced motion)
  await runPreloader(readyPromise, { reducedMotion });

  sceneManager.measureZones();
  // Initialize GSAP timelines, ScrollTriggers, SplitText, Cursor, Menu & Discovery Sweep
  initChoreography(sceneManager, scrollEngine, { isRepeat: isRepeatVisit, isTouch });
}

bootstrap();
