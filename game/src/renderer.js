// WebGL2 renderer: compiles the programs, uploads meshes and draws a frame's layers
// (sky, terrain and props, sea, aircraft, effects) with one shared light and fog setup.

import { FX_FS, FX_VS, LIT_FS, LIT_VS, OCEAN_FS, OCEAN_VS, SKY_FS, SKY_VS } from './shaders.js';

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader compile failed: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource, attributes) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vsSource));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fsSource));
  attributes.forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`program link failed: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

function setUniform(gl, loc, value) {
  if (loc == null) return;
  if (typeof value === 'number') gl.uniform1f(loc, value);
  else if (value.length === 2) gl.uniform2fv(loc, value);
  else if (value.length === 3) gl.uniform3fv(loc, value);
  else if (value.length === 4) gl.uniform4fv(loc, value);
  else if (value.length === 16) gl.uniformMatrix4fv(loc, false, value);
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error('This game needs WebGL2: please open it in a current desktop browser.');

  const lit = createProgram(gl, LIT_VS, LIT_FS, ['aPos', 'aColor']);
  const ocean = createProgram(gl, OCEAN_VS, OCEAN_FS, ['aGrid']);
  const sky = createProgram(gl, SKY_VS, SKY_FS, []);
  const fx = createProgram(gl, FX_VS, FX_FS, ['aPos', 'aColor', 'aSize']);
  const emptyVao = gl.createVertexArray();

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  /** Uploads an indexed, coloured triangle mesh: positions and colours are flat xyz/rgb arrays. */
  function createMesh(positions, colors, indices) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const col = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, col);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const idx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length, buffers: [pos, col, idx] };
  }

  function deleteMesh(mesh) {
    if (!mesh) return;
    mesh.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(mesh.vao);
  }

  /** The sea: a square grid of `cells` cells of `size` units that follows the camera. */
  function createOceanGrid(cells, size) {
    const verts = [];
    const half = (cells * size) / 2;
    for (let z = 0; z <= cells; z++) {
      for (let x = 0; x <= cells; x++) verts.push(x * size - half, z * size - half);
    }
    const idx = [];
    for (let z = 0; z < cells; z++) {
      for (let x = 0; x < cells; x++) {
        const a = z * (cells + 1) + x;
        const b = a + 1;
        const c = a + cells + 1;
        const d = c + 1;
        if ((x + z) % 2 === 0) idx.push(a, c, b, b, c, d);
        else idx.push(a, c, d, a, d, b);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length, snap: size * 2 };
  }

  /** A single-channel texture of sea-floor heights the water shader reads for shallows and surf. */
  function createDepthTexture(bytes, size) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  // Dynamic buffer for lines and confetti points, refilled every frame.
  const fxVao = gl.createVertexArray();
  const fxBuf = gl.createBuffer();
  gl.bindVertexArray(fxVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
  const stride = 8 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28);
  gl.bindVertexArray(null);

  let frame = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { width: w, height: h };
  }

  function useScene(p, scene) {
    gl.useProgram(p.program);
    const u = p.uniforms;
    setUniform(gl, u.uViewProj, frame.viewProj);
    setUniform(gl, u.uCamPos, frame.camPos);
    setUniform(gl, u.uSunDir, scene.sunDir);
    setUniform(gl, u.uSunColor, scene.sunColor);
    setUniform(gl, u.uAmbient, scene.ambient);
    setUniform(gl, u.uFogColor, scene.fogColor);
    setUniform(gl, u.uFog, scene.fog);
  }

  return {
    gl,
    createMesh,
    deleteMesh,
    createOceanGrid,
    createDepthTexture,
    resize,

    /** Starts a frame: clears it and stores the camera matrices every layer shares. */
    begin(camera, scene) {
      const { width, height } = resize();
      gl.viewport(0, 0, width, height);
      const viewProj = camera.viewProj(width / height);
      frame = { viewProj, invViewProj: camera.invViewProj, camPos: camera.position, width, height };
      gl.clearColor(scene.fogColor[0], scene.fogColor[1], scene.fogColor[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      return frame;
    },

    drawSky(scene) {
      gl.useProgram(sky.program);
      const u = sky.uniforms;
      setUniform(gl, u.uInvViewProj, frame.invViewProj);
      setUniform(gl, u.uCamPos, frame.camPos);
      setUniform(gl, u.uSkyTop, scene.skyTop);
      setUniform(gl, u.uHorizon, scene.horizon);
      setUniform(gl, u.uFogColor, scene.fogColor);
      setUniform(gl, u.uSunDir, scene.sunDir);
      setUniform(gl, u.uSunColor, scene.sunColor);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
    },

    /** Draws a lit mesh with a model matrix; options: emissive 0..1, alpha, tint, cull. */
    drawMesh(mesh, model, scene, options = {}) {
      useScene(lit, scene);
      const u = lit.uniforms;
      setUniform(gl, u.uModel, model);
      setUniform(gl, u.uEmissive, options.emissive ?? 0);
      setUniform(gl, u.uAlpha, options.alpha ?? 1);
      setUniform(gl, u.uTint, options.tint ?? [1, 1, 1]);
      const blended = (options.alpha ?? 1) < 1;
      if (blended) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      }
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      if (blended) {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
    },

    drawOcean(grid, depth, scene, time) {
      useScene(ocean, scene);
      const u = ocean.uniforms;
      const snap = grid.snap;
      const ox = Math.round(frame.camPos[0] / snap) * snap;
      const oz = Math.round(frame.camPos[2] / snap) * snap;
      setUniform(gl, u.uOrigin, [ox, oz]);
      setUniform(gl, u.uTime, time);
      setUniform(gl, u.uDeep, scene.sea);
      setUniform(gl, u.uShallow, scene.shallows);
      setUniform(gl, u.uSkyReflect, scene.horizon);
      setUniform(gl, u.uDepthBounds, depth.bounds);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depth.texture);
      gl.uniform1i(u.uDepthMap, 0);
      gl.bindVertexArray(grid.vao);
      gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
    },

    /**
     * Draws effects: `data` is a Float32Array of vertices (x, y, z, r, g, b, a, size).
     * mode is 'lines' (pairs), 'strip' or 'points'. Additive blending makes trails and sparks glow.
     */
    drawEffects(data, count, mode, scene, additive = false) {
      if (count === 0) return;
      gl.useProgram(fx.program);
      const u = fx.uniforms;
      setUniform(gl, u.uViewProj, frame.viewProj);
      setUniform(gl, u.uCamPos, frame.camPos);
      setUniform(gl, u.uFogColor, scene.fogColor);
      setUniform(gl, u.uFog, scene.fog);
      setUniform(gl, u.uPixelScale, frame.height * 0.9);
      setUniform(gl, u.uPoints, mode === 'points' ? 1 : 0);
      gl.bindVertexArray(fxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 8), gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const glMode = mode === 'lines' ? gl.LINES : mode === 'strip' ? gl.LINE_STRIP : gl.POINTS;
      gl.drawArrays(glMode, 0, count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },

    setCulling(on) {
      if (on) gl.enable(gl.CULL_FACE);
      else gl.disable(gl.CULL_FACE);
    },
  };
}
