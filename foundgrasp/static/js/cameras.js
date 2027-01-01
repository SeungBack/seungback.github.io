// The same scene seen by four cameras: the grasps of two methods among the measured points, on request with the object models. Both views turn together.
// The cameras follow each other by themselves until the reader takes over.
(() => {
  const root = document.getElementById("cameras"), file = p => (window.FILES || {})[p] || p, cameras = [...root.querySelectorAll("[data-camera]")], scenes = [...root.querySelectorAll("[data-scene]")], still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const both = {turn: [.55, .18], sway: !still, zero: performance.now(), views: []}, views = [...root.querySelectorAll("canvas")].map(c => [c.dataset.method, scene3d(root, c, both)]); if (views.some(v => !v[1])) { root.hidden = true; return; }
  const loaded = {}; let camera = cameras[0].dataset.camera, scene = scenes[0].dataset.scene, token = 0, visible = false, auto = !still, timer = 0;
  const load = name => loaded[name] = loaded[name] || Promise.all([fetch(file(`static/data/cameras/${name}.json`)).then(r => r.json()), fetch(file(`static/data/cameras/${name}.bin`)).then(r => r.arrayBuffer()), fetch(file(`static/data/cameras/${name}_models.bin`)).then(r => r.arrayBuffer())]).then(([info, d, models]) => [info, views.map(([, v]) => v.load(info, new Uint16Array(d), file(`static/images/cameras/${name}.webp`), models))]);
  async function show() {
    clearTimeout(timer); const t = ++token, [info, parts] = await load(`${scene}_${camera}`); if (t !== token) return;
    views.forEach(([method, v], i) => { const {final, success} = info[method]; v.show(parts[i]); v.grasps(final.map((f, j) => ({w: f[0], d: f[1], a: [f[2], f[5], f[8]], g: [f[3], f[6], f[9]], p: f.slice(11), ok: success[j]}))); root.querySelector(`[data-count=${method}]`).textContent = `${success.reduce((a, b) => a + b, 0)}/${success.length} successful`; });
    cameras.forEach(b => b.setAttribute("aria-pressed", b.dataset.camera === camera)); scenes.forEach(b => b.setAttribute("aria-pressed", b.dataset.scene === scene)); root.classList.add("ready"); next();
  }
  const next = () => { clearTimeout(timer); if (auto && visible) timer = setTimeout(() => { camera = cameras[(cameras.findIndex(b => b.dataset.camera === camera) + 1) % cameras.length].dataset.camera; show(); }, 3200); };
  cameras.forEach(b => b.onclick = () => { auto = false; camera = b.dataset.camera; show(); }); scenes.forEach(b => b.onclick = () => { auto = false; scene = b.dataset.scene; show(); });
  root.querySelectorAll("[data-show]").forEach(b => b.onchange = () => views.forEach(([, v]) => v[b.dataset.show === "models" ? "models" : "drawn"](b.checked)));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !token) show(); else if (visible) next(); else clearTimeout(timer); }, {threshold: .3}).observe(root.querySelector(".two"));
})();
