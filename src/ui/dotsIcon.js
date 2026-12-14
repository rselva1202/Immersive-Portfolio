/**
 * Replicates the 22x22 animated dot-cluster micro-icon next to "See all projects"
 * observed in `reference/desktop_01_hero.png` & `reference/d_menu_open_full.png`.
 */
export function initDotsIcon(canvas, triggerEl) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const dots = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 7) * Math.PI * 2;
    return {
      angle,
      baseR: i === 0 ? 0 : 7.5,
      hoverR: i === 0 ? 0 : 12,
      r: 2.1,
    };
  });

  let hovered = false;
  let spread = 0;
  let rot = 0;
  let rafId = null;

  if (triggerEl) {
    triggerEl.addEventListener("mouseenter", () => {
      hovered = true;
    });
    triggerEl.addEventListener("mouseleave", () => {
      hovered = false;
    });
  }

  const draw = () => {
    spread += ((hovered ? 1 : 0) - spread) * 0.12;
    rot += hovered ? 0.035 : 0.008;

    const isLight = document.body.classList.contains("is-hud-light");
    ctx.clearRect(0, 0, w, h);

    dots.forEach((d, idx) => {
      const dist = d.baseR + (d.hoverR - d.baseR) * spread;
      const a = d.angle + rot;
      const x = w / 2 + Math.cos(a) * dist;
      const y = h / 2 + Math.sin(a) * dist;
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 && hovered ? "#e50914" : isLight ? "#e8e8e8" : "#030303";
      ctx.fill();
    });

    rafId = requestAnimationFrame(draw);
  };

  rafId = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(rafId);
}
