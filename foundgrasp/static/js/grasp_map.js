// The continuous 6-DoF grasp map: the grasp and the five values of the pixel under the pointer, in the image and in 3D.
// While the reader does not point at the picture, a hand points at one object after the other.
(() => {
  const root = document.getElementById("grasp-map"), $ = s => root.querySelector(s), space = scene3d(root, root.querySelector(".turn canvas")), canvas = $(".picture canvas"), c = canvas.getContext("2d"), all = $("input"), count = $(".count"), hand = $(".hand"), file = p => (window.FILES || {})[p] || p;
  const out = Object.fromEntries([...root.querySelectorAll("output")].map(o => [o.dataset.value, o])), dots = root.querySelectorAll(".dot"), bars = Object.fromEntries([...root.querySelectorAll("[data-scale]")].map(b => [b.dataset.scale, b])), images = [...root.querySelectorAll("[data-map]")], scenes = [...root.querySelectorAll("[data-scene]")];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, loaded = {};
  let m, v, pixel, token = 0, touched = false, visible = false, step = 0, from, began = 0, running = false, timer = 0;

  const load = name => loaded[name] = loaded[name] || Promise.all([fetch(file(`static/data/maps/${name}.json`)).then(r => r.json()), fetch(file(`static/data/maps/${name}.bin`)).then(r => r.arrayBuffer()), fetch(file(`static/data/maps/${name}_depth.bin`)).then(r => r.arrayBuffer())]).then(([info, b, d]) => [info, new Int16Array(b), space && space.load(info, new Uint16Array(d), file(`static/images/maps/${name}.webp`))]);

  const viridis = [[0.267,0.005,0.329],[0.279,0.175,0.483],[0.23,0.322,0.546],[0.173,0.449,0.558],[0.128,0.567,0.551],[0.158,0.684,0.502],[0.369,0.789,0.383],[0.678,0.864,0.19],[0.993,0.906,0.144]];      // the colors of the score map, from 0 to 1
  const shade = s => { const x = Math.max(0, Math.min(1, s)) * 8, i = Math.min(7, Math.floor(x)); return viridis[i].map((a, j) => a + (x - i) * (viridis[i + 1][j] - a)); };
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
      if (!all.checked) { const l = grip(p, a, g, w, d, -.03, -.075); l.forEach(e => line(e, "#20252b", 13 * s)); l.forEach(e => line(e, "#fff", 10.5 * s)); l.forEach(e => line(e, `rgb(${shade(q[9] / 1e4).map(e => Math.round(255 * e))})`, 7 * s)); }
      out.approach.textContent = a.map(e => e.toFixed(2)).join(", "); out.gripper.textContent = g.map(e => e.toFixed(2)).join(", "); out.depth.textContent = Math.round(d * 1e3) + " mm"; out.width.textContent = Math.round(w * 1e3) + " mm"; out.score.textContent = (q[9] / 1e4).toFixed(2); [[bars.depth, d / .05], [bars.width, w / .1], [bars.score, q[9] / 1e4]].forEach(([b, e]) => b.style.setProperty("--v", Math.max(0, Math.min(1, e))));      // the value on the color bar of its map
    } else Object.values(out).forEach(o => o.textContent = "–"); root.classList.toggle("none", !z);
    if (space) space.grasps(all.checked ? m.final.map((f, i) => ({w: f[0], d: f[1], a: [f[2], f[5], f[8]], g: [f[3], f[6], f[9]], p: f.slice(11), ok: m.success[i]})) : z ? [{w: q[8] / 1e4, d: q[7] / 1e4, a: vector(1), g: vector(4), p: [(x - m.K[2]) * z / m.K[0], (y - m.K[3]) * z / m.K[1], z], color: shade(q[9] / 1e4), point: true}] : []);
    if (!all.checked) { c.beginPath(); c.arc((col + .5) * m.step * k, (row + .5) * m.step * k, 5.5 * s, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "#20252b"; c.lineWidth = 3 * s; c.stroke(); }
  }

  // The pointer of the page itself: 0.9 s to the next object, 1.4 s on it. Between the objects the last grasp stays.
  function tour(now) {
    if (touched || !visible || !m) { running = false; root.classList.remove("pointing"); return; }
    const goal = m.tour[step % m.tour.length], t = Math.min(1, (now - began) / 900), e = t * t * (3 - 2 * t), at = [0, 1].map(i => from[i] + (goal[i] - from[i]) * e), next = at.map(Math.round);
    hand.style.left = (at[0] + .5) / m.columns * 100 + "%"; hand.style.top = (at[1] + .5) / m.rows * 100 + "%"; root.classList.add("pointing");
    if (v[10 * (next[1] * m.columns + next[0])] && (next[0] !== pixel[0] || next[1] !== pixel[1])) { pixel = next; draw(); }
    if (now - began > 2300) { from = goal; step++; began = now; }
    requestAnimationFrame(tour);
  }
  const play = () => { if (!still && !touched) { from = pixel; began = performance.now(); if (!running) { running = true; requestAnimationFrame(tour); } } };
  const stop = () => { clearTimeout(timer); touched = true; root.classList.add("touched"); root.classList.remove("pointing"); }, later = ms => { clearTimeout(timer); timer = setTimeout(() => { touched = false; play(); }, ms); };

  async function show(name) {
    const t = ++token, [info, values, part] = await load(name); if (t !== token) return; if (space) space.show(part);
    m = info; v = values; pixel = m.tour[0]; step = 1; images.forEach(i => i.src = file(`static/images/maps/${name}${i.dataset.map}.webp`)); scenes.forEach(b => b.setAttribute("aria-pressed", b.dataset.scene === name));
    count.textContent = `(${m.success.reduce((a, b) => a + b)} of ${m.success.length} successful)`; from = pixel; began = performance.now(); draw(); root.classList.add("ready");
  }
  const move = e => { if (!m) return; stop(); const b = e.currentTarget.getBoundingClientRect(), f = (x, n) => Math.max(0, Math.min(n - 1, Math.floor(x * n))); const [x, y, k] = e.currentTarget.classList.contains("picture") ? [0, 0, 1] : m.box; pixel = [f(x + k * (e.clientX - b.left) / b.width, m.columns), f(y + k * (e.clientY - b.top) / b.height, m.rows)]; draw(); };
  root.querySelectorAll(".view:not(.turn)").forEach(e => { e.onpointermove = e.onpointerdown = move; e.onpointerleave = x => later(x.pointerType === "mouse" ? 1200 : 5000); }); addEventListener("resize", draw);
  all.onchange = () => { root.classList.toggle("all", all.checked); draw(); };
  scenes.forEach(b => b.onclick = async () => { clearTimeout(timer); await show(b.dataset.scene); touched = false; play(); });
  new IntersectionObserver(([e]) => { const before = visible; visible = e.isIntersecting; if (visible && !m && !token) show(scenes[0].dataset.scene).then(play); else if (visible && !before && m) play(); }, {threshold: .2}).observe($(".picture"));
})();

// The measured surface in the colors of the image, and grasps as grippers. Turns slowly until the reader takes over; a side seen from behind is not drawn.
function scene3d(root, canvas, both = {turn: [.38, .12], sway: !matchMedia("(prefers-reduced-motion: reduce)").matches, zero: performance.now(), views: []}) {
  const gl = canvas.getContext("webgl", {antialias: true, alpha: false}); if (!gl) { root.classList.add("flat"); return null; } gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
  const program = (vertex, fragment) => { const p = gl.createProgram(), at = {}; [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, "precision highp float;" + text); gl.compileShader(s); gl.attachShader(p, s); }); ["p", "q"].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); return {p, at: n => at[n] = at[n] || gl.getUniformLocation(p, n)}; };
  const surface = program("attribute vec3 p; attribute vec2 q; uniform mat4 view; varying vec2 c; void main() { c = q; gl_Position = view * vec4(p, 1.); }", "varying vec2 c; uniform sampler2D image; void main() { gl_FragColor = vec4(texture2D(image, c).rgb, 1.); }");
  const solid = program("attribute vec3 p; attribute vec3 q; uniform mat4 view; uniform mat3 turn; uniform vec3 at, middle, size; varying vec3 n; void main() { n = turn * q; gl_Position = view * vec4(at + turn * (p * size + middle), 1.); }", "varying vec3 n; uniform vec3 color, eye; uniform float alpha; void main() { gl_FragColor = vec4(color * (.66 + .4 * abs(dot(normalize(n), eye))), alpha); }");
  const cloud = program("attribute vec3 p; attribute vec3 q; uniform mat4 view; uniform float size; varying vec3 c; void main() { c = q; gl_Position = view * vec4(p, 1.); gl_PointSize = max(1.5, size * p.z / gl_Position.w); }", "varying vec3 c; uniform sampler2D image; void main() { if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(texture2D(image, c.xy).rgb * c.z, 1.); }");
  const buffer = (data, type = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, data, gl.STATIC_DRAW); return b; }, corners = [];
  [0, 1, 2].forEach(k => [-1, 1].forEach(s => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const p = [0, 0, 0], n = [0, 0, 0]; p[k] = s / 2; p[(k + 1) % 3] = a / 2; p[(k + 2) % 3] = b / 2; n[k] = s; corners.push(...p, ...n); })));
  const cube = buffer(new Float32Array(corners));
  let part = null, shown = [], modeled = false, grasped = true, visible = false, running = false, last = null;

  function cells(info, depth) {                            // every measured point, darker where its neighbors turn away from the camera
    const [n, m] = info.fine, k = info.columns * info.step / n, x0 = info.origin[0] - info.step / 2, y0 = info.origin[1] - info.step / 2, at = i => { const z = depth[i] / 1e4; return [(x0 + (i % n + .5) * k - info.K[2]) * z / info.K[0], (y0 + (Math.floor(i / n) + .5) * k - info.K[3]) * z / info.K[1], z]; }, p = [], q = [];
    for (let r = 1; r + 1 < m; r++) for (let c = 1; c + 1 < n; c++) { const i = r * n + c; if (!depth[i]) continue; const a = at(i), [e, f, g, h] = [i - 1, i + 1, i - n, i + n].map(j => depth[j] ? at(j) : a), s = cross(f.map((x, j) => x - e[j]), h.map((x, j) => x - g[j])), l = Math.hypot(...s) * Math.hypot(...a); p.push(...a); q.push((c + .5) / n, (r + .5) / m, l ? .45 + .6 * Math.abs(dot(s, a)) / l : .6); }
    return {p: buffer(new Float32Array(p)), q: buffer(new Float32Array(q)), dots: p.length / 3, size: 1.5 * k / info.K[0]};
  }
  function solids(info, data) {                            // the object models with smooth normals
    const [n, m] = info.models, v = new Int16Array(data, 0, 3 * n), f = new Uint16Array(data, 6 * n, 3 * m), o = new Float32Array(6 * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) o[6 * i + j] = v[3 * i + j] / 1e4;
    for (let t = 0; t < 3 * m; t += 3) { const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => o[6 * f[t + k] + j])), s = cross(b.map((x, j) => x - a[j]), c.map((x, j) => x - a[j])); for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) o[6 * f[t + k] + 3 + j] += s[j]; }
    return {vertices: buffer(o), faces: buffer(new Uint16Array(f), gl.ELEMENT_ARRAY_BUFFER), corners: 3 * m};
  }
  function load(info, depth, source, models) {             // one vertex per cell, no triangle across a jump in depth
    const [n, m] = info.fine, k = info.columns * info.step / n, x0 = info.origin[0] - info.step / 2, y0 = info.origin[1] - info.step / 2, p = new Float32Array(3 * n * m), q = new Float32Array(2 * n * m), f = [];
    for (let r = 0, i = 0; r < m; r++) for (let c = 0; c < n; c++, i++) { const z = depth[i] / 1e4; p[3 * i] = (x0 + (c + .5) * k - info.K[2]) * z / info.K[0]; p[3 * i + 1] = (y0 + (r + .5) * k - info.K[3]) * z / info.K[1]; p[3 * i + 2] = z; q[2 * i] = (c + .5) / n; q[2 * i + 1] = (r + .5) / m; }
    const join = (a, b, c) => { const s = depth[a], t = depth[b], u = depth[c]; if (s && t && u && Math.max(s, t, u) - Math.min(s, t, u) < 80) f.push(a, b, c); };
    for (let r = 0; r + 1 < m; r++) for (let c = 0; c + 1 < n; c++) { const i = r * n + c; join(i, i + n, i + 1); join(i + 1, i + n, i + n + 1); }
    const o = {...(info.points ? cells(info, depth) : {p: buffer(p), q: buffer(q), f: buffer(new Uint16Array(f), gl.ELEMENT_ARRAY_BUFFER), count: f.length}), ...(models ? solids(info, models) : {}), middle: info.middle, zoom: info.zoom || 2 * info.K[1] / (info.rows * info.step), image: gl.createTexture(), ready: false}, image = new Image();
    image.onload = () => { gl.bindTexture(gl.TEXTURE_2D, o.image); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); o.ready = true; run(); }; image.src = source; return o;
  }
  function camera(yaw, pitch, aspect) {                    // at zero the viewpoint of the real camera
    const c = part.middle, b = unit(c.map(e => -e)), up = [0, -1, 0], u = unit(up.map((e, i) => e - dot(up, b) * b[i])), r = cross(u, b), away = [0, 1, 2].map(i => Math.cos(pitch) * (Math.cos(yaw) * b[i] + Math.sin(yaw) * r[i]) + Math.sin(pitch) * u[i]), x = unit(cross(u, away)), y = cross(away, x), R = Math.hypot(...c), eye = away.map((e, i) => c[i] + e * R), f = part.zoom * .9 * Math.min(1, aspect * .72), near = .05, far = 5, A = (far + near) / (near - far), B = 2 * far * near / (near - far);
    const row = (v, k) => [...v.map(e => e * k), -dot(v, eye) * k], X = row(x, f / aspect), Y = row(y, f), Z = row(away, 1), m = []; for (let i = 0; i < 4; i++) m.push(X[i], Y[i], A * Z[i] + (i === 3 ? B : 0), -Z[i]); return [m, away];
  }
  const swing = now => both.sway ? .25 * Math.sin((now - both.zero) / 2600) : 0;
  function draw(now) {
    const k = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (!w) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!part || !part.ready) return;
    const [view, eye] = camera(both.turn[0] + swing(now), both.turn[1], w / h), attribute = (i, b, n, stride = 0, offset = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, offset); };
    gl.enable(gl.DEPTH_TEST);
    if (part.dots) { gl.useProgram(cloud.p); gl.uniformMatrix4fv(cloud.at("view"), false, view); gl.uniform1f(cloud.at("size"), part.size * part.zoom * .9 * Math.min(1, w / h * .72) * h / 2); gl.bindTexture(gl.TEXTURE_2D, part.image); attribute(0, part.p, 3); attribute(1, part.q, 3); gl.drawArrays(gl.POINTS, 0, part.dots); }
    else { gl.enable(gl.CULL_FACE); gl.useProgram(surface.p); gl.uniformMatrix4fv(surface.at("view"), false, view); gl.bindTexture(gl.TEXTURE_2D, part.image); attribute(0, part.p, 3); attribute(1, part.q, 2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.f); gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0); }
    gl.disable(gl.CULL_FACE); gl.useProgram(solid.p); gl.uniformMatrix4fv(solid.at("view"), false, view); gl.uniform3f(solid.at("eye"), ...eye); attribute(0, cube, 3, 24, 0); attribute(1, cube, 3, 24, 12);
    const box = (middle, size) => { gl.uniform3f(solid.at("middle"), ...middle); gl.uniform3f(solid.at("size"), ...size); gl.drawArrays(gl.TRIANGLES, 0, 36); };
    if (modeled && part.faces) {
      gl.uniformMatrix3fv(solid.at("turn"), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]); gl.uniform3f(solid.at("at"), ...part.middle); gl.uniform3f(solid.at("middle"), 0, 0, 0); gl.uniform3f(solid.at("size"), 1, 1, 1); gl.uniform3f(solid.at("color"), .74, .77, .80); gl.uniform1f(solid.at("alpha"), 1);
      attribute(0, part.vertices, 3, 24, 0); attribute(1, part.vertices, 3, 24, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.faces); gl.drawElements(gl.TRIANGLES, part.corners, gl.UNSIGNED_SHORT, 0); attribute(0, cube, 3, 24, 0); attribute(1, cube, 3, 24, 12);
    }
    if (grasped) for (const hidden of [true, false]) for (const {w: W, d, a, g, p, ok, color, point} of shown) {      // first the parts behind the surface, translucent
      if (hidden && !point) continue; gl.uniform1f(solid.at("alpha"), hidden ? .3 : 1); gl.depthFunc(hidden ? gl.GREATER : gl.LESS); gl.depthMask(!hidden); if (hidden) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
      const t = point ? .008 : .0035, y = W / 2 + t / 2; gl.uniformMatrix3fv(solid.at("turn"), false, [...a, ...g, ...cross(a, g)]); gl.uniform3f(solid.at("at"), ...p); gl.uniform3f(solid.at("color"), ...(color || (ok ? [.12, .78, .32] : [.93, .22, .27])));
      for (const s of [-1, 1]) box([(d - .03) / 2, s * y, 0], [d + .03, t, t]); box([-.03 - t / 2, 0, 0], [t, W + 2 * t, t]); box([-.055, 0, 0], [.05, t, t]);
      if (point && !hidden) { gl.uniform3f(solid.at("color"), 1, 1, 1); box([0, 0, 0], [.009, .009, .009]); }
    }
    gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  const frame = now => { draw(now); if (visible && both.sway) requestAnimationFrame(frame); else running = false; }, run = () => { if (visible && !running) { running = true; requestAnimationFrame(frame); } };
  both.views.push(run);
  const rotate = (x, y) => { both.turn = [Math.max(-1.1, Math.min(1.1, both.turn[0] - x)), Math.max(-.5, Math.min(1.1, both.turn[1] + y))]; both.views.forEach(f => f()); }, take = () => { both.turn[0] += swing(performance.now()); both.sway = false; root.classList.add("turned"); };
  canvas.onpointerdown = e => { take(); last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => { if (last) { rotate((e.clientX - last[0]) / 150, (e.clientY - last[1]) / 180); last = [e.clientX, e.clientY]; } };
  canvas.onpointerup = canvas.onpointercancel = () => last = null;
  canvas.onkeydown = e => { const k = {ArrowLeft: [.12, 0], ArrowRight: [-.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1]}[e.key]; if (k) { e.preventDefault(); take(); rotate(...k); } };
  addEventListener("resize", run); new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, {threshold: .05}).observe(canvas);
  return {load, show: o => { part = o; run(); }, grasps: g => { shown = g; run(); }, models: on => { modeled = on; run(); }, drawn: on => { grasped = on; run(); }};
}
