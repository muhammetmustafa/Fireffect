/**
 * Offline WebGL hover preview for a ship part.
 * Geometry comes from FireffectShipMeshes; nothing is loaded from the network.
 */
(() => {
  if (globalThis.FireffectShipViewer) return;

  const HOST_ID = "fireffect-ship-viewer-host";
  // Reserved blink colors: unused by every ship mesh.
  const BLINK_A = [1.0, 0.0, 0.78];
  const BLINK_B = [0.18, 1.0, 0.22];
  const BLINK_MS = 280;
  const MUTED = 0.62;
  const INTERIOR = new Set(["cargohold", "engineroom", "lowerdeck", "orlop", "galley", "bulkhead"]);
  const HULLISH = new Set(["hull", "freeboard", "bilge", "maindeck", "weatherdeck", "waterline"]);

  const VERT = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    uniform mat4 uMVP;
    uniform mat4 uModel;
    varying vec3 vNormal;
    void main() {
      vNormal = mat3(uModel) * aNormal;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const FRAG = `
    precision mediump float;
    uniform vec3 uColor;
    uniform vec3 uLight;
    uniform float uAlpha;
    uniform float uFlat;
    varying vec3 vNormal;
    void main() {
      vec3 n = normalize(vNormal);
      float lambert = max(dot(n, normalize(uLight)), 0.0);
      float light = mix(0.32 + lambert * 0.68, 1.0, uFlat);
      gl_FragColor = vec4(uColor * light, uAlpha);
    }
  `;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(info || "shader compile failed");
    }
    return shader;
  }

  function mat4Identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        out[j * 4 + i] =
          a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
      }
    }
    return out;
  }

  function mat4Perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len;
    xy /= len;
    xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const out = mat4Identity();
    out[0] = xx;
    out[1] = yx;
    out[2] = zx;
    out[4] = xy;
    out[5] = yy;
    out[6] = zy;
    out[8] = xz;
    out[9] = yz;
    out[10] = zz;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    return out;
  }

  function mat4RotateY(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const out = mat4Identity();
    out[0] = c;
    out[2] = -s;
    out[8] = s;
    out[10] = c;
    return out;
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "program link failed");
    }

    const loc = {
      aPos: gl.getAttribLocation(program, "aPos"),
      aNormal: gl.getAttribLocation(program, "aNormal"),
      uMVP: gl.getUniformLocation(program, "uMVP"),
      uModel: gl.getUniformLocation(program, "uModel"),
      uColor: gl.getUniformLocation(program, "uColor"),
      uLight: gl.getUniformLocation(program, "uLight"),
      uAlpha: gl.getUniformLocation(program, "uAlpha"),
      uFlat: gl.getUniformLocation(program, "uFlat"),
    };

    const ship = globalThis.FireffectShipMeshes.buildShip();
    const LOOK_AT = [0, 1.05, 0.15];
    const EYE = [10.4, 5.0, 11.6];
    const VIEW_DIR = (() => {
      const v = [EYE[0] - LOOK_AT[0], EYE[1] - LOOK_AT[1], EYE[2] - LOOK_AT[2]];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / len, v[1] / len, v[2] / len];
    })();
    const FULL_DIST = Math.hypot(EYE[0] - LOOK_AT[0], EYE[1] - LOOK_AT[1], EYE[2] - LOOK_AT[2]);
    const CLOSE_DIST = 3.4;
    let distance = FULL_DIST;
    let look = LOOK_AT.slice();
    const gpu = ship.meshes.map((mesh) => {
      const pos = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pos);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
      const nrm = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nrm);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
      const idx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      return { mesh, pos, nrm, idx, count: mesh.indices.length };
    });

    gl.enable(gl.DEPTH_TEST);

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function blinkColor(now) {
      return Math.floor(now / BLINK_MS) % 2 === 0 ? BLINK_A : BLINK_B;
    }

    function rotateYPoint(point, angle) {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      return [c * point[0] + s * point[2], point[1], -s * point[0] + c * point[2]];
    }

    function partApproach(partId, angle) {
      const focus = ship.focus[partId];
      if (!focus) return 0;
      const rotated = rotateYPoint([focus.x, focus.y, focus.z], angle);
      const offset = [rotated[0] - LOOK_AT[0], rotated[1] - LOOK_AT[1], rotated[2] - LOOK_AT[2]];
      const toCam = [EYE[0] - LOOK_AT[0], EYE[1] - LOOK_AT[1], EYE[2] - LOOK_AT[2]];
      const camLen = Math.hypot(toCam[0], toCam[1], toCam[2]) || 1;
      const toward = (offset[0] * toCam[0] + offset[1] * toCam[1] + offset[2] * toCam[2]) / camLen;
      const reach = Math.max(0.7, Math.hypot(focus.x, focus.z) * 0.55);
      return Math.max(0, Math.min(1, toward / reach));
    }

    function draw(partId, angle, now) {
      resize();
      gl.clearColor(0.07, 0.1, 0.14, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);

      const approach = partApproach(partId, angle);
      const targetDistance = FULL_DIST + (CLOSE_DIST - FULL_DIST) * approach;
      distance += (targetDistance - distance) * 0.08;

      const focus = ship.focus[partId];
      const rotated = focus ? rotateYPoint([focus.x, focus.y, focus.z], angle) : LOOK_AT;
      const pan = Math.max(0, Math.min(1, (FULL_DIST - distance) / (FULL_DIST - CLOSE_DIST)));
      const targetLook = [
        LOOK_AT[0] + (rotated[0] - LOOK_AT[0]) * pan,
        LOOK_AT[1] + (rotated[1] - LOOK_AT[1]) * pan,
        LOOK_AT[2] + (rotated[2] - LOOK_AT[2]) * pan,
      ];
      look[0] += (targetLook[0] - look[0]) * 0.1;
      look[1] += (targetLook[1] - look[1]) * 0.1;
      look[2] += (targetLook[2] - look[2]) * 0.1;

      const aspect = canvas.width / canvas.height;
      const proj = mat4Perspective((34 * Math.PI) / 180, aspect, 0.1, 50);
      const eye = [
        look[0] + VIEW_DIR[0] * distance,
        look[1] + VIEW_DIR[1] * distance,
        look[2] + VIEW_DIR[2] * distance,
      ];
      const view = mat4LookAt(eye, look, [0, 1, 0]);
      const model = mat4RotateY(angle);
      const mvp = mat4Multiply(proj, mat4Multiply(view, model));
      const interior = INTERIOR.has(partId);
      const highlight = blinkColor(now);

      gl.uniformMatrix4fv(loc.uMVP, false, mvp);
      gl.uniformMatrix4fv(loc.uModel, false, model);
      gl.uniform3f(loc.uLight, 0.45, 0.85, 0.4);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const drawItem = (item, highlighted) => {
        const hullish = item.mesh.parts.some((id) => HULLISH.has(id));
        const color = highlighted
          ? highlight
          : item.mesh.color.map((channel) => channel * MUTED + 0.1);
        const alpha = interior && hullish && !highlighted ? 0.28 : 1;
        if (highlighted) gl.disable(gl.DEPTH_TEST);
        else gl.enable(gl.DEPTH_TEST);
        gl.uniform3f(loc.uColor, color[0], color[1], color[2]);
        gl.uniform1f(loc.uAlpha, alpha);
        gl.uniform1f(loc.uFlat, highlighted ? 1 : 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, item.pos);
        gl.enableVertexAttribArray(loc.aPos);
        gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, item.nrm);
        gl.enableVertexAttribArray(loc.aNormal);
        gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.idx);
        gl.drawElements(gl.TRIANGLES, item.count, gl.UNSIGNED_SHORT, 0);
      };

      for (const item of gpu) {
        if (!item.mesh.parts.includes(partId)) drawItem(item, false);
      }
      for (const item of gpu) {
        if (item.mesh.parts.includes(partId)) drawItem(item, true);
      }
      gl.enable(gl.DEPTH_TEST);
    }

    function destroy() {
      for (const item of gpu) {
        gl.deleteBuffer(item.pos);
        gl.deleteBuffer(item.nrm);
        gl.deleteBuffer(item.idx);
      }
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }

    return { draw, destroy };
  }

  function mountPreview(canvas, partId) {
    let current = partId;
    let renderer = null;
    let frame = 0;
    let angle = 0.7;
    let running = true;

    try {
      renderer = createRenderer(canvas);
    } catch {
      renderer = null;
    }

    function tick() {
      if (!running) return;
      angle += 0.01;
      if (renderer) renderer.draw(current, angle, performance.now());
      else {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          canvas.width = canvas.clientWidth || 240;
          canvas.height = canvas.clientHeight || 160;
          ctx.fillStyle = "#121a22";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = "#f6efe8";
          ctx.font = "14px sans-serif";
          ctx.fillText("3D preview unavailable", 16, 28);
        }
      }
      frame = requestAnimationFrame(tick);
    }

    tick();

    return {
      setPart(nextId) {
        current = nextId;
      },
      destroy() {
        running = false;
        cancelAnimationFrame(frame);
        renderer?.destroy();
      },
    };
  }

  let host = null;
  let shadow = null;
  let card = null;
  let titleEl = null;
  let descEl = null;
  let canvas = null;
  let preview = null;
  let hideTimer = 0;
  let activeAnchor = null;

  function ensureHost() {
    if (host?.isConnected) return;
    host = document.createElement("div");
    host.id = HOST_ID;
    host.setAttribute("data-fireffect-ship-viewer", "true");
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .card {
          position: fixed;
          z-index: 2147483646;
          width: 464px;
          padding: 12px;
          border-radius: 14px;
          background: #121a22;
          color: #f4efe8;
          font: 16px/1.35 "Segoe UI", sans-serif;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
          pointer-events: none;
          opacity: 0;
          transform: translateY(4px);
          transition: opacity 0.12s ease, transform 0.12s ease;
        }
        .card.visible {
          opacity: 1;
          transform: none;
        }
        canvas {
          display: block;
          width: 440px;
          height: 310px;
          border-radius: 10px;
          background: #0c1218;
        }
        .name {
          margin: 10px 0 2px;
          font-weight: 700;
          font-size: 16px;
        }
        .desc {
          margin: 0;
          color: #c5d0d8;
          font-size: 14px;
        }
      </style>
      <div class="card" role="tooltip">
        <canvas width="440" height="310"></canvas>
        <p class="name"></p>
        <p class="desc"></p>
      </div>
    `;
    card = shadow.querySelector(".card");
    canvas = shadow.querySelector("canvas");
    titleEl = shadow.querySelector(".name");
    descEl = shadow.querySelector(".desc");
    document.documentElement.appendChild(host);
    preview = mountPreview(canvas, "foredeck");
  }

  function place(anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = 488;
    const height = 420;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.bottom + 8;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 8);
    }
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  function show(anchor, part) {
    if (!anchor || !part) return;
    clearTimeout(hideTimer);
    ensureHost();
    activeAnchor = anchor;
    preview.setPart(part.id);
    titleEl.textContent = part.name;
    descEl.textContent = part.description;
    place(anchor);
    card.classList.add("visible");
  }

  function hide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      card?.classList.remove("visible");
      activeAnchor = null;
    }, 80);
  }

  function hideNow() {
    clearTimeout(hideTimer);
    card?.classList.remove("visible");
    activeAnchor = null;
  }

  window.addEventListener(
    "scroll",
    () => {
      if (activeAnchor) hideNow();
    },
    true
  );
  window.addEventListener("resize", hideNow);

  globalThis.FireffectShipViewer = { show, hide, hideNow, mountPreview };
})();
