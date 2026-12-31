// Cadeiras, banquetas e engradados soltos, com o Jolt Physics (MIT): dá para esbarrar, empurrar e derrubar.
// Cada aparelho cuida dos seus; sem o Jolt, os objetos só ficam parados no lugar.
import * as THREE from 'three';
import { BALCAO, SALA, garrafaCeva } from './bar.js';

const URL_JOLT = 'https://cdn.jsdelivr.net/npm/jolt-physics@1.1.2/dist/jolt-physics.wasm-compat.js';

export function criarObjetos(cena, bar, som) {
  const { cadeira, engradado, banqueta } = bar.modelos, itens = [];
  // partes: caixas [meia largura, meia altura, meia profundidade, x, y, z] a partir do chão do objeto.
  const por = (modelo, x, y, z, ry, massa, partes, tipo) => { const o = modelo.clone(); o.position.set(x, y, z); o.rotation.y = ry; cena.add(o); itens.push({ o, modelo, massa, partes, tipo, ini: o.position.clone(), q0: o.quaternion.clone() }); };
  const CAD = [[0.23, 0.02, 0.22, 0, 0.42, 0], [0.22, 0.21, 0.025, 0, 0.66, 0.2], ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [0.03, 0.2, 0.03, a * 0.23, 0.2, b * 0.23]))];
  bar.mesinhas.forEach(([x, z], i) => { const l = i === 2 ? -1 : 1;
    for (const [dx, dz, r] of [[-0.62, 0.05, -1.5], [0.64, 0.02, 1.6], [0.05, 0.62 * l, l > 0 ? 0.1 : 3.2]]) por(cadeira, x + dx, 0, z + dz, r, 3, CAD, 'plastico'); });
  for (const z of [-2.0, -1.1, -0.2]) por(banqueta, BALCAO.x0 - 0.36, 0, z, z, 6, [[0.17, 0.03, 0.17, 0, 0.85, 0], [0.16, 0.4, 0.16, 0, 0.41, 0]], 'metal');
  const ENG = [[0.25, 0.125, 0.2, 0, 0.125, 0]];
  for (const [x, y, z, r] of [[3.35, 0, 3.45, 0.05], [3.36, 0.252, 3.44, -0.08], [3.34, 0.504, 3.46, 0.1], [2.95, 0, 3.6, 0.4]]) por(engradado, x, y, z, r, 5, ENG, 'plastico');
  const ceva = garrafaCeva();
  bar.mesinhas.forEach(([x, z]) => { for (const [a, b] of [[-0.12, 0.1], [0.05, -0.12], [0.2, 0.08]]) por(ceva, x + a, 0.734, z + b, a * 9, 0.6, [[0.03, 0.135, 0.03, 0, 0.135, 0]], 'vidro'); });

  let j = null;
  (async () => {
    const J = await (await import(URL_JOLT)).default();
    const st = new J.JoltSettings(), par = new J.ObjectLayerPairFilterTable(2); par.EnableCollision(0, 1); par.EnableCollision(1, 1);
    const bp = new J.BroadPhaseLayerInterfaceTable(2, 2); bp.MapObjectToBroadPhaseLayer(0, new J.BroadPhaseLayer(0)); bp.MapObjectToBroadPhaseLayer(1, new J.BroadPhaseLayer(1));
    st.mObjectLayerPairFilter = par; st.mBroadPhaseLayerInterface = bp; st.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, par, 2);
    const jolt = new J.JoltInterface(st), bi = jolt.GetPhysicsSystem().GetBodyInterface();
    const Q = (q) => new J.Quat(q.x, q.y, q.z, q.w), id = new THREE.Quaternion();
    const corpo = (forma, x, y, z, q, tipo, camada, massa) => {
      const c = new J.BodyCreationSettings(forma, new J.RVec3(x, y, z), Q(q), tipo, camada);
      if (massa) { c.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; c.mMassPropertiesOverride.mMass = massa; }
      c.mFriction = 0.55; c.mRestitution = 0.15; const b = bi.CreateBody(c); bi.AddBody(b.GetID(), massa ? J.EActivation_DontActivate : J.EActivation_Activate); J.destroy(c); return b;
    };
    const fixa = (w, h, d, x, y, z) => corpo(new J.BoxShape(new J.Vec3(w, h, d), 0.004), x, y, z, id, J.EMotionType_Static, 0);
    const S = SALA, mx = (S.x0 + S.x1) / 2, L = (S.x1 - S.x0) / 2, P = S.z1;
    fixa(L + 2, 0.5, P + 2, mx, -0.5, 0); fixa(L, 2, 0.5, mx, 2, S.z0 - 0.5); fixa(L, 2, 0.5, mx, 2, S.z1 + 0.5); fixa(0.5, 2, P, S.x0 - 0.5, 2, 0); fixa(0.5, 2, P, S.x1 + 0.5, 2, 0);
    fixa(1.26, 0.42, 0.71, 0, 0.42, 0); fixa((BALCAO.x1 - BALCAO.x0) / 2, BALCAO.alt / 2, (BALCAO.z1 - BALCAO.z0) / 2, (BALCAO.x0 + BALCAO.x1) / 2, BALCAO.alt / 2, (BALCAO.z0 + BALCAO.z1) / 2);
    for (const [x, z] of bar.mesinhas) fixa(0.35, 0.012, 0.35, x, 0.722, z);
    for (const it of itens) {
      const cs = new J.StaticCompoundShapeSettings(); cs.AddRef();
      for (const [w, h, d, x, y, z] of it.partes) cs.AddShape(new J.Vec3(x, y, z), J.Quat.prototype.sIdentity(), new J.BoxShapeSettings(new J.Vec3(w, h, d), 0.003), 0);
      it.b = corpo(cs.Create().Get(), it.ini.x, it.ini.y, it.ini.z, it.q0, J.EMotionType_Dynamic, 1, it.massa);
    }
    const gente = Array.from({ length: 6 }, () => corpo(new J.CapsuleShape(0.6, 0.24), 0, -5, 0, id, J.EMotionType_Kinematic, 1));
    j = { J, jolt, bi, gente, p: new J.RVec3(0, 0, 0), q: new J.Quat(0, 0, 0, 1) };
  })().catch((e) => console.warn('Sem física nos objetos:', e.message));

  return {
    get pronto() { return Boolean(j); }, itens,
    /** pessoas: [{x, z}] de quem anda pelo bar. */
    atualizar(dt, pessoas) {
      if (!j || dt <= 0) return;
      j.gente.forEach((b, i) => { const p = pessoas[i], a = b.GetPosition(), y = p ? 0.86 : -5; j.p.Set(p?.x ?? 0, y, p?.z ?? 0);
        if (Math.hypot(a.GetX() - (p?.x ?? 0), a.GetY() - y, a.GetZ() - (p?.z ?? 0)) > 0.6) j.bi.SetPosition(b.GetID(), j.p, j.J.EActivation_Activate); else j.bi.MoveKinematic(b.GetID(), j.p, j.q, dt); });
      j.jolt.Step(Math.min(dt, 1 / 30), dt > 1 / 55 ? 2 : 1);
      for (const it of itens) {
        if (!it.b.IsActive()) { it.v = 0; continue; }
        const p = it.b.GetPosition(), q = it.b.GetRotation(), v = it.b.GetLinearVelocity(), vel = Math.hypot(v.GetX(), v.GetY(), v.GetZ());
        it.o.position.set(p.GetX(), p.GetY(), p.GetZ()); it.o.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
        if (Math.abs(vel - (it.v ?? 0)) > 0.9) som.batida(it.tipo, Math.min(1, Math.abs(vel - it.v) / 3), it.o.position); it.v = vel; it.mexeu = true;
      }
    },
  };
}
