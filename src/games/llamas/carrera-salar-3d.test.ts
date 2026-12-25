// @vitest-environment jsdom
import { Box3, Color, InstancedMesh, Matrix4, Mesh, Vector3, type Material, type Object3D, type Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { abrirPrevia, mundoArmado } from "../previa";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { ZC, escala3D, type Corredora3D, type Geometria3D } from "./carrera-3d-mapa";
import { SIN_REFLEJO } from "./carrera-edicion";
import { ROSADO } from "./carrera-salida";
import { EDICION_SALAR } from "./carrera-salar-edicion";
import { QUIETA } from "./llama-marcha";

/** La escena del Salar, armada de verdad con una placa de mentira. */
const PISTA: Geometria3D = {
  w: 1280, h: 720, u: 1, F0: -70, Xs: 0, metaX: 3000, gateX: -900, y0: -100, y1: 100, carY0: -100, carY1: 100, carN: 3, zonas: [{ desde: 200, hasta: 900, tipo: "barro", color: 0, acento: 0 }, { desde: 900, hasta: 1500, tipo: "cuesta", color: 0, acento: 0 }], pasoPostes: 150,
  conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620, rotuloMeta: "", rotuloSalida: "", vallas: [],
  rocas: [{ tipo: "roca", x: 600, y: 90, a: 14, b: 12, alto: 12, giro: 1 }, { tipo: "mata", x: 1000, y: -90, a: 10, b: 10, alto: 20, giro: 2 }] as never,
  bordeCorral: { arriba: -120, abajo: 120 }, bordeMeta: { arriba: -120, abajo: 120 }, bordePista: { arriba: -120, abajo: 120 }, altoLlama: 130,
};
const NOMBRES = ["Ana", "Beto", "Nora"];
const gente = (en: number): Corredora3D[] => NOMBRES.map((_, persona) => ({ persona, x: 500 + 90 * persona + en, y: -60 + 60 * persona, salto: 0, esc: 1, velocidad: 1, momento: null, andar: { ...QUIETA, fase: 3 + en / 200 }, semilla: 0.4 }));
const armar = (edicion = true) => escenaDePrueba(PISTA, { nombres: NOMBRES, grupos: [[0, 1, 2]] }, edicion ? EDICION_SALAR : undefined);
const buscar = (e: Scene, que: string): InstancedMesh[] => { const l: InstancedMesh[] = []; e.traverse((o) => void (o.userData.que === que && l.push(o as InstancedMesh))); return l; };
afterEach(() => { abrirPrevia(false); vi.restoreAllMocks(); });

describe("el Salar de noche en 3D", () => {
  it("cada llama lleva su farolito, colgado de su pechera y del color de quien la monta", async () => {
    const { vista, frame } = await armar(), escena = frame({ t: 8, gente: gente(0), cam: { x: 600, y: 0, zoom: 1, rot: 0 } });
    const [farol] = buscar(escena, "farolito"), s = escala3D(1), m = new Matrix4(), p = new Vector3();
    expect(farol).toBeDefined();
    expect(farol!.count).toBe(3);
    const rigX = gente(0).map((c) => c.x * s);
    for (let i = 0; i < 3; i++) {
      farol!.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      // Adelante de la llama, a la altura del pecho, y nunca en el agua.
      const x = rigX.reduce((a, b) => (Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a));
      expect(p.x - x).toBeGreaterThan(0);
      expect(p.y).toBeGreaterThan(0.5);
    }
    vista.destruir();
  });

  it("la luz del farolito le llega a la lana del pecho, y a la llama de la carrera de siempre no le cambia nada", async () => {
    const rojo = async (edicion: boolean): Promise<number[]> => {
      const { vista, frame } = await armar(edicion), escena = frame({ t: 8, gente: gente(0) }), [cuello] = buscar(escena, "cuello"), c = cuello!.geometry.getAttribute("color");
      const sale = Array.from({ length: c.count }, (_, i) => c.getX(i));
      vista.destruir();
      return sale;
    };
    const antes = await rojo(false), noche = await rojo(true);
    expect(noche.length).toBe(antes.length);
    expect(noche.every((v, i) => v >= antes[i]! - 1e-6)).toBe(true);
    expect(noche.filter((v, i) => v > 1.3 * antes[i]!).length).toBeGreaterThan(10);
    expect(await rojo(false)).toEqual(antes);
  });

  it("no pone nada en el camino que la carrera de siempre no tenga", async () => {
    const s = escala3D(1), camino = new Box3(new Vector3(-20, 0.35, -100 * s * ZC), new Vector3(2900 * s, 3, 100 * s * ZC));
    const estorban = async (edicion: boolean): Promise<number> => {
      const { vista, frame } = await armar(edicion), escena = frame({ t: 0 }), caja = new Box3(), m = new Matrix4();
      const camara = escena.children.find((o) => (o as { isCamera?: boolean }).isCamera);
      let n = 0;
      const deLaCamara = (o: Object3D): boolean => { for (let q: Object3D | null = o; q; q = q.parent) if (q === camara) return true; return false; };
      escena.traverse((o) => {
        const malla = o as Mesh & InstancedMesh;
        // Las luces dadas vuelta se dibujan debajo del agua, y la gente y los puntos se miden de otra manera.
        if (!malla.isMesh || !malla.visible || o.userData.tipo || o.userData.figura || o.userData.aparte || deLaCamara(o) || (malla.material as { userData?: { datos?: unknown } }).userData?.datos) return;
        malla.geometry.computeBoundingBox();
        const mirar = (matriz: Matrix4): void => { if (caja.copy(malla.geometry.boundingBox!).applyMatrix4(matriz).intersectsBox(camino)) n++; };
        if (!malla.isInstancedMesh) return mirar(malla.matrixWorld);
        for (let i = 0; i < malla.count; i++) { malla.getMatrixAt(i, m); mirar(m.premultiply(malla.matrixWorld)); }
      });
      vista.destruir();
      return n;
    };
    expect(await estorban(true)).toBeLessThanOrEqual(await estorban(false));
  });

  it("el agua, el cielo y las ondas no se miran en el espejo, y las llamas sí", async () => {
    const { vista, frame } = await armar(), escena = frame({ t: 8, gente: gente(0), cam: { x: 600, y: 0, zoom: 1, rot: 0 } });
    const [agua] = buscar(escena, "agua");
    expect(agua!.layers.isEnabled(0)).toBe(false);
    expect(agua!.layers.isEnabled(SIN_REFLEJO)).toBe(true);
    const camara = escena.children.find((o) => (o as { isCamera?: boolean }).isCamera)!;
    expect(camara.layers.isEnabled(SIN_REFLEJO)).toBe(true);
    let llamas = 0;
    escena.traverse((o) => { if (o.userData.figura === "llama") { llamas++; expect(o.layers.isEnabled(0)).toBe(true); } });
    expect(llamas).toBeGreaterThan(0);
    vista.destruir();
  });

  it("lo que señala a quien se queda y a quien tropieza se ve una sola vez: el aro del piso y las marcas no se miran en el espejo", async () => {
    const { vista, frame } = await armar(), conSusto = gente(0).map((c, i) => (i ? c : { ...c, momento: { kind: "susto", p: 0.5 } as never }));
    const escena = frame({ t: 8, gente: conSusto, sale: { persona: 1, k: 1 } }), aros: Object3D[] = [], avisos: Object3D[] = [];
    escena.traverse((o) => {
      if ((o as Mesh).isMesh && ((o as Mesh).material as { color?: Color }).color?.getHex() === ROSADO && o.parent?.userData.fueraDelVideo) aros.push(o);
      if ((o as { isSprite?: boolean }).isSprite) avisos.push(o);
    });
    expect(aros).toHaveLength(1);
    expect(aros[0]!.parent!.visible).toBe(true);
    expect(avisos.length).toBeGreaterThanOrEqual(3);
    for (const o of [...aros, ...avisos]) expect([o.layers.isEnabled(0), o.layers.isEnabled(SIN_REFLEJO)]).toEqual([false, true]);
    vista.destruir();
  });

  it("con el título arriba no se dibuja ni el espejo ni el cielo de una vez: se piden de a poco, y al largar ya está todo", async () => {
    abrirPrevia(true);
    const { vista, placa } = await escenaDePrueba(PISTA, { nombres: NOMBRES, grupos: [[0, 1, 2]] }, EDICION_SALAR, { sombras: "mapa" });
    const e = { t: 0, w: 800, h: 450, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0 }, gente: gente(0), borla: null, campeona: -1, corona: -1, efectos: [], horas: [] } as Parameters<typeof vista.frame>[0];
    vista.frame(e);
    expect(placa).toEqual([]);
    let cuadros = 0, enUno = 0;
    for (let listo = false; !listo; cuadros++) {
      const antes = placa.filter((p) => p.hace === "dibuja").length;
      listo = mundoArmado();
      enUno = Math.max(enUno, placa.filter((p) => p.hace === "dibuja").length - antes);
      expect(cuadros).toBeLessThan(400);
    }
    // El cielo, por fajas y una por cuadro. La escena todavía no se dibujó, ni en la pantalla ni en el espejo.
    const fajas = placa.filter((p) => p.hace === "dibuja");
    expect(fajas.length).toBeGreaterThan(5);
    expect(fajas.every((p) => p.aparte && p.que.children.length === 1)).toBe(true);
    expect(enUno).toBe(1);
    const enElEspejo = placa.filter((p) => p.hace === "arma" && p.aparte);
    expect(enElEspejo.length).toBeGreaterThan(5);
    expect(enElEspejo.every((p) => p.que.layers.isEnabled(0))).toBe(true);
    placa.length = 0;
    vista.frame(e);
    expect(placa.map((p) => [p.hace, p.aparte])).toEqual([["dibuja", true], ["dibuja", false]]);
    vista.destruir();
  });

  it("si el título se saltó, el cielo se termina antes de dibujar: la noche nunca sale negra", async () => {
    const { vista, placa, frame } = await armar();
    frame({ t: 0 });
    const cual = placa.map((p) => (p.que.children.length === 1 ? "cielo" : "escena"));
    expect(cual.at(-1)).toBe("escena");
    expect(cual.lastIndexOf("cielo")).toBe(cual.length - 2);
    placa.length = 0;
    frame({ t: 0.1 });
    expect(placa).toHaveLength(1);
    vista.destruir();
  });

  it("cuando alguien cruza y mientras se festeja, el travesaño y sus luces se apagan enteros: a media transparencia quedaban como una escalera en el cielo", async () => {
    const DEL_ARCO = ["viga", "platos del arco", "pompón del arco", "luces del arco"];
    const { vista, frame } = await armar(), material = (e: Scene) => DEL_ARCO.map((que) => buscar(e, que)[0]!.material as Material);
    expect(material(frame({ t: 20, corona: -9 })).map((m) => [m.visible, m.opacity])).toEqual(DEL_ARCO.map(() => [true, 1]));
    for (const corona of [0, 0.5, 1, 1.6]) for (const m of material(frame({ t: 30 + corona, corona }))) expect([m.visible, corona]).toEqual([false, corona]);
    // Mientras se apaga, lo de adelante tapa a lo de atrás. En una pantalla parada no estorba y se queda.
    expect(material(frame({ t: 31, corona: 1 })).slice(0, 3).every((m) => m.depthWrite)).toBe(true);
    expect(material(frame({ t: 31, corona: 1, angosta: { z: 0, k: 1 } })).every((m) => m.visible && m.opacity === 1)).toBe(true);
    vista.destruir();
  });

  it("las rayas del camino son de sal y no de metal: planas, a media transparencia y sin reflejo, con la de la meta más clara", async () => {
    const { vista, frame } = await armar(), [cal] = buscar(frame({ t: 0 }), "cal"), m = new Matrix4(), caja = new Box3(), c = new Color();
    expect(cal!.layers.isEnabled(0)).toBe(false);
    const mat = cal!.material as Material;
    expect(mat.transparent && mat.opacity < 0.6 && !mat.depthWrite).toBe(true);
    cal!.geometry.computeBoundingBox();
    let largas = 0, anchas = 0;
    for (let i = 0; i < cal!.count; i++) {
      cal!.getMatrixAt(i, m);
      caja.copy(cal!.geometry.boundingBox!).applyMatrix4(m.premultiply(cal!.matrixWorld));
      expect(caja.max.y).toBeLessThan(0.02);
      cal!.getColorAt(i, c);
      if (caja.max.x - caja.min.x > 0.6) largas = Math.max(largas, c.g);
      else if (caja.max.z - caja.min.z > 0.3) anchas = Math.max(anchas, c.g);
    }
    expect(largas).toBeGreaterThan(0);
    expect(anchas).toBeGreaterThan(1.8 * largas);
    vista.destruir();
    const siempre = await armar(false);
    expect(buscar(siempre.frame({ t: 0 }), "cal")).toEqual([]);
    siempre.vista.destruir();
  });

  it("los montones de sal se apoyan: bajos, con el pie mojado y oscuro, y una orilla alrededor", async () => {
    const { vista, frame } = await armar(), escena = frame({ t: 0 }), [montones] = buscar(escena, "montón de sal"), [orilla] = buscar(escena, "orilla de la sal"), g = montones!.geometry, p = g.getAttribute("position"), c = g.getAttribute("color");
    const luz = (abajo: number, arriba: number): number => { const l = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getY(i) >= abajo && p.getY(i) < arriba).map((i) => c.getX(i)); expect(l.length).toBeGreaterThan(5); return l.reduce((a, x) => a + x, 0) / l.length; };
    expect(luz(-1, 0.02)).toBeLessThan(0.7 * luz(0.4, 1));
    let alto = 0;
    for (let i = 0; i < p.count; i++) alto = Math.max(alto, p.getY(i));
    expect(alto).toBeGreaterThan(0.4);
    expect(alto).toBeLessThan(0.8);
    // Claros como son, no se miran en el espejo.
    expect(montones!.layers.isEnabled(0)).toBe(false);
    expect(orilla!.count).toBe(montones!.count);
    expect(orilla!.layers.isEnabled(0)).toBe(false);
    vista.destruir();
  });

  it("las piedras que caen son bloques desparejos de sal, del mismo tamaño que las de siempre", async () => {
    const piedra = async (edicion: boolean) => {
      const s = escala3D(1), { vista, frame } = await armar(edicion), una = { visible: true, x: 700, y: 0, alto: 60, r: 14, k: 1, cae: 0.5, rueda: 0 }, escena = frame({ t: 9, efectos: [{ tipo: "piedras", s: 0.5, x: 700, y: 0, y1: 0, ancho: 0, lado: 1, id: 0, piedras: [una] }] as never });
      const vistas: Mesh[] = [];
      escena.traverse((o) => { if ((o as Mesh).isMesh && o.visible && Math.abs(o.position.y - 60 * s) < 1e-6 && Math.abs(o.position.x - 700 * s) < 1e-6) vistas.push(o as Mesh); });
      expect(vistas).toHaveLength(1);
      const q = vistas[0]!.geometry.getAttribute("position"), lejos = Array.from({ length: q.count }, (_, i) => Math.hypot(q.getX(i), q.getY(i), q.getZ(i))), r = vistas[0]!.scale.x;
      vista.destruir();
      return { r, caras: q.count / 3, max: Math.max(...lejos), min: Math.min(...lejos) };
    };
    const siempre = await piedra(false), sal = await piedra(true);
    expect(sal.r).toBe(siempre.r);
    expect(sal.max).toBeLessThanOrEqual(siempre.max + 1e-6);
    expect(sal.min).toBeLessThan(0.92 * sal.max);
    expect(siempre.min).toBeCloseTo(siempre.max, 5);
    expect(sal.caras).toBeGreaterThan(siempre.caras);
  });

  it("la misma hora da el mismo cuadro, vuelva o no a armarse", async () => {
    const foto = async (antes: number[]): Promise<number[]> => {
      const { vista, frame } = await armar();
      for (const t of antes) frame({ t, gente: gente(t * 10) });
      const escena = frame({ t: 8, gente: gente(80) }), [farol] = buscar(escena, "farolito"), sale = Array.from(farol!.instanceMatrix.array.slice(0, 48));
      vista.destruir();
      return sale;
    };
    expect(await foto([8])).toEqual(await foto([8]));
  });

  it("si cambia el tamaño de la pantalla se arma otra vez sin sumar luces de más, y al irse suelta todo", async () => {
    const { vista, frame } = await armar(), contar = (e: Scene): number => { let n = 0; e.traverse(() => void n++); return n; };
    const antes = contar(frame({ t: 1 }));
    for (let i = 0; i < 3; i++) vista.reconstruir(PISTA);
    expect(contar(frame({ t: 1.1 }))).toBe(antes);
    expect(() => vista.destruir()).not.toThrow();
  });
});
