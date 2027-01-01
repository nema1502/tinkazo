// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { currentPace, forzarRitmo, paceFactor, setCardSeconds, setGameLength, type Pace } from "../../state";
import { acomodarFila, columnasDelMas, cuantosEn, lugarDelSigno, primeraALaVista, quienesSalieron, VUELA } from "../vineta/fila";
import type { LugarDeVineta } from "../vineta/lugar";
import { aireMasChico, SE_VA, vinetaEn, type Vineta } from "../vineta/reglas";
import { relatoConVinetas, SE_LEE } from "../vineta/relato";
import { nombresDelJuego } from "../nombres";
import { crearGuion } from "../pixi/kit/guion";
import { formaDelGrupo } from "./carrera-filas";
import { formaDe, hudDe, type Pantalla } from "./carrera-forma";
import { CUERPO } from "./carrera-marcha";
import { ENSANCHE } from "./carrera-obstaculos";
import { ctxDe, nombresDe } from "./carrera-prueba";
import { cintaALaHora, filaDe, gestosEn, lugarEnLaCarrera, quienSenala, rinconDeLaFila, seApagaEn, tarjetaDeTanda, vinetasDeLaCarrera, vistaConVineta } from "./carrera-salida";
import { planCarrera, RECTA, type Datos } from "./carrera-show";

/** Quien se queda en el camino: su viñeta, y su cara en la fila del picnic. Las viñetas y la fila, en segundos de reloj. */

/** Las medidas del estadio de verdad: la banda de arriba y lo que se le reserva al relator. */
const pantalla = (w: number, h: number): Pantalla => ({ w, h, u: w < h ? Math.min(w / 420, h / 900) : h / 720, retrato: w < h, top: w <= 520 ? 100 : 82, bottom: h - (w <= 520 ? 118 : 106) });
const datos = (n: number, semilla = 1): Datos => planCarrera(ctxDe(n, semilla)).datos as Datos;
const RITMOS: readonly Pace[] = ["rapido", "normal", "epico"];
afterEach(() => { forzarRitmo(null); setCardSeconds(0); setGameLength(0); });

/** Una carrera con la cuenta del show: cuánto se estira en ese ritmo, con la tarjeta puesta. */
function carrera(n: number, semilla: number, ritmo: Pace): { d: Datos; estira: number; v: Vineta[] } {
  const plan = planCarrera(ctxDe(n, semilla)), d = plan.datos as Datos;
  setGameLength(plan.duracion, 4.4, plan.normal ?? null);
  setCardSeconds(3.5);
  forzarRitmo(ritmo);
  const estira = paceFactor();
  return { d, estira, v: vinetasDeLaCarrera(d, currentPace(), estira) };
}
/** El aire más chico entre dos caras grandes antes de la viñeta viva: 0,18 s del plan. */
const AIRE_DE_ANTES = 0.18;

describe("cada llama que para tiene su viñeta", () => {
  it.each([9, 12, 18, 20, 24, 26, 28, 30])("con %i personas, en los tres ritmos: ninguna sin la suya, ninguna dos veces, y su hora no se mueve", (n) => {
    for (const ritmo of RITMOS) for (let s = 1; s <= 12; s++) {
      const { d, estira, v } = carrera(n, s, ritmo), que = `${n} ${ritmo} ronda ${s}`, pasos = v.flatMap((x) => x.pasos), echadas = [...d.tiempos.echadas].sort((a, b) => a.t - b.t);
      expect(pasos.map((p) => p.quien), que).toEqual(echadas.map((e) => e.quien));
      pasos.forEach((p, i) => expect(p.t, que).toBeCloseTo((echadas[i] as { t: number }).t * estira, 9));
      // Nunca dos a la vez, y el aire más chico nunca es menor que el de antes.
      expect(aireMasChico(v), que).toBeGreaterThanOrEqual(AIRE_DE_ANTES * Math.min(1, estira) - 1e-9);
      if (n <= 24 && ritmo === "normal") expect(aireMasChico(v), que).toBeGreaterThanOrEqual(0.8 - 1e-9);
      // Se ve la causa antes de cada hecho, y las viñetas terminan antes de la recta final.
      for (const x of v) {
        expect(x.hecho - x.abre, que).toBeGreaterThanOrEqual(0.29);
        // Ninguna pasa tan rápido que no se llegue a leer, tampoco con treinta.
        expect(x.cierra - x.abre, que).toBeGreaterThanOrEqual(1.2 - 1e-9);
        expect(x.cierra, que).toBeLessThanOrEqual(d.tCrown * estira - 3 + 1e-9);
        expect(x.pasos.length, que).toBeLessThanOrEqual(2);
      }
      for (const x of [v[0], v.at(-1)]) expect(x?.pasos, que).toHaveLength(1);
    }
  }, 60_000);
  it("con doce en Normal cada una va sola y entera, y la primera dura más", () => {
    for (let s = 1; s <= 12; s++) {
      const { v } = carrera(12, s, "normal");
      expect(v).toHaveLength(4);
      expect(v.map((x) => x.pasos.length)).toEqual([1, 1, 1, 1]);
      for (const x of v) expect(x.cierra - x.abre).toBeGreaterThanOrEqual(1.6 - 1e-9);
      expect((v[0] as Vineta).cierra - (v[0] as Vineta).abre).toBeCloseTo(2.2);
    }
  });
  it("con ocho o menos nadie se queda en el camino: no hay viñeta ni fila", () => {
    const { d, v } = carrera(4, 4, "normal");
    expect(v).toEqual([]);
    expect(filaDe(d.tandas, v)).toEqual([]);
  });
  it("a quién le toca no sabe quién gana: con otra ganadora escrita en los datos, las mismas viñetas", () => {
    const { d, estira, v } = carrera(18, 3, "normal");
    expect(vinetasDeLaCarrera({ ...d, campeona: d.lanes.at(-1), ganadores: [0] } as never, "normal", estira)).toEqual(v);
  });
  it("mientras se ve a alguien de cerca el relator no nombra a otra persona, y a ella sí", () => {
    const { v } = carrera(12, 2, "normal"), x = v[1] as Vineta, quien = x.pasos[0]!.quien, r = relatoConVinetas(() => v);
    expect(r.calla(quien, x.hecho)).toBe(false);
    expect(r.calla(quien + 1, x.hecho)).toBe(true);
    expect(r.calla(quien + 1, x.cierra + SE_VA + 0.01)).toBe(false);
  });
  it("ninguna frase se prende y se apaga: la que sale en la caja se ve de una vez y se llega a leer, y la que nombra a otra y no entra, solo se escucha", () => {
    let conNombre = 0, calladas = 0;
    for (const n of [9, 12, 18, 24, 30]) for (const ritmo of RITMOS) for (let s = 1; s <= 4; s++) {
      const { d, estira, v } = carrera(n, s, ritmo), plan = planCarrera(ctxDe(n, s)), r = relatoConVinetas(() => v), g = crearGuion(plan.guion, (quien, t) => r.calla(quien, t * estira));
      const lineas: { texto: string; ratos: [number, number][] }[] = [];
      let caja = "", veia = false;
      for (let i = 0; i / 60 <= d.tCrown; i++) {
        const t = i / 60, reloj = t * estira;
        g.avanzar(t, { decir: (x) => { caja = x; veia = false; lineas.push({ texto: x, ratos: [] }); }, hacer: () => undefined, anunciar: () => void calladas++ });
        const ve = r.seVe(reloj, caja), suyos = lineas.at(-1)?.ratos;
        if (ve && suyos) veia ? (suyos.at(-1)![1] = reloj) : suyos.push([reloj, reloj]);
        veia = ve;
      }
      const cortos = nombresDelJuego(nombresDe(n));
      lineas.forEach((l, i) => {
        const que = `${n} ${ritmo} ronda ${s}: ${l.texto}`;
        // Una sola vez: no vuelve después de una viñeta.
        expect(l.ratos.length, que).toBeLessThanOrEqual(1);
        const nombra = cortos.findIndex((c) => l.texto.includes(c)) >= 0;
        if (!nombra || !l.ratos.length) return;
        conNombre++;
        // Lo que se la ve, salvo que otra línea la reemplace antes: eso lo cuida el guion.
        if (i + 1 < lineas.length || l.ratos[0]![1] < (d.tCrown - 0.1) * estira) expect(l.ratos[0]![1] - l.ratos[0]![0], que).toBeGreaterThanOrEqual((SE_LEE - 0.05) * Math.min(1, estira));
      });
    }
    expect(Math.min(conNombre, calladas)).toBeGreaterThan(20);
  });
  it("la llama mira lo que la tentó antes de echarse, y quien la monta se ríe recién después", () => {
    const { v } = carrera(12, 2, "normal"), x = v[1] as Vineta, en = (t: number) => gestosEn(v, t)[0];
    expect(gestosEn(v, x.abre - 0.4)).toEqual([]);
    expect(en(x.hecho - 0.1)).toMatchObject({ persona: x.pasos[0]!.quien, rie: false });
    expect(en(x.hecho - 0.1)?.tienta).toBeGreaterThan(0.9);
    expect(en(x.hecho + 0.35)).toMatchObject({ tienta: 0, rie: true });
  });
  it("el aro del piso señala a la de la viñeta, y con dos pasa a la segunda cuando la primera ya se echó", () => {
    const paso = (t: number, quien: number) => ({ t, quien, clase: "sale", motivo: "choclo" }) as const;
    const v: Vineta[] = [{ pasos: [paso(10, 4), paso(11.2, 6)], abre: 9.6, hecho: 10, cierra: 11.6 }];
    expect(quienSenala(v, 9.5)).toBeNull();
    expect(quienSenala(v, 10)).toMatchObject({ quien: 4, k: 1 });
    expect(quienSenala(v, 11.1)).toMatchObject({ quien: 6, k: 1 });
    expect(quienSenala(v, 11.6)).toBeNull();
  });
});

describe("quienes no pasan el portón", () => {
  it("quienes no pasan el portón se van apagando en la tarjeta desde que pasó la última, y se llega a leer quién quedó afuera", () => {
    for (const n of [31, 40, 100, 200]) for (const s of [1, 2]) {
      const d = datos(n, s);
      expect(d.tandas.length).toBeGreaterThan(1);
      d.tandas.forEach((h, i) => {
        const horas = h.noPasan.map((q) => seApagaEn(h, q)), pasoLaUltima = h.salidas.at(-1) as number;
        // Nadie se apaga mientras todavía puede pasar alguien, ni después de que cierra el portón.
        for (const x of horas) {
          expect(x).toBeGreaterThan(pasoLaUltima + 0.25);
          expect(x).toBeLessThanOrEqual(h.tCierra - 0.39);
          for (let t = x; t < x + 0.58; t += 0.05) expect(tarjetaDeTanda(d.tandas, t)).toEqual({ h, alfa: 1 });
        }
        expect(Math.max(...horas) - Math.min(...horas)).toBeGreaterThan(0.4);
        for (const q of h.pasan) expect(seApagaEn(h, q)).toBe(Infinity);
        // En la última nadie espera su turno: la tarjeta queda más.
        if (i === d.tandas.length - 1) expect(tarjetaDeTanda(d.tandas, h.tCierra + 1.45)).toEqual({ h, alfa: 1 });
      });
      expect(tarjetaDeTanda(d.tandas, d.tSalida)).toBeNull();
    }
    expect(tarjetaDeTanda([], 5)).toBeNull();
  });
});

/** Lo que medía la cara de quien se queda antes de la viñeta, en una pantalla parada. */
const LA_DE_ANTES = (w: number, h: number): number => Math.min(0.18 * w, 0.1 * h);
describe("en qué pantallas hay viñeta", () => {
  it("en todas las paradas: del celular más chico a un proyector parado, y en una tableta la cara no es menor que la de antes", () => {
    for (let w = 320; w <= 1440; w += 20) for (let h = Math.ceil(1.12 * w); h <= Math.min(2560, 2.3 * w); h += 24) {
      if (h < 560) continue;
      const p = pantalla(w, h), l = lugarEnLaCarrera(p, hudDe(p), 22, 16), que = `${w} por ${h}`;
      if (!l) expect.fail(que);
      if (l.cara < Math.min(64, LA_DE_ANTES(w, h)) - 1e-6) expect.fail(`${que}: ${l.cara}`);
    }
    for (const [w, h] of [[768, 1024], [810, 1080], [600, 960], [720, 1280], [1080, 1920]] as const) {
      const p = pantalla(w, h), l = lugarEnLaCarrera(p, hudDe(p), 22, 16) as LugarDeVineta;
      expect(l.cara, `${w} por ${h}`).toBeGreaterThanOrEqual(LA_DE_ANTES(w, h) - 1e-6);
      // Arriba a la izquierda, donde las filas de atrás no llegan.
      expect(l.caja.x1, `${w} por ${h}`).toBeLessThanOrEqual(0.41 * w + 0.5);
    }
  });
  it("en una tableta con la barra del sistema abajo la cara no se achica: va donde se la ve más grande", () => {
    for (const [w, h] of [[768, 1024], [810, 1080], [820, 1106], [834, 1110], [1024, 1366], [600, 960]] as const) for (const barra of [0, 6, 20, 34]) {
      const de = pantalla(w, h), p = { ...de, bottom: de.bottom - barra }, l = lugarEnLaCarrera(p, hudDe(p), 22, 16);
      expect(l?.cara ?? 0, `${w} por ${h} con ${barra}`).toBeGreaterThanOrEqual(LA_DE_ANTES(w, h) - 1e-6);
    }
  });
  it("y en todas las anchas", () => {
    const faltan: string[] = [];
    for (let h = 340; h <= 1440; h += 20) for (const r of [1, 4 / 3, 1.5, 16 / 9, 2.16, 2.4]) {
      const w = Math.round(h * r), p = pantalla(w + 1, h);
      // Una ventana más chica que un celular acostado no cuenta.
      if (w < 540) continue;
      if (!lugarEnLaCarrera(p, hudDe(p), 22, Math.max(14, 0.026 * h))) faltan.push(`${w} por ${h}`);
    }
    expect(faltan).toEqual([]);
  });
});

/** El 3D tiene su cámara. Sin él, las filas de llamas llegaban hasta arriba y quedaban debajo de la cara grande. */
describe("sin 3D, la cámara le hace lugar a la viñeta", () => {
  for (const [w, h] of [[390, 844], [390, 664], [360, 640], [320, 568], [768, 1024], [1080, 1920], [844, 390], [667, 375], [1366, 768], [1920, 1080]] as const) {
    it(`en ${w} por ${h} ninguna llama ni su nombre queda debajo, y el grupo entra entero`, () => {
      // Con nombres comunes y con los más largos que entran en una ficha.
      for (const n of [9, 12, 24, 30, 40]) for (const letras of [7, 13]) {
        const p = pantalla(w, h), d = datos(n), letra = p.retrato ? 16 : Math.max(16, 0.026 * h), nombreW = Math.min(letras * letra, p.retrato ? 0.46 * w : Infinity), cuerpo = CUERPO * ENSANCHE * RECTA * w, que = `${n} personas, ${letras} letras`;
        const { forma } = formaDelGrupo({ P: p, d, nombrePx: letra, nombreW, cuerpoPx: cuerpo });
        const atras = Math.max(0, d.gente.length - 1) * d.orden.entrePuestos * cuerpo + (forma.arriba ? nombreW / 2 + forma.largo / 2 : nombreW + forma.largo);
        const asoma = forma.arriba ? Math.max(0, nombreW - forma.largo) / 2 : 0;
        const ancla = Math.max(0.5 * w, Math.min(0.8 * w, atras + 0.03 * w));
        const l = lugarEnLaCarrera(p, hudDe(p), 22, letra);
        expect(l, que).not.toBeNull();
        const m = l as LugarDeVineta, v = vistaConVineta(p, { ...forma, ancla }, { camX: 1000, atras, asoma, lugar: m });
        const X = (x: number): number => w / 2 + (x - v.x) * v.z, Y = (y: number): number => h / 2 + (y - v.y) * v.z, frente = 1000 + ancla - w / 2;
        expect(v.z, que).toBeGreaterThanOrEqual(p.retrato ? 0.55 : 0.6);
        expect(v.z, que).toBeLessThanOrEqual(1);
        // Las patas de la última fila, encima del relator.
        expect(Y(forma.yPie(forma.filas - 1)), que).toBeLessThanOrEqual(p.bottom + 1);
        if (p.retrato) {
          if (m.forma === "acostada") expect(m.caja.y0, que).toBeGreaterThanOrEqual(p.bottom - 4 * p.u - 1);
          else expect(Y(forma.yPie(0) - forma.alto), que).toBeGreaterThanOrEqual(m.caja.y1);
        } else {
          // El hocico de la primera y su nombre, que va arriba y puede ser más ancho que ella.
          expect(X(frente + asoma), que).toBeLessThanOrEqual(m.caja.x0);
          expect(X(frente - atras), que).toBeGreaterThanOrEqual(0);
        }
      }
    });
  }
});

describe("la fila del picnic", () => {
  it.each([9, 12, 24, 40])("con %i personas van justo quienes ya no corren, y una sola vez", (n) => {
    for (const s of [1, 2]) {
      const { d, estira, v } = carrera(n, s, "normal"), fila = filaDe(d.tandas, v, estira);
      expect(fila).toHaveLength(n - d.lanes.length);
      expect(new Set(fila.map((x) => x.quien)).size).toBe(fila.length);
      for (const x of fila) expect(d.lanes).not.toContain(x.quien);
      expect(cuantosEn(fila, 0)).toBe(0);
      expect(cuantosEn(fila, d.tAbre * estira)).toBe(fila.length);
      // Las marcas prendidas del contador más las caras de la fila son siempre todos: nadie está en los dos lados, ni en ninguno.
      for (let t = d.tSalida; t < d.tAbre; t += 0.25) {
        const siguen = d.vivas(t), salieron = quienesSalieron(fila, t * estira);
        expect(siguen.filter((q) => salieron.includes(q)), `${n} ronda ${s} a los ${t}`).toEqual([]);
        expect(siguen.length + salieron.length, `${n} ronda ${s} a los ${t}`).toBe(n);
      }
      // Y cada cara llega antes de la recta.
      for (const x of v) expect(x.cierra + VUELA).toBeLessThan(d.tAbre * estira + 0.8);
      expect(vinetaEn(v, d.tAbre * estira + 1)).toBeNull();
    }
  });
  it("la cinta sigue entera hasta que hay alguien para poner en la fila", () => {
    expect(cintaALaHora(0, 12, 800, 500)).toBe(800);
    expect(cintaALaHora(11.4, 12, 800, 500)).toBe(800);
    expect(cintaALaHora(12, 12, 800, 500)).toBe(500);
    expect(cintaALaHora(40, 12, 800, 500)).toBe(500);
  });
  it("el número de quienes no entran toma las columnas que mide, y nunca más de la mitad", () => {
    const l = acomodarFila(32, 300, 37);
    expect(l.caben).toBeLessThan(32);
    expect(columnasDelMas(l, 30) * l.paso).toBeGreaterThanOrEqual(30);
    expect(columnasDelMas(l, 1)).toBe(1);
    expect(columnasDelMas(l, 9999)).toBe(Math.floor(l.caben / l.renglones / 2));
  });
  it("nunca cae encima de una llama ni de la cinta: va arriba de la pista en todas las pantallas", () => {
    for (const [w, h] of [[844, 390], [667, 375], [1366, 768], [1920, 1080], [390, 844], [320, 568]] as const) for (const [n, total] of [[12, 4], [24, 16], [30, 22], [14, 32]] as const) {
      const p = pantalla(w, h), hud = hudDe(p), f = rinconDeLaFila(p, hud, total), forma = formaDe(p, n, 16, 110), que = `${w}x${h} con ${total}`;
      expect(f.y, que).toBeGreaterThanOrEqual(p.top);
      expect(f.x1, que).toBeLessThanOrEqual(w);
      const l = acomodarFila(total, f.x1 - f.x0 - lugarDelSigno(f.alto), f.alto);
      // Donde terminan las caras, o el sello, contra la punta de las orejas de la fila de atrás.
      expect(f.y + Math.max(l.renglones * l.baja, 0.85 * f.alto), que).toBeLessThanOrEqual(forma.yPie(0) - forma.alto);
      expect(l.lado, que).toBeGreaterThanOrEqual(18);
      if (p.retrato) {
        expect(f.cinta).toBe(hud.cinta.x1);
        expect(l.caben, que).toBeGreaterThanOrEqual(Math.min(total, 16));
        continue;
      }
      // Al lado de la cinta, que sigue siendo larga, y con las caras de un grupo a la vista (en el celular más chico, una menos).
      expect(f.cinta, que).toBeLessThan(f.x0);
      expect(f.cinta - hud.cinta.x0, que).toBeGreaterThan(0.35 * (hud.cinta.x1 - hud.cinta.x0));
      expect(l.caben, que).toBeGreaterThanOrEqual(Math.min(total, w < 700 ? 15 : 16));
    }
    // Sin nadie que se quede, la cinta es la de siempre.
    const p = pantalla(844, 390);
    expect(rinconDeLaFila(p, hudDe(p), 0).cinta).toBe(hudDe(p).cinta.x1);
  });
  it("entra en el ancho con cualquier cantidad", () => {
    for (const total of [1, 4, 16, 32, 92, 1992]) for (const [ancho, alto] of [[280, 38], [346, 46], [760, 34], [1200, 54]] as const) {
      const l = acomodarFila(total, ancho, alto), columnas = Math.ceil(l.caben / l.renglones);
      expect(1.8 * l.lado + l.paso * (columnas - 1)).toBeLessThanOrEqual(ancho + 1e-6);
      expect(l.renglones * l.baja).toBeLessThanOrEqual(alto);
      expect(l.lado).toBeGreaterThanOrEqual(18);
      expect(l.paso).toBeGreaterThanOrEqual(0.62 * l.lado - 1e-9);
      expect(l.caben).toBeLessThanOrEqual(total);
    }
  });
  it("si en un renglón alguien queda afuera y en dos entran todos, van en dos", () => {
    expect(acomodarFila(16, 313, 46.4)).toMatchObject({ caben: 16, renglones: 2 });
    expect(acomodarFila(4, 313, 46.4)).toMatchObject({ caben: 4, renglones: 1 });
  });
  it("con cuarenta en un celular se ven las 32 caras de quienes se quedaron, y con muchos más, las últimas", () => {
    expect(acomodarFila(32, 346, 46).caben).toBe(32);
    const l = acomodarFila(1992, 346, 46);
    expect(primeraALaVista(10, l)).toBe(0);
    const desde = primeraALaVista(1992, l);
    expect(1992 - desde).toBeLessThanOrEqual(l.caben);
    expect(1992 - desde).toBeGreaterThan(l.caben - l.renglones);
  });
});
