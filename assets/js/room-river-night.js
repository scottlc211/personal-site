import * as THREE from "three";

const FRAME_INTERVAL = 1 / 24;
const SHOW_DURATION = 20;

export const createRiverNightLighting = () => {
  const uniforms = {
    nightMap: { value: null },
    lightMask: { value: null },
    phase: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vRiverUv;

      void main() {
        vRiverUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D nightMap;
      uniform sampler2D lightMask;
      uniform float phase;
      varying vec2 vRiverUv;

      void main() {
        vec2 uv = vRiverUv;
        vec3 color = texture2D(nightMap, uv).rgb;
        // 红通道标记楼宇灯带及其倒影，绿通道标记受光水面。
        vec2 lights = texture2D(lightMask, uv).rg;
        float ripple = sin(uv.y * 114.0 + phase * 5.0 + uv.x * 7.0);
        float rippleDetail = sin(uv.y * 241.0 - phase * 7.0);

        // 暖金与粉紫沿楼群依次过渡，水上的倒影与同一位置的楼灯同步。
        float crest = 0.5 + 0.5 * cos(phase - uv.x * 13.0);
        float sweep = smoothstep(0.20, 0.86, crest);
        vec3 lightGain = mix(vec3(0.94, 0.79, 1.29), vec3(1.45, 1.20, 0.87), sweep);
        color *= mix(vec3(1.0), lightGain, lights.r);
        // 水波只改变倒影的亮度，整张照片始终使用原始坐标。
        color *= 1.0 + lights.g * (0.12 * ripple + 0.04 * rippleDetail);

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  let elapsed = 0;
  let sinceRender = 0;
  return {
    material,
    setMap(map) { uniforms.nightMap.value = map; },
    setMask(mask) { uniforms.lightMask.value = mask; },
    get ready() { return Boolean(uniforms.nightMap.value && uniforms.lightMask.value); },
    update(dt) {
      elapsed = (elapsed + dt) % SHOW_DURATION;
      sinceRender += dt;
      if (sinceRender < FRAME_INTERVAL) return false;
      sinceRender %= FRAME_INTERVAL;
      uniforms.phase.value = elapsed / SHOW_DURATION * Math.PI * 2;
      return true;
    },
  };
};
