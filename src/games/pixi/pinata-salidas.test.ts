// @vitest-environment jsdom
import { Container, Texture } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caja } from "./encuadre";
import type { CuadroDeSalidas } from "./salida-vista";

/** La piñata entera sin pantalla: se mira qué pide dibujar de cada salida y cómo quedan los nombres de quienes siguen. */
const casa = vi.hoisted(() => ({ estadio: null as unknown, cuadro: (_dt: number, _ahora: number): void => undefined, pide: null as CuadroDeSalidas | null, encima: false, alDecir: (_: number): void => undefined, unidad: 1, puestos: new Map<number, number>() }));
vi.mock("./stage", async (de) => ({ ...(await de<object>()), mountPixi: async () => casa.estadio }));
vi.mock("../../sound", async (de) => ({ ...(await de<object>()), beep: () => undefined, fanfare: () => undefined }));
/** Las fichas grandes van en una esquina donde no hay nadie: ningún nombre queda debajo. O, con `encima`, donde van de verdad: cerca de su persona. */
vi.mock("./salida-vista", () => ({
  crearSalidas: () => ({
    cuadro(c: CuadroDeSalidas) {
      casa.pide = c;
      if (casa.encima) return fichasDeVerdad(c);
      return new Map<number, Caja>(c.salen.filter((s) => c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0).map((s) => [s.quien, { x: 1200, y: 60, w: 20, h: 8 }]));
    },
  }),
}));

import type { Beacon } from "../../state";
import { Camera } from "./camera";
import { pinataPixi } from "./pinata";
import { PASE, conElPalo } from "./pinata-plan";
import { acercaHasta } from "./pinata-ronda";
import { CHIP_SCALE, escalaChipLegible, unidadDePantalla } from "./letra";
import { PALABRA } from "./palabra-sala";
import { NOMBRE_SIN_COLOR, POCAS, SE_VA, caraDe, lugarDeLaFicha, lugarDelFarol, momentoDe, pisa, terminaDe } from "./salida";
import type { EntradaPinata, VistaPinata3D } from "../tres/pinata-3d-tipos";

function fichasDeVerdad(c: CuadroDeSalidas): Map<number, Caja> {
  const van = new Map<number, Caja>();
  for (const s of c.salen) {
    const q = c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0 ? c.donde(s.quien) : null;
    if (!q) continue;
    const f = lugarDeLaFicha(q, 170 * casa.unidad, 52 * casa.unidad, c.zona, [{ ...c.contador, peso: 20 }, ...c.cuida(), ...[...van.values()].map((x) => ({ ...x, peso: 9 }))], 10, casa.puestos.get(s.quien));
    casa.puestos.set(s.quien, f.puesto);
    van.set(s.quien, f);
  }
  return van;
}

/** Lo ancho de una letra, en promedio, con 12 px de alto. */
const LETRA_DE_VERDAD = 6.6;
const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Sol", "Mar", "Iris", "Hugo", "Rosa", "Tito", "Elsa", "Omar"];
/** Un nombre con menos opacidad que esta ya no se lee bien. */
const SE_LEE = 0.6;
interface Vista { t: number; nombres: Map<string, number>; tintes: Map<string, number>; pide: CuadroDeSalidas; dicho: string; cajas: Map<string, Caja>; contador: Container | undefined; cam: Camera; marcas: Record<string, string>; cuadro: number; chips: [nombre: string, chip: Container][] }

/** Juega hasta un momento después del cartel y mira cada cuadro. */
async function jugar(semilla: number, ganan: readonly number[], mirar: (v: Vista) => void, o: { lista?: readonly string[]; parada?: boolean; vista?: VistaPinata3D; pantalla?: [w: number, h: number]; gira?: { en: number; a: [w: number, h: number] }; letra?: number; deVerdad?: boolean } = {}): Promise<void> {
  let x = semilla, dicho = "";
  const cam = new Camera();
  let [w, h] = o.pantalla ?? (o.parada ? [390, 844] : [1280, 720]);
  // `deVerdad`: con la unidad, el borde de abajo y el tamaño de las fichas de un celular. Lo ancho de una letra de la ficha, a escala 1, es `LETRA_DE_VERDAD`.
  const u = (): number => (o.deVerdad ? unidadDePantalla(w, h) : 1), deLaFicha = (escala: number): number => CHIP_SCALE * u() * escala;
  casa.unidad = u();
  const hud = new Container(), alGirar: (() => void)[] = [];
  casa.puestos.clear();
  const nada = (): void => undefined, marcas: Record<string, string> = {}, chips: { nombre: string; chip: Container }[] = [];
  casa.estadio = {
    rng: () => (x = (x * 16807) % 2147483647) / 2147483647,
    cam, dark: true, bg: new Container(), scene: new Container(), hud, palabra: { decir: (_: string, t: number) => casa.alDecir(t), viva: () => false, cuadro: nada, caja: () => null },
    sw: () => w, sh: () => h, u, portrait: () => !!o.parada, top: () => 60, bottom: () => (o.deVerdad ? 118 : 60), piso: () => h - 60, color: () => 0xe93d9c,
    text: (_: string, estilo: { fontSize?: number } = {}) => { const tx = Object.assign(new Container(), { text: "", anchor: { set: nada }, style: {} }); if (o.deVerdad) Object.defineProperty(tx, "width", { get: () => (tx.text.length * LETRA_DE_VERDAD * (estilo.fontSize ?? 12)) / 12 }); else if (o.letra) Object.defineProperty(tx, "width", { get: () => tx.text.length * (o.letra as number) }); return tx; },
    chip: (nombre: string, escala = 1) => { const chip = new Container(), e = deLaFicha(escala); Object.defineProperties(chip, { width: { value: o.deVerdad ? (nombre.length * LETRA_DE_VERDAD + 16) * e : o.letra ? nombre.length * o.letra + 24 : 90 }, height: { value: o.deVerdad ? 25 * e : 24 } }); chips.push({ nombre, chip }); return chip; },
    face: () => Texture.EMPTY, crown: () => ({ at: nada }), mark: (que: string, v: string) => void (marcas[que] = v), decisivoEn: nada, breath: nada, despejarGanador: nada, cleanup: nada, onCleanup: nada, onResize: (f: () => void) => void alGirar.push(f), ganadorEn: nada,
    say: (s: string) => void (dicho = s), run: (f: typeof casa.cuadro) => void (casa.cuadro = f),
  };
  await pinataPixi([...(o.lista ?? NOMBRES)], ganan, { randomness: "ab".repeat(32) } as unknown as Beacon, nada, o.vista ? () => o.vista as VistaPinata3D : undefined);
  for (let i = 1; i < 700; i++) {
    if (o.gira?.en === i) {
      [w, h] = o.gira.a;
      for (const f of alGirar) f();
    }
    casa.cuadro(0.05, i * 50);
    if (casa.pide) mirar({ t: casa.pide.t, nombres: new Map(chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, c.chip.alpha])), tintes: new Map(chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, c.chip.tint])), pide: casa.pide, dicho, cam, marcas, contador: hud.getChildByLabel("contador") ?? undefined, cuadro: i, chips: chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, c.chip]),
      cajas: new Map(chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, { x: c.chip.x, y: c.chip.y - 12, w: 90, h: 24 }])) });
  }
}

describe("las salidas de la piñata", () => {
  beforeEach(() => {
    casa.pide = null;
    casa.encima = false;
    casa.alDecir = () => undefined;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("los nombres de quienes siguen se leen siempre, también mientras a otra persona le toca", async () => {
    let conLuz = 0;
    await jugar(7, [2], ({ t, nombres, pide }) => {
      const luz = Math.max(0, ...pide.salen.filter((s) => pide.conFicha.has(s.quien)).map((s) => momentoDe(t - s.at, s).luz));
      if (luz < 1) return;
      conLuz++;
      const siguen = NOMBRES.filter((_, i) => !pide.salen.some((s) => s.quien === i));
      expect(siguen.filter((n) => (nombres.get(n) ?? 0) >= SE_LEE).length, `${t}`).toBeGreaterThan(0);
      for (const n of siguen) if (nombres.has(n)) expect(nombres.get(n), `${n} ${t}`).toBeGreaterThanOrEqual((siguen.length + pide.salen.filter((s) => t < s.at).length <= POCAS ? 1 - 1e-6 : SE_LEE));
    });
    expect(conLuz).toBeGreaterThan(20);
  });

  it("con el cartel, quien se quedó sin estrella también tiene su farolito, y quienes ganan nunca", async () => {
    for (const ganan of [[2], [2, 5]]) {
      let ultimo: CuadroDeSalidas | null = null;
      await jugar(11, ganan, ({ pide }) => { if (pide.salen.length) ultimo = { ...pide, salen: [...pide.salen] }; });
      const salieron = (ultimo as CuadroDeSalidas | null)?.salen.map((s) => s.quien).sort((a, b) => a - b);
      expect(salieron).toEqual(NOMBRES.map((_, i) => i).filter((i) => !ganan.includes(i)));
    }
  });

  it("el dulce que casi sale se asoma con la luz sobre su persona, y ninguna otra la tiene", async () => {
    let vistos = 0;
    for (let semilla = 1; semilla < 40 && vistos < 3; semilla++) {
      let dicho = false;
      await jugar(semilla * 7919, [2], (v) => {
        if (dicho || !/^¡Casi lo ataja|almost got one/.test(v.dicho)) return;
        dicho = true;
        vistos++;
        expect(v.pide.salen.filter((s) => momentoDe(v.t - s.at, s).luz > 0).map((s) => s.casi)).toEqual([true]);
      });
    }
    expect(vistos).toBe(3);
  });

  it("la ficha grande no borra el nombre de nadie que sigue, ni en un celular ni en una compu, y menos el de las últimas personas", async () => {
    casa.encima = true;
    const lista = [...NOMBRES, "Raúl", "Vera"];
    let miradas = 0, conPocas = 0;
    for (const parada of [true, false]) for (const semilla of [7, 99, 4242, 31337]) await jugar(semilla, [2], ({ t, nombres, pide, cajas }) => {
      const luz = pide.salen.filter((s) => pide.conFicha.has(s.quien) && momentoDe(t - s.at, s).luz >= 1);
      if (!luz.length) return;
      miradas++;
      const siguen = lista.filter((_, i) => !pide.salen.some((s) => s.quien === i && !s.casi) && !luz.some((s) => s.quien === i));
      if (siguen.length <= 3) conPocas++;
      for (const n of siguen) expect(nombres.get(n) ?? 0, `${n} a ${t.toFixed(2)} con ${semilla}`).toBeGreaterThanOrEqual(SE_LEE);
      const fichas = [...fichasDeVerdad(pide).values()];
      for (const n of siguen) for (const f of fichas) expect(pisa(cajas.get(n) as Caja, f), `${n} a ${t.toFixed(2)}`).toBeLessThan(0.2 * 90 * 24);
    }, { lista, parada });
    expect(miradas).toBeGreaterThan(100);
    expect(conPocas).toBeGreaterThan(5);
  });

  it("en un celular, la ficha grande que se va mientras se ve la palabra de la sala se apaga en su lugar y no le pasa por detrás. Las demás, y en una compu, como siempre", async () => {
    for (const parada of [true, false]) {
      let conPalabra = 0, sinPalabra = 0;
      for (const semilla of [7, 99, 4242]) {
        const dichas: number[] = [], vistas = new Map<number, { termina: number; ahi: boolean }>();
        casa.alDecir = (t) => void dichas.push(t);
        await jugar(semilla, [2], ({ pide }) => {
          for (const s of pide.salen) if (!s.casi && !s.callada) vistas.set(s.quien, { termina: s.at + terminaDe(s), ahi: pide.seApagaAhi?.(s) ?? false });
        }, { parada });
        expect(dichas.length).toBeGreaterThan(0);
        for (const [i, { termina, ahi }] of vistas) {
          // La palabra se dice en un cuadro de esta prueba, que dura 0,05 s: ahí justo puede dar las dos cosas.
          const choca = (aire: number): boolean => dichas.some((h) => termina > h + aire && termina - SE_VA < h + PALABRA.fin - aire);
          if (choca(0.06)) conPalabra++; else if (!choca(-0.06)) sinPalabra++; else continue;
          expect(ahi, `P${i} con ${semilla}`).toBe(parada && choca(0.06));
        }
      }
      expect(conPalabra).toBeGreaterThan(1);
      expect(sinPalabra).toBeGreaterThan(10);
    }
  });

  it("quien pega nunca está marcado como afuera: si le cae su dulce, el palo ya es de otra persona, y quien la abre sigue en juego", async () => {
    let pases = 0, abiertas = 0;
    for (const semilla of [7, 99, 4242, 31337]) for (const parada of [true, false]) {
      let e: EntradaPinata | null = null, abrio = false;
      const vista: VistaPinata3D = { frame: (x) => void (e = x), destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => ({ x: 20 + 18 * i, arriba: 500, pie: 560, fila: 0 }) };
      await jugar(semilla, [2], ({ t, pide }) => {
        const r = (e as EntradaPinata | null)?.ronda;
        if (!r) return;
        pases = Math.max(pases, r.pases?.length ?? 0);
        const pega = conElPalo(r.pega, r.pases ?? [], t), suya = pide.salen.find((s) => s.quien === pega && !s.casi && !s.callada);
        // Le puede tocar, y verse que le cae: recién después lo da. Con el palo en alto para el que sigue, ya no lo tiene quien salió.
        if (suya) expect(t, `ronda ${semilla} a ${t.toFixed(2)}`).toBeLessThan(suya.at + PASE.da + 0.06);
        if (!abrio && (e as EntradaPinata | null)!.rotura >= 0) {
          abrio = true;
          abiertas++;
          expect(r.sale[pega]).toBe(-1);
        }
      }, { parada, vista });
    }
    expect(pases).toBeGreaterThan(0);
    expect(abiertas).toBe(8);
  });

  it("un nombre blanco es siempre de alguien que sigue: el de quien ya tiene su dulce pierde el color, también en el piso de un celular con mucha gente", async () => {
    for (const n of [12, 40]) for (const parada of [true, false]) {
      const lista = Array.from({ length: n }, (_, i) => `P${i}`);
      let deQuienSalio = 0, deQuienSigue = 0;
      await jugar(7, [2], ({ t, tintes, pide }) => {
        const salio = new Set(pide.salen.filter((s) => !s.casi && t > s.at + 0.06).map((s) => `P${s.quien}`));
        for (const [nombre, tinte] of tintes) {
          if (salio.has(nombre)) deQuienSalio++; else deQuienSigue++;
          if (salio.has(nombre)) expect(tinte, `${nombre} a ${t.toFixed(2)}`).toBe(NOMBRE_SIN_COLOR);
          else if (!pide.salen.some((s) => `P${s.quien}` === nombre)) expect(tinte, `${nombre} a ${t.toFixed(2)}`).toBe(0xffffff);
        }
      }, { lista, parada });
      // Con doce a todas les toca su nombre grande, y no lo repite ninguna ficha chica.
      if (n > 12) expect(deQuienSalio, `${n} ${parada}`).toBeGreaterThan(20);
      expect(deQuienSigue, `${n} ${parada}`).toBeGreaterThan(20);
    }
  });

  describe("los nombres del piso de un celular, con mucha gente", () => {
    const LETRA = 9.6, lista = (primero: string): string[] => [primero, ...Array.from({ length: 39 }, (_, i) => `P${i}`)];
    /** Quienes se ven en las gradas, y el resto espera sin muñeco. */
    const conGradas = (seVe: (i: number) => boolean, entrada: (e: EntradaPinata) => void = () => undefined): VistaPinata3D => ({ frame: entrada, destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => (seVe(i) ? { x: 20 + 9 * i, arriba: 400, pie: 460, fila: 0 } : null) });
    /** Las gradas con sus relevos: entran las primeras `caben`, y el lugar de quien atajó pasa después a la que sigue y todavía espera. */
    const conRelevos = (caben: number): { vista: VistaPinata3D; ronda: () => EntradaPinata["ronda"] | undefined } => {
      let e: EntradaPinata | null = null, sigue = caben;
      const estan = new Map<number, number>(Array.from({ length: caben }, (_, i) => [i, i]));
      const vista: VistaPinata3D = { ...conGradas(() => false), dondeEsta: (i) => (estan.has(i) ? { x: 20 + (350 / caben) * (estan.get(i) as number), arriba: 300, pie: 360, fila: 0 } : null), frame: (x) => {
        e = x;
        const { sale, nombres } = x.ronda;
        for (const [i, lugar] of [...estan]) if ((sale[i] as number) >= 0 && x.t > (sale[i] as number) + 2) {
          estan.delete(i);
          while (sigue < nombres.length && (sale[sigue] as number) >= 0) sigue++;
          if (sigue < nombres.length) estan.set(sigue++, lugar);
        }
      } };
      return { vista, ronda: () => e?.ronda };
    };
    it("a la vista le llega desde el principio a qué hora cae cada dulce, y es la hora en que después cae", async () => {
      let caidas: NonNullable<EntradaPinata["ronda"]["caidas"]> | null = null, sale: readonly number[] = [];
      await jugar(7, [2], () => undefined, { lista: Array.from({ length: 40 }, (_, i) => `P${i}`), parada: true, vista: conGradas((i) => i < 12, (e) => {
        caidas ??= [...(e.ronda.caidas ?? [])];
        if (e.rotura < 0) sale = [...e.ronda.sale];
      }) });
      expect(caidas).toHaveLength(38);
      for (const { quien, at } of caidas ?? []) expect(Math.abs((sale[quien] as number) - at), `P${quien}`).toBeLessThan(0.051);
    });
    // En el celular más chico hay dos renglones, y las fichas grandes caen encima de uno: ahí no alcanza para todas.
    /** Una lista como las de verdad: nombres que se repiten, algunos largos, y apellidos. */
    const DE_PILA = ["Ana", "Alejandra", "Beto", "Maximiliano", "Nora", "Carlos", "Luz", "Guadalupe", "Rodrigo", "Valentina", "Hugo", "Fernando", "Rosa", "Sebastián", "Tito", "Jhoselyn", "Elsa", "Marcelo"], APELLIDOS = ["Rojas", "Mamani", "Quispe", "Vera", "Huanca", "Paz", "Condori", "Flores"];
    const comoLasDeVerdad = (n: number): string[] => Array.from({ length: n }, (_, i) => `${DE_PILA[i % DE_PILA.length]} ${APELLIDOS[(i + Math.floor(i / DE_PILA.length)) % APELLIDOS.length]}`);
    it.each([[390, 844, 40, 0], [390, 844, 60, 0], [375, 667, 40, 0], [320, 568, 30, 0.1]] as const)("en %i por %i y con %i personas, a cada quien que ataja se la nombra cuando le cae", async (w, h, n, sin) => {
      const nombres = comoLasDeVerdad(n), sinNombre: string[] = [], deQuien = (texto: string): number => ((m) => (m.length === 1 ? (m[0] as number) : -1))(nombres.flatMap((x, i) => (x === texto || x.startsWith(texto.replace(/\.$/, "")) ? [i] : [])));
      let atajaron = 0;
      for (const encima of [false, true]) for (const semilla of [7, 99, 4242]) {
        casa.encima = encima;
        const { vista, ronda } = conRelevos(18), visto = new Map<number, number>();
        await jugar(semilla, [2], (v) => {
          const leidos = new Set([...v.nombres].flatMap(([texto, alfa]) => (alfa >= SE_LEE ? [deQuien(texto)] : [])));
          for (const [i, s] of (ronda()?.sale ?? []).entries()) if (s >= 0 && v.t > s) {
            const grande = v.pide.salen.find((x) => x.quien === i && v.pide.conFicha.has(i));
            if (leidos.has(i) || (grande && momentoDe(v.t - grande.at, grande).luz > 0)) visto.set(i, (visto.get(i) ?? 0) + 1);
            else if (!visto.has(i)) visto.set(i, 0);
          }
        }, { lista: nombres, parada: true, pantalla: [w, h], deVerdad: true, vista });
        // Las dos últimas no atajan acá: salen con las estrellas.
        visto.delete(2);
        atajaron += visto.size;
        for (const [i, cuadros] of visto) if (cuadros * 0.05 < 0.45) sinNombre.push(`${nombres[i]} con ${semilla}${encima ? " encima" : ""}: ${cuadros}`);
      }
      expect(atajaron).toBeGreaterThan(5 * (n - 3));
      expect(sinNombre.length / atajaron, sinNombre.join(", ")).toBeLessThanOrEqual(sin);
    });

    describe("los del piso, cuadro por cuadro", () => {
      interface Ficha { id: number; x: number; y: number; w: number; h: number; alfa: number }
      /** Juega con nombres de verdad y mira las fichas del piso de cada cuadro, hasta que la piñata se abre. */
      const mirarElPiso = async (w: number, h: number, n: number, semilla: number, mira: (piso: Ficha[], t: number, r: EntradaPinata["ronda"], grandes: Caja[], cuadro: number) => void, gira?: { en: number; a: [number, number] }): Promise<void> => {
        const nombres = comoLasDeVerdad(n), { vista, ronda } = conRelevos(18);
        await jugar(semilla, [2], (v) => {
          const r = ronda();
          if (!r || r.luces.length || r.faltan) return;
          mira(v.chips.flatMap(([texto, chip]) => {
            const ids = nombres.flatMap((x, i) => (x === texto || x.startsWith(texto.replace(/\.$/, "")) ? [i] : []));
            return ids.length === 1 && chip.y > 370 ? [{ id: ids[0] as number, x: chip.x, y: chip.y, w: chip.width * chip.scale.x, h: chip.height * chip.scale.y, alfa: chip.alpha }] : [];
          }), v.t, r, casa.encima ? [...fichasDeVerdad(v.pide).values()] : [], v.cuadro);
        }, { lista: nombres, parada: true, pantalla: [w, h], deVerdad: true, vista, ...(gira ? { gira } : {}) });
      };
      const PANTALLAS = [[390, 844, 40], [390, 844, 60], [375, 667, 40]] as const;

      it.each(PANTALLAS)("en %i por %i y con %i personas, el nombre de quien ataja sigue medio segundo desde que le llega, y se va desvaneciéndose", async (w, h, n) => {
        let atajaron = 0, cedieron = 0;
        for (const semilla of [7, 99, 4242]) {
          const antes = new Map<number, number>();
          await mirarElPiso(w, h, n, semilla, (piso, t, r) => {
            const estan = new Map(piso.map((q) => [q.id, q.alfa]));
            for (const [i, alfa] of antes) if ((r.sale[i] as number) >= 0) {
              const ahora = estan.get(i) ?? 0, pasaron = t - (r.llega[i] as number);
              // El primero de todos entra de a poco.
              if (pasaron < 0.5 && alfa > SE_LEE) expect(ahora, `P${i} con ${semilla}, a ${pasaron.toFixed(2)} de llegarle`).toBeGreaterThan(SE_LEE);
              expect(alfa - ahora, `P${i} con ${semilla}, a ${pasaron.toFixed(2)} de llegarle`).toBeLessThan(0.3);
              if (!ahora) atajaron++;
              if (!ahora && pasaron < 1.1) cedieron++;
            }
            antes.clear();
            for (const [i, alfa] of estan) antes.set(i, alfa);
          });
        }
        expect(atajaron).toBeGreaterThan(20);
        // La prueba vale: a algunas otra persona les pidió el lugar.
        expect(cedieron).toBeGreaterThan(2);
      });

      it.each(PANTALLAS)("en %i por %i y con %i personas, los renglones se llenan desde abajo: un nombre baja deslizándose, sin pisar a otro y nunca apenas aparece ni mientras su persona ataja", async (w, h, n) => {
        let bajaron = 0, cuadros = 0, conHueco = 0, seguidos = 0, peor = 0;
        for (const encima of [false, true]) for (const semilla of [7, 99, 4242]) {
          casa.encima = encima;
          const antes = new Map<number, Ficha & { desde: number; cuadro: number }>();
          await mirarElPiso(w, h, n, semilla, (piso, t, r, grandes, cuadro) => {
            if (!piso.length) return;
            cuadros++;
            for (const [i, q] of piso.entries()) {
              const suyo = antes.get(q.id), a = suyo?.cuadro === cuadro - 1 ? suyo : undefined, caso = `P${q.id} con ${semilla} a ${t.toFixed(2)}`;
              // Debajo de una ficha grande un nombre no se ve: si vuelve donde estaba, no es que recién aparece.
              const desde = a?.desde ?? (suyo && Math.hypot(suyo.x - q.x, suyo.y - q.y) < 1 ? suyo.desde : t);
              for (const o of piso.slice(i + 1)) expect(pisa(q, o), `${caso} y P${o.id}`).toBe(0);
              if (a) {
                const dx = Math.abs(q.x - a.x), dy = q.y - a.y;
                // En un cuadro de esta prueba, tres décimos del camino como mucho. Y nunca sube.
                expect(dx, caso).toBeLessThan((0.31 * 2 * w) / 3);
                expect(dy, caso).toBeGreaterThan(-0.01);
                expect(dy, caso).toBeLessThan(0.31 * 4 * 42);
                if (dx > 0.01 || dy > 0.01) {
                  bajaron++;
                  expect(t - desde, caso).toBeGreaterThan(0.45);
                  const sale = r.sale[q.id] as number;
                  if (sale >= 0) expect(t, caso).toBeGreaterThan(r.llega[q.id] as number);
                }
              }
              antes.set(q.id, { ...q, desde, cuadro });
            }
            // Un renglón con lugar y, más arriba, un nombre que entraría ahí. Sin contar lo que tapa una ficha grande.
            const ocupa = (q: Ficha): number => (q.w > w / 3 ? 2 : 1), filas = new Map<number, { y: number; usan: number }>();
            for (const q of piso) {
              const f = [...filas.values()].find((x) => Math.abs(x.y - q.y) < 6) ?? { y: q.y, usan: 0 };
              f.usan += ocupa(q);
              filas.set(f.y, f);
            }
            const hueco = !grandes.length && [...filas.values()].some((f) => f.usan < 3 && piso.some((q) => q.y < f.y - 6 && ocupa(q) <= 3 - f.usan));
            seguidos = hueco ? seguidos + 1 : 0;
            conHueco += +hueco;
            peor = Math.max(peor, seguidos);
          });
        }
        expect(bajaron).toBeGreaterThan(20);
        // El hueco dura lo que tarda en apagarse un nombre y en bajar el de arriba, o lo que ese tiene que quedarse quieto.
        expect(conHueco / cuadros).toBeLessThan(0.22);
        expect(peor * 0.05).toBeLessThan(1.7);
      });

      it("si la pantalla cambia de tamaño mientras alguien ataja, su nombre vuelve a estar", async () => {
        let miradas = 0;
        for (const en of [95, 125, 150, 175]) {
          let estaban: number[] = [], faltaron: number[] = [];
          await mirarElPiso(390, 844, 40, 7, (piso, t, r, _, cuadro) => {
            const estan = piso.map((q) => q.id);
            if (cuadro === en - 1) estaban = estan.filter((i) => (r.sale[i] as number) >= 0 && t < (r.llega[i] as number) + 0.3);
            if (cuadro === en + 1) faltaron = estaban.filter((i) => !estan.includes(i));
          }, { en, a: [390, 840] });
          miradas += estaban.length;
          expect(faltaron, `al girar en el cuadro ${en}`).toEqual([]);
        }
        expect(miradas).toBeGreaterThan(3);
      });
    });

    it("que el primero de la lista tenga un nombre muy ancho no saca ningún renglón", async () => {
      const cuantos = async (primero: string): Promise<number> => {
        // Un renglón mide 29: lo que ocupa una ficha y su aire. Entre uno y otro puede haber alguno bajando.
        let mas = 0;
        const abajo = 844 - 60 - 2 - 29;
        await jugar(7, [2], (v) => void (mas = Math.max(mas, ...[...v.cajas.values()].filter((c) => c.y > 550).map((c) => 1 + Math.round((abajo - c.y) / 29)))), { lista: lista(primero), parada: true, letra: LETRA, vista: conGradas((i) => i > 0 && i < 12) });
        return mas;
      };
      const corto = await cuantos("Ana");
      expect(corto).toBe(5);
      expect(await cuantos("Bartolomeobenedicto Huancamamani")).toBe(corto);
    });

    it("quien pasa del piso a las gradas lleva su nombre entero y a su tamaño encima de la cabeza", async () => {
      // Hasta que quedan las últimas, la primera espera sin muñeco. Después se la ve.
      const quien = "Maximilianoo Huanca";
      let ultimas = false, enElPiso = 0, encima = 0;
      await jugar(7, [0], (v) => {
        for (const [nombre, chip] of v.chips) if (nombre.startsWith("Maximilianoo")) {
          if (!ultimas) {
            enElPiso++;
            // Entra en las dos columnas que ocupa, y no se achica más de lo que se lee.
            expect(chip.scale.x * (nombre.length * LETRA + 24)).toBeLessThanOrEqual((2 * 390) / 3 - 2 + 1e-6);
            expect(chip.scale.x).toBeGreaterThanOrEqual(escalaChipLegible(1) - 1e-6);
          } else if (chip.y < 462) {
            encima++;
            expect([nombre, chip.scale.x]).toEqual([quien, 1]);
          }
        }
      }, { lista: lista(quien), parada: true, letra: LETRA, vista: conGradas((i) => (i > 0 && i < 12) || (i === 0 && ultimas), (e) => { ultimas ||= !!e.ronda.faltan && e.rotura < 0; }) });
      expect(enElPiso).toBeGreaterThan(20);
      expect(encima).toBeGreaterThan(5);
    });

    it("si es de las últimas y nunca entró a las gradas, su nombre sigue en el piso hasta que la piñata se abre", async () => {
      let cuadros = 0, e: EntradaPinata | null = null;
      for (const semilla of [7, 99]) await jugar(semilla, [2], (v) => {
        const r = (e as EntradaPinata | null)?.ronda;
        if (!r?.faltan || (e as EntradaPinata | null)!.rotura >= 0) return;
        for (const i of r.faltan) if (i >= 12) {
          cuadros++;
          expect(v.nombres.get(`P${i}`) ?? 0, `P${i} a ${v.t.toFixed(2)}`).toBeGreaterThan(SE_LEE);
        }
      }, { lista: Array.from({ length: 40 }, (_, i) => `P${i}`), parada: true, vista: conGradas((i) => i < 12 && i !== 2, (x) => void (e = x)) });
      expect(cuadros).toBeGreaterThan(20);
    });

    it("si la pantalla cambia de alto en el medio, quedan los mismos renglones que si hubiera empezado así: ninguno tapa a la gente", async () => {
      // Con tanta gente esperando, están todos los lugares ocupados: los renglones que se ven son los que hay.
      const renglones = async (pantalla: [number, number], gira?: { en: number; a: [number, number] }): Promise<number> => {
        let mas = 0;
        await jugar(7, [2], (v) => { if (v.cuadro > 170 && v.cuadro < 240) mas = Math.max(mas, new Set([...v.cajas.values()].map((c) => Math.round(c.y)).filter((y) => y > 200)).size); }, { lista: Array.from({ length: 200 }, (_, i) => `P${i}`), parada: true, pantalla, ...(gira ? { gira } : {}), vista: { ...conGradas((i) => i < 12), dondeEsta: (i) => (i < 12 ? { x: 20 + 9 * i, arriba: 100, pie: 160, fila: 0 } : null) } });
        return mas;
      };
      const bajo = await renglones([390, 580]), alto = await renglones([390, 844]);
      expect([bajo, alto]).toEqual([4, 5]);
      expect(await renglones([390, 844], { en: 150, a: [390, 580] })).toBe(bajo);
      expect(await renglones([390, 580], { en: 150, a: [390, 844] })).toBe(alto);
    });
  });

  it("antes de que se vea a alguien no se elige a quién alumbrar, y con el primer cuadro puesto se elige entre quienes se ven", async () => {
    let cuadros = 0, conNombre = 0, antes = 0;
    const vista: VistaPinata3D = { frame: () => void cuadros++, destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => (cuadros > 20 && i < 19 ? { x: 20 + 18 * i, arriba: 500, pie: 560, fila: 0 } : null) };
    await jugar(7, [2], ({ pide }) => {
      if (cuadros <= 20) antes += pide.conFicha.size + (pide.conHaz?.size ?? 0);
      else conNombre = Math.max(conNombre, pide.conFicha.size);
      for (const i of pide.conFicha) expect(i).toBeLessThan(19);
    }, { lista: Array.from({ length: 200 }, (_, i) => `P${i}`), parada: true, vista });
    expect(antes).toBe(0);
    expect(conNombre).toBeGreaterThan(3);
  });

  it("con el cartel de un celular, quien terminó al lado de quien gana conserva su farolito", async () => {
    for (const parada of [true, false]) {
      const alfas: number[] = [];
      await jugar(11, [2], ({ t, pide }) => {
        const alLado = [...(pide.conElCartel ?? [])];
        expect(alLado).toHaveLength(parada ? 1 : 0);
        for (const i of alLado) {
          const suya = pide.salen.find((s) => s.quien === i), q = pide.donde(i);
          expect(i).not.toBe(2);
          if (!suya || !q || momentoDe(t - suya.at, suya).farol !== 1 || t > suya.at + 1.4) continue;
          // Donde cuelga no hay nada que se lo apague.
          alfas.push(lugarDelFarol(q.x, q.arriba, Math.max(7.5, Math.min(22, 0.2 * (q.pie - q.arriba))), pide.libre?.() ?? []).alfa);
        }
      }, { parada });
      if (parada) expect(alfas.length).toBeGreaterThan(10);
      expect(Math.min(1, ...alfas)).toBeGreaterThan(0.9);
    }
  });

  it("sin el 3D, cuando el palo pasa de manos nadie salta de un lugar a otro ni queda encima de la otra persona", async () => {
    let pases = 0;
    for (const semilla of [7, 99, 4242, 31337]) for (const parada of [true, false]) {
      const antes = new Map<number, { x: number; pie: number }>();
      let pega = "", desde = -9, de = -1, a = -1;
      await jugar(semilla, [2], ({ t, pide, marcas }) => {
        if (marcas.pega !== pega) {
          if (pega) { desde = t; de = Number(pega); a = Number(marcas.pega); pases++; }
          pega = marcas.pega ?? "";
        }
        const van = NOMBRES.map((_, i) => pide.donde(i));
        if (t - desde < PASE.enSuLugar - PASE.da) for (const i of [de, a]) {
          const q = van[i], p = antes.get(i);
          if (q && p) expect(Math.hypot(q.x - p.x, q.pie - p.pie), `P${i} a ${(t - desde).toFixed(2)} del pase, ${semilla} ${parada}`).toBeLessThan(parada ? 45 : 90);
        }
        // Hasta que quien lo dio se va, se las ve separadas.
        if (t - desde < PASE.seVa - PASE.da) expect(Math.abs((van[de]?.x ?? 0) - (van[a]?.x ?? 0)), `${semilla} ${parada}`).toBeGreaterThan(parada ? 15 : 40);
        antes.clear();
        van.forEach((q, i) => { if (q) antes.set(i, { x: q.x, pie: q.pie }); });
      }, { parada });
    }
    expect(pases).toBeGreaterThan(3);
  });

  it("en una pantalla ancha, a las dos últimas se les lee el nombre encima de su cabeza, también a la que tiene el palo", async () => {
    let miradas = 0;
    for (const semilla of [7, 99, 4242, 31337]) {
      const enSuLugar = (i: number): number => 60 + 100 * i;
      let e: EntradaPinata | null = null;
      const vista: VistaPinata3D = { frame: (x) => void (e = x), destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => ({ x: enSuLugar(i), arriba: 560, pie: 640, fila: 0 }) };
      await jugar(semilla, [2], ({ t, cajas, nombres, pide }) => {
        const r = (e as EntradaPinata | null)?.ronda;
        if (!r?.faltan || (e as EntradaPinata | null)!.rotura >= 0 || pide.salen.some((s) => t < s.at + s.llega + 1)) return;
        expect(r.faltan).toContain(conElPalo(r.pega, r.pases ?? [], t));
        for (const i of r.faltan) {
          const c = cajas.get(NOMBRES[i] as string);
          miradas++;
          expect(nombres.get(NOMBRES[i] as string), `${semilla} a ${t.toFixed(2)}`).toBe(1);
          expect(Math.abs((c?.x ?? 0) + 45 - enSuLugar(i))).toBeLessThan(20);
          expect((c?.y ?? 999) + 24).toBeLessThanOrEqual(560);
        }
      }, { vista });
    }
    expect(miradas).toBeGreaterThan(10);
  });

  it("en un celular, a cada persona que sale le cae su luz. Con doce, además, a casi todas se les lee el nombre grande", async () => {
    for (const n of [12, 20]) {
      const lista = Array.from({ length: n }, (_, i) => NOMBRES[i] ?? `P${i}`), conLuz = new Set<string>(), conNombre = new Set<string>(), salieron = new Set<string>();
      for (const semilla of [7, 99, 4242]) await jugar(semilla, [2], ({ pide }) => {
        for (const s of pide.salen) if (!s.casi && !s.callada) {
          const quien = `${semilla} ${s.quien}`;
          salieron.add(quien);
          if (pide.conFicha.has(s.quien) || pide.conHaz?.has(s.quien)) conLuz.add(quien);
          if (pide.conFicha.has(s.quien)) conNombre.add(quien);
        }
      }, { lista, parada: true });
      expect(salieron.size).toBe(3 * (n - 2));
      expect(conLuz.size, `${n}`).toBe(salieron.size);
      if (n === 12) expect(conNombre.size).toBeGreaterThanOrEqual(26);
      // Con veinte la prueba vale: hay a quien no le entra.
      else expect(conNombre.size).toBeLessThan(salieron.size);
    }
  });

  it("en una pantalla parada entra toda la gente mientras le pegan: la cámara no se corre más de lo que sobra", async () => {
    // Hasta dónde llega quien está en la punta, y un margen chico: la cámara llega de a poco.
    const w = 390, h = 844, llega = w / 2 / acercaHasta(222, -122, w, h), margen = 8;
    let miradas = 0;
    for (const semilla of [7, 99, 4242]) await jugar(semilla, [2], ({ t, pide, cam }) => {
      if (t < 4 || !pide.salen.some((s) => t > s.at - 0.7 && t < s.at + s.llega && !s.callada)) return;
      miradas++;
      expect(cam.toScreen(w / 2 - llega, 0, w, h).x, `a ${t.toFixed(2)}`).toBeGreaterThan(-margen);
      expect(cam.toScreen(w / 2 + llega, 0, w, h).x, `a ${t.toFixed(2)}`).toBeLessThan(w + margen);
    }, { parada: true });
    expect(miradas).toBeGreaterThan(100);
  });

  it("late el número del contador, y la fila de marcas queda quieta: así se cuenta y no se sale de la pantalla", async () => {
    let late = 1;
    await jugar(7, [2], ({ contador }) => {
      const [cifra, marcas] = contador?.children ?? [];
      late = Math.max(late, cifra?.scale.x ?? 0);
      expect(contador?.scale.x).toBe(1);
      expect(marcas?.scale.x).toBe(1);
    }, { parada: true });
    expect(late).toBeGreaterThan(1.05);
  });

  it("en el 3D todos miran a quien tiene la luz y el nombre grande, aunque salgan más con esa persona", async () => {
    const lista = Array.from({ length: 40 }, (_, i) => `P${i}`);
    for (const parada of [true, false]) {
      const luz = new Set<number>();
      let entrada: EntradaPinata | null = null, miradas = 0, sinFicha = 0;
      const vista: VistaPinata3D = { frame: (e) => void (entrada = e), destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => (i < 19 ? { x: 20 + 18 * i, arriba: 500, pie: 560, fila: 0 } : null) };
      await jugar(7, [2], ({ t, pide }) => {
        luz.clear();
        for (const s of pide.salen) if (momentoDe(t - s.at, s).luz > 0) { if (pide.conFicha.has(s.quien)) luz.add(s.quien); else sinFicha++; }
        for (const o of (entrada as EntradaPinata | null)?.ronda.miran ?? []) {
          miradas++;
          expect([...luz], `a ${t.toFixed(2)}`).toContain(o.id);
        }
      }, { lista, parada, vista });
      expect(miradas).toBeGreaterThan(20);
      expect(sinFicha).toBeGreaterThan(20);
    }
  });

  it("cuando se abre, ningún farolito le tapa la cara a quien gana, tampoco en las filas de atrás de un celular", async () => {
    const ganan = [2, 7, 9, 10, 11];
    let miradas = 0;
    for (const semilla of [7, 99]) await jugar(semilla, ganan, ({ t, pide }) => {
      const libre = pide.libre?.() ?? [];
      for (const i of ganan) {
        const q = pide.donde(i);
        if (!q) continue;
        const c = caraDe(q), x = c.x + c.w / 2, y = c.y + c.h / 2;
        miradas++;
        expect(libre.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h), `${NOMBRES[i]} a ${t.toFixed(2)}`).toBe(true);
      }
    }, { parada: true });
    expect(miradas).toBeGreaterThan(1000);
  });
});
