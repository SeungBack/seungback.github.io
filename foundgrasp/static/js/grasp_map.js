// The continuous 6-DoF grasp map: the grasp and the five values of the pixel under the pointer, in several scenes.
// Until the reader points at the picture, the grasp moves over a few objects by itself.
(() => {
  const root = document.getElementById("grasp-map"), $ = s => root.querySelector(s), canvas = $(".picture canvas"), c = canvas.getContext("2d"), all = $("input"), count = $(".count"), file = p => (window.FILES || {})[p] || p;
  const out = Object.fromEntries([...root.querySelectorAll("output")].map(o => [o.dataset.value, o])), dots = root.querySelectorAll(".dot"), images = [...root.querySelectorAll("[data-map]")], scenes = [...root.querySelectorAll("[data-scene]")];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, loaded = {};
  let m, v, pixel, token = 0, touched = false, visible = false, step = 0, from, began = 0, running = false;

  const load = name => loaded[name] = loaded[name] || Promise.all([fetch(file(`static/data/maps/${name}.json`)).then(r => r.json()), fetch(file(`static/data/maps/${name}.bin`)).then(r => r.arrayBuffer())]).then(([info, b]) => [info, new Int16Array(b)]);

  function line(points, color, width) { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); points.forEach(p => c.lineTo(...p)); c.stroke(); }
  function draw() {
    if (!m) return;
    const W = canvas.width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)), k = W / (m.columns * m.step), [col, row] = pixel; canvas.height = W * m.rows / m.columns;
    const q = v.subarray(10 * (row * m.columns + col)), z = q[0] / 1e4, x = m.origin[0] + col * m.step, y = m.origin[1] + row * m.step, vector = i => [q[i], q[i + 1], q[i + 2]].map(e => e / 1e4), s = W / 640;
    const to = p => [((p[0] / p[2] * m.K[0] + m.K[2]) - m.origin[0] + m.step / 2) * k, ((p[1] / p[2] * m.K[1] + m.K[3]) - m.origin[1] + m.step / 2) * k];
    const grip = (p, a, g, w, tip, back, stem) => { const at = (e, f) => to(p.map((o, i) => o + e * a[i] + f * g[i])); return [[at(tip, w / 2), at(back, w / 2), at(back, -w / 2), at(tip, -w / 2)], [at(back, 0), at(stem, 0)]]; };
    dots.forEach(d => { d.style.left = ((col + .5) / m.columns - m.box[0]) / m.box[2] * 100 + "%"; d.style.top = ((row + .5) / m.rows - m.box[1]) / m.box[2] * 100 + "%"; }); c.lineCap = c.lineJoin = "round";
    if (all.checked) m.final.forEach((f, i) => { const R = f.slice(2, 11), l = grip(f.slice(11), [R[0], R[3], R[6]], [R[1], R[4], R[7]], f[0], f[1], -.02, -.05); l.forEach(e => line(e, "rgba(255,255,255,.75)", 4.6 * s)); l.forEach(e => line(e, m.success[i] ? "#1fa845" : "#e0323c", 2.6 * s)); });
    if (z) {
      const p = [(x - m.K[2]) * z / m.K[0], (y - m.K[3]) * z / m.K[1], z], a = vector(1), g = vector(4), d = q[7] / 1e4, w = q[8] / 1e4;
      if (!all.checked) { const l = grip(p, a, g, w, d, -.03, -.075); l.forEach(e => line(e, "#fff", 11 * s)); l.forEach(e => line(e, "#1fa845", 6.5 * s)); }
      out.approach.textContent = a.map(e => e.toFixed(2)).join(", "); out.gripper.textContent = g.map(e => e.toFixed(2)).join(", "); out.depth.textContent = Math.round(d * 1e3) + " mm"; out.width.textContent = Math.round(w * 1e3) + " mm"; out.score.textContent = (q[9] / 1e4).toFixed(2);
    } else Object.values(out).forEach(o => o.textContent = "–");
    if (!all.checked) { c.beginPath(); c.arc((col + .5) * m.step * k, (row + .5) * m.step * k, 5.5 * s, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "#20252b"; c.lineWidth = 3 * s; c.stroke(); }
  }

  // The pointer of the page itself: 0.7 s to the next object, 1.3 s on it.
  function tour(now) {
    if (touched || !visible || !m) { running = false; return; }
    const goal = m.tour[step % m.tour.length], t = Math.min(1, (now - began) / 700), e = t * t * (3 - 2 * t), next = [0, 1].map(i => Math.round(from[i] + (goal[i] - from[i]) * e));
    if (next[0] !== pixel[0] || next[1] !== pixel[1]) { pixel = next; draw(); }
    if (now - began > 2000) { from = goal; step++; began = now; }
    requestAnimationFrame(tour);
  }
  const play = () => { if (!still && !touched) { from = pixel; began = performance.now(); if (!running) { running = true; requestAnimationFrame(tour); } } };
  const stop = () => { touched = true; root.classList.add("touched"); };

  async function show(name) {
    const t = ++token, [info, values] = await load(name); if (t !== token) return;
    m = info; v = values; pixel = m.tour[0]; step = 1; images.forEach(i => i.src = file(`static/images/maps/${name}${i.dataset.map}.webp`)); scenes.forEach(b => b.setAttribute("aria-pressed", b.dataset.scene === name));
    count.textContent = `(${m.success.reduce((a, b) => a + b)} of ${m.success.length} successful)`; from = pixel; began = performance.now(); draw(); root.classList.add("ready");
  }
  const move = e => { if (!m) return; stop(); const b = e.currentTarget.getBoundingClientRect(), f = (x, n) => Math.max(0, Math.min(n - 1, Math.floor(x * n))); const [x, y, k] = e.currentTarget.classList.contains("picture") ? [0, 0, 1] : m.box; pixel = [f(x + k * (e.clientX - b.left) / b.width, m.columns), f(y + k * (e.clientY - b.top) / b.height, m.rows)]; draw(); };
  root.querySelectorAll(".view").forEach(e => { e.onpointermove = e.onpointerdown = move; }); addEventListener("resize", draw);
  all.onchange = () => { root.classList.toggle("all", all.checked); draw(); };
  scenes.forEach(b => b.onclick = () => show(b.dataset.scene));
  new IntersectionObserver(([e]) => { const before = visible; visible = e.isIntersecting; if (visible && !m && !token) show(scenes[0].dataset.scene).then(play); else if (visible && !before && m) play(); }, {threshold: .2}).observe($(".picture"));
})();
