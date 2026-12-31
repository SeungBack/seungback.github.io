// The continuous 6-DoF grasp map: the grasp and the five values of the pixel under the pointer.
(() => {
  const root = document.getElementById("grasp-map"), canvas = root.querySelector("canvas"), c = canvas.getContext("2d"), file = p => (window.FILES || {})[p] || p;
  const out = Object.fromEntries([...root.querySelectorAll("output")].map(o => [o.dataset.value, o])), dots = root.querySelectorAll(".dot");
  let m, v, pixel;

  function draw() {
    const W = canvas.width = canvas.clientWidth * Math.min(devicePixelRatio || 1, 2), k = W / (m.columns * m.step), [col, row] = pixel; canvas.height = W * m.rows / m.columns;
    const q = v.subarray(10 * (row * m.columns + col)), z = q[0] / 1e4, x = m.origin[0] + col * m.step, y = m.origin[1] + row * m.step, vector = i => [q[i], q[i + 1], q[i + 2]].map(e => e / 1e4);
    dots.forEach(d => { d.style.left = (col + .5) / m.columns * 100 + "%"; d.style.top = (row + .5) / m.rows * 100 + "%"; });
    const to = p => [((p[0] / p[2] * m.K[0] + m.K[2]) - m.origin[0] + m.step / 2) * k, ((p[1] / p[2] * m.K[1] + m.K[3]) - m.origin[1] + m.step / 2) * k], u = [(col + .5) * m.step * k, (row + .5) * m.step * k], s = W / 560;
    if (z) {
      const p = [(x - m.K[2]) * z / m.K[0], (y - m.K[3]) * z / m.K[1], z], a = vector(1), g = vector(4), d = q[7] / 1e4, w = q[8] / 1e4, at = (e, f) => to(p.map((o, i) => o + e * a[i] + f * g[i]));
      const lines = [[at(d, w / 2), at(-.03, w / 2), at(-.03, -w / 2), at(d, -w / 2)], [at(-.03, 0), at(-.075, 0)]]; c.lineCap = c.lineJoin = "round";
      [["#fff", 10], ["#1fa845", 6]].forEach(([color, width]) => { c.strokeStyle = color; c.lineWidth = width * s; lines.forEach(l => { c.beginPath(); l.forEach(e => c.lineTo(...e)); c.stroke(); }); });
      out.approach.textContent = a.map(e => e.toFixed(2)).join(", "); out.gripper.textContent = g.map(e => e.toFixed(2)).join(", "); out.depth.textContent = Math.round(d * 1e3) + " mm"; out.width.textContent = Math.round(w * 1e3) + " mm"; out.score.textContent = (q[9] / 1e4).toFixed(2);
    } else Object.values(out).forEach(o => o.textContent = "–");
    c.beginPath(); c.arc(...u, 5 * s, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "#20252b"; c.lineWidth = 3 * s; c.stroke();
  }
  const move = e => { const b = e.currentTarget.getBoundingClientRect(), f = (x, n) => Math.max(0, Math.min(n - 1, Math.floor(x * n))); pixel = [f((e.clientX - b.left) / b.width, m.columns), f((e.clientY - b.top) / b.height, m.rows)]; draw(); };

  Promise.all([fetch(file("static/data/grasp_map.json")).then(r => r.json()), fetch(file("static/data/grasp_map.bin")).then(r => r.arrayBuffer())]).then(([info, values]) => {
    m = info; v = new Int16Array(values); pixel = m.pixel; draw(); root.classList.add("ready");
    root.querySelectorAll(".view").forEach(e => { e.onpointermove = e.onpointerdown = move; }); addEventListener("resize", draw);
  });
})();
