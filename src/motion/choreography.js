import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { CustomEase } from "gsap/CustomEase";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);

// Exact decoded easing curves from https://immersive-g.com/ (REFERENCE-DECODE.md)
export const EASES = {
  sineInOut: CustomEase.create("igSineInOut", "0.445,0.05,0.55,0.95"),
  sineOut: CustomEase.create("igSineOut", "0.39,0.575,0.565,1"),
  expoOut: CustomEase.create("igExpoOut", "0.2,0,0,1"),
  quartInOut: CustomEase.create("igQuartInOut", "0.77,0,0.175,1"),
};

export function createScrollEngine(sceneManager, reducedMotion) {
  if (reducedMotion) {
    // Native scroll without smooth-scroll inertia for reduced motion
    const onScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const prog = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      sceneManager.setScroll(prog, sceneManager.state.darkness, 0, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return {
      lenis: null,
      scrollTo: (target) => {
        const el = typeof target === "string" ? document.querySelector(target) : target;
        el?.scrollIntoView({ behavior: "auto" });
      },
    };
  }

  const lenis = new Lenis({
    lerp: 0.08,
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.4,
  });

  const scrollCursor = document.getElementById("scrollCursor");
  let scrollIdleTimer = null;

  lenis.on("scroll", (e) => {
    ScrollTrigger.update();
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const prog = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    sceneManager.setScroll(prog, sceneManager.state.darkness, e.velocity || 0, window.scrollY);

    if (scrollCursor) {
      if (Math.abs(e.velocity) > 0.25) {
        scrollCursor.classList.add("is-scrolling");
        clearTimeout(scrollIdleTimer);
        scrollIdleTimer = setTimeout(() => {
          scrollCursor.classList.remove("is-scrolling");
        }, 280);
      }
    }
  });

  // Current Lenis + GSAP ticker sync (no scrollerProxy)
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);

  return {
    lenis,
    scrollTo: (target) => lenis.scrollTo(target, { duration: 1.35 }),
  };
}

export async function runPreloader(readyPromise, { reducedMotion }) {
  const loader = document.getElementById("introLoader");
  const header = document.getElementById("headerBlock");
  const projectsHud = document.getElementById("projectsHud");
  const statusHud = document.getElementById("statusHud");
  const bar = document.getElementById("loaderBar");
  const counterEl = document.getElementById("loaderCounter");
  const scrollCueEl = document.getElementById("loaderScrollCue");
  const maskRect = document.getElementById("logo-mask-rect");
  const tagline = document.getElementById("loaderTagline");

  const isRepeat = sessionStorage.getItem("sr_seen") === "1";

  const revealChrome = () => {
    loader.classList.add("is-done");
    loader.setAttribute("aria-hidden", "true");
    header.classList.remove("hidden");
    projectsHud.classList.remove("hidden");
    statusHud.classList.remove("hidden");
    sessionStorage.setItem("sr_seen", "1");
  };

  if (reducedMotion || isRepeat) {
    await readyPromise;
    if (bar) bar.style.transform = "scaleX(1)";
    if (counterEl) counterEl.textContent = "100";
    revealChrome();
    return;
  }

  // Cap font wait to 900ms so preloader never stalls on mobile/slow fonts
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);

  const splitTag = SplitText.create(tagline, { type: "words" });
  const progObj = { val: 0 };

  const tl = gsap.timeline({ defaults: { ease: EASES.sineInOut } });

  if (maskRect) {
    gsap.set(maskRect, { attr: { width: 0 } });
    tl.to(maskRect, { attr: { width: 36 }, duration: 0.55, ease: EASES.expoOut }, 0);
  }

  tl.fromTo(
    splitTag.words,
    { opacity: 0.15, y: 6 },
    {
      y: 0,
      opacity: 1,
      duration: 0.5,
      stagger: 0.04,
      ease: EASES.expoOut,
    },
    0
  );

  tl.to(
    progObj,
    {
      val: 82,
      duration: 0.55,
      ease: "power1.out",
      onUpdate: () => {
        const v = Math.round(progObj.val);
        if (counterEl) counterEl.textContent = String(v);
        if (bar) bar.style.transform = `scaleX(${progObj.val / 100})`;
      },
    },
    0
  );

  // Wait for both initial animation (~0.6s) and real shader compile/ready promise
  await Promise.all([tl.then(), readyPromise]);

  const finishTl = gsap.timeline();
  finishTl
    .to(progObj, {
      val: 100,
      duration: 0.25,
      ease: EASES.sineOut,
      onUpdate: () => {
        const v = Math.round(progObj.val);
        if (counterEl) counterEl.textContent = String(v);
        if (bar) bar.style.transform = `scaleX(${progObj.val / 100})`;
      },
    })
    .to(counterEl, { autoAlpha: 0, duration: 0.18, ease: EASES.sineInOut })
    .to(scrollCueEl, { autoAlpha: 1, duration: 0.22, ease: EASES.sineOut }, "<0.04")
    .to(loader, { autoAlpha: 0, duration: 0.35, ease: EASES.sineInOut, onComplete: () => {
      splitTag.revert();
      revealChrome();
    } }, "+=0.06");

  await finishTl.then();
}

export function initChoreography(sceneManager, scrollEngine, { isRepeat = false, isTouch = false } = {}) {
  const mm = gsap.matchMedia();

  mm.add(
    {
      isDesktop: "(min-width: 1025px)",
      isMobile: "(max-width: 1024px)",
      reduceMotion: "(prefers-reduced-motion: reduce)",
    },
    (context) => {
      const { isDesktop, reduceMotion } = context.conditions;

      // 0. Automatic Hero Discovery Reveal Sweep (shows cursor interaction naturally)
      if (!reduceMotion && !isTouch) {
        const sweep = { p: 0 };
        const sweepDur = isRepeat ? 0.8 : 1.6;
        let sweepCancelled = false;
        const cancelSweep = () => {
          sweepCancelled = true;
          window.removeEventListener("pointermove", cancelSweep);
        };
        window.addEventListener("pointermove", cancelSweep, { once: true });

        gsap.to(sweep, {
          p: 1,
          duration: sweepDur,
          ease: EASES.sineInOut,
          onUpdate: () => {
            if (sweepCancelled) return;
            const p = sweep.p;
            // Smooth diagonal S-arc sweeping over top-right flowers & central headline edge
            const uvx = 0.24 + 0.56 * p;
            const uvy = 0.38 + 0.34 * Math.sin(p * Math.PI * 1.15);
            const env = Math.sin(p * Math.PI);
            sceneManager.setDiscoveryBrush(uvx, uvy, 0.85 * env, true);
          },
          onComplete: () => {
            window.removeEventListener("pointermove", cancelSweep);
            sceneManager.setDiscoveryBrush(0.5, 0.5, 0, false);
          },
        });
      }

      // 1. Hero Entrance (no line-mask clipping of descenders; crisp upward settle)
      const heroHeadline = document.getElementById("heroHeadline");
      const heroMeta = document.querySelector(".hero__meta");

      if (!reduceMotion && heroHeadline) {
        const heroSplit = SplitText.create(heroHeadline, { type: "lines" });
        gsap.from(heroSplit.lines, {
          y: 26,
          autoAlpha: 0,
          duration: 0.75,
          stagger: 0.06,
          ease: EASES.expoOut,
          clearProps: "transform",
        });
        if (heroMeta) {
          gsap.from(heroMeta, {
            y: 14,
            autoAlpha: 0,
            duration: 0.6,
            delay: 0.2,
            ease: EASES.sineOut,
          });
        }
      }

      // 2. About Masked Word Reveal
      const aboutEl = document.getElementById("aboutStatement");
      if (aboutEl && !reduceMotion) {
        SplitText.create(aboutEl, {
          type: "words",
          mask: "words",
          autoSplit: true,
          onSplit(self) {
            return gsap.from(self.words, {
              yPercent: 115,
              opacity: 0,
              duration: 0.85,
              stagger: 0.025,
              ease: EASES.expoOut,
              scrollTrigger: {
                trigger: ".aboutSection",
                start: "top 75%",
                once: true,
              },
            });
          },
        });
      }

      // 3. Selected Work: Horizontal Pixel-Slit WebGL Reveal + Blurb Reveal
      const projectBlocks = gsap.utils.toArray(".projectBlock");
      projectBlocks.forEach((block, idx) => {
        const plane = sceneManager.projectPlanes[idx];
        const blurb = block.querySelector(".projectBlurb");
        const meta = block.querySelector(".projectMetaDesktop, .text__mobileLink");

        if (reduceMotion) {
          if (plane) plane.reveal = 1;
          return;
        }

        if (plane) {
          gsap.to(plane, {
            reveal: 1,
            duration: 1.15,
            ease: EASES.expoOut,
            scrollTrigger: {
              trigger: block,
              start: "top 82%",
              once: true,
            },
          });
        }

        if (blurb) {
          SplitText.create(blurb, {
            type: "lines",
            mask: "lines",
            autoSplit: true,
            onSplit(self) {
              return gsap.from(self.lines, {
                yPercent: 105,
                opacity: 0,
                duration: 0.85,
                stagger: 0.07,
                ease: EASES.expoOut,
                scrollTrigger: {
                  trigger: blurb,
                  start: "top 84%",
                  once: true,
                },
              });
            },
          });
        }

        if (meta) {
          gsap.from(meta, {
            y: 14,
            autoAlpha: 0,
            duration: 0.6,
            ease: EASES.sineOut,
            scrollTrigger: {
              trigger: block,
              start: "top 76%",
              once: true,
            },
          });
        }

        // Subtle asymmetric desktop parallax between media and blurb
        if (isDesktop) {
          const textCol = block.querySelector(".mediaBlock__text");
          if (textCol) {
            gsap.to(textCol, {
              y: -48,
              ease: "none",
              scrollTrigger: {
                trigger: block,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.6,
              },
            });
          }
        }
      });

      // 4. Skills Staggered Hairline Reveal
      const skillItems = gsap.utils.toArray(".skillsList__item");
      if (skillItems.length && !reduceMotion) {
        gsap.from(skillItems, {
          y: 26,
          autoAlpha: 0,
          duration: 0.7,
          stagger: 0.06,
          ease: EASES.expoOut,
          scrollTrigger: {
            trigger: ".skillsList",
            start: "top 80%",
            once: true,
          },
        });
      }

      // 5. Decoded 100dvh Archive CTA -> Dark Nocturnal Footer Crossfade
      const footerTransition = document.getElementById("footerTransition");
      if (footerTransition) {
        ScrollTrigger.create({
          trigger: footerTransition,
          start: "top 70%",
          end: "bottom 35%",
          scrub: reduceMotion ? false : true,
          onUpdate: (self) => {
            const dark = self.progress;
            sceneManager.setScroll(sceneManager.state.scrollProgress, dark);
            if (!document.body.classList.contains("is-menu-open")) {
              document.body.classList.toggle("is-hud-light", dark > 0.55);
              const cursor = document.getElementById("customCursor");
              if (cursor) cursor.classList.toggle("isDark", dark > 0.55);
            }
          },
        });
      }

      // Hide fixed bottom HUD when footer contacts take over bottom corners
      const footerContacts = document.getElementById("footerContacts");
      if (footerContacts) {
        ScrollTrigger.create({
          trigger: footerContacts,
          start: "top 65%",
          end: "bottom bottom",
          onEnter: () => document.body.classList.add("is-footer-active"),
          onLeaveBack: () => document.body.classList.remove("is-footer-active"),
        });
      }

      // 6. Desktop Dual-Layer Custom Cursor (quickTo)
      if (isDesktop && !reduceMotion) {
        initCustomCursor();
      }
    }
  );

  // 7. Full-Screen Menu Overlay + WebGL FBM Ink-Bleed Wipe
  initMenuOverlay(sceneManager, scrollEngine);
  ScrollTrigger.addEventListener("refresh", () => sceneManager.measureZones());
}

function initCustomCursor() {
  const cursor = document.getElementById("customCursor");
  const follow = document.getElementById("cursorFollow");
  const easeEl = document.getElementById("cursorEase");
  const scrollCursor = document.getElementById("scrollCursor");
  const cursorText = document.getElementById("cursorText");
  if (!cursor || !follow || !easeEl) return;

  const fx = gsap.quickTo(follow, "x", { duration: 0.05, ease: "none" });
  const fy = gsap.quickTo(follow, "y", { duration: 0.05, ease: "none" });
  const ex = gsap.quickTo(easeEl, "x", { duration: 0.22, ease: "power3.out" });
  const ey = gsap.quickTo(easeEl, "y", { duration: 0.22, ease: "power3.out" });
  const sx = scrollCursor ? gsap.quickTo(scrollCursor, "x", { duration: 0.14, ease: "power2.out" }) : null;
  const sy = scrollCursor ? gsap.quickTo(scrollCursor, "y", { duration: 0.14, ease: "power2.out" }) : null;

  let shown = false;
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    if (!shown) {
      cursor.classList.remove("hidden");
      shown = true;
    }
    fx(e.clientX);
    fy(e.clientY);
    ex(e.clientX);
    ey(e.clientY);
    if (sx && sy) {
      sx(e.clientX + 18);
      sy(e.clientY - 10);
    }
  });

  document.addEventListener("mouseleave", () => cursor.classList.add("hidden"));
  document.addEventListener("mouseenter", () => {
    if (shown) cursor.classList.remove("hidden");
  });

  document.querySelectorAll("[data-cursor]").forEach((el) => {
    el.addEventListener("mouseenter", () => {
      const label = el.getAttribute("data-cursor") || "";
      if (cursorText) cursorText.textContent = label;
      cursor.classList.add("isHovering");
    });
    el.addEventListener("mouseleave", () => {
      cursor.classList.remove("isHovering");
    });
  });
}

function initMenuOverlay(sceneManager, scrollEngine) {
  const toggleBtn = document.getElementById("menuToggleBtn");
  const toggleLabel = document.getElementById("menuToggleLabel");
  const overlay = document.getElementById("menuOverlay");
  const links = gsap.utils.toArray(".menuLink");
  const bottomCta = document.querySelector(".menuOverlay__bottom");
  if (!toggleBtn || !overlay) return;

  let isOpen = false;
  let isAnimating = false;
  const wipeState = { val: 0 };

  const setOpenState = (open) => {
    if (isAnimating) return;
    isAnimating = true;
    isOpen = open;

    toggleBtn.setAttribute("aria-expanded", String(open));
    if (toggleLabel) toggleLabel.textContent = open ? "Close" : "Menu";

    if (open) {
      document.body.classList.add("is-menu-open", "is-hud-light");
      const cursor = document.getElementById("customCursor");
      if (cursor) cursor.classList.add("isDark");
      overlay.classList.add("is-open");
      overlay.setAttribute("aria-hidden", "false");

      const tl = gsap.timeline({
        onComplete: () => {
          isAnimating = false;
        },
      });
      tl.to(wipeState, {
        val: 1,
        duration: 1.35,
        ease: EASES.quartInOut,
        onUpdate: () => sceneManager.setMenuWipe(wipeState.val),
      }).fromTo(
        [...links, bottomCta].filter(Boolean),
        { y: 24, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.65,
          stagger: 0.06,
          ease: EASES.expoOut,
        },
        0.55
      );
    } else {
      const tl = gsap.timeline({
        onComplete: () => {
          overlay.classList.remove("is-open");
          overlay.setAttribute("aria-hidden", "true");
          document.body.classList.remove("is-menu-open");
          const isDarkFooter = sceneManager.state.darkness > 0.55;
          document.body.classList.toggle("is-hud-light", isDarkFooter);
          const cursor = document.getElementById("customCursor");
          if (cursor) cursor.classList.toggle("isDark", isDarkFooter);
          isAnimating = false;
        },
      });
      tl.to([...links, bottomCta].filter(Boolean), {
        y: -14,
        autoAlpha: 0,
        duration: 0.35,
        ease: EASES.sineInOut,
      }).to(
        wipeState,
        {
          val: 0,
          duration: 1.05,
          ease: EASES.quartInOut,
          onUpdate: () => sceneManager.setMenuWipe(wipeState.val),
        },
        0.15
      );
    }
  };

  toggleBtn.addEventListener("click", () => setOpenState(!isOpen));

  links.forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const target = link.getAttribute("data-target");
      setOpenState(false);
      if (target) {
        setTimeout(() => scrollEngine.scrollTo(target), 320);
      }
    });
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen) setOpenState(false);
  });
}
