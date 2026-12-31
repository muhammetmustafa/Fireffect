/**
 * Procedural low-poly ship geometry. Everything is generated locally; no model files
 * or network requests are required.
 *
 * buildShip() → { meshes, focus }
 * meshes: [{ positions, normals, indices, color, parts }]
 * focus: { [partId]: { x, y, z } }
 */
(() => {
  if (globalThis.FireffectShipMeshes) return;

  const NAVY = [0.18, 0.32, 0.46];
  const RED = [0.55, 0.2, 0.18];
  const WOOD = [0.7, 0.55, 0.34];
  const WOOD_DARK = [0.52, 0.38, 0.22];
  const WHITE = [0.86, 0.88, 0.9];
  const CREAM = [0.93, 0.9, 0.82];
  const GRAY = [0.42, 0.45, 0.48];
  const STEEL = [0.55, 0.58, 0.62];
  const BLACK = [0.12, 0.13, 0.14];
  const GLASS = [0.45, 0.7, 0.82];
  const SAIL = [0.94, 0.93, 0.88];
  const BRASS = [0.72, 0.58, 0.28];
  const STACK = [0.18, 0.2, 0.22];

  function emptyMesh(color, parts) {
    return {
      positions: [],
      normals: [],
      indices: [],
      color,
      parts,
    };
  }

  function addTri(mesh, a, b, c) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = ab[1] * ac[2] - ab[2] * ac[1];
    let ny = ab[2] * ac[0] - ab[0] * ac[2];
    let nz = ab[0] * ac[1] - ab[1] * ac[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const base = mesh.positions.length / 3;
    for (const p of [a, b, c]) {
      mesh.positions.push(p[0], p[1], p[2]);
      mesh.normals.push(nx, ny, nz);
    }
    mesh.indices.push(base, base + 1, base + 2);
  }

  function addQuad(mesh, a, b, c, d) {
    addTri(mesh, a, b, c);
    addTri(mesh, a, c, d);
  }

  function noteFocus(focus, parts, x, y, z) {
    for (const id of parts) {
      const slot = focus[id] || (focus[id] = { x: 0, y: 0, z: 0, n: 0 });
      slot.x += x;
      slot.y += y;
      slot.z += z;
      slot.n += 1;
    }
  }

  function addBox(meshes, focus, cx, cy, cz, w, h, d, color, parts) {
    const mesh = emptyMesh(color, parts);
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;

    addQuad(mesh, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    addQuad(mesh, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    addQuad(mesh, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    addQuad(mesh, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    addQuad(mesh, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    addQuad(mesh, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);

    meshes.push(mesh);
    noteFocus(focus, parts, cx, cy, cz);
    return mesh;
  }

  function addCylinder(meshes, focus, cx, cy, cz, radius, height, color, parts, axis = "y", segs = 12) {
    const mesh = emptyMesh(color, parts);
    const half = height / 2;
    const ring = (t, along) => {
      const c = Math.cos(t) * radius;
      const s = Math.sin(t) * radius;
      if (axis === "x") return [cx + along, cy + c, cz + s];
      if (axis === "z") return [cx + c, cy + s, cz + along];
      return [cx + c, cy + along, cz + s];
    };

    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * Math.PI * 2;
      const t1 = ((i + 1) / segs) * Math.PI * 2;
      const a = ring(t0, -half);
      const b = ring(t1, -half);
      const c = ring(t1, half);
      const d = ring(t0, half);
      addQuad(mesh, a, b, c, d);

      const capA = axis === "x" ? [cx - half, cy, cz] : axis === "z" ? [cx, cy, cz - half] : [cx, cy - half, cz];
      const capB = axis === "x" ? [cx + half, cy, cz] : axis === "z" ? [cx, cy, cz + half] : [cx, cy + half, cz];
      addTri(mesh, capA, b, a);
      addTri(mesh, capB, d, c);
    }

    meshes.push(mesh);
    noteFocus(focus, parts, cx, cy, cz);
    return mesh;
  }

  function addSphere(meshes, focus, cx, cy, cz, radius, color, parts, segs = 10) {
    const mesh = emptyMesh(color, parts);
    for (let i = 0; i < segs; i++) {
      const v0 = (i / segs) * Math.PI;
      const v1 = ((i + 1) / segs) * Math.PI;
      for (let j = 0; j < segs * 2; j++) {
        const u0 = (j / (segs * 2)) * Math.PI * 2;
        const u1 = ((j + 1) / (segs * 2)) * Math.PI * 2;
        const p = (u, v) => [
          cx + Math.sin(v) * Math.cos(u) * radius,
          cy + Math.cos(v) * radius,
          cz + Math.sin(v) * Math.sin(u) * radius,
        ];
        addQuad(mesh, p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1));
      }
    }
    meshes.push(mesh);
    noteFocus(focus, parts, cx, cy, cz);
    return mesh;
  }

  const STATIONS = [
    { z: -4.05, hw: 0.72, keel: -0.62, deck: 0.18 },
    { z: -3.4, hw: 1.05, keel: -0.78, deck: 0.16 },
    { z: -2.2, hw: 1.18, keel: -0.86, deck: 0.14 },
    { z: -0.8, hw: 1.22, keel: -0.9, deck: 0.14 },
    { z: 0.6, hw: 1.2, keel: -0.88, deck: 0.14 },
    { z: 1.8, hw: 1.1, keel: -0.8, deck: 0.16 },
    { z: 2.8, hw: 0.82, keel: -0.62, deck: 0.2 },
    { z: 3.5, hw: 0.42, keel: -0.38, deck: 0.28 },
    { z: 4.05, hw: 0.06, keel: -0.08, deck: 0.38 },
  ];

  function hullPoint(station, side, t) {
    // t: 0 keel, 1 deck edge
    const x = side * station.hw * Math.sin((t * Math.PI) / 2);
    const y = station.keel + (station.deck - station.keel) * (1 - Math.cos((t * Math.PI) / 2));
    return [x, y, station.z];
  }

  function addHull(meshes, focus) {
    const below = emptyMesh(RED, ["hull", "bilge", "freeboard"]);
    const above = emptyMesh(NAVY, ["hull", "freeboard"]);
    const bands = 6;

    for (let s = 0; s < STATIONS.length - 1; s++) {
      const a = STATIONS[s];
      const b = STATIONS[s + 1];
      for (const side of [-1, 1]) {
        for (let i = 0; i < bands; i++) {
          const t0 = i / bands;
          const t1 = (i + 1) / bands;
          const p00 = hullPoint(a, side, t0);
          const p10 = hullPoint(b, side, t0);
          const p11 = hullPoint(b, side, t1);
          const p01 = hullPoint(a, side, t1);
          const midY = (p00[1] + p11[1]) / 2;
          const mesh = midY < -0.02 ? below : above;
          if (side < 0) addQuad(mesh, p00, p01, p11, p10);
          else addQuad(mesh, p00, p10, p11, p01);
        }
      }
    }

    meshes.push(below, above);
    noteFocus(focus, ["hull", "freeboard"], 0, -0.2, 0);
    noteFocus(focus, ["bilge"], 0.7, -0.7, 0);

    const keel = emptyMesh(BLACK, ["keel"]);
    for (let s = 0; s < STATIONS.length - 1; s++) {
      const a = STATIONS[s];
      const b = STATIONS[s + 1];
      addQuad(
        keel,
        [-0.07, a.keel, a.z],
        [0.07, a.keel, a.z],
        [0.07, b.keel - 0.08, b.z],
        [-0.07, b.keel - 0.08, b.z]
      );
      addQuad(
        keel,
        [-0.07, a.keel, a.z],
        [-0.07, b.keel - 0.08, b.z],
        [0.07, b.keel - 0.08, b.z],
        [0.07, a.keel, a.z]
      );
    }
    meshes.push(keel);
    noteFocus(focus, ["keel"], 0, -0.95, 0);

    const transom = emptyMesh(NAVY, ["transom", "hull"]);
    const stern = STATIONS[0];
    addQuad(
      transom,
      [-stern.hw, stern.keel, stern.z],
      [stern.hw, stern.keel, stern.z],
      [stern.hw, stern.deck, stern.z],
      [-stern.hw, stern.deck, stern.z]
    );
    meshes.push(transom);
    noteFocus(focus, ["transom"], 0, -0.15, stern.z);

    const prow = emptyMesh(NAVY, ["prow"]);
    const prowStart = STATIONS.length - 3;
    for (let s = prowStart; s < STATIONS.length - 1; s++) {
      const a = STATIONS[s];
      const b = STATIONS[s + 1];
      for (const side of [-1, 1]) {
        for (let i = 0; i < bands; i++) {
          const t0 = i / bands;
          const t1 = (i + 1) / bands;
          const p00 = hullPoint(a, side, t0);
          const p10 = hullPoint(b, side, t0);
          const p11 = hullPoint(b, side, t1);
          const p01 = hullPoint(a, side, t1);
          if (side < 0) addQuad(prow, p00, p01, p11, p10);
          else addQuad(prow, p00, p10, p11, p01);
        }
      }
    }
    const bow = STATIONS[STATIONS.length - 1];
    const prev = STATIONS[STATIONS.length - 2];
    addTri(prow, [0, bow.deck, bow.z], hullPoint(prev, -1, 1), hullPoint(prev, 1, 1));
    addTri(prow, [0, bow.keel, bow.z], hullPoint(prev, 1, 0), hullPoint(prev, -1, 0));
    meshes.push(prow);
    noteFocus(focus, ["prow"], 0, 0.05, 3.5);

    const water = emptyMesh([0.35, 0.72, 0.86], ["waterline"]);
    for (let s = 0; s < STATIONS.length - 1; s++) {
      const a = STATIONS[s];
      const b = STATIONS[s + 1];
      for (const side of [-1, 1]) {
        const y = -0.02;
        addQuad(
          water,
          [side * a.hw * 1.01, y - 0.03, a.z],
          [side * b.hw * 1.01, y - 0.03, b.z],
          [side * b.hw * 1.01, y + 0.03, b.z],
          [side * a.hw * 1.01, y + 0.03, a.z]
        );
      }
    }
    meshes.push(water);
    noteFocus(focus, ["waterline"], 1.15, -0.02, 0);
  }

  function addDecks(meshes, focus) {
    const main = emptyMesh(WOOD, ["maindeck", "weatherdeck"]);
    for (let s = 0; s < STATIONS.length - 1; s++) {
      const a = STATIONS[s];
      const b = STATIONS[s + 1];
      addQuad(
        main,
        [-a.hw + 0.04, a.deck, a.z],
        [a.hw - 0.04, a.deck, a.z],
        [b.hw - 0.04, b.deck, b.z],
        [-b.hw + 0.04, b.deck, b.z]
      );
    }
    meshes.push(main);
    noteFocus(focus, ["maindeck", "weatherdeck"], 0, 0.16, 0);

    addBox(meshes, focus, 0, 0.2, 2.55, 1.45, 0.05, 2.3, WOOD_DARK, ["foredeck", "weatherdeck"]);
    addBox(meshes, focus, 0, 0.2, -2.45, 1.7, 0.05, 2.5, WOOD_DARK, ["afterdeck", "quarterdeck", "weatherdeck"]);
    addBox(meshes, focus, 0, 0.2, 0.05, 1.9, 0.04, 1.5, [0.64, 0.5, 0.3], ["midships", "maindeck"]);

    addBox(meshes, focus, 0, 0.42, 3.35, 0.95, 0.36, 1.15, WHITE, ["forecastle"]);
    addBox(meshes, focus, 0, 0.64, 3.35, 0.98, 0.06, 1.18, WOOD, ["forecastle", "weatherdeck"]);

    addBox(meshes, focus, 0, 0.4, -3.45, 1.45, 0.38, 1.05, WHITE, ["poop"]);
    addBox(meshes, focus, 0, 0.62, -3.45, 1.48, 0.06, 1.08, WOOD, ["poop", "weatherdeck"]);
    addBox(meshes, focus, 0, 0.78, -3.9, 1.4, 0.08, 0.08, WOOD_DARK, ["taffrail", "poop"]);

    addBox(meshes, focus, 0, -0.28, 0.1, 1.5, 0.7, 3.4, [0.28, 0.24, 0.2], ["lowerdeck", "cargohold"]);
    addBox(meshes, focus, 0, -0.58, 0.2, 1.2, 0.22, 2.6, [0.22, 0.2, 0.18], ["orlop", "cargohold"]);
    addBox(meshes, focus, 0, -0.15, 0.35, 1.15, 0.85, 2.4, [0.34, 0.3, 0.24], ["cargohold"]);

    addBox(meshes, focus, 1.12, 0.28, 0.2, 0.08, 0.22, 6.4, WHITE, ["gunwale", "bulwark"]);
    addBox(meshes, focus, -1.12, 0.28, 0.2, 0.08, 0.22, 6.4, WHITE, ["gunwale", "bulwark"]);
    addBox(meshes, focus, 1.12, 0.22, 1.4, 0.1, 0.06, 0.12, GRAY, ["scupper"]);
    addBox(meshes, focus, -1.12, 0.22, -0.6, 0.1, 0.06, 0.12, GRAY, ["scupper"]);
  }

  function addSuperstructure(meshes, focus) {
    addBox(meshes, focus, 0, 0.72, -0.85, 1.35, 1.05, 2.3, CREAM, ["superstructure", "upperdeck"]);
    addBox(meshes, focus, 0, 1.32, -0.55, 1.15, 0.18, 1.7, WHITE, ["boatdeck", "upperdeck"]);
    addBox(meshes, focus, 0, 1.62, -0.95, 1.05, 0.55, 1.15, WHITE, ["bridge", "wheelhouse", "superstructure"]);
    addBox(meshes, focus, 0, 1.68, -0.4, 0.95, 0.28, 0.08, GLASS, ["wheelhouse", "bridge"]);
    addBox(meshes, focus, 0, 1.52, -0.55, 0.18, 0.12, 0.18, BRASS, ["helm", "binnacle"]);
    addCylinder(meshes, focus, 0.16, 1.48, -0.55, 0.09, 0.04, BRASS, ["helm"], "y", 10);
    addBox(meshes, focus, 0, 2.05, -1.25, 0.32, 0.7, 0.32, STACK, ["funnel", "superstructure"]);
    addBox(meshes, focus, 0, 2.42, -1.25, 0.36, 0.08, 0.36, BLACK, ["funnel"]);

    addBox(meshes, focus, 0.42, 0.7, -0.2, 0.08, 0.55, 0.7, [0.55, 0.48, 0.38], ["galley", "superstructure"]);
    addBox(meshes, focus, 0, -0.2, -1.55, 1.2, 0.7, 1.1, [0.3, 0.32, 0.34], ["engineroom"]);
    addBox(meshes, focus, 0, 0.05, 1.1, 0.08, 0.7, 0.08, STEEL, ["bulkhead"]);
    addBox(meshes, focus, 0, 0.05, -1.0, 0.08, 0.7, 0.08, STEEL, ["bulkhead"]);
    addBox(meshes, focus, 0.55, 1.05, -0.2, 0.06, 0.28, 0.18, [0.35, 0.28, 0.22], ["companionway"]);

    for (const z of [-1.4, -0.7, 0.1, 0.8]) {
      addCylinder(meshes, focus, 1.2, -0.08, z, 0.08, 0.04, GLASS, ["porthole"], "x", 10);
      addCylinder(meshes, focus, -1.2, -0.08, z, 0.08, 0.04, GLASS, ["porthole"], "x", 10);
    }
  }

  function addRig(meshes, focus) {
    addCylinder(meshes, focus, 0, 1.55, 2.15, 0.06, 2.6, WOOD_DARK, ["mast", "foremast"]);
    addCylinder(meshes, focus, 0, 1.85, 0.55, 0.07, 3.2, WOOD_DARK, ["mast", "mainmast"]);
    addCylinder(meshes, focus, 0, 1.45, -2.15, 0.055, 2.3, WOOD_DARK, ["mast", "mizzenmast", "mizzen"]);
    addCylinder(meshes, focus, 0, 3.15, 0.55, 0.16, 0.12, WOOD, ["crowsnest", "mainmast", "mast"]);
    addBox(meshes, focus, 0, 2.55, 0.55, 1.7, 0.05, 0.05, WOOD, ["yardarm", "mainmast"]);
    addBox(meshes, focus, 0, 2.15, 2.15, 1.2, 0.04, 0.04, WOOD, ["yardarm", "foremast"]);

    const mainSail = emptyMesh(SAIL, ["mainsail", "mainmast"]);
    addQuad(mainSail, [0.04, 0.55, 0.52], [0.04, 0.55, -0.55], [0.04, 2.5, -0.2], [0.04, 2.5, 0.52]);
    meshes.push(mainSail);
    noteFocus(focus, ["mainsail"], 0.04, 1.5, 0);

    const jib = emptyMesh(SAIL, ["jib", "bowsprit", "foremast"]);
    addTri(jib, [0, 0.5, 3.7], [0, 0.55, 2.2], [0, 2.05, 2.2]);
    meshes.push(jib);
    noteFocus(focus, ["jib"], 0, 1.1, 2.8);

    addCylinder(meshes, focus, 0, 0.55, 4.35, 0.045, 1.5, WOOD, ["bowsprit"], "z", 8);
    addSphere(meshes, focus, 0, 0.18, 4.12, 0.12, BRASS, ["figurehead"], 8);
    addSphere(meshes, focus, 0, -0.42, 4.18, 0.22, RED, ["bulbousbow"], 10);
    addCylinder(meshes, focus, 0, 0.12, 3.85, 0.08, 0.18, BLACK, ["hawse"], "z", 8);
  }

  function addGear(meshes, focus) {
    addBox(meshes, focus, 0, -0.35, -4.18, 0.08, 0.85, 0.42, STEEL, ["rudder", "sternpost"]);
    addBox(meshes, focus, 0, 0.18, -4.12, 0.1, 0.55, 0.1, STEEL, ["sternpost", "rudder"]);
    addBox(meshes, focus, 0, 0.55, -3.85, 0.08, 0.08, 0.55, WOOD, ["tiller", "helm"]);

    addCylinder(meshes, focus, 0, -0.55, -4.28, 0.08, 0.16, STEEL, ["propeller"], "z", 8);
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      addBox(
        meshes,
        focus,
        Math.cos(angle) * 0.18,
        -0.55 + Math.sin(angle) * 0.18,
        -4.38,
        0.08,
        0.28,
        0.04,
        BRASS,
        ["propeller"]
      );
    }

    addCylinder(meshes, focus, 0.55, -0.35, 3.15, 0.1, 0.28, STEEL, ["bowthruster"], "x", 8);
    addCylinder(meshes, focus, -0.55, -0.35, -3.55, 0.1, 0.28, STEEL, ["sternthruster"], "x", 8);

    addCylinder(meshes, focus, 0.28, 0.78, 3.35, 0.1, 0.22, BRASS, ["capstan", "forecastle"], "y", 10);
    addCylinder(meshes, focus, -0.28, 0.78, 3.35, 0.1, 0.22, BRASS, ["capstan", "forecastle"], "y", 10);
    addBox(meshes, focus, 0, 0.78, 3.55, 0.42, 0.16, 0.22, GRAY, ["windlass", "forecastle"]);

    addBox(meshes, focus, 0.78, 1.48, -0.35, 0.08, 0.08, 0.55, STEEL, ["davit", "boatdeck"]);
    addBox(meshes, focus, -0.78, 1.48, -0.35, 0.08, 0.08, 0.55, STEEL, ["davit", "boatdeck"]);
    addBox(meshes, focus, 0.95, 1.28, -0.35, 0.28, 0.16, 0.7, [0.82, 0.38, 0.16], ["lifeboat", "davit", "boatdeck"]);
    addBox(meshes, focus, -0.95, 1.28, -0.35, 0.28, 0.16, 0.7, [0.82, 0.38, 0.16], ["lifeboat", "davit", "boatdeck"]);

    addBox(meshes, focus, 1.45, 0.05, 0.4, 0.7, 0.06, 0.28, WOOD, ["gangway"]);
  }

  function finalizeFocus(focus) {
    const out = {};
    for (const [id, slot] of Object.entries(focus)) {
      out[id] = { x: slot.x / slot.n, y: slot.y / slot.n, z: slot.z / slot.n };
    }
    return out;
  }

  function pack(mesh) {
    return {
      positions: new Float32Array(mesh.positions),
      normals: new Float32Array(mesh.normals),
      indices: new Uint16Array(mesh.indices),
      color: mesh.color,
      parts: mesh.parts,
    };
  }

  let cached = null;

  function buildShip() {
    if (cached) return cached;
    const meshes = [];
    const focus = {};
    addHull(meshes, focus);
    addDecks(meshes, focus);
    addSuperstructure(meshes, focus);
    addRig(meshes, focus);
    addGear(meshes, focus);
    cached = {
      meshes: meshes.map(pack),
      focus: finalizeFocus(focus),
    };
    return cached;
  }

  globalThis.FireffectShipMeshes = { buildShip };
})();
