// Imagem final: brilho das luzes e a bebedeira (visão dupla, embaçado, balanço e olho fechando).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const BEBUM = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, n: { value: 0 }, olho: { value: 0 }, asp: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `
    varying vec2 u; uniform sampler2D tDiffuse; uniform float t, n, olho, asp;
    vec3 le(vec2 p){ return min(max(texture2D(tDiffuse, clamp(p, .001, .999)).rgb, vec3(0.)), vec3(12.)); }
    vec3 borra(vec2 p, float r){ vec3 s = le(p); for (int i = 0; i < 12; i++){ float a = float(i) * 2.399, d = r * sqrt((float(i) + .5) / 12.); s += le(p + vec2(cos(a) / asp, sin(a)) * d); } return s / 13.; }
    void main(){
      vec2 p = u, c = u - .5; vec3 cor;
      if (n < .01) cor = le(p);
      else {
        p += n * .012 * vec2(sin(t * 1.1 + u.y * 5.), cos(t * .9 + u.x * 4.));
        p = .5 + (p - .5) * (1. - n * .05 * (1. + sin(t * .7)));
        float bl = max(0., n - .22) * .016 * (1. + .6 * sin(t * .8)) + n * dot(c, c) * .03;
        vec2 dp = max(0., n - .3) * .075 * vec2(sin(t * .53), .35 * cos(t * .71));
        vec3 a = borra(p + dp, bl), b = borra(p - dp, bl);
        cor = mix(a, b, .5 * smoothstep(.3, .5, n));
        float k = n * .006; cor.r = mix(cor.r, le(p + dp + c * k * 3.).r, .5); cor.b = mix(cor.b, le(p - dp - c * k * 3.).b, .5);
        cor = mix(cor, cor * vec3(1.12, 1.02, .8), n * .6);
      }
      cor *= 1. - dot(c, c) * (.55 + n * 1.5);
      float ab = 1. - olho; cor *= smoothstep(ab * .62 + .02, ab * .62 - .16 + olho * .1, abs(c.y) + c.x * c.x * .35 * olho) * step(olho, .995);
      gl_FragColor = vec4(cor, 1.);
    }`,
};

export function criarEfeitos(r, cena, cam) {
  const alvo = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const c = new EffectComposer(r, alvo), brilho = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.55, 1.05), bebum = new ShaderPass(BEBUM);
  c.addPass(new RenderPass(cena, cam)); c.addPass(bebum); c.addPass(brilho); c.addPass(new OutputPass());
  return {
    brilho, u: bebum.uniforms, alvo: c.renderTarget1,
    tamanho(w, h, dpr) { c.setPixelRatio(dpr); c.setSize(w, h); bebum.uniforms.asp.value = w / h; },
    desenhar(t, nivel, olho) { const u = bebum.uniforms; u.t.value = t; u.n.value = nivel; u.olho.value = olho; c.render(); },
  };
}
