// Local geometry completion in 3D: the measured surface with the detected grasp, the completed geometry, and the refined grasp.
// The view turns and the three steps follow each other by themselves until the reader takes over. With the sliders (stage 3) the reader
// tries other widths and depths; the scores were predicted by the network and are stored for every width and depth of the search.
(() => {
  const root = document.getElementById("completion"), $ = s => root.querySelector(s), canvas = $("canvas"), sizes = root.querySelectorAll("[data-size]"), values = root.querySelectorAll("[data-score]"), bars = root.querySelectorAll(".scores i"), sliders = [...root.querySelectorAll("[data-axis]")], table = $(".search canvas"), tried = $(".tried"), paper = table.getContext("2d"), file = p => (window.FILES || {})[p] || p;
  const examples = [...root.querySelectorAll("[data-example]")], steps = [...root.querySelectorAll("[data-step]")], gl = canvas.getContext("webgl", {antialias: true, alpha: false});
  if (!gl) { root.classList.add("still"); return; } gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const RED = [.90, .18, .22], GREEN = [.12, .66, .27], still = matchMedia("(prefers-reduced-motion: reduce)").matches, loaded = {}, STEP = 3600, SWING = 1.7;
  let g = null, name = "", stage = 0, auto = !still, sway = !still, turn = [0, 0], zero = 0, began = 0, visible = false, running = false, touched = false, token = 0, now_ = [0, 0], goal = [0, 0], then = 0;

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
  const mul = (a, b) => { const m = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m.push(a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]); return m; };
  function camera(yaw, pitch, aspect) {                    // starts at the viewpoint of the real camera and turns about the vertical of the image
    const b = unit(g.view), u = unit(g.up.map((e, i) => e - dot(g.up, b) * b[i])), r = cross(u, b), away = [0, 1, 2].map(i => Math.cos(pitch) * (Math.cos(yaw) * b[i] + Math.sin(yaw) * r[i]) + Math.sin(pitch) * u[i]);
    const x = unit(cross(u, away)), y = cross(away, x), f = 1 / Math.tan(.25), near = .1, far = 2, R = .44 * Math.max(1, 1.2 / aspect), eye = away.map((e, i) => e * R + (i ? 0 : .016));
    return [mul([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], [x[0], y[0], away[0], 0, x[1], y[1], away[1], 0, x[2], y[2], away[2], 0, -dot(x, eye), -dot(y, eye), -dot(away, eye), 1]), away, y];
  }
  function program(vertex, fragment) {
    const p = gl.createProgram(); [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, "precision highp float;" + text); gl.compileShader(s); gl.attachShader(p, s); });
    ["p", "q", "n"].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); const at = {}; return {p, at: n => at[n] = at[n] || gl.getUniformLocation(p, n)};
  }
  const HIT = "varying vec3 w; uniform vec2 grip; float hit() { float y = abs(w.y) - .5 * grip.x; return step(0., y) * step(y, .01) * step(-.02, w.x) * step(w.x, grip.y) * step(abs(w.z), .01); }";      // inside a finger of the detected grasp (step 2)
  // Measured surface in the image colors, its surroundings paler. Seen from behind, the surface is gray and the surroundings are not drawn.
  const measured = program("attribute vec3 p; attribute vec4 q; uniform mat4 view; varying vec4 c; varying vec3 w; void main() { c = q; w = p * .32767; gl_Position = view * vec4(p * .32767, 1.); }",
    HIT + "varying vec4 c; void main() { vec3 f = mix(mix(c.rgb, vec3(.93), .62), c.rgb, c.a); if (!gl_FrontFacing && c.a < .5) discard; gl_FragColor = vec4(mix(gl_FrontFacing ? f : vec3(.66), vec3(.45, .0, .05), c.a * hit()), 1.); }");
  const completed = program("attribute vec3 p; attribute vec4 q; attribute vec3 n; uniform mat4 view; varying vec4 c; varying vec3 m; varying vec3 w; void main() { c = q; m = n; w = p * .32767; gl_Position = view * vec4(p * .32767, 1.); }",
    HIT + "varying vec4 c; varying vec3 m; uniform vec3 eye, top; void main() { vec3 n = normalize(m); float l = .62 + .30 * max(dot(n, eye), 0.) + .14 * dot(n, top); gl_FragColor = vec4(mix(mix(c.rgb * min(l + .1, 1.), vec3(.36, .62, .90) * l * 1.12, c.a), vec3(.45, .0, .05), hit()), 1.); }");
  const solid = program("attribute vec3 p; attribute vec3 q; uniform mat4 view; uniform vec3 middle, size; varying vec3 n; void main() { n = q; gl_Position = view * vec4(p * size + middle, 1.); }",
    "varying vec3 n; uniform vec3 color, eye, top; uniform float alpha; void main() { gl_FragColor = vec4(color * (.68 + .34 * max(dot(n, eye), 0.) + .14 * dot(n, top)), alpha); }");
  const buffer = (data, type = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, data, gl.STATIC_DRAW); return b; }, corners = [];
  [0, 1, 2].forEach(k => [-1, 1].forEach(s => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const p = [0, 0, 0], n = [0, 0, 0]; p[k] = s / 2; p[(k + 1) % 3] = a / 2; p[(k + 2) % 3] = b / 2; n[k] = s; corners.push(...p, ...n); })));
  const cube = buffer(new Float32Array(corners));

  const load = n => loaded[n] = loaded[n] || Promise.all([fetch(file(`static/data/completion/${n}.json`)).then(r => r.json()), fetch(file(`static/data/completion/${n}.bin`)).then(r => r.arrayBuffer())]).then(([info, b]) => {
    const [mv, mf, sv, sf] = info.count, s = info.start, part = (i, n) => new Uint8Array(b, s[i], n);
    return {...info, mv: buffer(part(0, 6 * mv)), mc: buffer(part(1, 4 * mv)), mf: buffer(part(2, 2 * mf), gl.ELEMENT_ARRAY_BUFFER), sv: buffer(part(3, 6 * sv)), sn: buffer(part(4, 3 * sv)), sc: buffer(part(5, 4 * sv)), sf: buffer(part(6, 2 * sf), gl.ELEMENT_ARRAY_BUFFER)};
  });
  const attribute = (i, b, n, type, unit_, stride = 0, offset = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, unit_, stride, offset); };

  // Scores of the grasp at width w and depth d: the detected grasp has its own, all others are on the steps of the search.
  function scores([w, d]) {
    const t = g.search; if (Math.abs(w - g.before[0]) < 5e-4 && Math.abs(d - g.before[1]) < 5e-4) return t.own;
    const i = t.depths.reduce((a, e, j) => Math.abs(e - d) < Math.abs(t.depths[a] - d) ? j : a, 0), k = Math.max(0, Math.min(19, Math.round(w / .005) - 1)); return [t.free[i][k], t.closure[i]];
  }
  function panel() {                                       // sliders, map of the refined score, and the product of the scores
    const t = g.search, n = t.depths.length, [c, q] = scores(now_), s = stage ? [t.score, c, q, t.score * c * q] : [t.score, null, null, null], k = Math.min(devicePixelRatio || 1, 2), W = table.width = Math.round(table.clientWidth * k), H = table.height = Math.round(table.clientHeight * k), x = W / 20, y = H / n;
    now_.forEach((e, i) => { sizes[i].textContent = mm(e) + " mm"; if (document.activeElement !== sliders[i] || stage !== 3) sliders[i].value = e * 1e3; });
    values.forEach((o, i) => { o.textContent = s[i] === null ? "–" : s[i].toFixed(2); bars[i].style.setProperty("--v", s[i] || 0); });
    tried.textContent = stage < 3 ? "" : c < .5 ? "Dark red: predicted collision" : "Predicted to be collision-free";
    const top = Math.max(...t.free.flatMap((r, i) => r.map(e => e * t.closure[i])));
    t.free.forEach((r, i) => r.forEach((e, j) => { const v = e * t.closure[i] / top; paper.fillStyle = `rgb(${[[228, 31], [233, 95], [238, 139]].map(([a, b]) => Math.round(a + (b - a) * v))})`; const l = Math.round(j * x), o = Math.round((n - 1 - i) * y); paper.fillRect(l, o, Math.round((j + 1) * x) - l - Math.round(k), Math.round((n - i) * y) - o - Math.round(k)); }));
    const at = ([w, d]) => [(w / .005 - 1) * x, (n - 1 - (d - t.depths[0]) / .005) * y], [a, b] = at(g.after), [u, v] = at(now_); paper.strokeStyle = "#20252b"; paper.lineWidth = 2 * k; paper.strokeRect(a + k / 2, b + k / 2, x - 2 * k, y - 2 * k);
    paper.beginPath(); paper.arc(u + x / 2, v + y / 2, 4.5 * k, 0, 7); paper.fillStyle = stage && c >= .5 ? "#1fa845" : "#e0323c"; paper.fill(); paper.strokeStyle = "#fff"; paper.stroke();
  }

  function draw(now) {
    const k = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!g) return;
    const e = still ? 1 : 1 - Math.exp(-Math.min(60, now - then) / 110); then = now; now_ = now_.map((x, i) => Math.abs(goal[i] - x) < 2e-4 ? goal[i] : x + (goal[i] - x) * e); const bad = scores(now_)[0] < .5, red = stage === 1 || (stage > 1 && bad); panel();
    const [view, eye, top] = camera(turn[0] + swing(now), .18 + turn[1], w / h); gl.enable(gl.DEPTH_TEST);
    const grip = red ? now_ : [9, 0]; gl.useProgram(measured.p); gl.uniformMatrix4fv(measured.at("view"), false, view); gl.uniform2f(measured.at("grip"), ...grip); attribute(0, g.mv, 3, gl.SHORT, true); attribute(1, g.mc, 4, gl.UNSIGNED_BYTE, true); gl.disableVertexAttribArray(2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.mf); gl.drawElements(gl.TRIANGLES, g.count[1], gl.UNSIGNED_SHORT, 0);
    if (stage) {
      gl.useProgram(completed.p); gl.uniformMatrix4fv(completed.at("view"), false, view); gl.uniform2f(completed.at("grip"), ...grip); gl.uniform3f(completed.at("eye"), ...eye); gl.uniform3f(completed.at("top"), ...top); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 4);
      attribute(0, g.sv, 3, gl.SHORT, true); attribute(1, g.sc, 4, gl.UNSIGNED_BYTE, true); attribute(2, g.sn, 3, gl.BYTE, true); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.sf); gl.drawElements(gl.TRIANGLES, g.count[3], gl.UNSIGNED_SHORT, 0); gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.disableVertexAttribArray(2); gl.useProgram(solid.p); gl.uniformMatrix4fv(solid.at("view"), false, view); gl.uniform3f(solid.at("eye"), ...eye); gl.uniform3f(solid.at("top"), ...top); attribute(0, cube, 3, gl.FLOAT, false, 24, 0); attribute(1, cube, 3, gl.FLOAT, false, 24, 12);
    gl.uniform1f(solid.at("alpha"), red ? .42 : 1); if (red) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    const [W, d] = now_, t = .01, z = .02, y = W / 2; gl.uniform3f(solid.at("color"), ...(stage > 1 && !bad ? GREEN : RED));      // fingers of 1 x 2 cm, as in the collision check
    for (const [x0, x1, y0, y1, hz] of [[-.02, d, y, y + t, z], [-.02, d, -y - t, -y, z], [-.03, -.02, -y - t, y + t, z], [-.07, -.03, -.006, .006, .012]]) { gl.uniform3f(solid.at("middle"), (x0 + x1) / 2, (y0 + y1) / 2, 0); gl.uniform3f(solid.at("size"), x1 - x0, y1 - y0, hz); gl.drawArrays(gl.TRIANGLES, 0, 36); }
    gl.disable(gl.BLEND); gl.depthMask(true);
  }

  const path = [[0, 0], [.6, 0], [1.15, .5], [2, .66], [2.7, .46], [3, 0]];      // step 1 from the camera, steps 2 and 3 from the side
  const swing = now => { if (!sway) return 0; const s = Math.max(0, now - zero) / STEP % 3, i = path.findIndex(p => p[0] > s), [a, b] = [path[i - 1], path[i]], e = (s - a[0]) / (b[0] - a[0]); return SWING * g.side * (a[1] + (b[1] - a[1]) * e * e * (3 - 2 * e)); };
  const mm = x => Math.round(x * 1e3);
  function set(s) {
    stage = s; if (g && s < 3) goal = s === 2 ? g.after : g.before; if (s === 0) now_ = goal; steps.forEach((b, i) => b.setAttribute("aria-pressed", i === s));
  }
  function frame(now) { if (!visible || !(auto || sway || moving())) { running = false; draw(now); return; } if (auto && g && now - began > STEP) { began = now; set((stage + 1) % 3); } draw(now); requestAnimationFrame(frame); }
  const moving = () => g && goal.some((e, i) => e !== now_[i]);
  const run = () => { if (!running && visible && (auto || sway || moving())) { running = true; requestAnimationFrame(frame); } else if (!running) requestAnimationFrame(draw); };
  async function show(n) { const t = ++token, d = await load(n); if (t !== token) return; g = d; name = n; const e = g.search.depths; sliders[1].min = e[0] * 1e3; sliders[1].max = e[e.length - 1] * 1e3; now_ = goal = g.before; began = zero = performance.now(); if (!still) { sway = true; turn = [0, 0]; } examples.forEach(b => b.setAttribute("aria-pressed", b.dataset.example === n)); set(auto ? 0 : Math.min(stage, 2)); root.classList.add("ready"); run(); }

  examples.forEach(b => b.onclick = () => show(b.dataset.example)); steps.forEach((b, i) => b.onclick = () => { auto = false; if (g) { if (sway) { turn[0] = swing(performance.now()); sway = false; } set(i); if (i && Math.abs(turn[0]) < .6 && !touched) turn[0] = .55 * SWING * g.side; } run(); });
  function attempt(w, d) {                                 // the nearest width and depth of the search
    if (!g) return; const e = g.search.depths; auto = false; if (sway) { turn[0] = swing(performance.now()); sway = false; } if (Math.abs(turn[0]) < .6 && !touched) turn[0] = .55 * SWING * g.side;
    set(3); goal = [Math.max(1, Math.min(20, Math.round(w / .005))) * .005, e.reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a)]; root.classList.add("touched"); run();
  }
  sliders.forEach((s, i) => { s.oninput = () => attempt(...goal.map((e, j) => i === j ? s.value / 1e3 : e)); s.onchange = () => { s.value = goal[i] * 1e3; }; });
  const pick = e => { const b = table.getBoundingClientRect(), n = g.search.depths.length; attempt((Math.floor((e.clientX - b.left) / b.width * 20) + 1) * .005, g.search.depths[Math.max(0, Math.min(n - 1, n - 1 - Math.floor((e.clientY - b.top) / b.height * n)))]); };
  table.onpointerdown = e => { table.setPointerCapture(e.pointerId); pick(e); }; table.onpointermove = e => { if (e.buttons) pick(e); };
  let last = null; const rotate = (x, y) => { turn = [turn[0] - x, Math.max(-1.3, Math.min(1.2, turn[1] + y))]; if (!running) requestAnimationFrame(draw); };
  const take = () => { if (g) turn[0] += swing(performance.now()); sway = false; touched = true; root.classList.add("touched"); };
  canvas.onpointerdown = e => { take(); last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => { if (last) { rotate((e.clientX - last[0]) / 120, (e.clientY - last[1]) / 160); last = [e.clientX, e.clientY]; } };
  canvas.onpointerup = canvas.onpointercancel = () => last = null;
  canvas.onkeydown = e => { const k = {ArrowLeft: [.12, 0], ArrowRight: [-.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1]}[e.key]; if (k) { e.preventDefault(); take(); rotate(...k); } };
  addEventListener("resize", run);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !token) show(examples[0].dataset.example); else if (visible) run(); }, {threshold: .2}).observe(canvas);
})();
