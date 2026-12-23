import { Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3, type BufferGeometry, type Material, type MeshBasicMaterial, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T_CROWN, T_LOCK } from "../pixi/wheel-beats";
import { T_TINC } from "../pixi/wheel-historia";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import { Basura, type Motor3D } from "./motor";
import { fabricaRueda, type EntradaRueda, type VistaRueda3D } from "./wheel-3d";
import { ACERCA, MIRA_ARRIBA } from "../pixi/wheel-luz";
import { ANCHO_PERSONA, FAROL_DE_MAS, MEDIO_GORRO, claveDelPlano, enFarolDeMas, planoDe, quienesSeVen, seVe, tribunaPara, type Parada, type Plano } from "./wheel-3d-plano";
import { anguloCamara, poseRueda } from "./wheel-3d";
import { escala3D } from "./camara";

/**
 * La kermés de la ruleta: dónde se para la gente, que a todas se les vea la cara y que ninguna tape la rueda, que quien gana no se
 * distinga antes de que la rueda se trabe, que la llama del centro no quede cabeza abajo y que todo se suelte al cerrar.
 */

/** Las pantallas del show, con el radio y el lugar que les da `wheel.ts` en el 3D, y el borde de la caja del relator. */
const PANTALLAS = {
  laptop: { w: 1366, h: 768, R: 266, cx: 683, cy: 383, abajo: 660 },
  televisor: { w: 1920, h: 1080, R: 398, cx: 960, cy: 542, abajo: 971 },
  proyector: { w: 1024, h: 768, R: 240, cx: 512, cy: 370, abajo: 660 },
  celular: { w: 390, h: 844, R: 156, cx: 195, cy: 271, abajo: 724 },
  "celular chico": { w: 320, h: 568, R: 114, cx: 160, cy: 220, abajo: 448 },
  "celular girado": { w: 844, h: 390, R: 125, cx: 422, cy: 214, abajo: 283 },
};
const CUANTAS = [2, 3, 5, 8, 12, 18, 24, 30, 40, 48, 60, 61, 200];

describe.each(Object.entries(PANTALLAS))("la gente en las gradas: %s", (_, q) => {
  const p: Plano = planoDe(q);
  const gradas = (n: number) => tribunaPara(quienesSeVen(n).length, p);

  it("cada persona tiene su lugar: nadie pisa a nadie, todas se ven enteras a lo ancho y nadie está encima de la rueda ni de su tarima", () => {
    for (const n of CUANTAS) {
      const { paradas } = gradas(n);
      expect(paradas).toHaveLength(quienesSeVen(n).length);
      paradas.forEach((a, i) => {
        const medio = (a.alto * ANCHO_PERSONA) / 2, v = seVe(p, a.z, p.alta ? 1 : ACERCA);
        // Con su gorro y todo. En un celular parado, el ala puede rozar el borde.
        const gorro = a.alto * MEDIO_GORRO * (p.alta ? 0.84 : 1);
        expect(a.x - gorro, `${n}: ${i}`).toBeGreaterThanOrEqual(v.x0 - 1e-9);
        expect(a.x + gorro, `${n}: ${i}`).toBeLessThanOrEqual(v.x1 + 1e-9);
        // La tarima va de -1,3 a 1,3 y de -1,37 a 0,13.
        expect(Math.abs(a.x) - medio >= 1.3 - 1e-9 || a.z > 0.13, `${n}: ${i}`).toBe(true);
        for (const b of paradas.slice(i + 1)) expect(Math.abs(a.z - b.z) > 0.4 * a.alto || Math.abs(a.x - b.x) >= a.alto * ANCHO_PERSONA, `${n}: ${i}`).toBe(true);
      });
    }
  });

  it("todas pisan: en el suelo la primera fila, y cada una de atrás en su escalón, con su baranda adelante", () => {
    for (const n of CUANTAS) {
      const { paradas, escalones, vallas } = gradas(n), suelo = Math.min(...paradas.map((a) => a.y));
      for (const a of paradas) {
        const debajo = escalones.filter((e) => Math.abs(a.x - e.x) <= e.ancho / 2 && Math.abs(a.z - e.z) <= e.hondo / 2 + 1e-9);
        expect(Math.max(suelo, ...debajo.map((e) => e.arriba)), `${n}`).toBeCloseTo(a.y, 9);
        expect(vallas.some((v) => v.z > a.z && v.z - a.z < 0.3 * a.alto && v.y === a.y && a.x > v.x0 && a.x < v.x1), `${n}`).toBe(true);
      }
      // La baranda va por debajo de la cintura.
      for (const v of vallas) expect(v.alto).toBeLessThan((paradas[0] as Parada).alto * 0.3);
    }
  });

  it("la luz pasa siempre a quien está al lado: el orden de la lista va en zigzag", () => {
    for (const n of CUANTAS.filter((x) => x > 3)) {
      const { paradas } = gradas(n), mitad = p.alta ? 0 : Math.ceil(paradas.length / 2);
      paradas.forEach((a, i) => {
        const b = paradas[i + 1];
        if (!b || i + 1 === mitad) return;
        const cerca = Math.hypot(a.x - b.x, a.y - b.y);
        // En la misma fila, quien sigue; al cambiar de fila, la de arriba o la de abajo.
        expect(cerca, `${n}: de ${i} a ${i + 1}`).toBeLessThan(a.alto * 1.9);
      });
      if (!p.alta) paradas.forEach((a, i) => expect(Math.sign(a.x), `${n}: ${i}`).toBe(i < mitad ? -1 : 1));
    }
  });

  /** Lo que se ve de cada una con la cámara de verdad: de la barbilla a la frente, y su cabeza entera con el gorro. */
  const vistas = (n: number, zoom: number, t: number): { cara: DOMRectLike; cuerpo: DOMRectLike; z: number }[] => deCerca(n, zoom, t).gente;
  const deCerca = (n: number, zoom: number, t: number) => {
    const s = escala3D(q.h / 720), k = s * q.R, { az, el } = anguloCamara(t), camara = new PerspectiveCamera();
    const reposo = { x: q.w / 2 - q.cx, y: q.h / 2 - q.cy }, y = zoom > 1 ? -MIRA_ARRIBA * q.R : reposo.y;
    aplicarPose(camara, poseRueda({ t, w: q.w, h: q.h, u: q.h / 720, cam: { x: reposo.x, y, zoom, rot: 0, sacudonX: 0, sacudonY: 0 } }, s, az, el), q.w / q.h);
    const v = new Vector3(), punto = (x: number, yy: number, z: number): [number, number] => {
      v.set(x * k, yy * k, z * k).project(camara);
      return [((v.x + 1) / 2) * q.w, ((1 - v.y) / 2) * q.h];
    };
    const caja = (a: Parada, abajo: number, arriba: number, medio: number): DOMRectLike => {
      const [x0, y0] = punto(a.x - medio * a.alto, a.y + arriba * a.alto, a.z), [x1, y1] = punto(a.x + medio * a.alto, a.y + abajo * a.alto, a.z);
      return { x0, y0, x1, y1 };
    };
    return { punto, gente: gradas(n).paradas.map((a) => ({ cara: caja(a, 0.62, 0.92, 0.15), cuerpo: caja(a, 0.45, 1.08, 0.2), z: a.z })) };
  };
  interface DOMRectLike { x0: number; y0: number; x1: number; y1: number }

  it("a todas se les ve la cara, entera y sin nadie adelante, con la cámara de cada tramo", () => {
    for (const n of CUANTAS) for (const [zoom, t] of p.alta ? [[1, 5], [1, 13]] as const : [[1, 5], [ACERCA, 13]] as const) {
      const todas = vistas(n, zoom, t);
      todas.forEach((a, i) => {
        expect(a.cara.x0, `${n}: ${i}`).toBeGreaterThan(0);
        expect(a.cara.x1, `${n}: ${i}`).toBeLessThan(q.w);
        expect(a.cara.y0, `${n}: ${i}`).toBeGreaterThan(0);
        expect(a.cara.y1, `${n}: ${i}`).toBeLessThan(p.alta ? q.abajo : q.h);
        const area = (a.cara.x1 - a.cara.x0) * (a.cara.y1 - a.cara.y0);
        let tapada = 0;
        for (const b of todas) if (b.z > a.z + 0.01) tapada += Math.max(0, Math.min(a.cara.x1, b.cuerpo.x1) - Math.max(a.cara.x0, b.cuerpo.x0)) * Math.max(0, Math.min(a.cara.y1, b.cuerpo.y1) - Math.max(a.cara.y0, b.cuerpo.y0));
        expect(tapada / area, `${n}: ${i}, a ${zoom}`).toBeLessThan(0.12);
      });
    }
  });

  it("con varios premios, ningún farol de más le tapa la cara a nadie, esté donde esté en el borde", () => {
    for (const n of CUANTAS) {
      const { punto, gente } = deCerca(n, p.alta ? 1 : ACERCA, 13);
      // La cara es redonda: 1 es su borde y 0, el medio. El aro ya le roza el cachete a quien está al lado, y es lo más que se permite.
      let adentro = Infinity;
      for (let a = 0; a < 360; a += 3) for (const [x, y] of [[0, 1.33], [-0.108, 1.24], [0.108, 1.24], [-0.1, 1.1], [0.1, 1.1]] as const) {
        const r = enFarolDeMas(y), m = x * FAROL_DE_MAS.chico, g = (a * Math.PI) / 180;
        const [px, py] = punto(Math.sin(g) * r + Math.cos(g) * m, Math.cos(g) * r - Math.sin(g) * m, FAROL_DE_MAS.frente + 0.17 * FAROL_DE_MAS.chico);
        for (const { cara: c } of gente) adentro = Math.min(adentro, Math.hypot((2 * px - c.x0 - c.x1) / (c.x1 - c.x0), (2 * py - c.y0 - c.y1) / (c.y1 - c.y0)));
      }
      expect(adentro, `${n}`).toBeGreaterThan(0.75);
    }
  });

  it("nadie tapa la rueda: adelante, todas quedan debajo", () => {
    for (const n of CUANTAS) for (const a of gradas(n).paradas) if (a.z > 0) {
      const k = p.dist / (p.dist - a.z), alto = p.ojoY + (a.y + a.alto * 1.08 - p.ojoY) * k;
      expect(alto, `${n}`).toBeLessThan(-1.03);
    }
  });
});

describe("a quiénes se ve", () => {
  it("hasta sesenta, a todas y en su orden, en cualquier pantalla. Con más, sesenta, parejas entre los gajos", () => {
    for (const n of [1, 2, 5, 12, 18, 24, 25, 40, 48, 60]) expect(quienesSeVen(n).map((x) => x.persona), `${n}`).toEqual(Array.from({ length: n }, (_, i) => i));
    for (const n of [61, 90, 200]) {
      const q = quienesSeVen(n);
      expect(q).toHaveLength(60);
      for (let u = 0; u < 24; u++) expect([2, 3]).toContain(q.filter((x) => x.unidad === u).length);
      q.forEach((x, i) => i && expect(x.persona).toBeGreaterThan((q[i - 1] as { persona: number }).persona));
    }
    expect(quienesSeVen(40, 6)).toHaveLength(6);
  });

  it("el lugar se rearma con otra pantalla, y no con una diferencia de un píxel", () => {
    expect(claveDelPlano(planoDe({ w: 1366, h: 768, R: 270 }))).toBe(claveDelPlano(planoDe({ w: 1367, h: 768, R: 270 })));
    expect(claveDelPlano(planoDe({ w: 1366, h: 768, R: 270 }))).not.toBe(claveDelPlano(planoDe({ w: 768, h: 1366, R: 270 })));
  });
});

/* ------------------------------------------------------------------ la escena de verdad, sin placa */

const { w, h, R } = PANTALLAS.laptop;
const NOMBRES = Array.from({ length: 12 }, (_, i) => `Persona ${String.fromCharCode(65 + i)}`);

beforeEach(() => {
  const c = new Proxy({ measureText: () => ({ width: 10 }), createRadialGradient: () => ({ addColorStop: () => undefined }) } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => c, addEventListener: () => undefined }) });
});
afterEach(() => vi.unstubAllGlobals());

function montar(tema: "claro" | "oscuro" = "oscuro"): { motor: Motor3D; vista: VistaRueda3D } {
  const escena = new Scene(), camara = new PerspectiveCamera();
  const motor = {
    escena, camara, basura: new Basura(), tema, auditoria: null,
    ajustes: { nivel: "alta", pixelRatio: 1, sombras: "no", particulas: 1, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } }, getContext: () => ({ isContextLost: () => false }) },
    alCambiarNivel: () => undefined,
    tamano: () => ({ w, h }),
    pantalla: () => ({ x: 1, y: 2, alto: 3 }),
    cuadro(e: EntradaRueda, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
  return { motor, vista: fabricaRueda(motor, { tema, auditar: false }) };
}
const entrada = (o: Partial<EntradaRueda> = {}): EntradaRueda => ({
  t: 8, w, h, u: h / 720, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
  R, version: 1, letra: 16, angulo: 0.4, velocidad: 0, paleta: 0, golpePaleta: 1, cubo: 0, foquitos: 64, encendidos: false, ganan: null, gente: NOMBRES,
  gajos: Array.from({ length: 24 }, (_, j) => ({ color: 0xe93d9c, nombre: NOMBRES[j % 12] as string })),
  ...o,
});
/** Los muñecos: la malla con los huesos en una textura. Lo que guarda dice dónde está cada uno, qué postura tiene, su color y su luz. */
const datosDeLaGente = (escena: Object3D): Float32Array[] => {
  const sale: Float32Array[] = [];
  escena.traverse((o) => {
    const datos = ((o as Mesh).material as Material | undefined)?.userData?.datos as Float32Array | undefined;
    if (datos && (o as Mesh).visible) sale.push(Float32Array.from(datos));
  });
  return sale;
};
const conLuz = (o: Partial<EntradaRueda> = {}): EntradaRueda => entrada({ recorrido: 60, real: 0.4, ...o });

describe.each(["claro", "oscuro"] as const)("la kermés armada, con el tema %s", (tema) => {
  it("hasta que la rueda se traba, nadie se distingue por ganar: la escena es la misma con cualquiera", () => {
    const foto = (persona: number, t: number): string => {
      const { motor, vista } = montar(tema);
      // `wheel.ts` dice quién gana recién con la rueda trabada.
      vista.frame(conLuz({ t, premiados: t >= T_LOCK ? [{ persona, tinkazo: T_TINC }] : null }));
      return JSON.stringify(datosDeLaGente(motor.escena).map((d) => [...d].map((x) => Math.round(x * 1e4))));
    };
    for (const t of [3, 9, 13, T_LOCK - 0.01]) expect(foto(2, t)).toBe(foto(7, t));
    expect(foto(2, T_CROWN + 0.6)).not.toBe(foto(7, T_CROWN + 0.6));
  });

  it("la gente está viva: se mueve siempre, a quien le toca la luz se le aclara la cara, y con el golpe festejan todas", () => {
    const { motor, vista } = montar(tema), A = (Math.PI * 2) / 24;
    /** La fila de cada persona: sus huesos, sus colores y su luz. */
    const filas = (e: Partial<EntradaRueda>): Float32Array[] => {
      vista.frame(conLuz(e));
      const d = datosDeLaGente(motor.escena)[0] as Float32Array, k = d.length / 12;
      return Array.from({ length: 12 }, (_, i) => d.slice(i * k, (i + 1) * k));
    };
    const distintas = (a: Float32Array[], b: Float32Array[]): number[] => a.flatMap((f, i) => (f.some((x, k) => Math.abs(x - ((b[i] as Float32Array)[k] as number)) > 1e-4) ? [i] : []));
    expect(distintas(filas({ t: 12 }), filas({ t: 12.3 }))).toHaveLength(12);
    // La luz en la quinta persona: su penumbra es la menor.
    const penumbra = (f: Float32Array): number => f[f.length - 4] as number;
    const con = filas({ t: 13, angulo: -4.4 * A }).map(penumbra);
    expect(con.indexOf(Math.min(...con))).toBe(4);
    expect(con.filter((x) => x < 0.2)).toHaveLength(1);
    // Y a las demás se les ve la cara igual, también en el apagón y antes de que la luz las visite: nunca más de media penumbra.
    for (const e of [{ t: 13 }, { t: 1.5, recorrido: 0 }, { t: T_LOCK + 0.1 }, { t: T_TINC - 0.05, premiados: [{ persona: 4, tinkazo: T_TINC }] }]) for (const x of filas(e).map(penumbra)) expect(x, `${e.t}`).toBeLessThanOrEqual(0.5);
    // Antes de frenar es pareja para todas, también mientras arranca despacio.
    const arranca = filas({ t: 1.5, angulo: -4.4 * A }).map(penumbra);
    expect(Math.max(...arranca) - Math.min(...arranca)).toBeLessThan(1e-6);
    // Con el golpe todas saltan: a cada una se la ve más arriba que quieta en algún momento.
    const alto = (f: Float32Array): number => f[7] as number, quietas = filas({ t: 13 }).map(alto), arriba = quietas.map(() => -Infinity);
    for (let t = T_CROWN + 0.6; t < T_CROWN + 2; t += 0.05) filas({ t, premiados: [{ persona: 4, tinkazo: T_TINC }] }).forEach((f, i) => (arriba[i] = Math.max(arriba[i] as number, alto(f))));
    arriba.forEach((y, i) => expect(y, `${i}`).toBeGreaterThan((quietas[i] as number) + 0.02));
  });

  it("toda la lista está en una sola malla, y quien no entraba en las gradas aparece en el lugar de su gajo si gana", () => {
    const { motor, vista } = montar(tema), lista = Array.from({ length: 200 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" }));
    vista.frame(conLuz({ gente: lista, gajos, t: 13 }));
    expect(datosDeLaGente(motor.escena)).toHaveLength(1);
    expect(vista.pantallaDe(5)).toBeNull();
    vista.frame(conLuz({ gente: lista, gajos, t: T_CROWN + 0.5, premiados: [{ persona: 5, tinkazo: T_TINC }] }));
    expect(datosDeLaGente(motor.escena)).toHaveLength(2);
    expect(vista.pantallaDe(5)).not.toBeNull();
  });

  it("la llama del centro nunca queda cabeza abajo, gire lo que gire la rueda", () => {
    const { motor, vista } = montar(tema);
    for (const cubo of [-1.2, -0.4, 0, 0.7, 1.2]) {
      vista.frame(entrada({ cubo, angulo: cubo * 30 }));
      let llama: Mesh | null = null;
      motor.escena.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && m.geometry.type === "ExtrudeGeometry" && Math.abs(m.position.z - 0.07) < 1e-9 && m.parent instanceof Group) llama = m;
      });
      const arriba = new Vector3(0, 1, 0).transformDirection((llama as unknown as Mesh).matrixWorld);
      expect(arriba.y).toBeGreaterThan(0.97);
    }
  });

  it("la fiesta sigue en la plaza: quien ganó sale de su lugar con su foquito, y las gradas dejan de dibujarlo", () => {
    const { motor, vista } = montar(tema), ganan = { t: T_CROWN + 0.4, premiados: [{ persona: 4, tinkazo: T_TINC }] };
    vista.frame(conLuz(ganan));
    const f = vista.fiesta?.({ ganadores: [4], retrato: false }), de = f?.gente?.donde(4);
    expect(vista.conSuGente).toBe(true);
    expect(de).not.toBeNull();
    // Adelante de todos, con lugar: ni la rueda ni las gradas llegan hasta ahí.
    for (let i = 0; i < 12; i++) expect((f?.lugar.z ?? 0) - (f?.gente?.donde(i)?.z ?? 0)).toBeGreaterThan((f?.lugar.alto ?? 0) * 1.1);
    expect(f?.obsequio?.(0)).toMatchObject({ donde: "habil", yaLoTiene: true });
    const antes = datosDeLaGente(motor.escena)[0] as Float32Array;
    f?.gente?.sacar(4);
    vista.frame(conLuz(ganan));
    const fila = antes.length / 12, dato = datosDeLaGente(motor.escena)[0] as Float32Array;
    const cambiaron = Array.from({ length: 12 }, (_, i) => i).filter((i) => dato.slice(i * fila, i * fila + 12).some((x, k) => Math.abs(x - (antes[i * fila + k] as number)) > 1e-6));
    expect(cambiaron).toEqual([4]);
  });

  it("los foquitos del aro no corren ni titilan: quietos hasta la traba, apagados en el apagón y dorados con el tinkazo", () => {
    const { motor, vista } = montar(tema);
    const luces = (e: Partial<EntradaRueda>): number[] => {
      vista.frame(entrada(e));
      let m: InstancedMesh | null = null;
      motor.escena.traverse((o) => {
        const q = o as InstancedMesh;
        if (q.isInstancedMesh && q.count === 64 && q.geometry.type === "SphereGeometry") m = q;
      });
      return [...((m as unknown as InstancedMesh).instanceColor?.array ?? [])];
    };
    const antes = luces({ t: 3 });
    for (const t of [3.4, 6, 9.9, 14, T_LOCK - 0.01]) expect(luces({ t, angulo: t })).toEqual(antes);
    const suma = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    expect(suma(luces({ t: T_LOCK + 0.2 }))).toBeLessThan(suma(antes) * 0.3);
    const todas = luces({ t: T_CROWN + 1, ganan: [3] });
    for (let i = 3; i < todas.length; i += 3) expect(todas.slice(i, i + 3)).toEqual(todas.slice(0, 3));
    expect(todas).not.toEqual(antes);
  });

  it("la ciudad: encendida un instante, a oscuras hasta el tinkazo, y con el golpe entera, de la rueda a los cerros", () => {
    const { motor, vista } = montar(tema);
    const ola = (t: number): number => {
      vista.frame(entrada({ t }));
      let cuanto = -9;
      motor.escena.traverse((o) => {
        const m = (o as Mesh).material as MeshBasicMaterial | undefined;
        if (!m?.vertexColors || !(o as Mesh).geometry.getAttribute("apagada")) return;
        const s = { uniforms: {} as Record<string, { value: number }>, vertexShader: "", fragmentShader: "" };
        m.onBeforeCompile(s as never, null as never);
        cuanto = s.uniforms.uOla?.value ?? cuanto;
      });
      return cuanto;
    };
    expect(ola(0)).toBeGreaterThan(1);
    for (const t of [1.2, 5, 14, T_LOCK, T_TINC]) expect(ola(t), `${t}`).toBeLessThan(0);
    const camina = [0.1, 0.2, 0.3, 0.4].map((d) => ola(T_TINC + d));
    camina.forEach((x, i) => i && expect(x).toBeGreaterThan(camina[i - 1] as number));
    expect(ola(T_CROWN)).toBeGreaterThan(1);
    expect(ola(T_CROWN + 3)).toBeGreaterThan(1);
  });

  it("con otra lista de la misma cantidad se rearma solo la gente, y con otra pantalla lo de antes se suelta", () => {
    const { motor, vista } = montar(tema);
    vista.frame(entrada());
    const geos = (): Set<BufferGeometry> => {
      const s = new Set<BufferGeometry>();
      motor.escena.traverse((o) => {
        const g = (o as Mesh).geometry as BufferGeometry | undefined;
        if (g) s.add(g);
      });
      return s;
    };
    const antes = geos(), sueltas = new Set<BufferGeometry>();
    for (const g of antes) g.addEventListener("dispose", () => sueltas.add(g));
    vista.frame(entrada({ gente: [...NOMBRES].reverse() }));
    const quedan = geos(), salieron = [...antes].filter((g) => !quedan.has(g));
    // Los muñecos, los foquitos, sus luces, las sombras y los haces: ni una malla de la kermés.
    expect(salieron.length).toBeLessThanOrEqual(6);
    expect(salieron.every((g) => sueltas.has(g))).toBe(true);
    vista.frame(entrada({ w: 390, h: 844, R: 156, u: 1, version: 2, centro: { x: 195, y: 320 } }));
    const ahora = geos(), idas = [...antes].filter((g) => !ahora.has(g));
    expect(idas.length).toBeGreaterThan(8);
    expect(idas.every((g) => sueltas.has(g))).toBe(true);
    const vivas = new Set<unknown>();
    motor.escena.traverse((o) => {
      const m = o as Mesh;
      for (const x of [m.geometry, ...(m.material ? [m.material].flat() : [])] as (BufferGeometry | Material | undefined)[]) if (x) {
        vivas.add(x);
        (x as Material).addEventListener("dispose", () => vivas.delete(x));
      }
    });
    vista.destruir();
    motor.basura.vaciar();
    expect(vivas.size).toBe(0);
  });

  it("el mismo cuadro da lo mismo, y no se usa el azar", () => {
    const azar = vi.spyOn(Math, "random");
    const foto = (): string => {
      const { motor, vista } = montar(tema);
      // three.js pone un identificador al azar a cada cosa que arma: eso lo presta el motor. Acá se mira el cuadro que sigue.
      vista.frame(entrada({ t: 6 }));
      azar.mockClear();
      vista.frame(entrada({ t: 6.5 }));
      expect(azar).not.toHaveBeenCalled();
      const n: number[] = [];
      motor.escena.traverse((o) => {
        if ((o as InstancedMesh).isInstancedMesh) n.push(...(o as InstancedMesh).instanceMatrix.array.slice(0, 160));
      });
      return JSON.stringify(n);
    };
    expect(foto()).toBe(foto());
    azar.mockRestore();
  });
});
