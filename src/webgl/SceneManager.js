import * as THREE from "three";
import {
  reliefVertexShader,
  reliefBakeFragmentShader,
  maskTrailFragmentShader,
  reliefDisplayFragmentShader,
  projectVertexShader,
  projectFragmentShader,
} from "./shaders.js";

/**
 * Single WebGLRenderer managing:
 * 1) 2-pass offscreen WebGLRenderTarget bas-relief height/normal bake (matte plaster)
 * 2) Half-res ping-pong trail mask FBO for organic cursor-reveal sculpture
 * 3) 6 DOM-synced procedural GLSL project planes with horizontal pixel-slit reveal
 * 4) Subtle atmospheric dust particles
 */
export class SceneManager {
  constructor(canvas, { isMobile = false, isTouch = false, reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.isMobile = isMobile;
    this.isTouch = isTouch;
    this.reducedMotion = reducedMotion;
    this.isPaused = false;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    this.camera = new THREE.OrthographicCamera(
      -this.width / 2,
      this.width / 2,
      this.height / 2,
      -this.height / 2,
      0.1,
      100
    );
    this.camera.position.set(0, 0, 10);

    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.targetMouse = new THREE.Vector2(0, 0);
    this.mouse = new THREE.Vector2(0, 0);

    this.targetBrushUv = new THREE.Vector2(0.5, 0.5);
    this.brushUv = new THREE.Vector2(0.5, 0.5);
    this.prevBrushUv = new THREE.Vector2(0.5, 0.5);
    this.hadBrushLastFrame = false;
    this.discoveryUv = new THREE.Vector2(0.5, 0.5);
    this.discoveryActive = false;
    this.discoveryStrength = 0;

    this.state = {
      scrollProgress: 0,
      zonePos: 0,
      prevZonePos: 0,
      darkness: 0,
      menuWipe: 0,
      targetBrushStrength: 0,
      brushStrength: 0,
      dwellAmount: 0,
      targetScrollStamp: 0,
      scrollStamp: 0,
      lastPointerX: 0,
      lastPointerY: 0,
      lastPointerTime: 0,
      lastTouchTime: -99999,
      pointerInside: false,
    };

    this.zoneAnchors = [];
    this.useMask = !reducedMotion;
    this.maskReadIdx = 0;
    this.projectPlanes = [];
    this._bakeReliefMap();
    this._setupMaskFBO();
    this._setupRelief();
    this._setupDust();
    this._setupProjects();
    this.measureZones();
  }

  _bakeReliefMap() {
    const rtW = this.isMobile ? 512 : 896;
    const rtH = this.isMobile ? 1920 : 3168;
    this.reliefTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });

    const bakeScene = new THREE.Scene();
    const bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    bakeCamera.position.z = 1;

    const aspect = this.width / Math.max(this.height, 1);
    const bakeMat = new THREE.ShaderMaterial({
      uniforms: {
        uAspect: { value: aspect },
        uOctaves: { value: this.isMobile ? 3.0 : 4.0 },
      },
      vertexShader: reliefVertexShader,
      fragmentShader: reliefBakeFragmentShader,
      depthWrite: false,
      depthTest: false,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat);
    bakeScene.add(quad);

    this.renderer.setRenderTarget(this.reliefTarget);
    this.renderer.render(bakeScene, bakeCamera);
    this.renderer.setRenderTarget(null);

    quad.geometry.dispose();
    bakeMat.dispose();
  }

  _setupMaskFBO() {
    try {
      const mW = Math.max(128, Math.round(this.width * 0.5));
      const mH = Math.max(128, Math.round(this.height * 0.5));
      const rtOpts = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      };
      this.maskRTs = [
        new THREE.WebGLRenderTarget(mW, mH, rtOpts),
        new THREE.WebGLRenderTarget(mW, mH, rtOpts),
      ];

      this.maskScene = new THREE.Scene();
      this.maskCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
      this.maskCamera.position.z = 1;

      this.maskMat = new THREE.ShaderMaterial({
        uniforms: {
          uPrevMask: { value: this.maskRTs[0].texture },
          uDt: { value: 0.016 },
          uTime: { value: 0 },
          uResolution: { value: new THREE.Vector2(this.width, this.height) },
          uPrevBrushUv: { value: new THREE.Vector2(0.5, 0.5) },
          uBrushUv: { value: new THREE.Vector2(0.5, 0.5) },
          uBrushVel: { value: new THREE.Vector2(0, 0) },
          uBrushStrength: { value: 0 },
          uBrushRadiusPx: { value: this.isMobile ? 190.0 : 250.0 },
          uDwellScale: { value: 1.0 },
          uScrollStamp: { value: 0 },
          uScrollUvDelta: { value: 0 },
          uZonePos: { value: 0 },
        },
        vertexShader: reliefVertexShader,
        fragmentShader: maskTrailFragmentShader,
        depthWrite: false,
        depthTest: false,
      });
      this.maskQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMat);
      this.maskScene.add(this.maskQuad);

      const prevColor = new THREE.Color();
      this.renderer.getClearColor(prevColor);
      const prevAlpha = this.renderer.getClearAlpha();
      this.renderer.setClearColor(0x000000, 1);
      for (const rt of this.maskRTs) {
        this.renderer.setRenderTarget(rt);
        this.renderer.clear();
      }
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(prevColor, prevAlpha);
    } catch {
      this.useMask = false;
      this.maskRTs = null;
    }
  }

  _setupRelief() {
    const geom = new THREE.PlaneGeometry(this.width, this.height, 1, 1);
    const dummyTex = this.maskRTs ? this.maskRTs[0].texture : this.reliefTarget.texture;
    this.reliefMat = new THREE.ShaderMaterial({
      uniforms: {
        uReliefMap: { value: this.reliefTarget.texture },
        uMaskMap: { value: dummyTex },
        uUseMask: { value: this.useMask && this.maskRTs ? 1.0 : 0.0 },
        uTime: { value: 0 },
        uZonePos: { value: 0 },
        uDarkness: { value: 0 },
        uMenuWipe: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uReducedMotion: { value: this.reducedMotion ? 1.0 : 0.0 },
        uRippleUv0: { value: new THREE.Vector2(0.5, 0.5) },
        uRippleAge0: { value: 9.0 },
        uRippleAmp0: { value: 0.0 },
        uRippleUv1: { value: new THREE.Vector2(0.5, 0.5) },
        uRippleAge1: { value: 9.0 },
        uRippleAmp1: { value: 0.0 },
      },
      vertexShader: reliefVertexShader,
      fragmentShader: reliefDisplayFragmentShader,
      depthWrite: false,
    });
    this.reliefMesh = new THREE.Mesh(geom, this.reliefMat);
    this.reliefMesh.position.z = -5;
    this.scene.add(this.reliefMesh);
  }

  _setupDust() {
    const count = this.isMobile ? 34 : 96;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * this.width;
      positions[i * 3 + 1] = (Math.random() - 0.5) * this.height;
      positions[i * 3 + 2] = -2 + Math.random() * 1.5;
      seeds[i] = Math.random() * 100;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDarkness: { value: 0 },
        uScroll: { value: 0 },
        uHeight: { value: this.height },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uScroll;
        uniform float uHeight;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.35 + aSeed) * 18.0;
          p.y = mod(p.y + uScroll * uHeight * 1.6 + uTime * 8.0 + aSeed * 10.0 + uHeight * 0.5, uHeight) - uHeight * 0.5;
          vAlpha = 0.16 + 0.14 * sin(uTime * 0.7 + aSeed);
          gl_PointSize = 2.0 + mod(aSeed, 2.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDarkness;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          vec3 col = mix(vec3(0.08), vec3(0.88), uDarkness);
          gl_FragColor = vec4(col, vAlpha * smoothstep(0.5, 0.1, d));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.dustPoints = new THREE.Points(geom, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);
  }

  _setupProjects() {
    const els = Array.from(document.querySelectorAll("[data-webgl-project]"));
    const baseGeom = new THREE.PlaneGeometry(1, 1, 1, 1);

    els.forEach((el) => {
      const id = Number(el.dataset.webglProject || 0);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: this.reducedMotion ? 1.0 : 0.0 },
          uHover: { value: 0.0 },
          uProjectId: { value: id },
          uResolution: { value: new THREE.Vector2(600, 400) },
        },
        vertexShader: projectVertexShader,
        fragmentShader: projectFragmentShader,
        transparent: true,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(baseGeom, mat);
      mesh.position.z = -1;
      mesh.visible = false;
      this.scene.add(mesh);

      const entry = { el, id, mesh, mat, targetHover: 0, hover: 0, reveal: this.reducedMotion ? 1 : 0 };

      el.addEventListener("mouseenter", () => {
        entry.targetHover = 1;
      });
      el.addEventListener("mouseleave", () => {
        entry.targetHover = 0;
      });

      this.projectPlanes.push(entry);
    });
  }

  async compile() {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  setMouse(nx, ny) {
    this.targetMouse.set(nx, ny);
  }

  setPointer(clientX, clientY, isTouchEvent = false) {
    if (this.reducedMotion) return;
    const w = Math.max(1, this.width);
    const h = Math.max(1, this.height);
    const uvx = Math.min(1, Math.max(0, clientX / w));
    const uvy = Math.min(1, Math.max(0, 1.0 - clientY / h));
    const now = performance.now();

    const dtSec = Math.max(0.008, (now - this.state.lastPointerTime) * 0.001);
    const dx = clientX - this.state.lastPointerX;
    const dy = clientY - this.state.lastPointerY;
    const speedPx = this.state.lastPointerTime > 0 ? Math.hypot(dx, dy) / dtSec : 0;

    // Fast initial arrival (~80-85% base strength), dwell builds remaining ~20% + shrinks radius back on move
    const speedFactor = 1.0 - Math.min(0.28, Math.max(0, (speedPx - 500) / 3000));

    if (!this.state.pointerInside) {
      this.brushUv.set(uvx, uvy);
      this.prevBrushUv.set(uvx, uvy);
      this.hadBrushLastFrame = false;
    }
    this.targetBrushUv.set(uvx, uvy);
    this.state.targetBrushStrength = Math.max(0.76, 0.84 * speedFactor);
    if (speedPx > 140) {
      this.state.dwellAmount = Math.max(0, this.state.dwellAmount - 0.18);
    }

    // Store normalized velocity splat vector & spawn damped water ripples on quick cursor moves
    const vxNorm = Math.max(-1, Math.min(1, dx / Math.max(18, w * 0.04)));
    const vyNorm = Math.max(-1, Math.min(1, -dy / Math.max(18, h * 0.04)));
    this.brushVelTarget = this.brushVelTarget || new THREE.Vector2(0, 0);
    this.brushVelTarget.set(vxNorm, vyNorm);

    if (speedPx > 320 && (!this._lastRippleAt || now - this._lastRippleAt > 125)) {
      this._lastRippleAt = now;
      this._rippleToggle = 1 - (this._rippleToggle || 0);
      const rIdx = this._rippleToggle;
      const rAmp = Math.min(1.0, (speedPx - 260) / 1500);
      this.reliefMat.uniforms[`uRippleUv${rIdx}`].value.set(uvx, uvy);
      this.reliefMat.uniforms[`uRippleAge${rIdx}`].value = 0.0;
      this.reliefMat.uniforms[`uRippleAmp${rIdx}`].value = rAmp;
    }

    this.state.pointerInside = true;
    this.state.lastPointerX = clientX;
    this.state.lastPointerY = clientY;
    this.state.lastPointerTime = now;

    if (isTouchEvent) {
      this.state.lastTouchTime = now;
    } else if (this.discoveryActive) {
      this.discoveryActive = false;
      this.hadBrushLastFrame = false;
    }
  }

  clearPointer() {
    this.state.pointerInside = false;
    this.state.targetBrushStrength = 0;
    this.state.dwellAmount = 0;
    this.hadBrushLastFrame = false;
  }

  setDiscoveryBrush(uvx, uvy, strength, active) {
    if (this.reducedMotion) return;
    this.discoveryActive = active;
    this.discoveryUv.set(uvx, uvy);
    this.discoveryStrength = strength;
  }

  measureZones() {
    const selectors = [
      "#hero",
      "#about",
      '[data-project-index="0"]',
      '[data-project-index="1"]',
      '[data-project-index="2"]',
      '[data-project-index="3"]',
      '[data-project-index="4"]',
      '[data-project-index="5"]',
      "#skills",
      "#footerContacts",
    ];
    const scrollY = window.scrollY || 0;
    const vh = Math.max(1, window.innerHeight);
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    this.zoneAnchors = selectors.map((sel, i) => {
      const el = document.querySelector(sel);
      if (!el) return (i / 9) * maxScroll;
      const r = el.getBoundingClientRect();
      if (i === 0) return 0;
      if (i === 9) return maxScroll;
      const centerScroll = scrollY + r.top + r.height * 0.5 - vh * 0.5;
      return Math.max(0, Math.min(maxScroll, centerScroll));
    });
  }

  _computeZonePos(scrollY) {
    const anchors = this.zoneAnchors;
    if (!anchors.length) return this.state.scrollProgress * 9.0;
    if (scrollY <= anchors[0]) return 0.0;
    const lastIdx = anchors.length - 1;
    if (scrollY >= anchors[lastIdx]) return lastIdx;
    for (let i = 0; i < lastIdx; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (scrollY >= a && scrollY <= b) {
        return i + (scrollY - a) / Math.max(1, b - a);
      }
    }
    return this.state.scrollProgress * 9.0;
  }

  setScroll(progress, darkness, velocity = 0, scrollY = window.scrollY || 0) {
    this.state.scrollProgress = progress;
    this.state.darkness = darkness;
    this.state.zonePos = this._computeZonePos(scrollY);
    const absVel = Math.abs(velocity);
    if (absVel > 0.15) {
      this.state.targetScrollStamp = Math.min(1.0, Math.max(this.state.targetScrollStamp, absVel * 0.12));
    }
  }

  setMenuWipe(val) {
    this.state.menuWipe = val;
  }

  resize() {
    const prevAspect = this.width / Math.max(this.height, 1);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const nextAspect = this.width / Math.max(this.height, 1);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);

    this.camera.left = -this.width / 2;
    this.camera.right = this.width / 2;
    this.camera.top = this.height / 2;
    this.camera.bottom = -this.height / 2;
    this.camera.updateProjectionMatrix();

    this.reliefMesh.geometry.dispose();
    this.reliefMesh.geometry = new THREE.PlaneGeometry(this.width, this.height, 1, 1);
    this.reliefMat.uniforms.uResolution.value.set(this.width, this.height);
    this.dustMat.uniforms.uHeight.value = this.height;

    if (this.maskRTs && this.maskMat) {
      const mW = Math.max(128, Math.round(this.width * 0.5));
      const mH = Math.max(128, Math.round(this.height * 0.5));
      this.maskRTs[0].setSize(mW, mH);
      this.maskRTs[1].setSize(mW, mH);
      this.maskMat.uniforms.uResolution.value.set(this.width, this.height);
      this.maskMat.uniforms.uBrushRadiusPx.value = this.isMobile ? 190.0 : 250.0;
    }

    if (Math.abs(prevAspect - nextAspect) > 0.15) {
      this.reliefTarget.dispose();
      this._bakeReliefMap();
      this.reliefMat.uniforms.uReliefMap.value = this.reliefTarget.texture;
    }
    this.measureZones();
  }

  start() {
    this.renderer.setAnimationLoop(() => this._renderFrame());
  }

  pause() {
    this.isPaused = true;
    this.renderer.setAnimationLoop(null);
  }

  resume() {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.start();
  }

  _renderFrame() {
    if (document.hidden) return;
    this.timer.update();
    const elapsed = this.timer.getElapsed();
    const dt = Math.max(0.004, Math.min(this.timer.getDelta(), 0.05));

    this.mouse.lerp(this.targetMouse, this.reducedMotion ? 1 : Math.min(1, dt * 6));
    // Fast cursor damping (~0.35 per 60fps frame) for immediate hand response
    this.brushUv.lerp(this.targetBrushUv, Math.min(1, 1 - Math.pow(0.65, dt * 60)));
    this.state.brushStrength = THREE.MathUtils.lerp(this.state.brushStrength, this.state.targetBrushStrength, Math.min(1, dt * 22));
    this.state.scrollStamp = THREE.MathUtils.lerp(this.state.scrollStamp, this.state.targetScrollStamp, Math.min(1, dt * 12));
    this.state.targetScrollStamp = THREE.MathUtils.lerp(this.state.targetScrollStamp, 0, Math.min(1, dt * 9));

    // Dwell builds remaining ~20% depth + +10% radius expansion smoothly
    if (this.state.pointerInside && performance.now() - this.state.lastPointerTime > 85) {
      this.state.dwellAmount = Math.min(1.0, this.state.dwellAmount + dt * 1.4);
      this.state.targetBrushStrength = Math.min(1.0, Math.max(this.state.targetBrushStrength, 0.82 + 0.18 * this.state.dwellAmount));
    } else if (!this.state.pointerInside) {
      this.state.dwellAmount = Math.max(0.0, this.state.dwellAmount - dt * 3.0);
    }

    const scrollUvDelta = this.state.zonePos - this.state.prevZonePos;
    this.state.prevZonePos = this.state.zonePos;

    // Step ping-pong trail mask FBO (half-res) with fallback guard
    if (this.useMask && this.maskRTs && this.maskMat) {
      try {
        let activeUvX = this.brushUv.x;
        let activeUvY = this.brushUv.y;
        let activeStr = this.state.brushStrength;

        if (this.discoveryActive) {
          activeUvX = this.discoveryUv.x;
          activeUvY = this.discoveryUv.y;
          activeStr = this.discoveryStrength;
        } else if (this.isTouch) {
          const touchRecent = performance.now() - this.state.lastTouchTime < 1500;
          if (!touchRecent) {
            // Smooth autonomous Lissajous drift on mobile/touch idle
            activeUvX = 0.5 + 0.30 * Math.sin(elapsed * 0.28);
            activeUvY = 0.5 + 0.24 * Math.cos(elapsed * 0.20 + 0.7);
            activeStr = 0.72;
          }
        }

        if (!this.hadBrushLastFrame || activeStr < 0.02) {
          this.prevBrushUv.set(activeUvX, activeUvY);
        }

        const writeIdx = 1 - this.maskReadIdx;
        this.brushVel = this.brushVel || new THREE.Vector2(0, 0);
        this.brushVelTarget = this.brushVelTarget || new THREE.Vector2(0, 0);
        this.brushVel.lerp(this.brushVelTarget, Math.min(1, dt * 16));
        this.brushVelTarget.multiplyScalar(Math.exp(-dt / 0.14));

        this.maskMat.uniforms.uPrevMask.value = this.maskRTs[this.maskReadIdx].texture;
        this.maskMat.uniforms.uDt.value = dt;
        this.maskMat.uniforms.uTime.value = elapsed;
        this.maskMat.uniforms.uPrevBrushUv.value.copy(this.prevBrushUv);
        this.maskMat.uniforms.uBrushUv.value.set(activeUvX, activeUvY);
        this.maskMat.uniforms.uBrushVel.value.copy(this.brushVel);
        this.maskMat.uniforms.uBrushStrength.value = activeStr;
        this.maskMat.uniforms.uDwellScale.value = 1.0 + 0.10 * this.state.dwellAmount;
        this.maskMat.uniforms.uScrollStamp.value = this.state.scrollStamp;
        this.maskMat.uniforms.uScrollUvDelta.value = scrollUvDelta;
        this.maskMat.uniforms.uZonePos.value = this.state.zonePos;

        this.renderer.setRenderTarget(this.maskRTs[writeIdx]);
        this.renderer.render(this.maskScene, this.maskCamera);
        this.renderer.setRenderTarget(null);

        this.prevBrushUv.set(activeUvX, activeUvY);
        this.hadBrushLastFrame = activeStr > 0.02;

        this.maskReadIdx = writeIdx;
        this.reliefMat.uniforms.uMaskMap.value = this.maskRTs[this.maskReadIdx].texture;
        this.reliefMat.uniforms.uUseMask.value = 1.0;
      } catch {
        this.useMask = false;
        this.reliefMat.uniforms.uUseMask.value = 0.0;
      }
    }

    this.reliefMat.uniforms.uRippleAge0.value += dt;
    this.reliefMat.uniforms.uRippleAge1.value += dt;
    this.reliefMat.uniforms.uTime.value = elapsed;
    this.reliefMat.uniforms.uZonePos.value = this.state.zonePos;
    this.reliefMat.uniforms.uDarkness.value = this.state.darkness;
    this.reliefMat.uniforms.uMenuWipe.value = this.state.menuWipe;
    this.reliefMat.uniforms.uMouse.value.copy(this.mouse);

    this.dustMat.uniforms.uTime.value = elapsed;
    this.dustMat.uniforms.uScroll.value = this.state.scrollProgress;
    this.dustMat.uniforms.uDarkness.value = Math.max(this.state.darkness, this.state.menuWipe);

    const hidePlanes = this.state.menuWipe > 0.35;
    for (const p of this.projectPlanes) {
      if (hidePlanes) {
        p.mesh.visible = false;
        continue;
      }
      const r = p.el.getBoundingClientRect();
      const inView = r.bottom > -80 && r.top < this.height + 80 && r.width > 0 && r.height > 0;
      p.mesh.visible = inView;
      if (!inView) continue;

      p.hover = THREE.MathUtils.lerp(p.hover, p.targetHover, Math.min(1, dt * 8));
      p.mat.uniforms.uTime.value = elapsed;
      p.mat.uniforms.uHover.value = p.hover;
      p.mat.uniforms.uReveal.value = p.reveal;
      p.mat.uniforms.uResolution.value.set(r.width, r.height);

      const cx = r.left + r.width / 2 - this.width / 2;
      const cy = -(r.top + r.height / 2 - this.height / 2);
      p.mesh.position.set(cx, cy, -1);
      p.mesh.scale.set(r.width, r.height, 1);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
