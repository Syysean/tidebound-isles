// Tidebound Isles — a small purpose-built WebGL2 renderer: planar water
// reflection, sun shadow maps, HDR bloom, procedural sky and low-poly meshes.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { M4 } = TIDE;

  const MESH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in float aEmissive;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vColor;
out float vEmissive;
out vec4 vShadowPos;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vEmissive = aEmissive;
  vShadowPos = uLightVP * wp;
  gl_Position = uViewProj * wp;
}`;

  const MESH_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vColor;
in float vEmissive;
in vec4 vShadowPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogDensity;
uniform sampler2D uShadowMap;
uniform float uShadowOn;
uniform vec4 uColorMul;
uniform float uOpacity;
uniform float uEmissiveMul;
out vec4 outColor;
float shadowAt(vec4 sc, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
  float ndl = max(dot(n, normalize(uSunDir)), 0.0);
  float bias = max(0.0016 * (1.0 - ndl), 0.00045);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, p.xy + vec2(float(x), float(y)) * texel).r;
      lit += (p.z - bias > d) ? 0.0 : 1.0;
    }
  }
  return lit / 9.0;
}
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float sh = shadowAt(vShadowPos, N);
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, hemi);
  vec3 albedo = vColor.rgb * uColorMul.rgb;
  vec3 col = albedo * (ambient + uSunColor * ndl * sh);
  col += albedo * vEmissive * uEmissiveMul * 2.4;
  vec3 viewDir = normalize(uCamPos - vWorld);
  float rim = pow(1.0 - max(dot(N, viewDir), 0.0), 2.6);
  col += uSunColor * rim * 0.18 * (0.25 + 0.75 * ndl);
  float dist = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.86));
  outColor = vec4(col, vColor.a * uColorMul.a * uOpacity);
}`;

  const DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

  const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

  const SKY_VS = `#version 300 es
precision highp float;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
out vec3 vRay;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vec2 uv = p * 2.0 - 1.0;
  gl_Position = vec4(uv, 1.0, 1.0);
  vec4 w = uInvViewProj * vec4(uv, 1.0, 1.0);
  vRay = w.xyz / w.w - uCamPos;
}`;

  const SKY_FS = `#version 300 es
precision highp float;
in vec3 vRay;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform float uTime;
out vec4 outColor;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += vnoise(p) * a;
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
void main() {
  vec3 d = normalize(vRay);
  float h = d.y;
  float g = clamp(h, 0.0, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, g));
  col = mix(col, uZenith, smoothstep(0.16, 0.78, g));
  col = mix(col, uGround, smoothstep(0.0, -0.16, h));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sd, 8.0) * 0.20 + pow(sd, 40.0) * 0.28 + pow(sd, 220.0) * 0.8);
  float disc = smoothstep(0.99955, 0.99982, sd);
  col += uSunColor * disc * 6.0;
  float anti = max(-d.x * uSunDir.x - d.z * uSunDir.z, 0.0);
  col += vec3(0.24, 0.10, 0.13) * pow(anti, 1.6) * smoothstep(0.42, 0.0, abs(h)) * 0.5;
  // The sky is a clean three-stop gradient plus the sun's halo; the chunky
  // low-poly cloud meshes carry the cloud silhouette instead of noisy fbm.
  outColor = vec4(col, 1.0);
}`;

  const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vWorld;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  gl_Position = uViewProj * wp;
}`;

  const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform sampler2D uReflection;
uniform sampler2D uShadowMap;
uniform mat4 uReflectVP;
uniform mat4 uLightVP;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFogColor;
uniform vec3 uSkyAmbient;
uniform float uTime;
uniform float uFogDensity;
uniform float uShadowOn;
uniform vec4 uBoat;        // x, z, forward.x, forward.z
uniform float uBoatSpeed;  // 0..1.6 (scaled by boat speed)
uniform vec4 uIslands[5];  // x, z, radius, spare
out vec4 outColor;
float waterShadow(vec4 sc) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float lit = 0.0;
  for (int x = -1; x <= 1; x += 2) {
    for (int y = -1; y <= 1; y += 2) {
      float d = texture(uShadowMap, p.xy + vec2(float(x), float(y)) * texel).r;
      lit += (p.z - 0.0009 > d) ? 0.0 : 1.0;
    }
  }
  return lit * 0.25;
}
void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  // Open-ocean swell is attenuated close to each island's shoreline.
  float shelter = 1.0;
  for (int i = 0; i < 5; i++) {
    float d = distance(p, uIslands[i].xy);
    shelter = min(shelter, smoothstep(uIslands[i].z * 0.98, uIslands[i].z * 1.48, d));
  }
  float open = mix(0.24, 1.0, shelter);
  float phase = 0.55 * sin(p.x * 0.043 + p.y * 0.031 + 0.7) + 0.35 * sin(p.y * 0.067 - p.x * 0.019 + 2.1);
  float swell = 0.85 + 0.3 * sin(p.x * 0.028 + p.y * 0.022 + t * 0.16) + 0.18 * sin(p.x * 0.061 - p.y * 0.047 - t * 0.11 + 1.3);
  float amp = open * swell;
  float a1 = p.x * 0.21 + t * 0.82 + phase;
  float a2 = p.y * 0.29 - t * 0.66 - phase * 0.7;
  float a3 = (p.x + p.y) * 0.13 + t * 0.44 + phase * 0.5;
  float a4 = (p.x * 0.71 - p.y * 0.63) * 0.57 - t * 1.25 + phase;
  float a5 = (p.x * 0.9 + p.y * 0.4) * 1.35 + t * 2.1 - phase * 1.2;
  float sw = p.x * 0.034 + p.y * 0.027 + t * 0.18 + phase * 0.4;
  float dhdx = (0.16 * 0.21 * cos(a1) + 0.14 * 0.13 * cos(a3) + 0.05 * 0.71 * 0.57 * cos(a4) + 0.018 * 0.9 * 1.35 * cos(a5)) * amp + 0.05 * 0.034 * cos(sw) * open;
  float dhdz = (0.12 * 0.29 * cos(a2) + 0.14 * 0.13 * cos(a3) - 0.05 * 0.63 * 0.57 * cos(a4) + 0.018 * 0.4 * 1.35 * cos(a5)) * amp + 0.05 * 0.027 * cos(sw) * open;
  vec3 N = normalize(vec3(-dhdx * 2.6, 1.0, -dhdz * 2.6));
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.035 + 0.965 * pow(1.0 - ndv, 4.4);
  vec4 rc = uReflectVP * vec4(p.x, 0.0, p.y, 1.0);
  vec2 ruv = rc.xy / max(rc.w, 0.0001) * 0.5 + 0.5;
  ruv += N.xz * 0.045;
  ruv = clamp(ruv, 0.002, 0.998);
  vec3 refl = texture(uReflection, ruv).rgb;
  float sh = waterShadow(uLightVP * vec4(p.x, 0.0, p.y, 1.0));
  float band = 0.5 + 0.5 * sin(a1 * 1.7 + a3 * 2.0 + p.x * 0.03 + phase);
  vec3 base = mix(uDeepColor, uShallowColor, clamp(0.22 + band * 0.45, 0.0, 1.0));
  base *= mix(0.82, 1.0, sh);
  vec3 col = mix(base, refl * 1.04, clamp(fres, 0.0, 0.94));
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float spec = pow(ndh, 520.0) * 5.0 + pow(ndh, 64.0) * 0.25;
  float glint = pow(ndh, 1100.0) * (0.55 + 0.45 * sin(p.x * 2.3 + p.y * 1.7 + t * 3.0)) * 5.0;
  col += uSunColor * (spec + glint) * (0.25 + 0.75 * sh);
  // Soft foam glints on crests, kept subtle so islands stay the subject.
  float crest = smoothstep(0.86, 0.99, sin(a4 * 1.3 + a2 * 1.7)) * smoothstep(0.55, 0.95, sin(a1 * 0.8 + a5 * 0.7));
  col += vec3(0.55, 0.42, 0.30) * crest * 0.12 * open;
  // Reactive wake: a V trail behind the stern plus bow foam, both speed-driven.
  vec2 bd = uBoat.zw;
  bd /= max(length(bd), 0.0001);
  vec2 br = vec2(-bd.y, bd.x);
  vec2 rel = p - uBoat.xy;
  float fwd = dot(rel, bd);
  float lat = dot(rel, br);
  float behind = -fwd;
  float speedF = clamp(uBoatSpeed, 0.0, 1.6);
  float wake = 0.0;
  if (behind > 0.0) {
    float arm = behind * 0.36 + 0.55;
    float armW = 0.42 + behind * 0.045;
    float foamV = smoothstep(armW, 0.0, abs(abs(lat) - arm)) * exp(-behind * 0.042);
    float churn = exp(-lat * lat / (0.8 + behind * 0.08)) * exp(-behind * 0.15);
    float breaks = 0.55 + 0.45 * sin(behind * 1.15 - t * 3.6 + lat * 0.8);
    wake = (foamV * 0.72 + churn * 0.85) * breaks;
  }
  float bow = 0.0;
  if (fwd > 0.8 && fwd < 4.8) {
    float side = abs(lat);
    float arc = smoothstep(1.75, 1.05, side) * smoothstep(0.15, 0.65, side) * smoothstep(4.8, 3.0, fwd) * smoothstep(0.8, 2.0, fwd);
    bow = arc * (0.65 + 0.35 * sin(t * 5.0 + fwd * 3.0));
  }
  float foam = clamp(wake * smoothstep(0.05, 0.55, speedF) + bow * smoothstep(0.2, 0.85, speedF), 0.0, 1.0);
  col = mix(col, vec3(0.86, 0.84, 0.76) * (0.75 + 0.25 * sh), foam * 0.72);
  float dist = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.90));
  outColor = vec4(col, 1.0);
}`;

  const GLOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aColor;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
}`;

  const GLOW_FS = `#version 300 es
precision highp float;
in vec4 vColor;
uniform float uIntensity;
uniform float uTime;
uniform float uPulse;
out vec4 outColor;
void main() {
  float pulse = 1.0 + uPulse * (0.18 * sin(uTime * 2.4) + 0.08 * sin(uTime * 5.7));
  outColor = vec4(vColor.rgb * vColor.a * uIntensity * pulse, 1.0);
}`;

  const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aCenter;
layout(location=1) in vec2 aCorner;
layout(location=2) in vec4 aColor;
layout(location=3) in float aSize;
uniform mat4 uViewProj;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vCorner;
out vec4 vColor;
void main() {
  vec3 wp = aCenter + (uRight * aCorner.x + uUp * aCorner.y) * aSize;
  vCorner = aCorner;
  vColor = aColor;
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

  const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 outColor;
void main() {
  float d = length(vCorner);
  float a = smoothstep(1.0, 0.18, d);
  outColor = vec4(vColor.rgb, vColor.a * a);
}`;

  const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThreshold, 0.0) / max(l, 0.0001);
  outColor = vec4(c * k, 1.0);
}`;

  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  c += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  c += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  c += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  outColor = vec4(c, 1.0);
}`;

  const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uTime;
out vec4 outColor;
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 col = scene + bloom * uBloomStrength;
  col *= uExposure;
  // gentle teal-shadow / amber-highlight grade before the filmic curve
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(lum), col, 1.30);
  col += vec3(-0.004, 0.006, 0.012) * (1.0 - smoothstep(0.0, 0.55, lum));
  col += vec3(0.018, 0.008, -0.006) * smoothstep(0.45, 1.4, lum);
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5;
  float vig = 1.0 - 0.30 * pow(clamp(length(q) * 1.32, 0.0, 1.0), 2.4);
  col *= vig;
  outColor = vec4(col, 1.0);
}`;

  function compile(gl, type, src, name) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      throw new Error('Shader compile failed (' + name + '): ' + log);
    }
    return sh;
  }
  function program(gl, vsSrc, fsSrc, name) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc, name + '.vs'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc, name + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link failed (' + name + '): ' + gl.getProgramInfoLog(p));
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const nm = info.name.replace(/\[0\]$/, '');
      u[nm] = gl.getUniformLocation(p, nm);
    }
    return { p, u };
  }

  class MeshBuilder {
    constructor() {
      this.data = [];
      this.count = 0;
    }
    _col(c) {
      if (typeof c === 'string') return TIDE.rgba(c);
      if (c.length === 3) return [c[0], c[1], c[2], 1];
      return c;
    }
    vertex(p, n, c, e) {
      this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], c[3], e || 0);
      this.count++;
    }
    tri(a, b, c, color, emissive = 0) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const col = this._col(color);
      this.vertex(a, [nx, ny, nz], col, emissive);
      this.vertex(b, [nx, ny, nz], col, emissive);
      this.vertex(c, [nx, ny, nz], col, emissive);
    }
    quad(a, b, c, d, color, emissive = 0) {
      this.tri(a, b, c, color, emissive);
      this.tri(a, c, d, color, emissive);
    }
    // Axis-aligned box optionally rotated around its centre.
    box(center, size, color, opts = {}) {
      const hx = size[0] / 2, hy = size[1] / 2, hz = size[2] / 2;
      const ry = opts.rotY || 0, rx = opts.rotX || 0, rz = opts.rotZ || 0;
      const cr = Math.cos(ry), sr = Math.sin(ry);
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const cz = Math.cos(rz), sz = Math.sin(rz);
      const xf = (x, y, z) => {
        let y1 = y * cx - z * sx, z1 = y * sx + z * cx;
        let x2 = x * cz - y1 * sz, y2 = x * sz + y1 * cz;
        let x3 = x2 * cr + z1 * sr, z3 = -x2 * sr + z1 * cr;
        return [center[0] + x3, center[1] + y2, center[2] + z3];
      };
      const v = [
        xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, hy, -hz), xf(-hx, hy, -hz),
        xf(-hx, -hy, hz), xf(hx, -hy, hz), xf(hx, hy, hz), xf(-hx, hy, hz),
      ];
      const e = opts.emissive || 0;
      const top = opts.topColor || color;
      const side = opts.sideColor || color;
      this.quad(v[4], v[5], v[6], v[7], top, e);
      this.quad(v[1], v[0], v[3], v[2], opts.bottomColor || side, e);
      this.quad(v[0], v[4], v[7], v[3], side, e);
      this.quad(v[5], v[1], v[2], v[6], side, e);
      this.quad(v[3], v[7], v[6], v[2], top, e);
      this.quad(v[0], v[1], v[5], v[4], side, e);
    }
    cylinder(base, r0, r1, h, sides, color, opts = {}) {
      const x = base[0], y = base[1], z = base[2];
      const rotY = opts.rotY || 0;
      const col = this._col(color);
      const topCol = opts.topColor ? this._col(opts.topColor) : col;
      const e = opts.emissive || 0;
      const p = (r, yy, i) => {
        const a = (i / sides) * TIDE.TAU + rotY;
        return [x + Math.cos(a) * r, y + yy, z + Math.sin(a) * r];
      };
      for (let i = 0; i < sides; i++) {
        const a0 = p(r0, 0, i), a1 = p(r0, 0, i + 1), b1 = p(r1, h, i + 1), b0 = p(r1, h, i);
        if (r1 < 0.001) this.tri(a0, a1, [x, y + h, z], col, e);
        else this.quad(a0, a1, b1, b0, col, e);
      }
      if (opts.cap !== false) {
        if (r1 > 0.001) {
          for (let i = 1; i < sides - 1; i++) this.tri(p(r1, h, 0), p(r1, h, i), p(r1, h, i + 1), topCol, e);
        }
        if (opts.bottomCap) {
          for (let i = 1; i < sides - 1; i++) this.tri(p(r0, 0, 0), p(r0, 0, i + 1), p(r0, 0, i), col, e);
        }
      }
    }
    cone(base, r, h, sides, color, opts = {}) {
      this.cylinder(base, r, 0.0001, h, sides, color, { ...opts, cap: false });
    }
    torus(center, R, r, major, minor, colorA, colorB, opts = {}) {
      const yaw = opts.yaw || 0;
      const e = opts.emissive || 0;
      const ca = this._col(colorA), cb = colorB ? this._col(colorB) : ca;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const pt = (i, j) => {
        const u = (i / major) * TIDE.TAU, v = (j / minor) * TIDE.TAU;
        const x = (R + r * Math.cos(v)) * Math.cos(u);
        const y = (R + r * Math.cos(v)) * Math.sin(u);
        const z = r * Math.sin(v);
        return [center[0] + x * cy + z * sy, center[1] + y, center[2] - x * sy + z * cy];
      };
      for (let i = 0; i < major; i++) {
        const col = i % 2 === 0 ? ca : cb;
        for (let j = 0; j < minor; j++) {
          this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), col, e);
        }
      }
    }
    octa(center, rx, ry, rz, color, emissive = 0) {
      const c = center;
      const top = [c[0], c[1] + ry, c[2]], bot = [c[0], c[1] - ry, c[2]];
      const ring = [
        [c[0] + rx, c[1], c[2]], [c[0], c[1], c[2] + rz],
        [c[0] - rx, c[1], c[2]], [c[0], c[1], c[2] - rz],
      ];
      for (let i = 0; i < 4; i++) {
        const a = ring[i], b = ring[(i + 1) % 4];
        this.tri(top, a, b, color, emissive);
        this.tri(bot, b, a, color, emissive);
      }
    }
    icosa(center, radius, color, opts = {}) {
      const t = (1 + Math.sqrt(5)) / 2;
      let v = [
        [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
        [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
        [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
      ];
      const rng = opts.rng;
      const jitter = opts.jitter === undefined ? 0.12 : opts.jitter;
      const sc = opts.scale || [1, 1, 1];
      const rotY = opts.rotY || 0;
      const cr = Math.cos(rotY), sr = Math.sin(rotY);
      v = v.map((p) => {
        const l = Math.hypot(p[0], p[1], p[2]);
        const j = 1 + (rng ? rng.range(-jitter, jitter) : 0);
        let x = (p[0] / l) * radius * j * sc[0];
        let y = (p[1] / l) * radius * j * sc[1];
        let z = (p[2] / l) * radius * j * sc[2];
        return [center[0] + x * cr + z * sr, center[1] + y, center[2] - x * sr + z * cr];
      });
      const faces = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
      ];
      const base = this._col(color);
      const e = opts.emissive || 0;
      for (const f of faces) {
        const j = rng ? rng.range(0.9, 1.1) : 1;
        this.tri(v[f[0]], v[f[1]], v[f[2]], [base[0] * j, base[1] * j, base[2] * j, base[3]], e);
      }
    }
    build(gl) {
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);
      const stride = 11 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 40);
      gl.bindVertexArray(null);
      return { vao, vbo, count: this.count };
    }
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const floatOK = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    const progs = {
      mesh: program(gl, MESH_VS, MESH_FS, 'mesh'),
      depth: program(gl, DEPTH_VS, DEPTH_FS, 'depth'),
      sky: program(gl, SKY_VS, SKY_FS, 'sky'),
      water: program(gl, WATER_VS, WATER_FS, 'water'),
      glow: program(gl, GLOW_VS, GLOW_FS, 'glow'),
      particle: program(gl, PARTICLE_VS, PARTICLE_FS, 'particle'),
      bright: program(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright'),
      blur: program(gl, FULLSCREEN_VS, BLUR_FS, 'blur'),
      composite: program(gl, FULLSCREEN_VS, COMPOSITE_FS, 'composite'),
    };
    const emptyVAO = gl.createVertexArray();
    const maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);

    // Dynamic particle buffer.
    const MAX_PARTICLES = 1400;
    const particleVAO = gl.createVertexArray();
    const particleVBO = gl.createBuffer();
    const particleData = new Float32Array(MAX_PARTICLES * 6 * 10);
    gl.bindVertexArray(particleVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleVBO);
    gl.bufferData(gl.ARRAY_BUFFER, particleData.byteLength, gl.DYNAMIC_DRAW);
    const pStride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, pStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pStride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, pStride, 36);
    gl.bindVertexArray(null);

    // A huge still water quad; the waves are analytic in the fragment shader.
    const waterVAO = gl.createVertexArray();
    const waterVBO = gl.createBuffer();
    gl.bindVertexArray(waterVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, waterVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, 0, -1, 1, 0, -1, 1, 0, 1,
      -1, 0, -1, 1, 0, 1, -1, 0, 1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);

    let W = 0, H = 0, DPR = 1;
    let targets = null;

    function texTarget(w, h, withDepth, internal, format, type) {
      const fbo = gl.createFramebuffer();
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let rb = null;
      if (withDepth) {
        rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex, rb, w, h };
    }

    function msTarget(w, h, samples) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const color = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, floatOK ? gl.RGBA16F : gl.RGBA8, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, floatOK ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, color, depth, w, h };
    }

    function shadowTarget(size) {
      const fbo = gl.createFramebuffer();
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex, size, ok };
    }

    function disposeTargets() {
      if (!targets) return;
      const t = targets;
      for (const k of ['ms', 'resolve', 'refl', 'bright', 'blurA', 'blurB']) {
        const o = t[k];
        if (!o) continue;
        gl.deleteFramebuffer(o.fbo);
        if (o.tex) gl.deleteTexture(o.tex);
        if (o.color) gl.deleteRenderbuffer(o.color);
        if (o.depth) gl.deleteRenderbuffer(o.depth);
        if (o.rb) gl.deleteRenderbuffer(o.rb);
      }
      if (t.shadow) {
        gl.deleteFramebuffer(t.shadow.fbo);
        gl.deleteTexture(t.shadow.tex);
      }
      targets = null;
    }

    function buildTargets() {
      disposeTargets();
      const samples = maxSamples;
      const ms = msTarget(W, H, samples);
      const resolve = texTarget(W, H, false, floatOK ? gl.RGBA16F : gl.RGBA8, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
      const rw = Math.max(2, Math.floor(W * 0.5)), rh = Math.max(2, Math.floor(H * 0.5));
      const refl = texTarget(rw, rh, true, floatOK ? gl.RGBA16F : gl.RGBA8, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
      const bw = Math.max(2, Math.floor(W * 0.25)), bh = Math.max(2, Math.floor(H * 0.25));
      const bright = texTarget(bw, bh, false, floatOK ? gl.RGBA16F : gl.RGBA8, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
      const blurA = texTarget(bw, bh, false, floatOK ? gl.RGBA16F : gl.RGBA8, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
      const blurB = texTarget(bw, bh, false, floatOK ? gl.RGBA16F : gl.RGBA8, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
      const shadow = shadowTarget(2048);
      targets = { ms, resolve, refl, bright, blurA, blurB, shadow, samples };
    }

    function resize(w, h, dpr) {
      const nw = Math.max(2, Math.floor(w * dpr));
      const nh = Math.max(2, Math.floor(h * dpr));
      if (nw === W && nh === H && targets) return;
      W = nw; H = nh; DPR = dpr;
      canvas.width = W;
      canvas.height = H;
      buildTargets();
    }

    function drawSky(vpInv, camPos, env, time) {
      const p = progs.sky;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uInvViewProj, false, vpInv);
      gl.uniform3fv(p.u.uCamPos, camPos);
      gl.uniform3fv(p.u.uSunDir, env.sunDir);
      gl.uniform3fv(p.u.uSunColor, env.sunColor);
      gl.uniform3fv(p.u.uZenith, env.zenith);
      gl.uniform3fv(p.u.uMid, env.mid);
      gl.uniform3fv(p.u.uHorizon, env.horizon);
      gl.uniform3fv(p.u.uGround, env.ground);
      gl.uniform3fv(p.u.uCloudLit, env.cloudLit);
      gl.uniform3fv(p.u.uCloudDark, env.cloudDark);
      gl.uniform1f(p.u.uTime, time);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }

    function setMeshEnv(p, env, camPos, lightVP, shadowOn) {
      gl.uniform3fv(p.u.uSunDir, env.sunDir);
      gl.uniform3fv(p.u.uSunColor, env.sunColor);
      gl.uniform3fv(p.u.uSkyAmbient, env.skyAmbient);
      gl.uniform3fv(p.u.uGroundAmbient, env.groundAmbient);
      gl.uniform3fv(p.u.uFogColor, env.fogColor);
      gl.uniform3fv(p.u.uCamPos, camPos);
      gl.uniform1f(p.u.uFogDensity, env.fogDensity);
      gl.uniform1f(p.u.uShadowOn, shadowOn ? 1 : 0);
      gl.uniformMatrix4fv(p.u.uLightVP, false, lightVP);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, targets.shadow.tex);
      gl.uniform1i(p.u.uShadowMap, 1);
    }

    function drawList(list, viewProj, env, camPos, lightVP, shadowOn, opts = {}) {
      const p = progs.mesh;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uViewProj, false, viewProj);
      setMeshEnv(p, env, camPos, lightVP, shadowOn && !opts.noShadow);
      for (const it of list) {
        gl.uniformMatrix4fv(p.u.uModel, false, it.model);
        const cm = it.colorMul || [1, 1, 1, 1];
        gl.uniform4fv(p.u.uColorMul, cm);
        gl.uniform1f(p.u.uOpacity, opts.opacity !== undefined ? opts.opacity * (it.opacity !== undefined ? it.opacity : 1) : (it.opacity !== undefined ? it.opacity : 1));
        gl.uniform1f(p.u.uEmissiveMul, it.emissiveMul !== undefined ? it.emissiveMul : 1);
        gl.bindVertexArray(it.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      }
    }

    function drawGlow(list, viewProj, time) {
      if (!list.length) return;
      const p = progs.glow;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uViewProj, false, viewProj);
      gl.uniform1f(p.u.uTime, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.DEPTH_TEST);
      for (const it of list) {
        if (it.visible === false) continue;
        gl.uniformMatrix4fv(p.u.uModel, false, it.model);
        gl.uniform1f(p.u.uIntensity, it.intensity !== undefined ? it.intensity : 1);
        gl.uniform1f(p.u.uPulse, it.pulse || 0);
        gl.bindVertexArray(it.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function drawParticles(list, viewProj, view, additive) {
      if (!list.length) return;
      const n = Math.min(list.length, MAX_PARTICLES);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const q = list[i];
        const c = q.color;
        const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
        for (let v = 0; v < 6; v++) {
          const o = (i * 6 + v) * 10;
          particleData[o] = q.x; particleData[o + 1] = q.y; particleData[o + 2] = q.z;
          particleData[o + 3] = corners[v * 2]; particleData[o + 4] = corners[v * 2 + 1];
          particleData[o + 5] = c[0]; particleData[o + 6] = c[1]; particleData[o + 7] = c[2]; particleData[o + 8] = c[3];
          particleData[o + 9] = q.size;
        }
        k++;
      }
      const p = progs.particle;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uViewProj, false, viewProj);
      gl.uniform3f(p.u.uRight, view[0], view[4], view[8]);
      gl.uniform3f(p.u.uUp, view[1], view[5], view[9]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(particleVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, particleVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData.subarray(0, k * 6 * 10));
      gl.drawArrays(gl.TRIANGLES, 0, k * 6);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function fullscreen() {
      gl.bindVertexArray(emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function render(scene, cam, time) {
      if (!targets) return;
      const env = scene.env;
      const aspect = W / H;
      const view = M4.lookAt(cam.pos, cam.target, [0, 1, 0]);
      const proj = M4.perspective((cam.fov || 55) * Math.PI / 180, aspect, cam.near || 0.25, cam.far || 1800);
      const viewProj = M4.multiply(proj, view);
      const invViewProj = M4.invert(viewProj);

      // Light view-projection for the sun's shadow map.
      const focus = scene.shadowFocus || cam.target;
      const sd = env.sunDir;
      const lightEye = [focus[0] + sd[0] * 280, focus[1] + sd[1] * 280, focus[2] + sd[2] * 280];
      const lightView = M4.lookAt(lightEye, focus, [0, 1, 0]);
      const extent = scene.shadowExtent || 150;
      const lightProj = M4.ortho(-extent, extent, -extent, extent, 5, 640);
      const lightVP = M4.multiply(lightProj, lightView);

      // --- 1. Shadow depth pass ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.shadow.fbo);
      gl.viewport(0, 0, targets.shadow.size, targets.shadow.size);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(progs.depth.p);
      gl.uniformMatrix4fv(progs.depth.u.uLightVP, false, lightVP);
      for (const it of scene.opaque) {
        if (it.shadow === false) continue;
        gl.uniformMatrix4fv(progs.depth.u.uModel, false, it.model);
        gl.bindVertexArray(it.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // --- 2. Planar reflection pass (mirrored across y=0) ---
      const mirror = M4.scale(1, -1, 1);
      const reflView = M4.multiply(view, mirror);
      const reflVP = M4.multiply(proj, reflView);
      const reflInv = M4.invert(reflVP);
      const reflCam = [cam.pos[0], -cam.pos[1], cam.pos[2]];
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.refl.fbo);
      gl.viewport(0, 0, targets.refl.w, targets.refl.h);
      gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawSky(reflInv, reflCam, env, time);
      const reflOpaque = scene.opaque.filter((o) => o.reflection !== false);
      drawList(reflOpaque, reflVP, env, reflCam, lightVP, true);

      // --- 3. Main HDR scene pass ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ms.fbo);
      gl.viewport(0, 0, W, H);
      gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawSky(invViewProj, cam.pos, env, time);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      drawList(scene.opaque, viewProj, env, cam.pos, lightVP, true);

      // Water
      if (scene.water) {
        const p = progs.water;
        gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.u.uViewProj, false, viewProj);
        const waterModel = M4.translate(cam.pos[0], 0, cam.pos[2]);
        gl.uniformMatrix4fv(p.u.uModel, false, M4.multiply(waterModel, M4.scale(1900, 1, 1900)));
        gl.uniformMatrix4fv(p.u.uReflectVP, false, reflVP);
        gl.uniformMatrix4fv(p.u.uLightVP, false, lightVP);
        gl.uniform3fv(p.u.uCamPos, cam.pos);
        gl.uniform3fv(p.u.uSunDir, env.sunDir);
        gl.uniform3fv(p.u.uSunColor, env.sunColor);
        gl.uniform3fv(p.u.uDeepColor, env.waterDeep);
        gl.uniform3fv(p.u.uShallowColor, env.waterShallow);
        gl.uniform3fv(p.u.uFogColor, env.fogColor);
        gl.uniform3fv(p.u.uSkyAmbient, env.skyAmbient);
        gl.uniform1f(p.u.uTime, time);
        gl.uniform1f(p.u.uFogDensity, env.fogDensity);
        gl.uniform1f(p.u.uShadowOn, 1);
        const ws = scene.waterState;
        if (ws) {
          gl.uniform4f(p.u.uBoat, ws.boat[0], ws.boat[1], ws.boat[2], ws.boat[3]);
          gl.uniform1f(p.u.uBoatSpeed, ws.speed);
          gl.uniform4fv(p.u.uIslands, ws.islands);
        } else {
          gl.uniform4f(p.u.uBoat, 0, 0, 0, 1);
          gl.uniform1f(p.u.uBoatSpeed, 0);
          gl.uniform4fv(p.u.uIslands, new Float32Array(20));
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.refl.tex);
        gl.uniform1i(p.u.uReflection, 0);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, targets.shadow.tex);
        gl.uniform1i(p.u.uShadowMap, 2);
        gl.bindVertexArray(waterVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // Alpha foam strips over the water
      if (scene.foam && scene.foam.length) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        drawList(scene.foam, viewProj, env, cam.pos, lightVP, false);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // Additive landmarks, beams and light pillars
      drawGlow(scene.glow || [], viewProj, time);

      // Particles (foam/smoke first, then additive sparks)
      const parts = scene.particles || { alpha: [], additive: [] };
      drawParticles(parts.alpha, viewProj, view, false);
      drawParticles(parts.additive, viewProj, view, true);

      // --- 4. Resolve MSAA ---
      if (targets.samples > 0) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.resolve.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.resolve.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // --- 5. Bloom ---
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.bright.fbo);
      gl.viewport(0, 0, targets.bright.w, targets.bright.h);
      gl.useProgram(progs.bright.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, targets.resolve.tex);
      gl.uniform1i(progs.bright.u.uScene, 0);
      gl.uniform2f(progs.bright.u.uTexel, 1 / W, 1 / H);
      gl.uniform1f(progs.bright.u.uThreshold, 1.0);
      fullscreen();

      gl.useProgram(progs.blur.p);
      gl.uniform1i(progs.blur.u.uTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.blurA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, targets.bright.tex);
      gl.uniform2f(progs.blur.u.uDir, 1 / targets.bright.w, 0);
      fullscreen();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.blurB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, targets.blurA.tex);
      gl.uniform2f(progs.blur.u.uDir, 0, 1 / targets.blurA.h);
      fullscreen();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.blurA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, targets.blurB.tex);
      gl.uniform2f(progs.blur.u.uDir, 1.6 / targets.blurB.w, 0);
      fullscreen();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.blurB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, targets.blurA.tex);
      gl.uniform2f(progs.blur.u.uDir, 0, 1.6 / targets.blurA.h);
      fullscreen();

      // --- 6. Composite to the visible canvas ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      const cp = progs.composite;
      gl.useProgram(cp.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, targets.resolve.tex);
      gl.uniform1i(cp.u.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, targets.blurB.tex);
      gl.uniform1i(cp.u.uBloom, 1);
      gl.uniform1f(cp.u.uExposure, scene.exposure || 1.0);
      gl.uniform1f(cp.u.uBloomStrength, scene.bloomStrength || 0.85);
      gl.uniform1f(cp.u.uTime, time);
      fullscreen();
      gl.bindVertexArray(null);
    }

    return {
      gl,
      floatOK,
      resize,
      render,
      mesh: (builder) => builder.build(gl),
      info: () => ({ width: W, height: H, samples: targets ? targets.samples : 0, float: floatOK }),
    };
  }

  TIDE.MeshBuilder = MeshBuilder;
  TIDE.createRenderer = createRenderer;
})();
