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

  const sim = document.getElementById("simulation"), pair = [...sim.querySelectorAll("video")], tabs = sim.querySelectorAll("[data-set]"), texts = sim.querySelectorAll("[data-count]"), removed = {diffuse: [[6, 8], [10, 11]], specular: [[5, 7], [8, 11]], transparent: [[1, 3], [3, 6]]};      // [removed objects, attempts] of GFLA and FoundGrasp, as in scripts/make_website_simulation.py
  let seen = false, held = still;
  const count = set => removed[set].forEach(([n, a], i) => texts[i].textContent = `${n} of 10 objects removed in ${a} attempts`), run = () => pair.forEach(v => seen && !held ? v.play().catch(() => {}) : v.pause());      // both videos have the same length and start together
  pair.forEach(v => { v.onclick = () => { held = !v.paused; run(); }; v.onended = () => { pair.forEach(w => w.currentTime = 0); run(); }; });
  tabs.forEach(b => b.onclick = () => { tabs.forEach(c => c.setAttribute("aria-pressed", c === b)); held = false; count(b.dataset.set); pair.forEach((v, i) => { const name = `static/videos/sim_${b.dataset.set}_${["gfla", "foundgrasp"][i]}`; v.poster = name + ".webp"; v.src = name + ".mp4"; }); run(); });
  count("transparent"); new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, {threshold: .35}).observe(sim.querySelector(".two"));
})();
