// Replay of recorded real-robot attempts: the video or the camera image, the measured 3D points as a surface, and the executed grasp.
// The 3D view of a filmed episode follows the time of the video.
(() => {
  const root = document.getElementById("replay"), $ = s => root.querySelector(s), file = p => (window.FILES || {})["static/data/" + p] || "static/data/" + p;
  const canvas = $("canvas"), photo = $("#replay-image"), film = $("#replay-video"), caption = $("#replay-caption"), list = $("#replay-attempts"), result = $("#replay-result"), play = $("#replay-play"), all = $("#replay-all");
  const gl = canvas.getContext("webgl", {antialias: true});
  if (!gl) { root.classList.add("still"); return; }

  const GREEN = [.16, .80, .33], RED = [.95, .22, .27], CENTER = [.395, .235, .03], APPROACH = 900, HOLD = 1900, TILT = 1, SPEED = 3;              // the video plays the episode at 3x
  let resume = false, wanted = -1;                         // the video was playing when it left the screen; the attempt that is being loaded
  let data, set = "household", index = 0, start = 0, playing = false, visible = false, turn = [0, 0], idle = true, meshes = {}, token = 0;

  // Matrices are column-major arrays of 16 numbers.
  const mul = (a, b) => { const m = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m.push(a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]); return m; };
  const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
  function camera(yaw, pitch, aspect) {
    const f = 1 / Math.tan(.30), near = .05, far = 3, r = .69 * Math.max(1, 1.2 / aspect), away = [-Math.cos(pitch) * Math.cos(yaw), -Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)], eye = CENTER.map((c, i) => c + r * away[i]);
    const x = unit(cross([0, 0, 1], away)), y = cross(away, x), z = away;
    return mul([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
  }

  const times = () => data && data.episodes[set].times, FILM = caption.textContent;
  const at = () => { const t = times(); let k = 0; while (k + 1 < t.length && t[k + 1][0] <= film.currentTime + .02) k++; return k; };   // attempt shown by the video

  function program(vertex, fragment) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, "precision highp float;" + text); gl.compileShader(s); gl.attachShader(p, s); });
    gl.bindAttribLocation(p, 0, "p"); gl.bindAttribLocation(p, 1, "q"); gl.linkProgram(p);
    return {p, at: n => gl.getUniformLocation(p, n)};
  }
  const surface = program("attribute vec3 p; attribute vec2 q; uniform mat4 view; varying vec2 t; void main() { t = q; gl_Position = view * vec4(p, 1.); }",
    "varying vec2 t; uniform sampler2D image; void main() { gl_FragColor = vec4(pow(texture2D(image, t).rgb, vec3(.86)), 1.); }");
  const solid = program("attribute vec3 p; attribute vec3 q; uniform mat4 view, box; varying vec3 n; void main() { n = mat3(box) * q; gl_Position = view * box * vec4(p, 1.); }",
    "varying vec3 n; uniform vec4 color; void main() { gl_FragColor = vec4(color.rgb * (.86 + .24 * dot(normalize(n), vec3(-.45, .25, .857))), color.a); }");
  const cube = gl.createBuffer(), corners = [];
  [0, 1, 2].forEach(k => [-1, 1].forEach(s => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const p = [0, 0, 0], n = [0, 0, 0]; p[k] = s / 2; p[(k + 1) % 3] = a / 2; p[(k + 2) % 3] = b / 2; n[k] = s; corners.push(...p, ...n); })));
  gl.bindBuffer(gl.ARRAY_BUFFER, cube); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);

  // One recorded image: the depth image becomes a surface; neighboring points at different depths are not connected.
  async function load(name, i) {
    const key = name + i; if (meshes[key]) return meshes[key];
    return meshes[key] = (async () => {
      const path = `${name}/${String(i + 1).padStart(2, "0")}`, image = new Image(); image.src = file(path + ".webp");
      const [buffer] = await Promise.all([fetch(file(path + ".bin")).then(r => r.arrayBuffer()), image.decode()]);
      const z = new Uint16Array(buffer), [x0, y0, x1, y1] = data.window, s = data.step, w = (x1 - x0) / s, h = (y1 - y0) / s, {K, camera: T} = data.episodes[name], vertices = new Float32Array(5 * w * h), faces = [];
      for (let n = 0; n < 9; n++) { const old = z.slice();      // small gaps in the measured depth, filled from their edges for display
        for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { const k = r * w + c; if (old[k]) continue; const q = [k - 1, k + 1, k - w, k + w, k - w - 1, k - w + 1, k + w - 1, k + w + 1].map(v => old[v]).filter(v => v); if (q.length > 2) z[k] = q.sort((a, b) => a - b)[q.length >> 1]; } }
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
        const k = r * w + c, d = z[k] / 1e4, x = (x0 + (c + .5) * s - .5 - K[2]) * d / K[0], y = (y0 + (r + .5) * s - .5 - K[3]) * d / K[1];
        for (let j = 0; j < 3; j++) vertices[5 * k + j] = T[j][0] * x + T[j][1] * y + T[j][2] * d + T[j][3];
        vertices[5 * k + 3] = (c + .5) / w; vertices[5 * k + 4] = (r + .5) / h;
        if (r < h - 1 && c < w - 1) for (const f of [[k, k + w, k + 1], [k + 1, k + w, k + w + 1]]) { const q = f.map(v => z[v]); if (Math.min(...q) && Math.max(...q) - Math.min(...q) < 130) faces.push(...f); }
      }
      const v = gl.createBuffer(), f = gl.createBuffer(), t = gl.createTexture();
      gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]].forEach(([k, x]) => gl.texParameteri(gl.TEXTURE_2D, k, x));
      return {v, f, t, n: faces.length, image};
    })();
  }

  // A gripper as in the figures of the paper. Grasp frame: x approach direction, y gripper direction; the fingertips are at x = depth.
  function gripper(g, thick, back, color, alpha) {
    const [w, d] = g, R = g.slice(2, 11), t = g.slice(11), box = (x0, x1, y0, y1, h) => {
      const m = [(x0 + x1) / 2 - back, (y0 + y1) / 2, 0], size = [x1 - x0, y1 - y0, h], b = [];
      for (let c = 0; c < 3; c++) b.push(R[c] * size[c], R[3 + c] * size[c], R[6 + c] * size[c], 0);
      for (let r = 0; r < 3; r++) b.push(t[r] + R[3 * r] * m[0] + R[3 * r + 1] * m[1]);
      gl.uniformMatrix4fv(solid.at("box"), false, [...b, 1]); gl.drawArrays(gl.TRIANGLES, 0, 36);
    };
    gl.uniform4f(solid.at("color"), ...color, alpha); const y = w / 2, h = thick * 1.5;
    box(-.02, d, y, y + thick, h); box(-.02, d, -y - thick, -y, h); box(-.02 - thick, -.02, -y - thick, y + thick, h); box(-.065, -.02 - thick, -thick / 2, thick / 2, h);
  }

  let shown = null;
  function draw(now) {
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)), h = Math.round(canvas.clientHeight * Math.min(devicePixelRatio || 1, 2));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(.17, .175, .18, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!shown) return;
    const sway = idle && playing ? .22 * Math.sin(now / 3400) : 0, view = camera(turn[0] + sway, TILT + turn[1], w / h), a = data.episodes[set].attempts[index];
    gl.enable(gl.DEPTH_TEST); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.useProgram(surface.p); gl.uniformMatrix4fv(surface.at("view"), false, view); gl.bindTexture(gl.TEXTURE_2D, shown.t);
    gl.bindBuffer(gl.ARRAY_BUFFER, shown.v); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shown.f); gl.drawElements(gl.TRIANGLES, shown.n, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(solid.p); gl.uniformMatrix4fv(solid.at("view"), false, view); gl.bindBuffer(gl.ARRAY_BUFFER, cube); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const f = times() && times()[index], s = f ? Math.max(0, Math.min(1, (film.currentTime - f[0]) / (f[1] - f[0]))) : playing ? Math.min(1, (now - start) / APPROACH) : 1, late = Math.max(0, s - .3) / .7, back = .09 * (1 - late) ** 2;      // first the detected grasps, then the executed one
    if (late > 0 || !all.checked) gripper(a.executed, .0075, back, s < 1 || a.success ? GREEN : RED, 1);
    if (all.checked) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); a.detected.forEach(g => gripper(g, .0024, 0, GREEN, .8 - .55 * late)); gl.disable(gl.BLEND); }
  }

  function report() {
    const e = data.episodes[set], a = e.attempts[index], done = e.attempts.slice(0, index).filter(a => a.success).length, open = e.times && film.currentTime < e.times[index][2];
    const text = open ? `${done} of ${e.objects} objects removed` : `${a.success ? "Successful" : "Failed"} · ${done + a.success} of ${e.objects} objects removed`;
    if (result.textContent !== text) { result.textContent = text; result.className = open || a.success ? "" : "failed"; }
  }
  async function show(name, i) {
    wanted = i; const t = ++token, m = await load(name, i); if (t !== token) return;
    if (name !== set || !list.children.length) { set = name; list.replaceChildren(...data.episodes[set].attempts.map((a, k) => { const b = document.createElement("button"); b.type = "button"; b.textContent = k + 1; b.setAttribute("aria-label", `Attempt ${k + 1}, ${a.success ? "successful" : "failed"}`); if (!a.success) b.className = "failed"; b.onclick = () => { if (times()) film.currentTime = times()[k][0] + .01; else { stop(); show(set, k); } }; return b; })); }
    index = i; shown = m; start = performance.now(); const e = data.episodes[set]; if (!e.times) photo.src = m.image.src; film.hidden = !e.times; photo.hidden = !!e.times; caption.textContent = e.times ? FILM : "View of the wrist camera"; root.classList.toggle("filmed", !!e.times);
    [...list.children].forEach((b, k) => b.setAttribute("aria-pressed", k === i)); root.querySelectorAll("[data-set]").forEach(b => b.setAttribute("aria-pressed", b.dataset.set === set));
    report();
    load(set, (i + 1) % e.attempts.length); if (!playing) requestAnimationFrame(draw);
  }
  function frame(now) {
    if (!playing || !visible) return;
    draw(now); if (times()) { report(); const k = at(); if (k !== wanted) show(set, k); } else if (shown && now - start > APPROACH + HOLD) { start = Infinity; show(set, (index + 1) % data.episodes[set].attempts.length); }
    requestAnimationFrame(frame);
  }
  const run = on => { const before = playing; playing = on; play.textContent = on ? "Pause" : "Play"; start = performance.now(); if (on !== before) requestAnimationFrame(on ? frame : draw); };
  const go = () => { if (times()) film.play().catch(() => run(false)); else run(true); }, stop = () => { if (times()) film.pause(); run(false); };
  film.onplay = () => { if (times()) run(true); }; film.onpause = () => { if (times()) run(false); };
  film.onseeked = () => { if (times() && !playing) { const k = at(); report(); if (k !== wanted) show(set, k); else requestAnimationFrame(draw); } };
  film.onclick = () => play.onclick();
  play.onclick = () => { if (playing) stop(); else { idle = true; go(); } };
  all.onchange = () => requestAnimationFrame(draw);
  root.querySelectorAll("[data-set]").forEach(b => b.onclick = async () => { const on = playing; stop(); await show(b.dataset.set, 0); if (times()) film.currentTime = 0; if (on) go(); });

  let last = null;
  const rotate = (x, y) => { turn = [Math.max(-1.3, Math.min(1.3, turn[0] - x)), Math.max(-.6, Math.min(.6, turn[1] + y))]; if (!playing) requestAnimationFrame(draw); };
  canvas.onpointerdown = e => { last = [e.clientX, e.clientY]; if (idle && playing) turn[0] += .22 * Math.sin(performance.now() / 3400); idle = false; root.classList.add("turned"); canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => { if (last) { rotate((e.clientX - last[0]) / 160, (e.clientY - last[1]) / 220); last = [e.clientX, e.clientY]; } };
  canvas.onpointerup = canvas.onpointercancel = () => last = null;
  canvas.onkeydown = e => { const k = {ArrowLeft: [.1, 0], ArrowRight: [-.1, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08]}[e.key]; if (k) { e.preventDefault(); idle = false; rotate(...k); } };
  addEventListener("resize", () => { if (!playing) requestAnimationFrame(draw); });

  fetch(file("episodes.json")).then(r => r.json()).then(async d => {
    data = d; Object.values(d.episodes).forEach(e => { if (e.times) e.times = e.times.map(t => t.map(s => s / SPEED)); }); await show(set, 0); root.classList.add("ready"); let first = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && first) { first = false; go(); } else if (visible && resume) { resume = false; go(); } else if (!visible && playing) { resume = true; stop(); } }, {threshold: .3}).observe(canvas);
  }).catch(() => root.classList.add("still"));
})();
