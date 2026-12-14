// Custom GLSL shaders built following `threejs-shaders`, `threejs-materials`,
// `threejs-lighting`, and `threejs-postprocessing` guidelines:
// - 2-pass offscreen WebGLRenderTarget height/normal bake (3-scale carved botanical relief)
// - Ultra-fast per-frame matte plaster display pass (roughness 1.0, zero Fresnel/gloss,
//   grazing 45-deg key light, 2-tap directional relief shadow, mineral grain, vignette,
//   nocturnal #030303 footer crossfade, and FBM ink-bleed menu wipe)

export const reliefVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Pass 1: Single-RT Ancient Legacy 10-Chapter Height/Normal Bake (768x2816 desktop / 480x1760 mobile)
// Compact non-nested primitives + 2-octave warp so Windows Chrome ANGLE D3D11 compiles & renders in <30ms.
// Chapters (wp.y = 0 down to -9): Awakening -> Roots -> Guardian -> Craft -> Myth -> Palace -> Harvest -> Messenger -> Inscription -> Night Legacy
export const reliefBakeFragmentShader = /* glsl */ `
  uniform float uAspect;
  uniform float uOctaves;
  varying vec2 vUv;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm2(vec2 p) {
    return 0.66 * noise(p) + 0.34 * noise(p * 2.04 + vec2(1.7, -2.3));
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.0001), 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float sdSegment(vec2 p, vec2 a, vec2 b, float r1, float r2) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float len2 = max(dot(ba, ba), 0.00005);
    float t = clamp(dot(pa, ba) / len2, 0.0, 1.0);
    return length(pa - ba * t) - mix(r1, r2, t);
  }

  float sdfRelief(float d, float edgeW, float gain) {
    float mask = smoothstep(edgeW, -edgeW * 0.45, d);
    float core = sqrt(clamp(-d / max(edgeW * 3.0, 0.01), 0.0, 1.0));
    return mask * (0.30 + 0.70 * core) * gain;
  }

  // Asymmetric 5-petal rose/lotus bloom (no uniform radial stars!)
  float asymBloom(vec2 p, vec2 center, float radius, float rot, float seed, float openAmt) {
    vec2 d = p - center;
    float r = length(d);
    if (r > radius * 1.4) return 0.0;
    float wEdge = (noise(p * 7.0 + seed) - 0.5) * 0.14 * radius;
    float hAcc = 0.0;

    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float r1 = hash21(vec2(seed + 1.1, fi * 4.3));
      float r2 = hash21(vec2(seed + 3.9, fi * 7.1));
      float ang = rot + (fi / 5.0) * 6.28318 * mix(0.65, 1.0, openAmt) + (r1 - 0.5) * 0.58;
      float pLen = radius * (0.48 + 0.44 * r2);
      float pWid = pLen * (0.48 + 0.24 * r1);
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 perp = vec2(-dir.y, dir.x);
      vec2 rel = p - (center + dir * 0.04 * radius * r2);
      float u = dot(rel, dir);
      float t = u / pLen;
      if (t > -0.08 && t < 1.2) {
        float v = dot(rel, perp) - sin(clamp(t, 0.0, 1.0) * 3.14159) * (r1 - 0.5) * pWid * 0.4;
        float wT = pWid * (0.35 + 0.65 * pow(max(sin(clamp(t, 0.0, 1.0) * 3.14159), 0.001), 0.65));
        float lobe = smoothstep(pWid * 0.28, -pWid * 0.22, abs(v) - wT - wEdge) * smoothstep(-0.06, 0.16, t) * smoothstep(1.12, 0.72, t);
        float cup = 0.36 + 0.42 * smoothstep(0.35, 0.92, abs(v) / max(wT, 0.005));
        float veins = (sin(v / max(pWid, 0.01) * 16.0 + t * 3.5) * 0.5 + 0.5) * 0.08;
        hAcc = max(hAcc, lobe * (cup * (0.36 + 0.28 * (1.0 - fi * 0.12)) + veins));
      }
    }
    float budH = smoothstep(radius * 0.30, radius * 0.04, r) * (0.48 + 0.18 * sin(atan(d.y, d.x) * 2.0 + r / max(radius, 0.01) * 18.0));
    float dissolve = smoothstep(1.22, 0.30, r / radius + wEdge / max(radius, 0.01));
    return max(hAcc, budH) * dissolve;
  }

  // Sweeping dove/bird feather with asymmetric vanes, quill & delicate barbs
  float sculptedFeather(vec2 p, vec2 a, vec2 b, float width, float curve, float barbFreq, float seed) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float len2 = dot(ba, ba);
    if (len2 < 0.0001) return 0.0;
    float invLen = inversesqrt(len2);
    float t = clamp(dot(pa, ba) * invLen * invLen, 0.0, 1.0);
    vec2 dir = ba * invLen;
    vec2 perp = vec2(-dir.y, dir.x);

    float bend = sin(t * 3.14159) * curve;
    float across = dot(pa, perp) - bend;
    float asym = across > 0.0 ? 1.0 : 0.45;
    float profile = sin(pow(t, 0.72) * 3.14159) * width * asym;
    if (abs(across) > profile * 1.4) return 0.0;

    float u = across / max(profile, 0.0001);
    float vaneBody = smoothstep(1.06, 0.10, abs(u)) * smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.76, t);
    float barbCoord = t * barbFreq - abs(u) * 4.8 + seed * 3.0;
    float barbs = (sin(barbCoord * 3.14159) * 0.5 + 0.5) * 0.052 * smoothstep(0.95, 0.14, abs(u));
    float rachis = smoothstep(width * 0.065, width * 0.012, abs(across)) * 0.30 * smoothstep(1.0, 0.2, t) * smoothstep(0.0, 0.08, t);
    return max(vaneBody * 0.44 + barbs * vaneBody, rachis);
  }

  // Leaf variants: 0 = pointed lance, 1 = broad banana/cordate with parallel ribs, 2 = lobed oak
  float carvedLeaf(vec2 p, vec2 a, vec2 b, float width, float curve, float leafType, float seed) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float len2 = dot(ba, ba);
    if (len2 < 0.0001) return 0.0;
    float invLen = inversesqrt(len2);
    float t = clamp(dot(pa, ba) * invLen * invLen, 0.0, 1.0);
    vec2 dir = ba * invLen;
    vec2 perp = vec2(-dir.y, dir.x);

    float bend = sin(t * 3.14159) * curve;
    float across = dot(pa, perp) - bend;
    float prof = sin(pow(t, 0.80) * 3.14159);
    if (leafType > 0.5 && leafType < 1.5) prof = sin(pow(t, 0.62) * 3.14159);
    else if (leafType >= 1.5) prof *= 0.86 + 0.26 * sin(t * 15.0 + seed);
    float widthAt = width * prof;
    if (abs(across) > widthAt * 1.35) return 0.0;

    float u = across / max(widthAt, 0.0001);
    float body = smoothstep(1.06, 0.12, abs(u));
    float midrib = smoothstep(0.14, 0.02, abs(u)) * 0.24 * sin(t * 3.14159);
    float ribs = (leafType > 0.5 && leafType < 1.5)
      ? (sin(t * 34.0 - abs(u) * 3.0) * 0.5 + 0.5) * 0.085
      : (sin(t * 24.0 - abs(u) * 5.0) * 0.5 + 0.5) * 0.095;
    float endFade = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.82, t);
    return (body * 0.40 + midrib + ribs * body) * endFade;
  }

  float carvedStem(vec2 p, vec2 a, vec2 b, float bend, float thickness) {
    vec2 mn = min(a, b) - vec2(abs(bend) + thickness * 2.0 + 0.04);
    vec2 mx = max(a, b) + vec2(abs(bend) + thickness * 2.0 + 0.04);
    if (p.x < mn.x || p.x > mx.x || p.y < mn.y || p.y > mx.y) return 0.0;
    vec2 pa = p - a;
    vec2 ba = b - a;
    float len2 = max(dot(ba, ba), 0.0001);
    float t = clamp(dot(pa, ba) / len2, 0.0, 1.0);
    vec2 perp = vec2(-ba.y, ba.x);
    vec2 closest = a + ba * t + perp * sin(t * 3.14159) * bend;
    float dist = length(p - closest);
    float taper = smoothstep(0.0, 0.10, t) * smoothstep(1.0, 0.72, t);
    return smoothstep(thickness * 1.45, thickness * 0.12, dist) * (0.24 + 0.36 * taper);
  }

  float crescentMoon(vec2 p, vec2 c, float r) {
    float dOuter = length(p - c) - r;
    float dInner = length(p - (c + vec2(r * 0.42, r * 0.18))) - r * 0.86;
    return sdfRelief(max(dOuter, -dInner), 0.028, 0.66);
  }

  float starDiamond(vec2 p, vec2 c, float r) {
    vec2 d = abs(p - c);
    if (d.x > r || d.y > r) return 0.0;
    float sd = (d.x * d.y) / max(r, 0.001) + (d.x + d.y) * 0.35 - r * 0.42;
    return smoothstep(0.015, -0.008, sd) * 0.48;
  }

  float sculptedStag(vec2 p, vec2 origin, float scale, float flipX) {
    vec2 s = (p - origin) / max(scale, 0.01);
    s.x *= flipX;
    if (length(s) > 1.35) return 0.0;

    float torso = sdSegment(s, vec2(-0.34, -0.06), vec2(0.12, 0.04), 0.10, 0.145);
    float neck = sdSegment(s, vec2(0.08, 0.03), vec2(0.26, 0.30), 0.10, 0.068);
    float head = sdSegment(s, vec2(0.24, 0.30), vec2(0.42, 0.24), 0.062, 0.026);
    float ear = sdSegment(s, vec2(0.22, 0.33), vec2(0.15, 0.42), 0.024, 0.008);
    float fLeg = sdSegment(s, vec2(0.10, -0.04), vec2(0.28, -0.34), 0.044, 0.018);
    float fLeg2 = sdSegment(s, vec2(0.04, -0.05), vec2(0.02, -0.38), 0.040, 0.017);
    float hLeg = sdSegment(s, vec2(-0.32, -0.06), vec2(-0.56, -0.34), 0.056, 0.019);
    float dBody = smin(torso, neck, 0.06);
    dBody = smin(dBody, head, 0.035);
    dBody = min(dBody, ear);
    dBody = smin(dBody, fLeg, 0.04);
    dBody = smin(dBody, fLeg2, 0.04);
    dBody = smin(dBody, hLeg, 0.05);

    float aMain = sdSegment(s, vec2(0.25, 0.34), vec2(0.02, 0.62), 0.018, 0.009);
    float aBeam2 = sdSegment(s, vec2(0.02, 0.62), vec2(-0.18, 0.72), 0.012, 0.006);
    float aBrow = sdSegment(s, vec2(0.21, 0.40), vec2(0.35, 0.49), 0.012, 0.005);
    float aTrez = sdSegment(s, vec2(0.11, 0.51), vec2(0.22, 0.65), 0.012, 0.005);
    float aCrown = sdSegment(s, vec2(0.02, 0.62), vec2(0.04, 0.77), 0.011, 0.005);
    float dAntler = min(aMain, min(aBeam2, min(aBrow, min(aTrez, aCrown))));

    float grass = 0.0;
    grass = max(grass, carvedLeaf(p, origin + vec2(-0.32, -0.36) * scale, origin + vec2(-0.42, -0.08) * scale, 0.035 * scale, 0.03 * scale, 0.0, 1.1));
    grass = max(grass, carvedLeaf(p, origin + vec2(0.02, -0.38) * scale, origin + vec2(0.14, -0.10) * scale, 0.035 * scale, -0.02 * scale, 0.0, 2.2));
    grass = max(grass, carvedLeaf(p, origin + vec2(0.34, -0.36) * scale, origin + vec2(0.46, -0.08) * scale, 0.035 * scale, 0.03 * scale, 0.0, 3.3));

    float dAll = smin(dBody, dAntler, 0.02);
    float dissolve = smoothstep(1.22, 0.42, length(s * vec2(0.9, 1.12)));
    return max(sdfRelief(dAll, 0.042, 0.86) * dissolve, grass);
  }

  float sculptedPeacockEye(vec2 p, vec2 origin, float radius, float rot, float seed) {
    vec2 d = p - origin;
    float r = length(d);
    if (r > radius * 1.55) return 0.0;
    float cs = cos(rot);
    float sn = sin(rot);
    vec2 q = mat2(cs, -sn, sn, cs) * d;
    float eDist = length(vec2(q.x * 1.15, q.y * 0.85)) / radius;
    float ang = atan(q.y, q.x);
    float barbs = (0.5 + 0.5 * sin(ang * 32.0 + eDist * 8.0 + seed)) * smoothstep(1.35, 0.42, eDist) * smoothstep(0.32, 0.72, eDist);
    float outerRim = smoothstep(0.09, 0.015, abs(eDist - 0.62)) * 0.34;
    float iris = smoothstep(0.36, 0.12, length((q - vec2(0.0, 0.03 * radius)) * vec2(1.2, 0.95)) / radius) * 0.64;
    float quill = carvedStem(p, origin - vec2(sin(rot), cos(rot)) * radius * 0.95, origin, 0.04 * radius, 0.014 * radius);
    return max(max(barbs * 0.48, outerRim), max(iris, quill));
  }

  float sculptedDragonfly(vec2 p, vec2 origin, float scale, float rot) {
    vec2 d = p - origin;
    if (length(d) > scale * 1.4) return 0.0;
    float cs = cos(rot);
    float sn = sin(rot);
    vec2 s = (mat2(cs, -sn, sn, cs) * d) / max(scale, 0.01);

    float dBody = sdSegment(s, vec2(-0.72, -0.02), vec2(0.24, 0.0), 0.016, 0.044);
    float dHead = length(s - vec2(0.29, 0.0)) - 0.055;
    float seg = 1.0 - smoothstep(0.12, 0.0, abs(fract(s.x * 11.0) - 0.5)) * 0.24 * step(s.x, 0.05);
    float bodyH = sdfRelief(min(dBody, dHead), 0.025, 0.78) * seg;

    float wingH = 0.0;
    for (int side = -1; side <= 1; side += 2) {
      float fs = float(side);
      vec2 fDir = normalize(vec2(-0.18, fs * 0.96));
      vec2 fPerp = vec2(-fDir.y, fDir.x);
      vec2 rf = s - vec2(0.09, fs * 0.03);
      float fu = dot(rf, fDir) / 0.82;
      float fv = dot(rf, fPerp);
      if (fu > -0.04 && fu < 1.10) {
        float wF = 0.145 * sin(pow(clamp(fu, 0.0, 1.0), 0.65) * 3.14159);
        float memF = smoothstep(wF + 0.025, wF - 0.02, abs(fv));
        float netF = max(smoothstep(0.08, 0.0, abs(fract(fu * 16.0 + fv * 8.0) - 0.5)), smoothstep(0.09, 0.0, abs(fract(fv * 28.0) - 0.5)));
        wingH = max(wingH, memF * (0.16 + 0.28 * netF));
      }
      vec2 hDir = normalize(vec2(-0.56, fs * 0.82));
      vec2 hPerp = vec2(-hDir.y, hDir.x);
      vec2 rh = s - vec2(0.02, fs * 0.025);
      float hu = dot(rh, hDir) / 0.68;
      float hv = dot(rh, hPerp);
      if (hu > -0.04 && hu < 1.10) {
        float wH = 0.135 * sin(pow(clamp(hu, 0.0, 1.0), 0.60) * 3.14159);
        float memH = smoothstep(wH + 0.025, wH - 0.02, abs(hv));
        float netH = max(smoothstep(0.08, 0.0, abs(fract(hu * 14.0 - hv * 6.0) - 0.5)), smoothstep(0.09, 0.0, abs(fract(hv * 26.0) - 0.5)));
        wingH = max(wingH, memH * (0.14 + 0.26 * netH));
      }
    }
    return max(bodyH, wingH);
  }

  float sculptedBird(vec2 p, vec2 c, float scale, float tilt) {
    vec2 d = (p - c) / max(scale, 0.01);
    if (length(d) > 1.3) return 0.0;
    float cs = cos(tilt);
    float sn = sin(tilt);
    d = mat2(cs, -sn, sn, cs) * d;
    float wing = abs(d.y - sin(abs(d.x) * 2.4) * 0.26);
    float wingEnv = smoothstep(0.95, 0.05, abs(d.x)) * 0.14 * (1.0 - abs(d.x) * 0.55);
    float wH = smoothstep(wingEnv + 0.03, wingEnv * 0.2, wing) * smoothstep(1.0, 0.72, abs(d.x)) * 0.52;
    float body = sdfRelief(sdSegment(d, vec2(0.0, -0.16), vec2(0.0, 0.18), 0.035, 0.015), 0.025, 0.58);
    return max(wH, body);
  }

  // O(1) tiled near-detail scatter so no ~200px patch of the wall is ever empty
  float nearScatter(vec2 q, float sx) {
    vec2 grid = vec2(q.x / max(0.30 * sx, 0.14), q.y * 3.4);
    vec2 cid = floor(grid);
    vec2 cf = fract(grid) - 0.5;

    float h1 = hash21(cid + vec2(1.3, 4.7));
    float h2 = hash21(cid + vec2(7.1, 2.9));
    float h3 = hash21(cid + vec2(3.7, 9.2));
    float h4 = hash21(cid + vec2(8.5, 5.1));

    vec2 off = vec2(h1 - 0.5, h2 - 0.5) * 0.28;
    vec2 p = cf - off;
    float r = length(p);
    if (r > 0.38) return 0.0;

    float ang = h3 * 6.28318;
    float cs = cos(ang);
    float sn = sin(ang);
    vec2 lp = (mat2(cs, -sn, sn, cs) * p) / (0.68 + 0.52 * h4);
    float cellMask = smoothstep(0.38, 0.24, r);

    float kind = h4;
    float v = 0.0;
    if (kind < 0.28) {
      // Half-emerged organic leaf with midrib
      float w = 0.12 * sin(clamp((lp.x + 0.18) / 0.36, 0.0, 1.0) * 3.14159);
      float body = smoothstep(w + 0.03, max(0.0, w - 0.02), abs(lp.y)) * step(abs(lp.x), 0.19);
      float rib = smoothstep(0.025, 0.005, abs(lp.y)) * step(abs(lp.x), 0.16) * 0.14;
      v = (body * 0.28 + rib);
    } else if (kind < 0.52) {
      // Trio of small carved berries / water droplets
      float d1 = length(lp - vec2(0.0, 0.06)) - 0.065;
      float d2 = length(lp - vec2(-0.07, -0.05)) - 0.055;
      float d3 = length(lp - vec2(0.07, -0.04)) - 0.050;
      float dMin = min(d1, min(d2, d3));
      v = smoothstep(0.025, -0.02, dMin) * 0.34;
    } else if (kind < 0.74) {
      // Mini asymmetric flower bud / ripple ring
      float dRing = abs(length(lp) - 0.12) - 0.014;
      float bud = smoothstep(0.07, 0.01, length(lp - vec2(0.03, 0.0))) * 0.32;
      v = max(smoothstep(0.025, -0.005, dRing) * 0.22, bud);
    } else if (kind < 0.88) {
      // Mini soaring silhouette bird / chevron wing
      float wv = abs(lp.y - sin(abs(lp.x) * 8.0) * 0.05);
      v = smoothstep(0.032, 0.008, wv) * smoothstep(0.20, 0.04, abs(lp.x)) * 0.32;
    } else {
      // Faceted celestial diamond / rune glyph notch
      vec2 ad = abs(lp);
      float dia = (ad.x * ad.y) * 14.0 + (ad.x + ad.y) * 0.5 - 0.09;
      v = smoothstep(0.025, -0.01, dia) * 0.30;
    }
    return v * cellMask;
  }

  // World Y spans +1.0 down to -10.0 across 10 legacy chapters (cy = 0 down to -9)
  vec2 evalWall(vec2 wp) {
    float warp = fbm2(wp * 2.0);
    vec2 q = wp + vec2(warp * 0.038, -warp * 0.028);
    float sx = mix(0.42, 1.0, smoothstep(0.45, 1.30, uAspect));

    // LAYER 0 (Far continuous mural backdrop — 100% viewport coverage, zero blank patches)
    float ridge1 = sin(q.x * 2.2 + sin(q.y * 1.4) * 0.8 + 0.5);
    float ridge2 = cos(q.x * 3.6 - cos(q.y * 1.9) * 0.7);
    float farHorizon = (0.5 + 0.5 * ridge1) * 0.14 + smoothstep(0.08, 0.0, abs(fract(q.y * 0.75 + ridge1 * 0.12) - 0.5)) * 0.10;
    float streamFlow = smoothstep(0.24, 0.0, abs(fract((q.x * 1.2 + q.y * 0.45 + ridge2 * 0.18) * 1.8) - 0.5)) * 0.11;
    float farWall = farHorizon + streamFlow;

    // Continuous braided connector vines weaving across ALL chapter boundaries
    float xL = (-0.54 + 0.15 * sin(wp.y * 1.35 + 1.1)) * sx;
    float xR = (0.52 + 0.15 * cos(wp.y * 1.25 - 0.7)) * sx;
    float dVL = abs(wp.x - xL);
    float dVR = abs(wp.x - xR);
    float vineConnectors = max(smoothstep(0.018, 0.004, dVL), smoothstep(0.018, 0.004, dVR)) * 0.36;

    // NEAR LAYER (O(1) jittered scattered details in every ~200px patch)
    float nearTiny = nearScatter(q, sx);

    float h = max(farWall, max(vineConnectors, nearTiny));

    // 0. HERO — "The Awakening": Sweeping Wing Feathers, Rising Sun Disc, Corner Blossoms & Birds
    if (wp.y > -0.92) {
      vec2 c0 = vec2(0.0, 0.0);
      float sunD = length(q - (c0 + vec2(0.44 * sx, 0.18)));
      float sunDisc = smoothstep(0.32, 0.14, sunD) * 0.40;
      float sunRays = smoothstep(0.62, 0.22, sunD) * (0.5 + 0.5 * sin(atan(q.y - (c0.y + 0.18), q.x - (c0.x + 0.44 * sx)) * 18.0)) * 0.18;
      float f1 = sculptedFeather(q, c0 + vec2(-0.04 * sx, 0.40), c0 + vec2(0.56 * sx, 0.02), 0.16, 0.08, 108.0, 1.3) * 1.18;
      float f2 = sculptedFeather(q, c0 + vec2(0.20 * sx, 0.46), c0 + vec2(0.78 * sx, 0.08), 0.15, 0.07, 114.0, 2.7) * 1.15;
      float f3 = sculptedFeather(q, c0 + vec2(0.22 * sx, -0.14), c0 + vec2(0.80 * sx, -0.44), 0.14, -0.07, 112.0, 4.1) * 1.15;
      float f4 = sculptedFeather(q, c0 + vec2(-0.74 * sx, 0.14), c0 + vec2(-0.24 * sx, 0.46), 0.14, 0.06, 98.0, 6.2);
      float b1 = asymBloom(q, c0 + vec2(-0.66 * sx, 0.36), 0.28, 0.4, 2.1, 0.85);
      float b2 = asymBloom(q, c0 + vec2(0.44 * sx, -0.08), 0.25, -0.8, 5.4, 0.72);
      float b3 = asymBloom(q, c0 + vec2(0.68 * sx, -0.38), 0.24, 1.2, 7.8, 0.78);
      float b4 = asymBloom(q, c0 + vec2(-0.62 * sx, -0.38), 0.22, -0.4, 9.1, 0.65);
      float bird = sculptedBird(q, c0 + vec2(0.14 * sx, 0.34), 0.16, -0.18);
      float heroMid = max(sunDisc + sunRays, max(max(f1, max(f2, max(f3, f4))), max(max(b1, b2), max(b3, max(b4, bird)))));
      float quietH = (wp.y < 0.06 && wp.x < 0.04) ? mix(0.24, 1.0, smoothstep(-0.44, 0.06, wp.x)) : 1.0;
      h = max(h, heroMid * quietH);
    }

    // 1. ABOUT — "The Roots": Gnarled Tree Roots, Branches, Leaves, Buds + Double Fluted Pillars
    if (abs(wp.y + 1.0) < 0.90) {
      vec2 c1 = vec2(0.0, -1.0);
      float root1 = carvedStem(q, c1 + vec2(-0.78 * sx, -0.44), c1 + vec2(0.46 * sx, 0.40), 0.14, 0.022);
      float root2 = carvedStem(q, c1 + vec2(-0.34 * sx, -0.18), c1 + vec2(-0.68 * sx, 0.38), -0.10, 0.015);
      float root3 = carvedStem(q, c1 + vec2(0.05 * sx, 0.08), c1 + vec2(0.52 * sx, -0.36), 0.11, 0.015);
      float lf1 = carvedLeaf(q, c1 + vec2(-0.60 * sx, 0.10), c1 + vec2(-0.24 * sx, 0.36), 0.10, 0.04, 0.0, 1.4);
      float lf2 = carvedLeaf(q, c1 + vec2(0.24 * sx, 0.14), c1 + vec2(0.58 * sx, 0.38), 0.11, -0.04, 2.0, 3.2);
      float lf3 = carvedLeaf(q, c1 + vec2(-0.44 * sx, -0.36), c1 + vec2(-0.14 * sx, -0.16), 0.09, 0.03, 2.0, 6.4);
      float bud1 = asymBloom(q, c1 + vec2(-0.56 * sx, 0.30), 0.19, 1.1, 4.7, 0.35);
      float bud2 = asymBloom(q, c1 + vec2(0.54 * sx, -0.30), 0.18, -0.7, 8.2, 0.42);
      float colR = (0.45 + 0.55 * abs(sin((q.x - 0.68 * sx) * 44.0))) * smoothstep(0.22 * sx, 0.04 * sx, abs(q.x - 0.68 * sx)) * smoothstep(0.54, 0.16, abs(q.y - c1.y)) * 0.65;
      float colL = (0.45 + 0.55 * abs(sin((q.x + 0.72 * sx) * 44.0))) * smoothstep(0.20 * sx, 0.04 * sx, abs(q.x + 0.72 * sx)) * smoothstep(0.54, 0.16, abs(q.y - c1.y)) * 0.52;
      float mid1 = max(max(root1, max(root2, root3)), max(max(lf1, max(lf2, lf3)), max(max(bud1, bud2), max(colR, colL))));
      float quietA = mix(0.42, 1.0, smoothstep(0.14 * sx, 0.42 * sx, abs(wp.x)));
      h = max(h, mid1 * quietA);
    }

    // 2. PROJECT 1 WelfareX — "The Guardian": Bounding Stag + Antlers + Grasses + Forest Edge
    if (abs(wp.y + 2.0) < 0.90) {
      vec2 c2 = vec2(0.0, -2.0);
      float stag = sculptedStag(q, c2 + vec2(0.46 * sx, -0.02), mix(0.36, 0.48, sx), -1.0);
      float grassL = carvedLeaf(q, c2 + vec2(-0.70 * sx, -0.40), c2 + vec2(-0.48 * sx, 0.08), 0.06, 0.05, 0.0, 5.1);
      float trunkL = carvedStem(q, c2 + vec2(-0.74 * sx, -0.44), c2 + vec2(-0.62 * sx, 0.42), 0.07, 0.026);
      float limbL = carvedStem(q, c2 + vec2(-0.70 * sx, 0.08), c2 + vec2(-0.36 * sx, 0.36), 0.06, 0.015);
      float leafTop = carvedLeaf(q, c2 + vec2(0.10 * sx, 0.32), c2 + vec2(0.46 * sx, 0.44), 0.09, 0.04, 2.0, 2.3);
      h = max(h, max(stag, max(max(grassL, trunkL), max(limbL, leafTop))));
    }

    // 3. PROJECT 2 ZEURALABZ — "The Craft": Compass Arcs, Arches & Tile Lattice
    if (abs(wp.y + 3.0) < 0.90) {
      vec2 c3 = vec2(0.0, -3.0);
      vec2 gP = q - (c3 + vec2(-0.38 * sx, 0.06));
      float gr = length(gP);
      float compass = max(smoothstep(0.022, 0.0, abs(gr - 0.34 * sx)), smoothstep(0.016, 0.0, abs(gr - 0.21 * sx))) * 0.58;
      float arch1 = smoothstep(0.022, 0.0, abs(length(vec2(abs(gP.x) - 0.10 * sx, gP.y + 0.08)) - 0.24 * sx)) * step(-0.24, gP.y) * 0.54;
      vec2 tP = q - (c3 + vec2(-0.56 * sx, -0.22));
      vec2 tCell = abs(fract(tP * 7.5) - 0.5);
      float tileEdge = smoothstep(0.42, 0.28, max(tCell.x, tCell.y)) * smoothstep(0.38 * sx, 0.10 * sx, length(tP));
      vec2 tPR = q - (c3 + vec2(0.68 * sx, 0.26));
      vec2 tCellR = abs(fract(tPR * 6.5) - 0.5);
      float tileR = smoothstep(0.42, 0.28, max(tCellR.x, tCellR.y)) * smoothstep(0.30 * sx, 0.08 * sx, length(tPR));
      h = max(h, max(compass, max(arch1, max(tileEdge, tileR) * 0.52)));
    }

    // 4. PROJECT 3 Chaos — "The Myth": Peacock Eyes, Cosmic Waves, Crescent & Stars
    if (abs(wp.y + 4.0) < 0.90) {
      vec2 c4 = vec2(0.0, -4.0);
      float eye1 = sculptedPeacockEye(q, c4 + vec2(-0.42 * sx, 0.16), 0.23, 0.28, 1.5);
      float eye2 = sculptedPeacockEye(q, c4 + vec2(-0.62 * sx, -0.06), 0.19, -0.35, 3.8);
      float eye3 = sculptedPeacockEye(q, c4 + vec2(0.66 * sx, -0.24), 0.18, 0.52, 6.1);
      vec2 sp = q - (c4 + vec2(-0.26 * sx, 0.26));
      float sr = length(sp);
      float wave = (0.5 + 0.5 * sin(sr * 26.0 - atan(sp.y, sp.x) * 3.0)) * smoothstep(0.46, 0.08, sr) * 0.44;
      float moon = crescentMoon(q, c4 + vec2(-0.18 * sx, 0.30), 0.11);
      float stars = max(starDiamond(q, c4 + vec2(-0.64 * sx, 0.34), 0.055), max(starDiamond(q, c4 + vec2(0.66 * sx, 0.28), 0.055), starDiamond(q, c4 + vec2(-0.12 * sx, -0.34), 0.048)));
      h = max(h, max(max(eye1, max(eye2, eye3)), max(wave, max(moon, stars))));
    }

    // 5. PROJECT 4 Aurelia — "The Palace": Archways, Onion Dome, Palm Fronds & Lanterns
    if (abs(wp.y + 5.0) < 0.90) {
      vec2 c5 = vec2(0.0, -5.0);
      vec2 pP = q - (c5 + vec2(0.46 * sx, -0.02));
      float dome = smoothstep(0.24 * sx, 0.12 * sx, length(vec2(pP.x * 1.15, pP.y - 0.16))) * step(0.08, pP.y) * 0.62;
      float portal = smoothstep(0.024, 0.0, abs(abs(pP.x) - 0.16 * sx)) * step(abs(pP.y + 0.06), 0.18) * 0.54;
      float archTop = smoothstep(0.024, 0.0, abs(length(pP - vec2(0.0, 0.04)) - 0.16 * sx)) * step(0.04, pP.y) * 0.54;
      float lantern = sdfRelief(length(vec2((pP.x) * 1.3, pP.y + 0.04)) - 0.065, 0.025, 0.66);
      float lCord = carvedStem(pP, vec2(0.0, 0.20), vec2(0.0, 0.0), 0.0, 0.008);
      float palm1 = carvedLeaf(q, c5 + vec2(0.24 * sx, -0.36), c5 + vec2(0.70 * sx, 0.26), 0.13, 0.07, 1.0, 2.5);
      float palm2 = carvedLeaf(q, c5 + vec2(-0.74 * sx, -0.30), c5 + vec2(-0.42 * sx, 0.34), 0.12, -0.06, 1.0, 4.9);
      h = max(h, max(max(dome, max(portal, archTop)), max(max(palm1, palm2), max(lantern, lCord))));
    }

    // 6. PROJECT 5 Kitchen — "The Harvest": Lotus, Ripples, Banana Leaves & Grain Sheaves
    if (abs(wp.y + 6.0) < 0.90) {
      vec2 c6 = vec2(0.0, -6.0);
      float banana = carvedLeaf(q, c6 + vec2(-0.72 * sx, -0.28), c6 + vec2(-0.20 * sx, 0.36), 0.16, 0.07, 1.0, 4.1);
      float bananaR = carvedLeaf(q, c6 + vec2(0.72 * sx, -0.32), c6 + vec2(0.44 * sx, 0.28), 0.13, -0.05, 1.0, 7.3);
      vec2 lPos = c6 + vec2(-0.34 * sx, 0.16);
      float lr = length(q - lPos);
      float ripples = (0.5 + 0.5 * sin(lr * 36.0)) * smoothstep(0.46, 0.10, lr) * 0.34;
      float lotus = asymBloom(q, lPos, 0.22, 0.5, 6.3, 0.90) * 1.15;
      float sheaf = sculptedFeather(q, c6 + vec2(-0.62 * sx, 0.34), c6 + vec2(-0.46 * sx, -0.28), 0.10, -0.05, 28.0, 5.2);
      h = max(h, max(max(banana, bananaR), max(ripples, max(lotus, sheaf))));
    }

    // 7. PROJECT 6 AutoFilter — "The Messenger": Dragonfly, Soaring Birds & Wind Swirls
    if (abs(wp.y + 7.0) < 0.90) {
      vec2 c7 = vec2(0.0, -7.0);
      float df = sculptedDragonfly(q, c7 + vec2(0.44 * sx, 0.04), mix(0.32, 0.44, sx), 0.38);
      float b1 = sculptedBird(q, c7 + vec2(0.52 * sx, 0.30), 0.20, -0.20);
      float b2 = sculptedBird(q, c7 + vec2(0.30 * sx, -0.26), 0.15, -0.14);
      float b3 = sculptedBird(q, c7 + vec2(-0.62 * sx, 0.32), 0.17, 0.22);
      float wind = carvedStem(q, c7 + vec2(-0.66 * sx, -0.26), c7 + vec2(0.74 * sx, 0.18), 0.15, 0.013);
      h = max(h, max(max(df, wind), max(b1, max(b2, b3))));
    }

    // 8. SKILLS — "The Inscription": Carved Lintel Bands + Abstract Rune Marks + Vine Weave
    if (abs(wp.y + 8.0) < 0.90) {
      vec2 c8 = vec2(0.0, -8.0);
      float bandIdx = floor((q.y - c8.y + 0.5) * 4.5);
      float inBand = smoothstep(0.16, 0.06, abs(fract((q.y - c8.y + 0.5) * 4.5) - 0.5)) * smoothstep(0.50, 0.18, abs(q.y - c8.y));
      float cellX = floor(q.x * 16.0);
      float gType = hash21(vec2(cellX, bandIdx + 7.0));
      float lx = fract(q.x * 16.0) - 0.5;
      float glyph = (gType > 0.30) ? smoothstep(0.20, 0.05, abs(lx)) * (gType > 0.65 ? 1.0 : step(0.14, abs(fract((q.y - c8.y) * 9.0) - 0.5))) : 0.0;
      float bandMargin = smoothstep(0.16 * sx, 0.38 * sx, abs(q.x));
      float insc = max(inBand * 0.28, inBand * glyph * 0.64) * bandMargin;
      float vineL = carvedStem(q, c8 + vec2(-0.68 * sx, -0.44), c8 + vec2(-0.40 * sx, 0.44), 0.09, 0.016);
      float vineR = carvedStem(q, c8 + vec2(0.68 * sx, -0.44), c8 + vec2(0.40 * sx, 0.44), -0.09, 0.016);
      h = max(h, max(insc, max(vineL, vineR)));
    }

    // 9. FOOTER DARK — "The Night Legacy": Nocturnal Blooms, Crescent & Constellations (4 corners filled)
    if (wp.y < -8.08) {
      vec2 c9 = vec2(0.0, -9.0);
      float f1 = asymBloom(q, c9 + vec2(-0.48 * sx, 0.18), 0.35, 0.3, 6.2, 0.90);
      float f2 = asymBloom(q, c9 + vec2(0.50 * sx, 0.18), 0.33, -1.1, 8.4, 0.85);
      float f3 = asymBloom(q, c9 + vec2(0.26 * sx, -0.32), 0.27, 1.5, 4.9, 0.72);
      float f4 = asymBloom(q, c9 + vec2(-0.56 * sx, -0.28), 0.28, -0.6, 2.3, 0.80);
      float moon = crescentMoon(q, c9 + vec2(-0.22 * sx, 0.34), 0.12);
      float cPts = max(starDiamond(q, c9 + vec2(0.22 * sx, 0.32), 0.048), max(starDiamond(q, c9 + vec2(0.36 * sx, 0.18), 0.042), starDiamond(q, c9 + vec2(0.10 * sx, 0.20), 0.042)));
      float cLine = carvedStem(q, c9 + vec2(0.10 * sx, 0.20), c9 + vec2(0.36 * sx, 0.18), 0.0, 0.005);
      float mid9 = max(max(f1, max(f2, max(f3, f4))), max(moon, max(cPts, cLine)));
      float quietF = mix(0.36, 1.0, smoothstep(0.14 * sx, 0.38 * sx, abs(wp.x)));
      h = max(h, mid9 * quietF);
    }

    // Continuous Red Story Thread weaving through every chapter & around centered typography
    float heroBias = smoothstep(-0.8, 0.1, wp.y) * 0.16 * sx;
    float footerBias = smoothstep(-7.2, -8.8, wp.y) * -0.34 * sx;
    float pathX = (0.24 * sin(wp.y * 1.15 + 0.35) + 0.12 * cos(wp.y * 2.25 - 0.8)) * sx + heroBias + footerBias;
    float dSlope = (0.24 * 1.15 * cos(wp.y * 1.15 + 0.35) - 0.12 * 2.25 * sin(wp.y * 2.25 - 0.8)) * sx;
    float perpDist = abs(wp.x - pathX) * inversesqrt(1.0 + dSlope * dSlope);
    float thread = smoothstep(0.0068, 0.0014, perpDist) * smoothstep(0.65, 0.35, wp.y) * smoothstep(-9.65, -9.35, wp.y);

    // Fine mineral stucco detail on carved ridges
    float grain = (fbm2(wp * 13.0) - 0.5) * 0.036 * smoothstep(0.03, 0.40, h);
    float finalH = clamp(h + grain, 0.0, 1.0);
    return vec2(finalH, clamp(thread, 0.0, 1.0));
  }

  void main() {
    vec2 wp = vec2((vUv.x - 0.5) * uAspect, 1.0 - (1.0 - vUv.y) * 11.0);
    float eps = 0.0034;

    vec2 c = evalWall(wp);
    float hx = evalWall(wp + vec2(eps, 0.0)).x - c.x;
    float hy = evalWall(wp + vec2(0.0, eps)).x - c.x;

    vec2 slope = clamp(vec2(-hx, -hy) * 19.0, -1.0, 1.0);
    gl_FragColor = vec4(c.x, slope.x * 0.5 + 0.5, slope.y * 0.5 + 0.5, c.y);
  }
`;

// Pass 2: Half-resolution ping-pong Fluid Trail Mask FBO (R=mask, GB=velocity, A=fresh wet flow)
export const maskTrailFragmentShader = /* glsl */ `
  uniform sampler2D uPrevMask;
  uniform float uDt;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uPrevBrushUv;
  uniform vec2 uBrushUv;
  uniform vec2 uBrushVel;       // Normalized cursor splat velocity (-1..1)
  uniform float uBrushStrength;
  uniform float uBrushRadiusPx;
  uniform float uDwellScale;
  uniform float uScrollStamp;
  uniform float uScrollUvDelta;
  uniform float uZonePos;

  varying vec2 vUv;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  vec2 curlField(vec2 p) {
    float e = 0.04;
    float n1 = fbm(p + vec2(0.0, e));
    float n2 = fbm(p - vec2(0.0, e));
    float n3 = fbm(p + vec2(e, 0.0));
    float n4 = fbm(p - vec2(e, 0.0));
    return vec2((n1 - n2), -(n3 - n4)) / (2.0 * e);
  }

  void main() {
    vec2 scrollShift = vec2(0.0, uScrollUvDelta);
    vec2 curPrevUv = vUv - scrollShift;
    float inBounds = step(0.001, curPrevUv.y) * step(curPrevUv.y, 0.999);
    vec4 prevTex = texture(uPrevMask, clamp(curPrevUv, 0.001, 0.999)) * inBounds;

    vec2 prevVel = prevTex.gb * 2.0 - 1.0;
    vec2 curl = curlField(vec2(vUv.x * 3.2, (vUv.y + uZonePos * 0.7) * 3.2) + vec2(uTime * 0.06, -uTime * 0.08));

    // Ambient downward river current + scroll feed + curl eddy turbulence
    vec2 flowVel = prevVel * exp(-uDt / 0.65) + curl * (0.95 * uDt);
    flowVel.y -= (0.015 + clamp(abs(uScrollStamp) * 0.25 + max(0.0, uScrollUvDelta * 3.0), 0.0, 0.45) * 0.16) * uDt * 4.0;

    // Continuous capsule stamp along cursor path
    vec2 pPx = vUv * uResolution;
    vec2 aPx = uPrevBrushUv * uResolution;
    vec2 bPx = uBrushUv * uResolution;
    vec2 ab = bPx - aPx;
    float abLen2 = max(dot(ab, ab), 0.0001);
    float segT = clamp(dot(pPx - aPx, ab) / abLen2, 0.0, 1.0);
    vec2 dPx = pPx - (aPx + ab * segT);

    float edgeNoise = fbm(vUv * 5.0 + vec2(uTime * 0.16, -uTime * 0.13));
    float ang = atan(dPx.y, dPx.x);
    float warpScale = 0.78 + 0.36 * edgeNoise + 0.12 * sin(ang * 3.0 + edgeNoise * 4.2);
    float dist = length(dPx) / max(uBrushRadiusPx * uDwellScale * warpScale, 1.0);
    float brush = smoothstep(1.0, 0.08, dist);

    // Splat cursor direction & speed into velocity field
    flowVel += uBrushVel * brush * min(1.0, uDt * 18.0);
    flowVel = clamp(flowVel, vec2(-1.0), vec2(1.0));

    // Semi-Lagrangian advection + light diffusion on liquid mask ONLY (carving texture stays razor sharp)
    vec2 backUv = vUv - scrollShift - flowVel * uDt * 0.26;
    float advIn = step(0.001, backUv.y) * step(backUv.y, 0.999);
    vec2 dTex = 1.6 / max(uResolution * 0.5, vec2(1.0));
    float mC = texture(uPrevMask, clamp(backUv, 0.001, 0.999)).r;
    float mL = texture(uPrevMask, clamp(backUv - vec2(dTex.x, 0.0), 0.001, 0.999)).r;
    float mR = texture(uPrevMask, clamp(backUv + vec2(dTex.x, 0.0), 0.001, 0.999)).r;
    float mD = texture(uPrevMask, clamp(backUv - vec2(0.0, dTex.y), 0.001, 0.999)).r;
    float mU = texture(uPrevMask, clamp(backUv + vec2(0.0, dTex.y), 0.001, 0.999)).r;
    float advMask = mix(mC, 0.25 * (mL + mR + mD + mU), 0.26) * advIn;
    float advFresh = texture(uPrevMask, clamp(backUv, 0.001, 0.999)).a * advIn;

    // Preserve fast timing: ~150ms arrival (tau 0.055s), ~1.0s fade (tau 0.45s)
    float decayedMask = advMask * exp(-uDt / 0.45);
    float decayedFresh = advFresh * exp(-uDt / 0.34);

    float attackRate = 1.0 - exp(-uDt / 0.042);
    float withBrush = mix(decayedMask, max(decayedMask, brush * uBrushStrength), attackRate * step(0.001, brush * uBrushStrength));

    // Scroll band hint along viewport center
    float bandNoise = fbm(vec2(vUv.x * 3.8 + uTime * 0.12, vUv.y * 2.6));
    float bandDist = abs(vUv.y - 0.5) / (0.28 * (0.82 + 0.34 * bandNoise));
    float scrollBand = smoothstep(1.0, 0.15, bandDist) * uScrollStamp * 0.42 * min(1.0, uDt * 10.0);

    float nextMask = clamp(max(withBrush, decayedMask) + scrollBand, 0.0, 1.0);
    float nextFresh = clamp(max(decayedFresh, brush * uBrushStrength * 0.9 + scrollBand * 0.5), 0.0, 1.0);

    gl_FragColor = vec4(nextMask, flowVel.x * 0.5 + 0.5, flowVel.y * 0.5 + 0.5, nextFresh);
  }
`;

// Pass 3: Sharp Matte Plaster Display Pass + Advected Fluid Mask Edge + Ripples + Ambient Curl Under Ice
export const reliefDisplayFragmentShader = /* glsl */ `
  uniform sampler2D uReliefMap;
  uniform sampler2D uMaskMap;
  uniform float uUseMask;
  uniform float uTime;
  uniform float uZonePos;
  uniform float uDarkness;
  uniform float uMenuWipe;
  uniform vec2 uMouse;
  uniform vec2 uResolution;
  uniform float uReducedMotion;
  uniform vec2 uRippleUv0;
  uniform float uRippleAge0;
  uniform float uRippleAmp0;
  uniform vec2 uRippleUv1;
  uniform float uRippleAge1;
  uniform float uRippleAmp1;

  varying vec2 vUv;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  vec3 evalRipple(vec2 uv, vec2 rUv, float age, float amp) {
    if (amp <= 0.002 || age > 1.35) return vec3(0.0);
    vec2 dPx = (uv - rUv) * uResolution;
    float distPx = length(dPx);
    if (distPx > 420.0) return vec3(0.0);
    // Wavelength ~76px, wavefront expands gently (~320 px/s), ~1.2s smooth decay
    float front = age * 300.0;
    float env = exp(-abs(distPx - front) / 95.0) * exp(-distPx / 280.0) * exp(-age / 0.48) * amp;
    float phase = (distPx - front) * (6.28318 / 76.0);
    float waveH = sin(phase) * env * 0.025;
    float dWave = cos(phase) * env * 0.16;
    vec2 dir = distPx > 0.5 ? (dPx / distPx) : vec2(0.0);
    return vec3(dir * dWave, waveH);
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime;
    float motion = 1.0 - uReducedMotion;

    // 25s-period ambient water current undulation (never blurs mapUv!)
    float curWave = sin(uv.x * 3.1 + uv.y * 2.2 - t * 0.25) * cos(uv.y * 2.8 - t * 0.19);
    float breath = 1.0 + motion * (sin(t * 0.55 + uZonePos * 0.7) * 0.032 + curWave * 0.022);

    // Sharp sampling down 11.0 world units (0.0 Hero .. 9.0 Footer) — carving stays 100% crisp
    float windowH = 1.0 / 11.0;
    float centerV = (10.0 - uZonePos) / 11.0;
    vec2 parallax = uMouse * vec2(0.012, 0.004);
    vec2 mapUv = vec2(clamp(uv.x - parallax.x, 0.002, 0.998), clamp(centerV + (uv.y - 0.5) * windowH - parallax.y, 0.002, 0.998));

    vec4 baked = texture(uReliefMap, mapUv);

    // Sample fluid mask (R=mask, GB=advected velocity, A=fresh wet flow)
    vec2 pxStep = 2.0 / max(uResolution, vec2(1.0));
    vec4 f0 = texture(uMaskMap, uv);
    float m1 = texture(uMaskMap, clamp(uv + vec2(pxStep.x, 0.0), 0.002, 0.998)).r;
    float m2 = texture(uMaskMap, clamp(uv - vec2(pxStep.x, 0.0), 0.002, 0.998)).r;
    float m3 = texture(uMaskMap, clamp(uv + vec2(0.0, pxStep.y), 0.002, 0.998)).r;
    float m4 = texture(uMaskMap, clamp(uv - vec2(0.0, pxStep.y), 0.002, 0.998)).r;
    float rawMask = f0.r * 0.40 + (m1 + m2 + m3 + m4) * 0.15;
    vec2 fluidVel = (f0.gb * 2.0 - 1.0);
    float freshFlow = (uUseMask > 0.5 && uReducedMotion < 0.5) ? f0.a : 0.0;

    // Fluid filamented edge warped along advected velocity (painterly ink wisps, never a soft circle)
    float edgeFbm = fbm(vec2(uv.x * 6.4 - fluidVel.x * 1.6, (uv.y + uZonePos * 0.85) * 6.4 - fluidVel.y * 1.6) + curWave * 0.25) - 0.5;
    float edgeFine = noise(vec2(uv.x * 14.0 - fluidVel.x * 2.4, (uv.y + uZonePos * 0.85) * 14.0 - fluidVel.y * 2.4)) - 0.5;
    float edgeWarp = (edgeFbm * 0.34 + edgeFine * 0.14) * smoothstep(0.01, 0.52, rawMask);
    float mOrganic = clamp(smoothstep(0.04, 0.78, rawMask + edgeWarp), 0.0, 1.0);
    float maskFactor = (uUseMask > 0.5) ? mOrganic : 1.0;
    if (uReducedMotion > 0.5) maskFactor = 0.35;

    // Damped 76px water ripples injected by cursor speed
    vec3 rip = (evalRipple(uv, uRippleUv0, uRippleAge0, uRippleAmp0) + evalRipple(uv, uRippleUv1, uRippleAge1, uRippleAmp1)) * motion;

    // 8% faint relief ghost floor outside mask -> 114% height pop inside reveal + ripple height
    float h = clamp(baked.r * breath * mix(0.08, 1.14, maskFactor) + rip.z * (0.25 + 0.75 * maskFactor), 0.0, 1.2);
    vec2 slope = (baked.gb * 2.0 - 1.0) * breath * mix(0.11, 1.12, maskFactor) + rip.xy * (0.35 + 0.65 * maskFactor);
    float thread = baked.a;

    vec3 normal = normalize(vec3(slope.x, slope.y, 0.85));

    // Soft grazing directional key light from upper-left (~45 deg azimuth)
    vec3 lightDir = normalize(vec3(-0.70 + uMouse.x * 0.16, 0.66 + uMouse.y * 0.12, 0.30));
    float ndl = max(dot(normal, lightDir), 0.0);

    vec2 stepUv = lightDir.xy * vec2(0.011, 0.0018);
    float shadowGain = breath * mix(0.08, 1.14, maskFactor);
    float h1 = texture(uReliefMap, clamp(mapUv + stepUv, 0.002, 0.998)).r * shadowGain;
    float h2 = texture(uReliefMap, clamp(mapUv + stepUv * 2.2, 0.002, 0.998)).r * shadowGain;
    float occ = max(0.0, max(h1 - h, (h2 - h) * 0.65));
    float shadow = 1.0 - clamp(occ * 2.7, 0.0, 0.56);

    float reliefPresence = smoothstep(0.012, 0.15, h);
    float ao = mix(1.0, mix(0.84, 1.0, smoothstep(0.0, 0.32, h)), reliefPresence);

    // Light-section dedicated contrast & wet-stone shading (dark footer/menu unchanged)
    float lightShadow = 1.0 - clamp(occ * mix(1.3, 4.5, maskFactor), 0.0, mix(0.18, 0.76, maskFactor));
    float lightAo = mix(1.0, mix(mix(0.95, 0.52, maskFactor), 1.0, smoothstep(0.0, 0.36, h)), reliefPresence);
    float hemi = 0.5 + 0.5 * normal.y;
    float lightFloor = mix(0.64, 0.16, maskFactor);
    float lightGain = mix(0.30, 0.84, maskFactor);
    float lightTerm = clamp(ndl * lightShadow * lightGain + hemi * mix(0.08, 0.16, maskFactor) + lightFloor, 0.0, 1.0);

    // Wet-stone darkening inside flow (#e8e8e8 dry -> #cfcfcf edge -> #c4c4c4 flow core) + dual-scale cloudy marbling
    float cloudA = fbm(vec2(uv.x * 2.1, (uv.y + uZonePos * 0.9) * 2.1) + curWave * 0.06);
    float cloudB = noise(vec2(uv.x * 5.2 + 1.9, (uv.y + uZonePos * 0.9) * 5.2));
    float marble = cloudA * 0.72 + cloudB * 0.28;
    float wetness = clamp(maskFactor * 0.78 + freshFlow * 0.44, 0.0, 1.0);
    vec3 plasterDry = vec3(0.806, 0.808, 0.812) * (0.96 + 0.06 * marble);
    vec3 plasterWetMid = vec3(0.625, 0.627, 0.632) * (0.93 + 0.10 * marble);
    vec3 plasterWetDeep = vec3(0.558, 0.560, 0.564) * (0.91 + 0.11 * marble);
    vec3 plasterWet = mix(plasterWetMid, plasterWetDeep, clamp(freshFlow * 0.85, 0.0, 1.0));
    vec3 plasterWall = mix(plasterDry, plasterWet, smoothstep(0.04, 0.88, wetness));
    vec3 plasterDeep = mix(vec3(0.715, 0.715, 0.720), vec3(0.268, 0.269, 0.275), maskFactor);
    vec3 plasterLit = mix(vec3(0.835, 0.835, 0.838), vec3(0.858, 0.858, 0.862), maskFactor);

    vec3 lightCol = mix(plasterDeep, plasterLit, lightTerm);
    float lightReliefBlend = reliefPresence * mix(0.12, 0.96, maskFactor) + 0.04 * maskFactor;
    lightCol = mix(plasterWall, lightCol, lightReliefBlend);
    lightCol *= mix(1.0, lightAo, mix(0.18, 1.0, maskFactor));

    // Crisp narrow matte water-edge rim (+8% over local boundary without glowing white halo) & ripple tone bands
    float edgeBand = smoothstep(0.04, 0.11, maskFactor) * (1.0 - smoothstep(0.13, 0.25, maskFactor));
    lightCol += vec3(0.036, 0.037, 0.038) * edgeBand;
    float rippleTone = clamp(rip.z * 3.8 * (0.25 + 0.75 * maskFactor), -0.14, 0.14);
    lightCol = clamp(lightCol + vec3(rippleTone), vec3(0.18), vec3(0.90));

    // Dark Obsidian Nocturnal Polarity (#030303) for Footer & Menu — unchanged from Fix 6
    vec3 darkBase = vec3(0.0012, 0.0012, 0.0014);
    vec3 darkFlora = vec3(0.125, 0.125, 0.135);
    float spot = smoothstep(1.12, 0.10, length(uv - (0.5 + uMouse * 0.07)));
    float darkReveal = mix(0.24, 1.0, clamp(maskFactor * 1.15 + spot * 0.16, 0.0, 1.0));
    vec3 darkCol = mix(darkBase, darkFlora + vec3(0.025) * freshFlow, clamp(ndl * shadow * 0.90 + 0.10, 0.0, 1.0) * darkReveal * reliefPresence * ao);

    float aspect = uResolution.x / max(uResolution.y, 1.0);
    float wipeField = 0.0;
    if (uMenuWipe > 0.001) {
      vec2 corner = vec2((1.0 - uv.x) * aspect, 1.0 - uv.y);
      float d = length(corner);
      float inkNoise = fbm(uv * 5.2 + vec2(t * 0.05, -t * 0.04)) * 0.45;
      float threshold = uMenuWipe * (length(vec2(aspect, 1.0)) + 0.62);
      wipeField = smoothstep(threshold, threshold - 0.24, d + inkNoise);
    }

    float totalDark = clamp(max(uDarkness, wipeField), 0.0, 1.0);
    vec3 finalCol = mix(lightCol, darkCol, totalDark);

    // Red Story Thread — full crimson #e50914 inside light-section reveal, subtle 6% ghost outside
    float threadMask = mix(0.14, 1.0, smoothstep(0.04, 0.58, maskFactor));
    float lightThreadMix = mix(0.06, 0.92, smoothstep(0.06, 0.55, maskFactor));
    float darkThreadMix = 0.44 * threadMask;
    float flowGlow = 1.0 + 0.45 * freshFlow;
    float pulseWave = 0.5 + 0.5 * sin((uv.y + uZonePos) * 8.0 + uv.x * 4.0 - t * 1.0472 * motion);
    vec3 coreRed = mix(vec3(0.76, 0.003, 0.008), vec3(0.95, 0.016, 0.028), pow(pulseWave, 3.0)) * flowGlow;
    finalCol = mix(finalCol, coreRed, smoothstep(0.22, 0.78, thread) * mix(lightThreadMix, darkThreadMix, totalDark) * (0.88 + 0.22 * pulseWave));

    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(floor(t * 14.0) * 17.0), vec2(0.06711056, 0.00583715))));
    float grit = (ign - 0.5) * mix(0.018, 0.011, totalDark);
    float vig = smoothstep(0.98, 0.32, length(uv - 0.5)) * 0.022 + 0.978;
    finalCol = max(finalCol * vig + grit, vec3(0.0));

    gl_FragColor = vec4(finalCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const projectVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const projectFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uHover;
  uniform float uProjectId;
  uniform vec2 uResolution;

  varying vec2 vUv;

  float hash1(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
      mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  vec3 projectArtwork(vec2 uv, float id, float t) {
    vec3 red = vec3(0.78, 0.005, 0.015);
    vec3 ink = vec3(0.018, 0.018, 0.02);
    vec3 alabaster = vec3(0.82, 0.81, 0.80);
    vec3 col = ink;

    if (id < 0.5) {
      vec2 p = uv * vec2(10.0, 6.0);
      vec2 g = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(0.001));
      float grid = 1.0 - min(min(g.x, g.y), 1.0);
      float field = fbm(uv * 3.0 + vec2(t * 0.09, -t * 0.06));
      float contour = smoothstep(0.035, 0.008, abs(fract(field * 5.0) - 0.5));
      col = mix(vec3(0.04, 0.042, 0.048), vec3(0.14, 0.14, 0.155), field);
      col += grid * 0.10 * alabaster;
      col += contour * 0.18 * alabaster;
      float ring = smoothstep(0.02, 0.0, abs(length(uv - vec2(0.5 + sin(t * 0.45) * 0.12, 0.5)) - 0.22));
      float dotCore = smoothstep(0.035, 0.01, length(uv - vec2(0.5 + sin(t * 0.45) * 0.12, 0.5)));
      col = mix(col, red, clamp(ring * 0.75 + dotCore * 0.9, 0.0, 1.0));
    } else if (id < 1.5) {
      vec2 p = uv - 0.5;
      float d1 = smoothstep(0.32, 0.315, max(abs(p.x + 0.08), abs(p.y - 0.04) * 1.4));
      float d2 = smoothstep(0.28, 0.275, max(abs(p.x - 0.12), abs(p.y + 0.06) * 1.3));
      float shimmer = fbm(uv * 4.5 + t * 0.15);
      col = mix(vec3(0.72, 0.72, 0.73), vec3(0.88, 0.88, 0.89), shimmer * 0.4);
      col = mix(col, vec3(0.11, 0.11, 0.12), d1 * 0.82);
      col = mix(col, vec3(0.92, 0.92, 0.92), d2 * 0.65);
      float bar = smoothstep(0.008, 0.002, abs(uv.y - (0.5 + sin(t * 0.7) * 0.1))) * step(0.28, uv.x) * step(uv.x, 0.72);
      col = mix(col, red, bar);
    } else if (id < 2.5) {
      vec2 p = (uv - 0.5) * vec2(0.8, 1.0);
      float r = length(p);
      float warp = fbm(p * 4.5 - vec2(t * 0.12));
      float rings = sin((r + warp * 0.12) * 32.0 - t * 0.8) * 0.5 + 0.5;
      float eclipse = smoothstep(0.20, 0.18, r);
      float corona = smoothstep(0.24, 0.19, r) * smoothstep(0.16, 0.195, r);
      col = mix(ink, vec3(0.20, 0.20, 0.215), rings * 0.65);
      col = mix(col, red, corona * 1.05);
      col = mix(col, vec3(0.005, 0.005, 0.006), eclipse);
    } else if (id < 3.5) {
      float horizon = 0.54 + sin(uv.x * 3.14 + t * 0.3) * 0.01;
      float sky = smoothstep(horizon - 0.12, 1.0, uv.y);
      float water = fbm(vec2(uv.x * 6.0, uv.y * 22.0 - t * 0.35));
      vec3 stoneSky = mix(vec3(0.76, 0.74, 0.71), vec3(0.55, 0.54, 0.53), sky);
      vec3 calmSea = mix(vec3(0.14, 0.14, 0.15), vec3(0.45, 0.44, 0.43), water * 0.55);
      col = mix(calmSea, stoneSky, step(horizon, uv.y));
      float sunLine = smoothstep(0.004, 0.0, abs(uv.y - horizon));
      col = mix(col, red * 0.85, sunLine * 0.9);
    } else if (id < 4.5) {
      float n = fbm(uv * 4.2 + vec2(sin(t * 0.14), cos(t * 0.11)));
      float contour = abs(fract(n * 9.0) - 0.5);
      float line = smoothstep(0.08, 0.02, contour);
      vec3 base = mix(vec3(0.13, 0.12, 0.11), vec3(0.32, 0.29, 0.27), n);
      col = mix(base, alabaster * 0.72, line * 0.45);
      float ember = smoothstep(0.75, 0.88, n);
      col = mix(col, red, ember * 0.65);
    } else {
      float colIdx = floor(uv.x * 26.0);
      float speed = 0.4 + hash1(colIdx) * 0.9;
      float stream = fract(uv.y * 2.5 + t * speed + hash1(colIdx * 3.7));
      float bar = smoothstep(0.28, 0.0, stream) * step(0.25, fract(uv.x * 26.0));
      vec3 bg = mix(ink, vec3(0.11, 0.11, 0.12), bar);
      float triggerCol = step(0.84, hash1(colIdx + 7.1));
      col = mix(bg, red, bar * triggerCol);
    }
    return col;
  }

  void main() {
    vec2 centerUv = (vUv - 0.5) * mix(1.0, 0.94, uHover) + 0.5;
    float ripple = sin(centerUv.y * 14.0 - uTime * 3.0) * 0.012 * uHover;
    vec2 uv = centerUv + vec2(ripple, 0.0);

    float bands = 38.0;
    float bandId = floor(vUv.y * bands);
    float bandRand = hash1(bandId * 13.7 + uProjectId * 7.3);
    float inv = 1.0 - uReveal;
    float slitOffset = (bandRand - 0.5) * inv * inv * 0.55;
    uv.x += slitOffset;

    float slitMask = smoothstep(inv * 1.15 - 0.15, inv * 1.15 + 0.05, bandRand * 0.55 + (1.0 - abs(vUv.x - 0.5) * 1.2) * 0.45 + uReveal * 0.85);
    float alpha = clamp(slitMask * smoothstep(0.0, 0.25, uReveal), 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = projectArtwork(clamp(uv, 0.0, 1.0), uProjectId, uTime);
    float g = (hash2(gl_FragCoord.xy + fract(uTime) * 11.0) - 0.5) * 0.02;
    col = max(col + g, vec3(0.0));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
