// Videos play only while they are visible; the buttons above the comparison change its video.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, visible = new Set();
  const watch = new IntersectionObserver(all => all.forEach(({target: v, isIntersecting: on}) => { if (on) { visible.add(v); if (!still) v.play().catch(() => {}); } else { visible.delete(v); v.pause(); } }), {threshold: .35});
  document.querySelectorAll("video.auto").forEach(v => watch.observe(v));
  const root = document.getElementById("comparison"), film = root.querySelector("video"), buttons = root.querySelectorAll("[data-set]");
  buttons.forEach(b => b.onclick = () => {
    buttons.forEach(c => c.setAttribute("aria-pressed", c === b)); const name = "static/videos/compare_" + b.dataset.set;
    film.poster = name + ".webp"; film.src = name + ".mp4"; film.play().catch(() => {});
  });
})();
