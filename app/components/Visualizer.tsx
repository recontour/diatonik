"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

function hexToRgb(hex: string) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16) / 255,
        g: parseInt(result[2], 16) / 255,
        b: parseInt(result[3], 16) / 255,
      }
    : { r: 1, g: 1, b: 1 };
}

export type VisualizerMode =
  | "beat-neon"
  | "cover-art"
  | "liquid-metal"
  | "thermal";

export interface VisualizerPalette {
  primary: string;
  secondary: string;
  accent: string;
}

const DEFAULT_PALETTE: VisualizerPalette = {
  primary: "#1e0b36",
  secondary: "#00f0ff",
  accent: "#ff1e7a",
};

const vertexShader = `
  uniform float u_time;
  uniform float u_treble;
  uniform float u_bass;

  varying float v_displacement;
  varying float v_fresnel;
  varying vec3 v_pos;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x*34.0)+10.0)*x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  vec3 fade(vec3 t) { return t*t*t*(t*(t*6.0-15.0)+10.0); }

  float pnoise(vec3 P, vec3 rep) {
    vec3 Pi0 = mod(floor(P), rep);
    vec3 Pi1 = mod(Pi0 + vec3(1.0), rep);
    Pi0 = mod289(Pi0);
    Pi1 = mod289(Pi1);
    vec3 Pf0 = fract(P);
    vec3 Pf1 = Pf0 - vec3(1.0);
    vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
    vec4 iy = vec4(Pi0.yy, Pi1.yy);
    vec4 iz0 = Pi0.zzzz;
    vec4 iz1 = Pi1.zzzz;
    vec4 ixy = permute(permute(ix) + iy);
    vec4 ixy0 = permute(ixy + iz0);
    vec4 ixy1 = permute(ixy + iz1);
    vec4 gx0 = ixy0 * (1.0 / 7.0);
    vec4 gy0 = fract(floor(gx0) * (1.0 / 7.0)) - 0.5;
    gx0 = fract(gx0);
    vec4 gz0 = vec4(0.5) - abs(gx0) - abs(gy0);
    vec4 sz0 = step(gz0, vec4(0.0));
    gx0 -= sz0 * (step(0.0, gx0) - 0.5);
    gy0 -= sz0 * (step(0.0, gy0) - 0.5);
    vec4 gx1 = ixy1 * (1.0 / 7.0);
    vec4 gy1 = fract(floor(gx1) * (1.0 / 7.0)) - 0.5;
    gx1 = fract(gx1);
    vec4 gz1 = vec4(0.5) - abs(gx1) - abs(gy1);
    vec4 sz1 = step(gz1, vec4(0.0));
    gx1 -= sz1 * (step(0.0, gx1) - 0.5);
    gy1 -= sz1 * (step(0.0, gy1) - 0.5);
    vec3 g000 = vec3(gx0.x,gy0.x,gz0.x);
    vec3 g100 = vec3(gx0.y,gy0.y,gz0.y);
    vec3 g010 = vec3(gx0.z,gy0.z,gz0.z);
    vec3 g110 = vec3(gx0.w,gy0.w,gz0.w);
    vec3 g001 = vec3(gx1.x,gy1.x,gz1.x);
    vec3 g101 = vec3(gx1.y,gy1.y,gz1.y);
    vec3 g011 = vec3(gx1.z,gy1.z,gz1.z);
    vec3 g111 = vec3(gx1.w,gy1.w,gz1.w);
    vec4 norm0 = taylorInvSqrt(vec4(dot(g000, g000), dot(g010, g010), dot(g100, g100), dot(g110, g110)));
    g000 *= norm0.x; g010 *= norm0.y; g100 *= norm0.z; g110 *= norm0.w;
    vec4 norm1 = taylorInvSqrt(vec4(dot(g001, g001), dot(g011, g011), dot(g101, g101), dot(g111, g111)));
    g001 *= norm1.x; g011 *= norm1.y; g101 *= norm1.z; g111 *= norm1.w;
    float n000 = dot(g000, Pf0);
    float n100 = dot(g100, vec3(Pf1.x, Pf0.yz));
    float n010 = dot(g010, vec3(Pf0.x, Pf1.y, Pf0.z));
    float n110 = dot(g110, vec3(Pf1.xy, Pf0.z));
    float n001 = dot(g001, vec3(Pf0.xy, Pf1.z));
    float n101 = dot(g101, vec3(Pf1.x, Pf0.y, Pf1.z));
    float n011 = dot(g011, vec3(Pf0.x, Pf1.yz));
    float n111 = dot(g111, Pf1);
    vec3 fade_xyz = fade(Pf0);
    vec4 n_z = mix(vec4(n000, n100, n010, n110), vec4(n001, n101, n011, n111), fade_xyz.z);
    vec2 n_yz = mix(n_z.xy, n_z.zw, fade_xyz.y);
    float n_xyz = mix(n_yz.x, n_yz.y, fade_xyz.x);
    return 2.2 * n_xyz;
  }

  void main() {
    float speed = 1.0 + (u_bass / 50.0);
    float noise = 2.0 * pnoise(position + u_time * speed, vec3(10.0));
    float spikeHeight = (u_treble / 400.0) * (noise * 0.5);
    vec3 newPosition = position + normal * spikeHeight;

    vec4 mvPosition = modelViewMatrix * vec4(newPosition, 1.0);
    vec3 viewNormal = normalize(normalMatrix * normal);
    vec3 viewDir = normalize(-mvPosition.xyz);

    v_fresnel = pow(1.0 - clamp(abs(dot(viewNormal, viewDir)), 0.0, 1.0), 2.2);
    v_displacement = clamp(noise * 0.5 + 0.5, 0.0, 1.0);
    v_pos = position;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  uniform float u_time;
  uniform float u_treble;
  uniform float u_bass;
  uniform vec3 u_primary;
  uniform vec3 u_secondary;
  uniform vec3 u_accent;
  uniform float u_iridescence;
  uniform float u_thermal;
  uniform float u_beatGlow;
  uniform float u_isDay;
  uniform float u_intensity;
  uniform float u_opacity;

  varying float v_displacement;
  varying float v_fresnel;
  varying vec3 v_pos;

  vec3 cosinePalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
    return a + b * cos(6.283185 * (c * t + d));
  }

  void main() {
    float bassEnergy = clamp(u_bass / 255.0, 0.0, 1.0);
    float trebleEnergy = clamp(u_treble / 255.0, 0.0, 1.0);
    float beatEnergy = clamp(bassEnergy * 0.65 + trebleEnergy * 0.65, 0.0, 1.0);

    // Base dual-tone blend from core (primary) to displaced outer surface (secondary)
    float surfaceMix = clamp(v_displacement * 0.65 + v_fresnel * 0.55, 0.0, 1.0);
    vec3 baseColor = mix(u_primary, u_secondary, surfaceMix);

    // Beat-reactive neon: ignite spike tips and Fresnel edges when beat/treble hits
    float tipMask = smoothstep(0.45, 0.95, v_displacement) * 0.7 + v_fresnel * 0.5;
    vec3 beatColor = mix(baseColor, u_accent, clamp(tipMask * (0.25 + beatEnergy * 1.15), 0.0, 1.0));
    vec3 color = mix(baseColor, beatColor, u_beatGlow);

    // Liquid metal / oil-slick iridescence across viewing angle & surface ripples
    float oilPhase = v_fresnel * 1.35 + v_displacement * 0.5 + dot(v_pos, vec3(0.25)) + u_time * 0.18;
    vec3 oilPalette = cosinePalette(
      oilPhase,
      vec3(0.22, 0.24, 0.28),
      vec3(0.48, 0.45, 0.52),
      vec3(1.0, 1.0, 1.0),
      vec3(0.0, 0.33, 0.67)
    );
    vec3 liquidMetal = mix(vec3(0.08, 0.09, 0.12), oilPalette, clamp(0.35 + v_fresnel * 0.85 + trebleEnergy * 0.25, 0.0, 1.0));
    color = mix(color, liquidMetal, u_iridescence);

    // Thermal / molten ember heat-map driven by displacement and bass kicks
    float heat = clamp(v_displacement * 0.72 + bassEnergy * 0.55 + v_fresnel * 0.25, 0.0, 1.0);
    vec3 emberLow = vec3(0.14, 0.02, 0.04);
    vec3 emberMid = vec3(0.95, 0.24, 0.02);
    vec3 emberHot = vec3(1.0, 0.86, 0.38);
    vec3 thermalColor = heat < 0.55
      ? mix(emberLow, emberMid, heat / 0.55)
      : mix(emberMid, emberHot, (heat - 0.55) / 0.45);
    color = mix(color, thermalColor, u_thermal);

    // Keep colors rich, saturated, and luminous against white background in Day mode
    vec3 rimBoost = mix(u_secondary, u_accent, 0.55);
    rimBoost = mix(rimBoost, oilPalette, u_iridescence);
    rimBoost = mix(rimBoost, emberMid, u_thermal);
    vec3 dayToned = mix(color * 1.12, rimBoost * 1.18, clamp(v_fresnel * 0.65 + beatEnergy * 0.25, 0.0, 1.0));
    vec3 nightScaled = color * u_intensity;
    vec3 dayScaled = mix(vec3(0.12), clamp(dayToned, 0.0, 1.0), u_intensity);
    color = mix(nightScaled, dayScaled, u_isDay);

    gl_FragColor = vec4(color, u_opacity);
  }
`;

const haloVertexShader = `
  varying vec2 v_uv;
  void main() {
    v_uv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const haloFragmentShader = `
  uniform float u_time;
  uniform float u_treble;
  uniform float u_bass;
  uniform vec3 u_secondary;
  uniform vec3 u_accent;
  uniform float u_iridescence;
  uniform float u_thermal;
  uniform float u_isDay;
  uniform float u_intensity;

  varying vec2 v_uv;

  vec3 cosinePalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
    return a + b * cos(6.283185 * (c * t + d));
  }

  void main() {
    vec2 centered = (v_uv - 0.5) * 2.0;
    float dist = length(centered);
    if (dist > 1.0) discard;

    float bassEnergy = clamp(u_bass / 255.0, 0.0, 1.0);
    float trebleEnergy = clamp(u_treble / 255.0, 0.0, 1.0);
    float energy = clamp(bassEnergy * 0.65 + trebleEnergy * 0.45, 0.0, 1.0);

    // Smooth Gaussian-like radial glow
    float falloff = exp(-dist * dist * 4.4) * (1.0 - smoothstep(0.65, 1.0, dist));

    float angle = atan(centered.y, centered.x);
    float swirl = 0.5 + 0.5 * sin(angle * 2.0 + u_time * 0.8 + dist * 3.0);

    vec3 haloColor = mix(u_secondary, u_accent, clamp(swirl * 0.55 + dist * 0.45 + energy * 0.3, 0.0, 1.0));

    // Iridescent oil-slick halo for liquid-metal mode
    vec3 oilHalo = cosinePalette(
      dist * 1.1 + angle * 0.16 - u_time * 0.15,
      vec3(0.45, 0.45, 0.52),
      vec3(0.42, 0.40, 0.45),
      vec3(1.0, 1.0, 1.0),
      vec3(0.0, 0.33, 0.67)
    );
    haloColor = mix(haloColor, oilHalo, u_iridescence);

    // Molten ember halo for thermal mode
    vec3 thermalHalo = mix(vec3(1.0, 0.34, 0.04), vec3(1.0, 0.78, 0.25), clamp(1.0 - dist * 0.9 + bassEnergy * 0.3, 0.0, 1.0));
    haloColor = mix(haloColor, thermalHalo, u_thermal);

    // Vivid colored aura in Day mode; subtle ambient backing in Night mode
    float dayStrength = 0.52 + energy * 0.28;
    float nightStrength = 0.08 + energy * 0.08;
    float alpha = falloff * mix(nightStrength, dayStrength, u_isDay) * u_intensity;

    gl_FragColor = vec4(haloColor, alpha);
  }
`;

interface VisualizerProps {
  analyserRef: MutableRefObject<AnalyserNode | null>;
  isPlaying: boolean;
  color: string;
  palette?: VisualizerPalette;
  mode?: VisualizerMode;
  isDay?: boolean;
  yOffset?: number;
}

export default function Visualizer({
  analyserRef,
  isPlaying,
  color,
  palette = DEFAULT_PALETTE,
  mode = "beat-neon",
  isDay = false,
  yOffset = 2.2,
}: VisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const colorRef = useRef(color);
  const paletteRef = useRef(palette);
  const modeRef = useRef(mode);
  const isDayRef = useRef(isDay);
  const yOffsetRef = useRef(yOffset);
  const isPlayingRef = useRef(isPlaying);
  const intensityRef = useRef(0.5);
  const [intensity, setIntensity] = useState(0.5);
  const [showIndicator, setShowIndicator] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startIntensity: number;
  } | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeMaterialsRef = useRef<{
    fillMaterial: THREE.ShaderMaterial;
    bloomPass: UnrealBloomPass;
  } | null>(null);

  useEffect(() => {
    colorRef.current = color;
  }, [color]);

  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    isDayRef.current = isDay;
    const refs = themeMaterialsRef.current;
    if (!refs) return;
    refs.fillMaterial.blending = isDay
      ? THREE.NormalBlending
      : THREE.AdditiveBlending;
    refs.fillMaterial.uniforms.u_opacity.value = isDay ? 0.22 : 0.12;
    refs.bloomPass.strength = isDay ? 0.0 : 0.5 * intensityRef.current;
  }, [isDay]);

  useEffect(() => {
    yOffsetRef.current = yOffset;
  }, [yOffset]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(isDayRef.current ? 0xffffff : 0x000000);
    scene.background = bgColor;
    const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
    camera.position.set(0, 0, aspect < 0.75 ? 18 : 16);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(bgColor, 1);
    renderer.domElement.className = "block h-full w-full";
    container.appendChild(renderer.domElement);

    const renderScene = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      isDayRef.current ? 0.0 : 0.5 * intensityRef.current,
      0.4,
      0.1
    );

    const composer = new EffectComposer(renderer);
    composer.addPass(renderScene);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const initialPalette = paletteRef.current ?? {
      primary: colorRef.current,
      secondary: colorRef.current,
      accent: colorRef.current,
    };
    const pRgb = hexToRgb(initialPalette.primary);
    const sRgb = hexToRgb(initialPalette.secondary);
    const aRgb = hexToRgb(initialPalette.accent);

    const uniforms = {
      u_time: { value: 0.0 },
      u_treble: { value: 0.0 },
      u_bass: { value: 0.0 },
      u_primary: { value: new THREE.Vector3(pRgb.r, pRgb.g, pRgb.b) },
      u_secondary: { value: new THREE.Vector3(sRgb.r, sRgb.g, sRgb.b) },
      u_accent: { value: new THREE.Vector3(aRgb.r, aRgb.g, aRgb.b) },
      u_iridescence: { value: modeRef.current === "liquid-metal" ? 1.0 : 0.0 },
      u_thermal: { value: modeRef.current === "thermal" ? 1.0 : 0.0 },
      u_beatGlow: { value: modeRef.current === "beat-neon" ? 1.0 : 0.0 },
      u_isDay: { value: isDayRef.current ? 1.0 : 0.0 },
      u_intensity: { value: intensityRef.current },
      u_opacity: { value: 1.0 },
    };

    const geometry = new THREE.IcosahedronGeometry(2, 5);

    const fillUniforms = THREE.UniformsUtils.clone(uniforms);
    fillUniforms.u_opacity.value = isDayRef.current ? 0.22 : 0.12;

    const fillMaterial = new THREE.ShaderMaterial({
      uniforms: fillUniforms,
      vertexShader,
      fragmentShader,
      wireframe: false,
      transparent: true,
      blending: isDayRef.current ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(geometry, fillMaterial);

    const wireUniforms = THREE.UniformsUtils.clone(uniforms);
    wireUniforms.u_opacity.value = 1.0;

    const wireMaterial = new THREE.ShaderMaterial({
      uniforms: wireUniforms,
      vertexShader,
      fragmentShader,
      wireframe: true,
      transparent: true,
    });
    const wireMesh = new THREE.Mesh(geometry, wireMaterial);
    wireMesh.scale.setScalar(1.001);

    themeMaterialsRef.current = { fillMaterial, bloomPass };

    const haloGeometry = new THREE.PlaneGeometry(11, 11);
    const haloUniforms = THREE.UniformsUtils.clone(uniforms);
    const haloMaterial = new THREE.ShaderMaterial({
      uniforms: haloUniforms,
      vertexShader: haloVertexShader,
      fragmentShader: haloFragmentShader,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeometry, haloMaterial);
    haloMesh.position.set(0, yOffsetRef.current, -1.5);
    scene.add(haloMesh);

    const group = new THREE.Group();
    group.add(fillMesh);
    group.add(wireMesh);
    group.position.y = yOffsetRef.current;
    scene.add(group);

    let dataArray: Uint8Array<ArrayBuffer> | null = null;
    const clock = new THREE.Clock();
    const targetBgColor = new THREE.Color();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      targetBgColor.setHex(isDayRef.current ? 0xffffff : 0x000000);
      bgColor.lerp(targetBgColor, 0.15);
      renderer.setClearColor(bgColor, 1);

      let avgBass = 0;
      let avgTreble = 0;

      const analyser = analyserRef.current;
      if (analyser && isPlayingRef.current) {
        if (!dataArray || dataArray.length !== analyser.frequencyBinCount) {
          dataArray = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(dataArray);

        let bassSum = 0;
        for (let i = 0; i < 10; i++) {
          bassSum += dataArray[i];
        }
        avgBass = bassSum / 10;

        let trebleSum = 0;
        for (let i = 50; i < 150; i++) {
          trebleSum += dataArray[i];
        }
        avgTreble = trebleSum / 100;
      }

      const activePalette = paletteRef.current ?? {
        primary: colorRef.current,
        secondary: colorRef.current,
        accent: colorRef.current,
      };
      const primaryRgb = hexToRgb(activePalette.primary);
      const secondaryRgb = hexToRgb(activePalette.secondary);
      const accentRgb = hexToRgb(activePalette.accent);
      const activeMode = modeRef.current;
      const targetIridescence = activeMode === "liquid-metal" ? 1.0 : 0.0;
      const targetThermal = activeMode === "thermal" ? 1.0 : 0.0;
      const targetBeatGlow = activeMode === "beat-neon" ? 1.0 : 0.0;
      const targetIsDay = isDayRef.current ? 1.0 : 0.0;
      const targetIntensity = intensityRef.current;
      const elapsed = clock.getElapsedTime();

      if (!isDayRef.current) {
        bloomPass.strength = THREE.MathUtils.lerp(
          bloomPass.strength,
          0.5 * targetIntensity,
          0.12
        );
      }

      [fillMaterial, wireMaterial, haloMaterial].forEach((mat) => {
        mat.uniforms.u_primary.value.lerp(
          new THREE.Vector3(primaryRgb.r, primaryRgb.g, primaryRgb.b),
          0.06
        );
        mat.uniforms.u_secondary.value.lerp(
          new THREE.Vector3(secondaryRgb.r, secondaryRgb.g, secondaryRgb.b),
          0.06
        );
        mat.uniforms.u_accent.value.lerp(
          new THREE.Vector3(accentRgb.r, accentRgb.g, accentRgb.b),
          0.06
        );
        mat.uniforms.u_iridescence.value = THREE.MathUtils.lerp(
          mat.uniforms.u_iridescence.value,
          targetIridescence,
          0.06
        );
        mat.uniforms.u_thermal.value = THREE.MathUtils.lerp(
          mat.uniforms.u_thermal.value,
          targetThermal,
          0.06
        );
        mat.uniforms.u_beatGlow.value = THREE.MathUtils.lerp(
          mat.uniforms.u_beatGlow.value,
          targetBeatGlow,
          0.06
        );
        mat.uniforms.u_isDay.value = THREE.MathUtils.lerp(
          mat.uniforms.u_isDay.value,
          targetIsDay,
          0.12
        );
        mat.uniforms.u_intensity.value = THREE.MathUtils.lerp(
          mat.uniforms.u_intensity.value,
          targetIntensity,
          0.16
        );

        mat.uniforms.u_time.value = elapsed;
        mat.uniforms.u_treble.value = THREE.MathUtils.lerp(
          mat.uniforms.u_treble.value,
          avgTreble,
          0.08
        );
        mat.uniforms.u_bass.value = THREE.MathUtils.lerp(
          mat.uniforms.u_bass.value,
          avgBass,
          0.2
        );
      });

      group.position.y += (yOffsetRef.current - group.position.y) * 0.1;
      haloMesh.position.y = group.position.y;

      const scaleEffect = 0.8 + Math.pow(avgBass / 255, 2.5) * 0.9;
      group.scale.setScalar(scaleEffect);
      haloMesh.scale.setScalar(0.95 + (scaleEffect - 0.8) * 0.65);

      const rotSpeed = 0.002 + (avgTreble / 255) * 0.05;
      group.rotation.y += rotSpeed;
      group.rotation.x += rotSpeed * 0.5;

      composer.render();
    };

    animate();

    const handleResize = () => {
      const nextWidth = Math.max(1, container.clientWidth);
      const nextHeight = Math.max(1, container.clientHeight);
      const nextAspect = nextWidth / nextHeight;
      camera.aspect = nextAspect;
      camera.position.z = nextAspect < 0.75 ? 18 : 16;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
      composer.setSize(nextWidth, nextHeight);
      bloomPass.resolution.set(nextWidth, nextHeight);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      themeMaterialsRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      bloomPass.dispose();
      composer.dispose();
      renderer.dispose();
      geometry.dispose();
      fillMaterial.dispose();
      wireMaterial.dispose();
      haloGeometry.dispose();
      haloMaterial.dispose();
    };
  }, [analyserRef]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const scheduleHideIndicator = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setShowIndicator(false);
    }, 1100);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startIntensity: intensityRef.current,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    // Swipe down (+deltaY) increases intensity; swipe up (-deltaY) decreases intensity
    const deltaY = e.clientY - drag.startY;
    if (Math.abs(deltaY) < 3) return;

    const next = Math.max(0, Math.min(1, drag.startIntensity + deltaY / 220));
    intensityRef.current = next;
    setIntensity(next);
    setShowIndicator(true);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scheduleHideIndicator();
  };

  const intensityPercent = Math.round(intensity * 100);

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative h-full w-full touch-none select-none"
    >
      <div
        ref={containerRef}
        aria-label="3D WebGL Sound Visualizer"
        className="h-full w-full"
      />

      <div
        aria-hidden={!showIndicator}
        className={`pointer-events-none absolute top-4 left-4 z-20 flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-[11px] font-medium tracking-wider uppercase backdrop-blur-xl transition-opacity duration-300 md:top-5 md:left-5 ${
          showIndicator ? "opacity-100" : "opacity-0"
        } ${
          isDay
            ? "border-black/15 bg-white/80 text-zinc-900 shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
            : "border-white/20 bg-black/55 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        }`}
      >
        <span className="opacity-70">Intensity</span>
        <div
          className={`h-1.5 w-14 overflow-hidden rounded-full ${
            isDay ? "bg-black/10" : "bg-white/15"
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-75 ${
              isDay ? "bg-zinc-900" : "bg-white"
            }`}
            style={{ width: `${intensityPercent}%` }}
          />
        </div>
        <span className="w-8 text-right tabular-nums">{intensityPercent}%</span>
      </div>
    </div>
  );
}
