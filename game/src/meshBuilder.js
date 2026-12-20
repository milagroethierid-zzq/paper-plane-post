// Builds low-poly folded-paper meshes from simple shapes: triangles, boxes, cones, rings.
// Every shape is written with its own vertices so each face keeps one flat colour.

export function createMeshBuilder() {
  const positions = [];
  const colors = [];
  const indices = [];

  function vertex(p, c) {
    positions.push(p[0], p[1], p[2]);
    colors.push(c[0], c[1], c[2]);
    return positions.length / 3 - 1;
  }

  function triangle(a, b, c, color) {
    const i = vertex(a, color);
    vertex(b, color);
    vertex(c, color);
    indices.push(i, i + 1, i + 2);
  }

  function quad(a, b, c, d, color) {
    triangle(a, b, c, color);
    triangle(a, c, d, color);
  }

  /** Rotates a local offset by yaw (clockwise from north) and moves it to `origin`. */
  function place(origin, yaw, local) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // local x is to the right, local z points backwards (south when yaw is 0).
    return [origin[0] + local[0] * c - local[2] * s, origin[1] + local[1], origin[2] + local[0] * s + local[2] * c];
  }

  /** An axis-aligned box (before yaw) standing on `base`: size [w, h, d]. Faces can be shaded per side. */
  function box(base, size, yaw, color, topColor = color) {
    const [w, h, d] = size;
    const p = (x, y, z) => place(base, yaw, [x, y, z]);
    const hw = w / 2;
    const hd = d / 2;
    const c000 = p(-hw, 0, -hd), c100 = p(hw, 0, -hd), c110 = p(hw, h, -hd), c010 = p(-hw, h, -hd);
    const c001 = p(-hw, 0, hd), c101 = p(hw, 0, hd), c111 = p(hw, h, hd), c011 = p(-hw, h, hd);
    quad(c001, c101, c111, c011, color);
    quad(c100, c000, c010, c110, color);
    quad(c000, c001, c011, c010, color);
    quad(c101, c100, c110, c111, color);
    quad(c011, c111, c110, c010, topColor);
  }

  /** A gable roof over a box footprint, ridge along local z. */
  function gableRoof(base, size, yaw, color) {
    const [w, h, d] = size;
    const p = (x, y, z) => place(base, yaw, [x, y, z]);
    const hw = w / 2 + 0.4;
    const hd = d / 2 + 0.4;
    const l0 = p(-hw, 0, -hd), l1 = p(-hw, 0, hd), r0 = p(hw, 0, -hd), r1 = p(hw, 0, hd);
    const t0 = p(0, h, -hd), t1 = p(0, h, hd);
    quad(l0, l1, t1, t0, color);
    quad(r1, r0, t0, t1, color);
    triangle(l0, t0, r0, color);
    triangle(r1, t1, l1, color);
  }

  /** A cone (or pyramid with few sides) standing on `base`. */
  function cone(base, radius, height, sides, color, rotation = 0) {
    const tip = [base[0], base[1] + height, base[2]];
    for (let i = 0; i < sides; i++) {
      const a0 = rotation + (i / sides) * Math.PI * 2;
      const a1 = rotation + ((i + 1) / sides) * Math.PI * 2;
      const p0 = [base[0] + Math.cos(a0) * radius, base[1], base[2] + Math.sin(a0) * radius];
      const p1 = [base[0] + Math.cos(a1) * radius, base[1], base[2] + Math.sin(a1) * radius];
      triangle(p0, tip, p1, color);
    }
  }

  /** A cylinder from `base` upwards, optionally tapering to `topRadius`. */
  function cylinder(base, radius, height, sides, color, topRadius = radius, capColor = color) {
    const top = base[1] + height;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const b0 = [base[0] + Math.cos(a0) * radius, base[1], base[2] + Math.sin(a0) * radius];
      const b1 = [base[0] + Math.cos(a1) * radius, base[1], base[2] + Math.sin(a1) * radius];
      const t0 = [base[0] + Math.cos(a0) * topRadius, top, base[2] + Math.sin(a0) * topRadius];
      const t1 = [base[0] + Math.cos(a1) * topRadius, top, base[2] + Math.sin(a1) * topRadius];
      quad(b0, t0, t1, b1, color);
      triangle([base[0], top, base[2]], t1, t0, capColor);
    }
  }

  /** A torus in the local XY plane (facing local -z), centred on the origin. */
  function torus(radius, tube, segments, sides, colorA, colorB) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      for (let j = 0; j < sides; j++) {
        const b0 = (j / sides) * Math.PI * 2;
        const b1 = ((j + 1) / sides) * Math.PI * 2;
        const pt = (a, b) => [
          (radius + Math.cos(b) * tube) * Math.cos(a),
          (radius + Math.cos(b) * tube) * Math.sin(a),
          Math.sin(b) * tube,
        ];
        const color = (i + j) % 2 === 0 ? colorA : colorB;
        quad(pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1), color);
      }
    }
  }

  /** A faceted blob: an octahedron split once, squashed by `scale` [sx, sy, sz]. */
  function blob(center, scale, color, jitter = null) {
    const base = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ];
    const faces = [
      [0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5],
    ];
    const norm = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const mid = (a, b) => norm([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    const out = (v) => {
      // The jitter is a function of the direction, so shared corners stay shared and the blob stays closed.
      const k = jitter ? jitter(v) : 1;
      return [center[0] + v[0] * scale[0] * k, center[1] + v[1] * scale[1] * k, center[2] + v[2] * scale[2] * k];
    };
    for (const [ia, ib, ic] of faces) {
      const a = base[ia], b = base[ib], c = base[ic];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      const A = out(a), B = out(b), C = out(c), AB = out(ab), BC = out(bc), CA = out(ca);
      triangle(A, AB, CA, color);
      triangle(AB, B, BC, color);
      triangle(CA, BC, C, color);
      triangle(AB, BC, CA, color);
    }
  }

  return {
    positions,
    colors,
    indices,
    vertex,
    triangle,
    quad,
    place,
    box,
    gableRoof,
    cone,
    cylinder,
    torus,
    blob,
    /** Hands the arrays to the renderer. */
    build(renderer) {
      return renderer.createMesh(positions, colors, indices);
    },
  };
}
