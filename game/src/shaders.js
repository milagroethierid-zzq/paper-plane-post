// GLSL ES 3.0 sources for every program the renderer draws with.
// Facets: normals come from screen-space derivatives of the world position, so every
// triangle reads as a flat fold of paper, the look the whole game is built around.

const FOG_AND_LIGHT = `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform vec2 uFog;

vec3 facetNormal(vec3 world) {
  vec3 n = normalize(cross(dFdx(world), dFdy(world)));
  if (dot(n, uCamPos - world) < 0.0) n = -n;
  return n;
}

vec3 applyFog(vec3 col, vec3 world) {
  float d = length(world - uCamPos);
  float f = smoothstep(uFog.x, uFog.y, d);
  // A little extra haze low over the sea, thinner up high.
  f = clamp(f + (1.0 - smoothstep(0.0, 120.0, world.y)) * smoothstep(uFog.x * 0.4, uFog.y, d) * 0.25, 0.0, 1.0);
  return mix(col, uFogColor, f);
}
`;

export const LIT_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vWorld;
flat out vec3 vColor;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vColor = aColor;
  gl_Position = uViewProj * w;
}`;

export const LIT_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
flat in vec3 vColor;
uniform float uEmissive;
uniform float uAlpha;
uniform vec3 uTint;
${FOG_AND_LIGHT}
out vec4 outColor;
void main() {
  vec3 n = facetNormal(vWorld);
  float diff = max(dot(n, uSunDir), 0.0);
  float skyLight = 0.55 + 0.45 * n.y;
  vec3 base = vColor * uTint;
  vec3 col = base * (uAmbient * skyLight + uSunColor * diff);
  col = mix(col, base * 1.25, uEmissive);
  outColor = vec4(applyFog(col, vWorld), uAlpha);
}`;

export const OCEAN_VS = `#version 300 es
in vec2 aGrid;
uniform mat4 uViewProj;
uniform vec2 uOrigin;
uniform float uTime;
out vec3 vWorld;
float wave(vec2 p) {
  return sin(p.x * 0.045 + uTime * 0.9) * 0.55
       + sin(p.y * 0.06 - uTime * 1.1 + p.x * 0.02) * 0.45
       + sin((p.x + p.y) * 0.031 + uTime * 1.7) * 0.3;
}
void main() {
  vec2 xz = aGrid + uOrigin;
  vec3 w = vec3(xz.x, wave(xz), xz.y);
  vWorld = w;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const OCEAN_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform sampler2D uDepthMap;
uniform vec4 uDepthBounds;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyReflect;
uniform float uTime;
${FOG_AND_LIGHT}
out vec4 outColor;
void main() {
  vec3 n = facetNormal(vWorld);
  vec3 view = normalize(uCamPos - vWorld);
  vec2 uv = (vWorld.xz - uDepthBounds.xy) / (uDepthBounds.zw - uDepthBounds.xy);
  float ground = texture(uDepthMap, clamp(uv, 0.0, 1.0)).r * 60.0 - 40.0;
  float shallow = smoothstep(-16.0, -1.0, ground);
  vec3 water = mix(uDeep, uShallow, shallow);
  float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  vec3 col = water * (uAmbient * 0.9 + uSunColor * 0.35 * max(dot(n, uSunDir), 0.0));
  col = mix(col, uSkyReflect, fres * 0.65);
  vec3 h = normalize(uSunDir + view);
  col += uSunColor * pow(max(dot(n, h), 0.0), 90.0) * 1.6;
  float foamBand = smoothstep(-2.6, -0.4, ground) * (0.6 + 0.4 * sin(uTime * 2.0 + vWorld.x * 0.3 + vWorld.z * 0.2));
  col = mix(col, vec3(1.0, 0.97, 0.92), foamBand * 0.75);
  outColor = vec4(applyFog(col, vWorld), 1.0);
}`;

export const SKY_VS = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vNdc;
void main() {
  vNdc = corners[gl_VertexID];
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSkyTop;
uniform vec3 uHorizon;
uniform vec3 uFogColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
out vec4 outColor;
void main() {
  vec4 far = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - uCamPos);
  float up = clamp(dir.y, -1.0, 1.0);
  vec3 col = mix(uHorizon, uSkyTop, pow(max(up, 0.0), 0.55));
  col = mix(col, uFogColor, 1.0 - smoothstep(-0.02, 0.06, up));
  float s = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * (pow(s, 900.0) * 4.0 + pow(s, 40.0) * 0.45 + pow(s, 6.0) * 0.18);
  // Faint stripes of high cloud, like layered tissue paper.
  float band = sin(dir.y * 70.0 + dir.x * 6.0) * 0.5 + 0.5;
  col = mix(col, uHorizon * 1.08, band * 0.06 * smoothstep(0.05, 0.3, up) * (1.0 - smoothstep(0.3, 0.7, up)));
  outColor = vec4(col, 1.0);
}`;

export const FX_VS = `#version 300 es
in vec3 aPos;
in vec4 aColor;
in float aSize;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uPixelScale;
out vec4 vColor;
out vec3 vWorld;
void main() {
  vColor = aColor;
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
  gl_PointSize = clamp(aSize * uPixelScale / max(length(aPos - uCamPos), 4.0), 1.0, 22.0);
}`;

export const FX_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec3 vWorld;
uniform float uPoints;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform vec2 uFog;
out vec4 outColor;
void main() {
  float a = vColor.a;
  if (uPoints > 0.5) {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    // Diamond-shaped confetti rather than round dots.
    float d = abs(c.x) + abs(c.y);
    if (d > 1.0) discard;
    a *= 1.0 - d * 0.35;
  }
  float f = smoothstep(uFog.x, uFog.y, length(vWorld - uCamPos));
  outColor = vec4(mix(vColor.rgb, uFogColor, f), a * (1.0 - f * 0.8));
}`;
