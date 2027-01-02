// @vitest-environment jsdom
import { DEJO_DE_MIRAR } from "../solo-mirar";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ParaComprobar } from "../campana/comprobar-panel";

/**
 * La noche en vivo en el celular de quien mira (`celular.ts`): entra una vez, espera, y cada premio arranca solo a la hora
 * que dice la pizarra, sin adelantarse nunca a la sala. El show, el número, el reloj y la cadena son de mentira.
 */
const h = vi.hoisted(() => ({
  firma: "01".repeat(48),
  comprobado: true,
  corregir: vi.fn(),
  /** Cómo va el show de este celular, si hace falta decirlo. */
  estado: null as { aSuTiempo?: boolean; falta?: number; faltaParaVerse?: number; atraso?: number; oculto?: boolean; sigueSolo?: boolean } | null,
  saltar: vi.fn(),
  /** Lo que la sala ya mostró y este celular repasa se ve entero en el acto. Queda anotado, con cuántas veces se había abierto la vista. */
  repasos: [] as string[],
  vuelta: 0,
  /** Lo que tarda en cerrarse un show cortado, si no es en el acto. */
  cierre: null as Promise<void> | null,
  shows: [] as { o: Record<string, unknown>; jugar: { horario: { inicio: number; alcanzar?: boolean; yaSePuede?: () => boolean }; avisos: Record<string, (...a: unknown[]) => void> } | null; fin: ((c: boolean) => void) | null; cancelado: boolean }[],
}));
const aviso = vi.hoisted(() => ({ viene: vi.fn() }));
vi.mock("../ui/show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: aviso.viene }));
vi.mock("../games/en-hora", async (orig) => ({ ...(await orig<typeof import("../games/en-hora")>()), estadoDelShow: () => h.estado, ponerElHorario: (i: number) => h.corregir(i) }));
vi.mock("../games/overlay", async (orig) => ({ ...(await orig<typeof import("../games/overlay")>()), skipGame: () => h.saltar() }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async (_r: number, f: string) => f === h.firma }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { quienEsQuien } from "../quien-es-quien";
import { escribir, NADA } from "../vestidor/codigo";
import { poner } from "../vestidor/registro";
import { app, hayCadenaEnElShow, paceSeconds, segundosDelShow, setShowJunto } from "../state";
import { listHash } from "../protocol/canonical";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../protocol/quicknet";
import { select } from "../protocol/select";
import { arranqueDelShow } from "../arranque-del-show";
import { medirElReloj, olvidarElReloj, partirDelDesfase, relojComprobado } from "../reloj-de-la-ronda";
import type { ShowALaPar } from "../ui/draw";
import { enteros, premioDeLugarEn } from "../ui/lugares-de-meta";
import { isMuted, silenciarPorAhora } from "../sound";
import { despiertaPedida } from "../ui/despierta";
import { crearCaras } from "./caras";
import { abrirJuntos, cerrarJuntos, type Opciones, type Vestido } from "./celular";
import { marcaDe } from "./marca";
import { LARGA_IGUAL_TRAS_MS, segundosDelJuego } from "../ui/espectador-regla";
import { cadenaDeLaNoche } from "./ayuda-de-pruebas";
import { dondeDelFragmento, huellaDeLaLista, marcaDeQuitado, type Donde, type Leida, type Pizarra } from "./pizarra";
import { DETRAS_DE_LA_SALA_MS } from "./ritmo";
import { anotarQueVi } from "../lo-que-vi";
import { anotarQueSalio, cajaDeSoy } from "./soy";

const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const R = 1_000_000;
const NACE = roundTime(R) * 1000;
const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"];
const L = { i: "Lista001", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(NOMBRES) };
const DONDE = { id: "Noche001", clave: "BBBBBBBBBBBBBBBBBBBBBB" };
const semilla = bytesToHex(randomnessOf(h.firma));
const salen = (w: number): string[] => select(hexToBytes(semilla), listHash(NOMBRES), NOMBRES.length, w).map((i) => NOMBRES[i] as string);

let pizarra: Pizarra;
let contador: number;
let red: boolean;
let otras: Record<string, unknown>;
const base = (): Pizarra => ({ x: "e", q: 6, w: 1, g: "race", p: "normal", z: "Un termo", l: L });
const sellada = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...base(), x: "s", d: { r: R, net: "testnet", k: CONTRATO, i: "7" }, ...extra });
const cadena = cadenaDeLaNoche((h) => (h === L.h ? NOMBRES.length : undefined));
const escribe = (p: Pizarra): void => {
  pizarra = p;
  cadena.escribe(p);
  contador++;
};
const leer = async (d: { id: string }): Promise<Leida> => {
  if (!red) return null;
  if (d.id === L.i) return { contenido: { n: NOMBRES }, n: 1, version: null };
  if (d.id in otras) return { contenido: otras[d.id], n: 1, version: null };
  return { contenido: pizarra, n: contador, version: null };
};
/** Un show de mentira: anota con qué lo llamaron y termina cuando la prueba lo dice. */
const showDeMentira = {
  verDeNuevo: () => undefined,
  showALaPar: (o: Record<string, unknown>): ShowALaPar => {
    const s: (typeof h.shows)[number] = { o, jugar: null, fin: null, cancelado: false };
    h.shows.push(s);
    return {
      actualizar: () => undefined,
      cancelar: () => {
        s.cancelado = true;
        return h.cierre ?? undefined;
      },
      jugar: (conHora, fin) => {
        s.jugar = conHora as typeof s.jugar;
        s.fin = fin;
        if (conHora.horario.yaSePuede) return;
        h.shows.splice(h.shows.indexOf(s), 1);
        h.repasos.push(`${h.vuelta}: ${pizarra.d?.i} ${Number(o.antes ?? 0)}`);
        fin(true);
      },
    };
  },
};
const abrir = (op: Opciones = {}): boolean =>
  ++h.vuelta > 0 && abrirJuntos(DONDE, "es", {
    leer,
    azar: () => 0.5,
    medir: async () => undefined,
    comprobado: () => h.comprobado,
    cadena: (...a) => cadena.leer(...a),
    show: async () => showDeMentira,
    traer: async (round) => ({ round, randomness: semilla, signature: h.firma }),
    ...op,
  });
const pasar = async (ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 250) {
    await vi.advanceTimersByTimeAsync(Math.min(250, ms - t));
  }
};
/** El número ya nació hace rato: un sorteo que la sala terminó. */
const despues = (): void => void vi.setSystemTime(NACE + 90_000);
const hasta = async (hora: number): Promise<void> => pasar(Math.max(0, hora - Date.now()));
const texto = (): string => document.querySelector(".juntos .jv-cuerpo")?.textContent ?? "";
const cara = (): string | undefined => document.querySelector<HTMLElement>(".juntos .jv-cuerpo")?.dataset.cara;
const ganadores = (): string[] => [...document.querySelectorAll(".juntos .espectador-ganadores li span")].map((x) => x.firstChild?.textContent ?? "");
const show = (n: number): (typeof h.shows)[number] => {
  const s = h.shows[n];
  if (!s) throw new Error(`no hubo show ${n}`);
  return s;
};
/** La hora de verdad en que arranca el juego de un show, desde su horario. */
const enPared = (monotono: number): number => monotono - performance.now() + Date.now();
/** El juego llega a justo antes de que se vea quién gana. */
const llega = (n = 0): void => show(n).jugar?.avisos.alEsperarEnElBorde?.(true);
/** Lo que pregunta ahí en cada cuadro: si ya puede mostrarlo. */
const puede = (n = 0): boolean | undefined => show(n).jugar?.horario.yaSePuede?.();
const telon = (): string => document.querySelector(".espectador-telon")?.textContent ?? "";
const arranca = (n: number): number => (show(n).jugar?.horario.inicio ?? Number.NaN) - performance.now() + Date.now();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE - 60_000);
  localStorage.clear();
  sessionStorage.clear();
  h.estado = null;
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  h.shows.length = 0;
  h.estado = null;
  h.corregir.mockReset();
  h.saltar.mockReset();
  h.comprobado = true;
  h.repasos.length = h.vuelta = 0;
  h.cierre = null;
  olvidarElReloj();
  contador = 1;
  red = true;
  otras = {};
  cadena.vaciar();
  pizarra = base();
  app.frozen = null;
  app.drawn = null;
});
afterEach(() => {
  cerrarJuntos();
  olvidarElReloj();
  vi.useRealTimers();
  // En ninguna prueba se repasa dos veces lo mismo.
  expect(h.repasos).toEqual([...new Set(h.repasos)]);
});

describe("entrar por el nombre del enlace", () => {
  it("no muestra los nombres de la lista, ni en la espera ni en la cuenta: la persona escribe el suyo", async () => {
    const porNombre = { ...DONDE, porNombre: true as const };
    const op: Opciones = { leer, azar: () => 0.5, medir: async () => undefined, comprobado: () => true, cadena: (...a) => cadena.leer(...a), show: async () => showDeMentira, traer: async (round) => ({ round, randomness: semilla, signature: h.firma }) };
    abrirJuntos(porNombre, "es", op);
    await pasar(500);
    expect(texto()).toContain("6 en la lista");
    for (const n of NOMBRES) expect(texto(), n).not.toContain(n);
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = "beto";
    q.dispatchEvent(new Event("input"));
    expect(document.querySelector(".jv-soy-op")?.textContent).toBe("Soy Beto");
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("cuenta");
    for (const n of NOMBRES.filter((x) => x !== "Beto")) expect(texto(), n).not.toContain(n);
    cerrarJuntos();
    escribe(base());
    // Recargó con el final de la dirección borrado: en esa pestaña entró por el nombre, y sigue igual.
    abrir();
    await pasar(500);
    expect(texto()).toContain("6 en la lista");
    expect(document.querySelector(".espera-nombres")?.textContent ?? "").not.toContain("Ana");
    cerrarJuntos();
    // Con el QR, que nadie adivina, se abre otra pestaña y los nombres pasan como siempre.
    sessionStorage.clear();
    abrir();
    await pasar(500);
    expect(document.querySelector(".espera-nombres")?.textContent).toContain("Ana");
  });

  it("con el resultado a la vista puede comprobarlo y compartirlo como cualquiera, se haya encontrado o no, y su saludo queda", async () => {
    const op: Opciones = { leer, azar: () => 0.5, medir: async () => undefined, comprobado: () => true, cadena: (...a) => cadena.leer(...a), show: async () => showDeMentira, traer: async (round) => ({ round, randomness: semilla, signature: h.firma }) };
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    abrirJuntos({ ...DONDE, porNombre: true }, "es", op);
    await pasar(3_000);
    expect(cara()).toBe("salio");
    expect(document.querySelectorAll("[data-comprobar], [data-compartir]")).toHaveLength(2);
    expect(document.querySelector("[data-otra-vez]")).not.toBeNull();
    const [gana = ""] = salen(1);
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = gana;
    q.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    expect(document.querySelectorAll("[data-comprobar], [data-compartir]")).toHaveLength(2);
    // Con las dos cosas en su lugar: el festejo y el saludo.
    expect(texto()).toContain("¡Salió tu nombre!");
    expect(texto()).toContain(`Hola, ${gana}`);
    await pasar(6_000);
    expect(document.querySelectorAll("[data-comprobar], [data-compartir]")).toHaveLength(2);
    expect(texto()).toContain(`Hola, ${gana}`);
  });

  it("el fragmento dice por dónde entró, y el de siempre sigue igual", () => {
    const clave = "B".repeat(22);
    expect(dondeDelFragmento(`#juntos=Noche001.${clave}`)).toEqual({ id: "Noche001", clave });
    expect(dondeDelFragmento(`#juntos=Noche001.${clave}.n`)).toEqual({ id: "Noche001", clave, porNombre: true });
    expect(dondeDelFragmento(`#juntos=Noche001.${clave}.x`)).toBeNull();
  });
});

describe("la marca con que se cuenta a este celular", () => {
  it("con la bandera va en cada lectura de la pizarra y no en la de la lista: la misma en la noche, otra en la siguiente", async () => {
    vi.stubEnv("VITE_NOMBRES", "1");
    try {
      const marcas: [string, string][] = [];
      const conMarca = async (d: { id: string }, _red?: unknown, marca?: string): Promise<Leida> => (marcas.push([d.id, marca ?? ""]), leer(d));
      abrir({ leer: conMarca });
      await pasar(14_000);
      const deLaPizarra = marcas.filter(([id]) => id === DONDE.id).map(([, m]) => m);
      expect(deLaPizarra.length).toBeGreaterThan(1);
      expect(new Set(deLaPizarra).size).toBe(1);
      expect(deLaPizarra[0]).toMatch(/^[0-9A-Za-z]{12}$/);
      expect(marcas.filter(([id]) => id === L.i).map(([, m]) => m)).toEqual([""]);
      // Recargar no suma otro celular. Otra noche no se puede juntar con esta.
      expect(marcaDe(DONDE.id)).toBe(deLaPizarra[0]);
      // Escanear el QR otra vez abre otra pestaña, y es el mismo celular.
      sessionStorage.clear();
      expect(marcaDe(DONDE.id)).toBe(deLaPizarra[0]);
      expect(marcaDe("Noche002")).not.toBe(deLaPizarra[0]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["No me sigas", { doNotTrack: "1" }],
    ["el control de privacidad", { globalPrivacyControl: true }],
  ])("si el navegador pide %s, este celular no se cuenta", (_, pide) => {
    vi.stubEnv("VITE_NOMBRES", "1");
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), pide));
    try {
      expect(marcaDe(DONDE.id)).toBe("");
      expect(localStorage.length).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("apagada no manda nada", async () => {
    const marcas: string[] = [];
    abrir({ leer: async (d, _red, marca) => (marcas.push(marca ?? ""), leer(d)) });
    await pasar(1_000);
    expect(new Set(marcas)).toEqual(new Set([""]));
  });
});

describe("quien eligió su personaje (#849)", () => {
  it("se ve igual que en la pantalla de la sala desde que aparece la lista, cambia si la sala lo cambia, y en la que sigue ya no va", async () => {
    const [RULOS, PIEL] = [escribir({ ...NADA, peinado: 8 }), escribir({ ...NADA, piel: 6 })], deBeto = (): string | null => quienEsQuien(NOMBRES).clave("Beto");
    const enLaSala = (codigo: string): string | null => {
      poner({ address: "GBETO", name: "Beto" }, codigo);
      const suya = deBeto();
      poner(null);
      return suya;
    };
    const conRulos = enLaSala(RULOS), conPiel = enLaSala(PIEL), elDeSuNombre = deBeto();
    expect(new Set([conRulos, conPiel, elDeSuNombre]).size).toBe(3);
    const l = { ...L, i: "Lista002", c: "a".repeat(16) }, alEmpezar: (string | null)[] = [];
    otras[l.i] = { n: NOMBRES, m: [[1, RULOS]] };
    escribe({ ...base(), l });
    abrir();
    await vi.dynamicImportSettled();
    await pasar(1_000);
    expect(deBeto()).toBe(conRulos);
    otras[l.i] = { n: NOMBRES, m: [[1, PIEL]] };
    aviso.viene.mockImplementation(() => void alEmpezar.push(deBeto()));
    escribe(sellada({ l: { ...l, c: "b".repeat(16) } }));
    await pasar(12_000);
    // Antes de que se prepare el juego ya van vestidos.
    expect(alEmpezar).toEqual([conPiel]);
    aviso.viene.mockReset();
    escribe({ ...base(), l: L });
    await pasar(12_000);
    expect(deBeto()).toBe(elDeSuNombre);
  });

  it("si la hoja con el cambio no se puede leer, el sorteo sigue con los que ya había", async () => {
    escribe(base());
    abrir();
    await pasar(1_000);
    escribe(sellada({ l: { ...L, i: "Perdida1", k: L.k, c: "a".repeat(16) } }));
    otras.Perdida1 = { n: ["Otra", "Lista"] };
    await pasar(12_000);
    expect(cara()).toBe("cuenta");
  });

  it("si lo que los viste no baja, la noche sigue y cada quien va con el de su nombre", async () => {
    vi.doMock("../vestidor/registro", () => { throw new Error("sin red"); });
    try {
      const antes = quienEsQuien(NOMBRES).clave("Beto");
      otras.Lista002 = { n: NOMBRES, m: [[1, escribir({ ...NADA, piel: 6 })]] };
      escribe({ ...base(), l: { ...L, i: "Lista002", c: "a".repeat(16) } });
      vi.resetModules();
      abrir();
      await pasar(3_000);
      expect(texto()).toContain("Un termo");
      expect(quienEsQuien(NOMBRES).clave("Beto")).toBe(antes);
    } finally {
      vi.doUnmock("../vestidor/registro");
    }
  });
});

describe("entrar una vez y quedarse", () => {
  it("espera adentro y ve lo que va pasando: qué se sortea y cuánta gente hay", async () => {
    expect(abrir()).toBe(true);
    await pasar(500);
    expect(texto()).toContain("Quedate acá");
    expect(texto()).toContain("Un termo");
    expect(texto()).toContain("6 en la lista");
    expect(despiertaPedida()).toBe(true);
    escribe({ ...base(), q: 40, l: undefined } as unknown as Pizarra);
    await pasar(7_000);
    expect(texto()).toContain("40 en la lista");
  });

  it("un enlace roto lo dice, en vez de quedarse cargando", async () => {
    expect(abrirJuntos(null, "es")).toBe(false);
    expect(document.querySelector(".espectador-roto")).not.toBeNull();
    document.querySelector(".espectador-roto")?.remove();
    abrir({ leer: async () => "no-esta" });
    await pasar(500);
    expect(document.querySelector(".juntos")).toBeNull();
    expect(document.querySelector(".espectador-roto")).not.toBeNull();
  });

  it("con la lista sellada avisa entre quiénes es, antes del juego, para que salgan con sus muñecos", async () => {
    aviso.viene.mockClear();
    abrir();
    await pasar(1_000);
    expect(aviso.viene).not.toHaveBeenCalled();
    escribe(sellada());
    await hasta(NACE - 5_000);
    expect(aviso.viene.mock.calls).toEqual([[NOMBRES]]);
    expect(h.shows).toHaveLength(0);
  });

  it("lo que el show puede esperar a su pantalla nunca se come la tarjeta ni corre la hora, y con la cuenta empezada no espera nada", async () => {
    const margen = async (falta: number): Promise<number | undefined> => {
      cerrarJuntos();
      app.frozen = app.drawn = null;
      const pide = vi.fn(async (_ms?: number) => showDeMentira);
      vi.setSystemTime(NACE + 90_000);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + falta } }));
      abrir({ show: pide });
      await pasar(1_000);
      expect(pide.mock.calls.length).toBeGreaterThan(1);
      return pide.mock.calls.at(-1)?.[0];
    };
    // La cuenta (3 s) y la lectura más corta (1,5 s) quedan siempre.
    const largo = await margen(10_000);
    expect(largo).toBeGreaterThan(4_000);
    expect(largo).toBeLessThan(10_000 + DETRAS_DE_LA_SALA_MS - 4_500);
    // Sin lugar para la tarjeta, la cuenta y el juego igual salen a su hora.
    const corto = await margen(3_600);
    expect(corto).toBeGreaterThanOrEqual(0);
    expect(corto).toBeLessThan(3_600 + DETRAS_DE_LA_SALA_MS - 3_000);
    // Con la cuenta empezada, o el juego en marcha, sale ya con lo que haya.
    for (const falta of [2_400, 500, -4_000]) expect(await margen(falta), String(falta)).toBe(0);
  });

  it("tres premios seguidos, cada uno a la hora de la sala, y lo que salió crece de a uno", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ w: 3, o: 1, u: 1 }));
    await hasta(NACE + 3_000);
    // El primero sale solo: la hora se sabe desde que se cerró la lista.
    expect(h.shows).toHaveLength(1);
    expect(show(0).o).toMatchObject({ deAUno: true, premios: 3, antes: 0 });
    expect(arranca(0)).toBeCloseTo(arranqueDelShow(R, true).juego * 1000 + DETRAS_DE_LA_SALA_MS, -2);
    expect(show(0).jugar?.horario).toMatchObject({ alcanzar: true });
    let t = arranqueDelShow(R, true).juego * 1000;
    for (const n of [1, 2, 3]) {
      if (n > 1) {
        // El toque de Siguiente premio escribe la hora, seis segundos y medio antes.
        t = Date.now() + 6_500;
        escribe(sellada({ w: 3, o: 1, x: "j", m: n - 1, j: { n, t } }));
        await pasar(5_000);
        expect(h.shows).toHaveLength(n);
        expect(show(n - 1).o).toMatchObject({ antes: n - 1 });
        expect(arranca(n - 1)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
      }
      await hasta(t + 25_000);
      show(n - 1).fin?.(true);
      expect(ganadores()).toEqual(salen(3).slice(0, n));
      escribe(sellada({ w: 3, o: 1, x: "m", m: n }));
      await pasar(6_000);
      expect(texto()).toContain(n === 3 ? "Si hay otro sorteo, aparece acá solo." : n === 2 ? "Falta un premio" : "Faltan 2 premios");
    }
    expect(document.querySelector("[data-compartir]")).not.toBeNull();
  });

  it("un sorteo propio con el mismo texto corto no le presta sus premios al que se mira", async () => {
    const z = "3 en orden: Vale de 50 USD…, Termo, Gorra.", mios = ["Vale de 50 USD en mi tienda", "Termo", "Gorra"];
    enteros.set(z, mios);
    onTestFinished(() => enteros.clear());
    despues();
    abrir();
    await pasar(1_000);
    escribe(sellada({ w: 3, z, x: "m", m: 3 }));
    await pasar(6_000);
    expect(texto()).toContain("Vale de 50 USD…");
    expect(texto()).not.toContain("en mi tienda");
    // Tampoco lo que arman el show y la foto, que leen el mismo texto.
    expect(premioDeLugarEn(z, 1)).toBe("Vale de 50 USD…");
    // Al salir de la vista, la herramienta sigue con los suyos.
    cerrarJuntos();
    expect(premioDeLugarEn(z, 1)).toBe(mios[0]);
  });

  /** Tres premios de a uno, con el primero ya visto, y la sala saca juntos los dos que faltan. */
  const losQueFaltan = async (j: object): Promise<number> => {
    despues();
    escribe(sellada({ w: 3, o: 1, x: "m", m: 1 }));
    abrir();
    await pasar(1_500);
    expect(ganadores()).toEqual(salen(3).slice(0, 1));
    const t = Date.now() + 6_500;
    escribe(sellada({ w: 3, o: 1, x: "j", m: 1, j: { n: 2, t, ...j } }));
    await pasar(5_000);
    return t;
  };

  it("los que faltan juntos (#809): juega el mismo show, y al terminar están todos", async () => {
    const t = await losQueFaltan({ f: 1 });
    expect(show(0).o).toMatchObject({ deAUno: true, premios: 3, antes: 1, todos: true });
    expect(arranca(0)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
    // A los de este show no los nombra nadie antes del golpe de la sala.
    for (const quien of salen(3).slice(1)) expect(texto()).not.toContain(quien);
    await hasta(t + 25_000);
    expect(puede()).toBe(false);
    escribe(sellada({ w: 3, o: 1, x: "j", m: 1, j: { n: 2, t, f: 1, c: 1 } }));
    await pasar(4_000);
    expect(puede()).toBe(true);
    show(0).fin?.(true);
    expect(ganadores()).toEqual(salen(3));
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
  });

  it("un celular con el sitio de antes, que no entiende que van juntos, espera a la sala y no nombra a nadie antes", async () => {
    // Lo mismo que lee ese sitio: sin la marca, un premio solo y sin que diga que va a horario.
    const t = await losQueFaltan({});
    expect(show(0).o.todos).toBeUndefined();
    await hasta(t + 25_000);
    expect(puede()).toBe(false);
    for (const quien of salen(3).slice(1)) expect(texto()).not.toContain(quien);
    escribe(sellada({ w: 3, o: 1, x: "m", m: 3 }));
    await pasar(4_000);
    expect(puede()).toBe(true);
    show(0).fin?.(true);
    await pasar(6_000);
    expect(ganadores()).toEqual(salen(3));
  });

  it("todos en un juego (#809): los tres salen juntos, en el primero", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ w: 3, u: 1 }));
    await hasta(NACE + 3_000);
    expect(show(0).o).toMatchObject({ deAUno: false, premios: 3, todos: true });
    const t = arranqueDelShow(R, true).juego * 1000;
    escribe(sellada({ w: 3, x: "j", m: 0, j: { n: 1, t, f: t + 60_000 } }));
    await hasta(t + 25_000);
    show(0).fin?.(true);
    expect(ganadores()).toEqual(salen(3));
  });

  it("quien llega con todo mostrado sabe cómo salieron, y su Ver de nuevo repite los mismos shows que la sala (#809)", async () => {
    despues();
    // El primero salió solo y los otros dos juntos: la pizarra lo sigue diciendo cuando ya terminó.
    escribe(sellada({ w: 3, o: 1, x: "m", m: 3, y: 1 }));
    abrir();
    await pasar(1_500);
    expect(ganadores()).toEqual(salen(3));
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
    expect(app.frozen?.enUnJuego).toBe(false);
    expect(hayCadenaEnElShow()).toBe(true);
    cerrarJuntos();
    // Y si salieron todos en un juego, también.
    escribe(sellada({ w: 3, x: "m", m: 1 }));
    abrir();
    await pasar(1_500);
    expect(ganadores()).toEqual(salen(3));
    expect(app.frozen?.enUnJuego).toBe(true);
    expect(app.drawn?.juntosDesde).toBeUndefined();
    expect(hayCadenaEnElShow()).toBe(true);
    cerrarJuntos();
    // De a uno, nada de eso.
    escribe(sellada({ w: 3, o: 1, x: "m", m: 2 }));
    abrir();
    await pasar(1_500);
    expect(app.frozen?.enUnJuego).toBe(false);
    expect(app.drawn?.juntosDesde).toBeUndefined();
    expect(hayCadenaEnElShow()).toBe(false);
  });

  it("un show con varios premios que no se llegó a ver no deja su duración puesta (#809)", async () => {
    await losQueFaltan({ f: 1 });
    app.game = "wheel";
    const dos = segundosDelShow("normal", "wheel", 5, 2), uno = segundosDelShow("normal", "wheel", 6, 1);
    expect(paceSeconds("normal")).toBe(dos);
    show(0).fin?.(false);
    expect(paceSeconds("normal")).toBe(uno);
    expect(dos).toBeGreaterThan(uno);
  });

  it("el show que se cortó y termina de cerrarse tarde no le cambia la duración al que lo reemplaza (#809)", async () => {
    // Al cerrarse, el show suelta lo suyo: si el que sigue ya hubiera puesto cuántos ganan, lo perdería.
    h.cierre = new Promise<void>((r) => setTimeout(r, 1_000)).then(() => setShowJunto(null));
    const t = await losQueFaltan({ f: 1 });
    escribe(sellada({ g: "wheel", w: 3, o: 1, x: "j", m: 1, j: { n: 2, t, f: 1 } }));
    await pasar(5_000);
    expect(show(0).cancelado).toBe(true);
    expect(h.shows).toHaveLength(2);
    expect(show(1).o).toMatchObject({ antes: 1, todos: true });
    expect(paceSeconds("normal")).toBe(segundosDelShow("normal", "wheel", 5, 2));
  });

  it("si la sala vuelve de una recarga con los premios de a uno, el celular que ya miraba va de a uno (#809)", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ w: 3, u: 1 }));
    await hasta(NACE + 3_000);
    expect(show(0).o).toMatchObject({ deAUno: false, todos: true });
    // La página volvió sin saber que iban todos juntos, y ya está en el primer premio.
    const t = Date.now() + 20_000;
    escribe(sellada({ w: 3, o: 1, x: "j", m: 0, j: { n: 1, t } }));
    await pasar(5_000);
    // El juego con los tres no llega a su final: los otros dos todavía no salieron en la sala.
    expect(show(0).cancelado).toBe(true);
    expect(h.shows).toHaveLength(2);
    expect(show(1).o).toMatchObject({ deAUno: true, antes: 0 });
    expect(show(1).o.todos).toBeUndefined();
    await hasta(t + 25_000);
    show(1).fin?.(true);
    escribe(sellada({ w: 3, o: 1, x: "m", m: 1 }));
    await pasar(5_000);
    expect(ganadores()).toEqual(salen(3).slice(0, 1));
  });

  it("cada premio se ve con el juego que eligió la sala para ese (#773)", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ w: 3, o: 1, u: 1 }));
    await hasta(NACE + 3_000);
    const vistos = [app.game];
    let t = arranqueDelShow(R, true).juego * 1000;
    for (const [n, g] of [[2, "sapo"], [3, "toborochi"]] as const) {
      await hasta(t + 25_000);
      show(n - 2).fin?.(true);
      escribe(sellada({ w: 3, o: 1, x: "m", m: n - 1 }));
      await pasar(6_000);
      t = Date.now() + 6_500;
      escribe(sellada({ w: 3, o: 1, x: "j", m: n - 1, g, j: { n, t } }));
      await pasar(5_000);
      expect(h.shows).toHaveLength(n);
      vistos.push(app.game);
      expect(arranca(n - 1)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
    }
    expect(vistos).toEqual(["race", "sapo", "toborochi"]);
  });

  it("con equipos y la cara nueva, quien ganó lleva su cuenta al lado y la cara que se vio en el juego", async () => {
    onTestFinished(() => void vi.unstubAllEnvs());
    vi.stubEnv("VITE_MUNDO", "1");
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const e = NOMBRES.map((n) => [n, `Equipo de ${n}`]);
    abrir({ leer: async (d) => (d.id === L.i ? { contenido: { n: NOMBRES, e, q: 0 }, n: 1, version: null } : leer(d)) });
    await pasar(1_000);
    const suyo = `Equipo de ${salen(1)[0]}`;
    const li = document.querySelector(".juntos .espectador-ganadores li");
    expect(li?.textContent).toContain(`${suyo} (`);
    expect(li?.querySelector<HTMLElement>(".cara-persona")?.dataset.cara).toBe(suyo);
  });

  it("el sorteo que sigue aparece solo, y mientras tanto lo que salió queda a la vista", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    abrir();
    await pasar(1_000);
    expect(ganadores()).toEqual(salen(1));
    escribe({ ...base(), q: 5 });
    await pasar(7_000);
    expect(ganadores()).toEqual(salen(1));
    escribe(sellada({ d: { r: R + 60, net: "testnet", k: CONTRATO, i: "8" } }));
    await pasar(7_000);
    expect(cara()).toBe("cuenta");
    expect(document.querySelector(".juntos .espectador-ganadores")).toBeNull();
  });

  describe("con la sala en el sorteo que sigue, y su lista sin llegar (nadie invitó a mirar)", () => {
    const SIN_LISTA: Pizarra = { x: "e", q: 0, w: 1, g: "race", p: "normal" };
    const buscador = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>("#jv-soy-q");

    it("no ofrece buscarse en la del sorteo que pasó, y cuando llega la de ahora busca en esa", async () => {
      despues();
      escribe(sellada({ x: "m", m: 1 }));
      abrir();
      await pasar(1_000);
      expect(buscador()).not.toBeNull();
      escribe(SIN_LISTA);
      await pasar(7_000);
      expect(ganadores()).toEqual(salen(1));
      expect(buscador()).toBeNull();
      const otra = ["Gabi", "Hugo", "Inés"];
      otras["Lista002"] = { n: otra };
      escribe({ ...SIN_LISTA, q: 3, l: { ...L, i: "Lista002", h: huellaDeLaLista(otra) } });
      await pasar(7_000);
      const q = buscador() as HTMLInputElement;
      const ofrece = (escrito: string): string[] => {
        q.value = escrito;
        q.dispatchEvent(new Event("input"));
        return [...document.querySelectorAll(".jv-soy-op")].map((b) => b.textContent ?? "");
      };
      expect(ofrece("Ana")).toEqual([]);
      expect(ofrece("Hugo")).toEqual(["Soy Hugo"]);
    });

    it("tampoco si acá no se llegó a ver ese sorteo", async () => {
      escribe(sellada());
      abrir();
      await pasar(1_000);
      escribe(SIN_LISTA);
      await pasar(7_000);
      expect(cara()).toBe("espera");
      expect(buscador()).toBeNull();
    });

    it("a quien ya está escribiendo no se le borra nada", async () => {
      despues();
      escribe(sellada({ x: "m", m: 1 }));
      abrir();
      await pasar(1_000);
      const q = buscador() as HTMLInputElement;
      q.value = "Cam";
      q.dispatchEvent(new Event("input"));
      escribe(SIN_LISTA);
      await pasar(7_000);
      expect(buscador()).toBe(q);
      expect(q.value).toBe("Cam");
    });
  });

  it("quien entra antes de que empiece el segundo premio juega con quienes ganaron ya afuera, como la sala", async () => {
    despues();
    let llega: () => void = () => undefined;
    const conQue: { n: unknown; ganadores: number }[] = [];
    const t = Date.now() + 6_500;
    escribe(sellada({ w: 3, o: 1, x: "j", m: 1, j: { n: 2, t } }));
    abrir({
      traer: (round) => new Promise((r) => (llega = () => r({ round, randomness: semilla, signature: h.firma }))),
      show: async () => ({
        ...showDeMentira,
        // El de verdad saca del campo a quienes ya ganaron: los lee del resultado, que tiene que estar cuando se arma.
        showALaPar: (o) => (conQue.push({ n: o.antes, ganadores: app.drawn?.winners.length ?? 0 }), showDeMentira.showALaPar(o)),
      }),
    });
    await pasar(1_000);
    llega();
    await pasar(1_000);
    expect(conQue).toEqual([{ n: 1, ganadores: 3 }]);
    expect(show(0).o.conTarjeta).toBe(true);
    expect(arranca(0)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
  });

  it("cuando la sala termina el en vivo lo dice, deja de leer y lo que salió queda a la vista", async () => {
    despues();
    let lecturas = 0;
    let borrada = false;
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: "Cami", t: Date.now() }));
    abrir({ leer: async (d) => (lecturas++, borrada ? "no-esta" : leer(d)) });
    await pasar(500);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(7_000);
    expect(ganadores()).toEqual(salen(1));
    borrada = true;
    await pasar(15_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    expect(ganadores()).toEqual(salen(1));
    // El nombre que eligió no queda en el celular.
    expect(localStorage.getItem("tinkazo.juntos.soy")).toBeNull();
    // La pantalla ya se puede apagar.
    expect(despiertaPedida()).toBe(false);
    // Mira un rato más, por si no era cierto, y después no gasta más batería ni datos.
    await pasar(5 * 60_000);
    const antes = lecturas;
    await pasar(60_000);
    expect(lecturas).toBe(antes);
  });

  it("si termina con premios por salir, lo que salió queda a la vista y hay por dónde seguir", async () => {
    despues();
    let borrada = false;
    abrir({ leer: async (d) => (borrada ? "no-esta" : leer(d)) });
    await pasar(500);
    escribe(sellada({ x: "m", w: 3, o: 1, m: 1 }));
    await pasar(7_000);
    expect(ganadores()).toHaveLength(1);
    expect(document.querySelector(".juntos .espera-accion")).toBeNull();
    borrada = true;
    await pasar(15_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    expect(ganadores()).toHaveLength(1);
    expect(document.querySelectorAll(".juntos .espera-accion")).toHaveLength(1);
    // Pasa a la página sin volver a cargarla: se lo dice.
    const sigue = vi.fn();
    document.addEventListener(DEJO_DE_MIRAR, sigue, { once: true });
    document.querySelector<HTMLElement>(".juntos .espera-accion")?.click();
    expect(document.querySelector(".juntos")).toBeNull();
    expect(sigue).toHaveBeenCalledTimes(1);
  });

  it("si el servicio contestó mal un rato y la pizarra vuelve, la noche sigue sola", async () => {
    despues();
    let borrada = false;
    abrir({ leer: async (d) => (borrada ? "no-esta" : leer(d)) });
    await pasar(500);
    borrada = true;
    await pasar(15_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    borrada = false;
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(21_000);
    expect(ganadores()).toEqual(salen(1));
    expect(texto()).not.toContain("El sorteo en vivo terminó.");
    expect(document.querySelector(".juntos .en-vivo")).not.toBeNull();
    expect(document.querySelector<HTMLElement>(".juntos .jv-sonido")?.hidden).toBe(false);
  });

  it("al terminar la noche nunca queda sonando algo sin su botón: con lo que salió a la vista sigue ahí, y sin nada se calla", async () => {
    const boton = (): HTMLButtonElement => document.querySelector(".juntos .jv-sonido") as HTMLButtonElement;
    for (const conResultado of [true, false]) {
      escribe(base());
      despues();
      let borrada = false;
      abrir({ leer: async (d) => (borrada ? "no-esta" : leer(d)) });
      await pasar(500);
      if (conResultado) {
        escribe(sellada({ x: "m", w: 3, o: 1, m: 1 }));
        await pasar(7_000);
      }
      if (isMuted()) boton().click();
      expect(isMuted()).toBe(false);
      borrada = true;
      await pasar(15_000);
      expect(texto()).toContain("El sorteo en vivo terminó.");
      expect([boton().hidden, isMuted()]).toEqual(conResultado ? [false, false] : [true, true]);
      if (!conResultado) {
        // Era un rato del servicio: vuelve la noche, y vuelve lo que sonaba.
        borrada = false;
        escribe(sellada({ x: "m", m: 1 }));
        await pasar(21_000);
        expect([boton().hidden, isMuted()]).toEqual([false, false]);
      }
      cerrarJuntos();
    }
  });

  it("una página del wifi en el medio es como no tener internet: no termina la noche ni rompe el enlace", async () => {
    let portal = true;
    abrir({ leer: async (d) => (portal ? "no-se-entiende" : leer(d)) });
    await pasar(3_000);
    portal = false;
    await pasar(7_000);
    expect(texto()).toContain("Quedate acá");
    portal = true;
    await pasar(60_000);
    expect(texto()).toContain("Quedate acá");
    expect(document.querySelector<HTMLElement>(".jv-red")?.hidden).toBe(false);
    portal = false;
    escribe({ ...base(), q: 9, l: undefined } as unknown as Pizarra);
    await pasar(12_000);
    expect(texto()).toContain("9 en la lista");
  });

  it("si nunca se entendió nada, el enlace está roto y lo dice", async () => {
    abrir({ leer: async () => "no-se-entiende" });
    await pasar(15_000);
    expect(document.querySelector(".juntos")).toBeNull();
    expect(document.querySelector(".espectador-roto")).not.toBeNull();
  });

  it("si termina antes de que salga nada, lo dice y deja una salida", async () => {
    let borrada = false;
    abrir({ leer: async (d) => (borrada ? "no-esta" : leer(d)) });
    await pasar(500);
    borrada = true;
    await pasar(15_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    expect(document.querySelector(".juntos .en-vivo")).toBeNull();
    document.querySelector<HTMLButtonElement>(".juntos .espera-accion")?.click();
    expect(document.querySelector(".juntos")).toBeNull();
  });

  it("un enlace de otro día no deja a nadie esperando: ya no puede cambiar, y lo dice con una salida", async () => {
    let nacio = Date.now() - 13 * 3_600_000;
    let lecturas = 0;
    abrir({ leer: async (d) => (lecturas++, { ...((await leer(d)) as object), desde: nacio }) as Leida });
    await pasar(1_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    expect(document.querySelector(".juntos .espera-accion")).not.toBeNull();
    // Se sigue leyendo un rato, y la misma pizarra de antes no la revive: después no gasta más batería ni datos.
    await pasar(5 * 60_000 + 21_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    const antes = lecturas;
    await pasar(60_000);
    expect(lecturas).toBe(antes);
    cerrarJuntos();
    // Uno de hace unas horas todavía puede cambiar: ahí se espera.
    nacio = Date.now() - 7 * 3_600_000;
    abrir({ leer: async (d) => ({ ...((await leer(d)) as object), desde: nacio }) as Leida });
    await pasar(1_000);
    expect(texto()).toContain("Quedate acá");
  });

  it("con la fecha del celular mal puesta no da por vieja una pizarra de hoy: cuenta con el reloj medido", async () => {
    const nacio = Date.now() - 3_600_000;
    // Un día adelantado, y se entera a los dos segundos.
    vi.setSystemTime(Date.now() + 86_400_000);
    h.comprobado = false;
    abrir({
      leer: async (d) => ({ ...((await leer(d)) as object), desde: nacio }) as Leida,
      medir: () =>
        new Promise<void>((r) =>
          setTimeout(() => {
            partirDelDesfase(-86_400);
            h.comprobado = true;
            r();
          }, 2_000),
        ),
    });
    await pasar(1_500);
    expect(texto()).toContain("Quedate acá");
    await pasar(8_000);
    expect(texto()).toContain("Quedate acá");
  });

  it("un enlace de otro día que no trae su hora cuenta desde su ronda", async () => {
    escribe(sellada());
    vi.setSystemTime(NACE + 11 * 3_600_000);
    abrir({ traer: async () => { throw new Error("sin red"); } });
    await pasar(1_000);
    expect(texto()).not.toContain("El sorteo en vivo terminó.");
    cerrarJuntos();
    vi.setSystemTime(NACE + 13 * 3_600_000);
    abrir({ traer: async () => { throw new Error("sin red"); } });
    await pasar(1_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
  });

  it("en un celular que no pudo medir su reloj, el enlace viejo también termina, pero con dos días de margen y nunca si la sala escribe", async () => {
    h.comprobado = false;
    const con = (dias: number): Opciones => {
      const nacio = Date.now() - dias * 86_400_000;
      return { leer: async (d) => ({ ...((await leer(d)) as object), desde: nacio }) as Leida };
    };
    abrir(con(1.5));
    await pasar(15_000);
    expect(texto()).toContain("Quedate acá");
    cerrarJuntos();
    abrir(con(3));
    await pasar(15_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    // Era la fecha del celular la que estaba mal: la sala escribe, y la noche sigue.
    escribe({ ...base(), q: 7 });
    await pasar(40_000);
    expect(texto()).toContain("Quedate acá");
  });

  it("el enlace de otro día que terminó en un resultado lo muestra, y uno que se mudó lleva a donde sigue", async () => {
    despues();
    otras["Noche002"] = base();
    escribe(sellada({ x: "m", m: 1 }));
    abrir({ leer: async (d) => ({ ...((await leer(d)) as object), desde: Date.now() - (d.id === "Noche002" ? 1 : 13) * 3_600_000 }) as Leida });
    await pasar(7_000);
    expect(ganadores()).toEqual(salen(1));
    escribe({ ...base(), n: { i: "Noche002", k: DONDE.clave } });
    await pasar(7_000);
    expect(texto()).not.toContain("El sorteo en vivo terminó.");
  });

  it("sigue la noche cuando la pizarra se muda a otra", async () => {
    despues();
    abrir();
    await pasar(1_000);
    otras["Noche002"] = sellada({ x: "m", m: 1 });
    cadena.escribe(sellada());
    escribe({ ...base(), n: { i: "Noche002", k: DONDE.clave } });
    await pasar(7_000);
    expect(ganadores()).toEqual(salen(1));
  });
});

describe("nunca se adelanta a la sala", () => {
  const enMarcha = async (extra: Partial<Pizarra> = {}, op: Opciones = {}): Promise<number> => {
    vi.setSystemTime(NACE + 10_000);
    const t = Date.now() + 6_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t }, ...extra }));
    abrir(op);
    await pasar(1_500);
    return t;
  };

  /** Un show en marcha en la sala, con el celular llegando justo antes de quién ganó. */
  const enElBorde = async (leerDe: (d: Donde) => Promise<Leida> = leer) => {
    const t = await enMarcha({}, { leer: (d) => leerDe(d) });
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(4_000);
    const { horario, avisos } = show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]> & { horario: { yaSePuede: () => boolean } };
    return { t, horario, llega: () => avisos.alEsperarEnElBorde?.(true) };
  };

  /** El juego de verdad, con el reloj de verdad: hasta cuándo no se ve a quien ganó, desde que llega al borde. */
  const correr = async (cuadroMs: number, falta: number, extra: { horario: object; avisos: object }): Promise<number> => {
    const { relojDelShow } = await vi.importActual<typeof import("../games/en-hora")>("../games/en-hora");
    let t = 0, borde = -1;
    const r = relojDelShow({ ...extra.horario, inicio: performance.now() }, { ritmo: 1, avisos: extra.avisos });
    for (let ms = 0; ms < 30_000; ms += cuadroMs) {
      await vi.advanceTimersByTimeAsync(cuadroMs);
      r.cuadro(performance.now(), (dt) => { t += dt; }, () => t >= 1, undefined, (antes = 0) => falta - t <= 0.06 + antes);
      if (borde < 0 && falta - t <= 0.06) borde = performance.now();
      if (t >= falta) return performance.now() - borde;
    }
    return Number.POSITIVE_INFINITY;
  };

  it("espera a la sala en un solo lugar, justo antes de quién gana, y nada tapa el juego", async () => {
    const t = await enMarcha();
    // Ni en el momento decisivo ni en ningún otro lado: lo que diga la sala antes no lo frena.
    expect(show(0).jugar?.horario).not.toHaveProperty("retener");
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await hasta(t + 20_000);
    llega();
    await pasar(1_000);
    expect([puede(), telon()]).toEqual([false, ""]);
    expect(document.body.textContent).not.toContain(salen(1)[0]);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(1_000);
    expect([puede(), show(0).cancelado]).toEqual([true, false]);
  });

  it("si la sala va a horario no se queda quieto: sigue de largo medio segundo detrás, sin depender de lo que se escriba o se lea a último momento", async () => {
    vi.stubEnv("VITE_NOMBRES", "1");
    onTestFinished(() => void vi.unstubAllEnvs());
    // Como la memoria de un segundo del servicio (`workers/enlaces/src/seguidas.ts`): lo que la sala escribe justo antes no se llega a leer.
    let sinMarca = 0, vieja: Pizarra | null = null;
    const t = await enMarcha({}, { leer: async (d, _red, marca = "") => (d.id === DONDE.id && !marca && sinMarca++, d.id === DONDE.id && vieja ? { contenido: vieja, n: contador, version: null } : leer(d)) });
    vieja = sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 } });
    escribe(vieja);
    await pasar(4_000);
    const quieto = await correr(16, 2, show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]>);
    // El paso con que llega, y nada más.
    expect(quieto).toBeLessThan(100);
    // Todas las lecturas llevan la marca: ninguna le llega directo al objeto donde escribe la sala.
    expect(sinMarca).toBe(0);
    expect(telon()).toBe("");
  });

  it("si la sala se desdice antes de quién gana, la espera, aunque hubiera dicho que iba a horario", async () => {
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 } }));
    await pasar(4_000);
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: 1, c: 0 } }));
    show(0).jugar?.avisos.alAcercarse?.();
    await pasar(1_000);
    llega();
    await pasar(5_000);
    expect(puede()).toBe(false);
  });

  it("lo que dijo hace rato no alcanza: si acá ya no se puede leer, primero espera la señal", async () => {
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 } }));
    await pasar(4_000);
    red = false;
    await pasar(9_000);
    expect(puede()).toBe(false);
  });

  it("con la sala en el mundo sin WebGL, que muestra a quien ganó después de la hora en que lo avisa, espera a que lo haya mostrado", async () => {
    const { t, horario, llega } = await enElBorde();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: 1, c: 1 } }));
    llega();
    await pasar(8_000);
    expect(horario.yaSePuede()).toBe(false);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(horario.yaSePuede()).toBe(true);
  });

  it.each([["con varios en el mismo juego, si la sala se frena entre uno y otro la espera también ahí", 3, false], ["con uno solo, lo que ya se empezó a ver termina", 1, true]])("%s", async (_, w, sigue) => {
    const pone = (j: object): void => escribe(sellada({ x: "j", w, m: 0, j: { n: 1, t, ...j } } as Partial<Pizarra>)), t = await enMarcha({ w });
    pone({ c: 1 });
    await pasar(4_000);
    expect(puede()).toBe(true);
    pone({ p: 1, c: 1 });
    await pasar(4_000);
    expect(puede()).toBe(sigue);
    pone({ c: 1 });
    await pasar(4_000);
    expect(puede()).toBe(true);
  });

  it("en el borde, una lectura que no vuelve no lo deja esperando: pregunta de nuevo", async () => {
    let cuelga = false;
    const t = await enMarcha({}, { leer: async (d) => (cuelga && d.id === DONDE.id ? ((cuelga = false), new Promise<Leida>(() => undefined)) : leer(d)) });
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(4_000);
    const { horario, avisos } = show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]> & { horario: { yaSePuede: () => boolean } };
    cuelga = true;
    await pasar(3_500);
    expect(cuelga).toBe(false);
    escribe(sellada({ x: "m", m: 1 }));
    avisos.alEsperarEnElBorde?.(true);
    await pasar(500);
    expect(horario.yaSePuede()).toBe(true);
  });

  it.each(["la sala está viva y no puede escribir", "este celular no puede leer", "cada lectura se cuelga"])("en el borde, si %s, sigue solo en un segundo y medio, y nada tapa el juego", async (que) => {
    let cuelga = false;
    const { horario, llega } = await enElBorde((d) => (cuelga ? new Promise<Leida>(() => undefined) : leer(d)));
    if (que.startsWith("este")) red = false;
    cuelga = que.startsWith("cada");
    llega();
    for (let i = 0; i < 5; i++) {
      await pasar(250);
      expect([horario.yaSePuede(), telon()]).toEqual([false, ""]);
    }
    await pasar(500);
    expect([horario.yaSePuede(), telon()]).toEqual([true, ""]);
    // Lo que se perdió en esas lecturas no cuenta como quedarse sin internet: iban varias a la vez.
    expect(document.querySelector<HTMLElement>(".jv-red")?.hidden).toBe(true);
  });

  it.each([7, 16, 33])("con el reloj del juego y un cuadro cada %i ms, sin señal el final espera una sola vez, y no otra en cada cuadro", async (cuadroMs) => {
    await enElBorde();
    const espera = await correr(cuadroMs, 2, show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]>);
    expect(espera).toBeGreaterThan(1_400);
    expect(espera).toBeLessThan(1_800);
  });

  it.each([[150, 60], [300, 60], [700, 900]])("con la red tardando %i ms por viaje, el juego no se queda quieto antes de quién ganó más de %i ms, y nunca lo muestra antes que la sala", async (viaje, tope) => {
    const demora = (): Promise<void> => new Promise((r) => setTimeout(r, viaje / 2));
    const { t } = await enElBorde(async (d) => (await demora(), leer(d).then(async (x) => (await demora(), x))));
    // La sala le lleva medio segundo, y lo avisa un momento antes de que se vea. Lo que tarda en escribirlo también cuenta.
    const FALTA = 2, enLaSala = performance.now() + FALTA * 1000 - DETRAS_DE_LA_SALA_MS;
    window.setTimeout(() => escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 1 } })), FALTA * 1000 - DETRAS_DE_LA_SALA_MS - 310 + viaje);
    const quieto = await correr(16, FALTA, show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]>);
    // Contando el paso con que llega.
    expect(quieto - 60).toBeLessThan(tope);
    expect(performance.now()).toBeGreaterThanOrEqual(enLaSala);
  });

  it("con una sala abierta desde antes, que no avisa, no se queda quieto: sigue como iba", async () => {
    const { t, horario, llega } = await enElBorde();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000 } }));
    await pasar(4_000);
    llega();
    expect(horario.yaSePuede()).toBe(true);
  });

  it("y si esa sala no dice que va a horario, la espera", async () => {
    const { t, horario, llega } = await enElBorde();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t } }));
    await pasar(4_000);
    llega();
    await pasar(5_000);
    expect(horario.yaSePuede()).toBe(false);
  });

  it("un momento antes del borde ya pregunta seguido: si la sala lo mostró, al llegar no frena", async () => {
    let lecturas = 0;
    const { t, horario, llega } = await enElBorde((d) => (lecturas += d.id === DONDE.id ? 1 : 0, leer(d)));
    const { avisos } = show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]>, antes = lecturas;
    avisos.alAcercarse?.();
    await pasar(500);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(500);
    expect(lecturas - antes).toBeGreaterThanOrEqual(2);
    expect(horario.yaSePuede()).toBe(true);
    // Con la respuesta ya acá deja de preguntar.
    const ya = lecturas;
    llega();
    await pasar(2_000);
    expect(lecturas - ya).toBeLessThanOrEqual(1);
    expect(t).toBeGreaterThan(0);
  });

  it("con una red que no contesta, las de antes del borde no ocupan el lugar de las que salen ahí", async () => {
    let cuelga = false, colgadas = 0;
    const { llega } = await enElBorde((d) => (cuelga ? (colgadas++, new Promise<Leida>(() => undefined)) : leer(d)));
    cuelga = true;
    show(0).jugar?.avisos.alAcercarse?.();
    await pasar(1_500);
    expect(colgadas).toBe(2);
    llega();
    await pasar(1_500);
    expect(colgadas).toBe(4);
  });

  it("en el borde alcanza con que en la sala ya se vea: no espera al cartel, que tarda más", async () => {
    const { t, horario, llega } = await enElBorde();
    llega();
    await pasar(500);
    expect(horario.yaSePuede()).toBe(false);
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 1 } }));
    await pasar(1_000);
    expect([horario.yaSePuede(), show(0).cancelado]).toEqual([true, false]);
  });

  it("si la hora se corrige y el borde queda lejos, no sigue preguntando seguido", async () => {
    let lecturas = 0;
    await enElBorde((d) => (lecturas += d.id === DONDE.id ? 1 : 0, leer(d)));
    show(0).jugar?.avisos.alAcercarse?.();
    await pasar(4_000);
    const antes = lecturas;
    await pasar(6_000);
    expect(lecturas - antes).toBeLessThanOrEqual(3);
  });

  it("si la noche se muda mientras hay varias lecturas en camino, la que llega tarde de la pizarra de antes no lo deja pegado en ella", async () => {
    const espera: (() => void)[] = [];
    let cuelga = false, nueva: Leida = null;
    const { horario, llega } = await enElBorde((d) => {
      if (d.id === "Noche002") return Promise.resolve(nueva);
      if (!cuelga || d.id !== DONDE.id) return leer(d);
      cuelga = false;
      const vieja: Leida = { contenido: pizarra, n: 46, version: null };
      return new Promise<Leida>((r) => espera.push(() => r(vieja)));
    });
    cuelga = true;
    llega();
    await pasar(250);
    expect(cuelga).toBe(false);
    nueva = { contenido: pizarra, n: 1, version: null };
    escribe({ ...base(), n: { i: "Noche002", k: DONDE.clave } });
    await pasar(1_000);
    espera[0]?.();
    await pasar(250);
    nueva = { contenido: sellada({ x: "m", m: 1 }), n: 2, version: null };
    await pasar(5_000);
    expect([horario.yaSePuede(), show(0).cancelado]).toEqual([true, false]);
  });

  it("si la sala pide que la esperen, la espera lo que haga falta: lo dice en un renglón, sin tapar el juego, y ya no pregunta tan seguido", async () => {
    let lecturas = 0;
    const { t, horario, llega } = await enElBorde((d) => (lecturas++, leer(d)));
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: 1, c: 0 } }));
    llega();
    await pasar(4_000);
    expect([horario.yaSePuede(), telon()]).toEqual([false, "Esperamos a la pantalla de la sala para no adelantarnos."]);
    expect(document.querySelector(".espectador-telon")?.classList.contains("renglon")).toBe(true);
    const antes = lecturas;
    await pasar(12_000);
    expect(horario.yaSePuede()).toBe(false);
    expect(lecturas - antes).toBeLessThan(7);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(horario.yaSePuede()).toBe(true);
  });

  it("cuando la sala deja de pedirlo, el plazo empieza recién ahí", async () => {
    const { t, horario, llega } = await enElBorde();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: 1, c: 0 } }));
    llega();
    for (let i = 0; i < 40; i++) {
      await pasar(250);
      expect(horario.yaSePuede()).toBe(false);
    }
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    let espera = 0;
    while (!horario.yaSePuede() && espera < 10_000) {
      await pasar(250);
      espera += 250;
    }
    expect(espera).toBeGreaterThanOrEqual(1_500);
    expect(espera).toBeLessThanOrEqual(5_500);
  });

  /** La sala se escondió `PAUSA` a mitad del juego y siguió donde estaba: al volver corre su hora, y ya no pide que la esperen. */
  const PAUSA = 40_000;
  describe.each([["con los dos relojes medidos", true, {}], ["sin medir el de este celular", false, {}], ["sin medir el de la sala", true, { d: 1 as const }]])("si la sala se pausa y vuelve, %s", (_n, medido, suyo) => {
    const enPausa = async (): Promise<number> => {
      h.comprobado = medido;
      vi.setSystemTime(NACE + 10_000);
      const t = Date.now() + 6_000;
      abrir();
      await pasar(1_000);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t, ...suyo, c: 0 }, b: h.firma }));
      await pasar(8_000);
      expect(show(0).jugar).not.toBeNull();
      return t;
    };

    it("el juego de acá se corre lo mismo que el de ella, aunque ya esperara en el borde", async () => {
      const t = await enPausa(), iba = arranca(0);
      llega();
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t, ...suyo, p: 1, c: 0 } }));
      await pasar(PAUSA - 8_000);
      expect([puede(), h.corregir.mock.calls.length]).toEqual([false, 0]);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: t + PAUSA, ...suyo, c: 0 } }));
      await pasar(4_000);
      expect(h.corregir).toHaveBeenCalledTimes(1);
      expect(Math.abs(enPared(h.corregir.mock.calls[0]?.[0] as number) - iba - PAUSA)).toBeLessThan(300);
    });

    it("quien no ve el juego (menos movimiento) tampoco lee quién ganó hasta que el de la sala termina", async () => {
      const t = await enPausa(), termina = arranca(0) + paceSeconds("normal") * 1000;
      show(0).fin?.(false);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t, ...suyo, p: 1, c: 0 } }));
      await hasta(termina + 5_000);
      expect(ganadores()).toEqual([]);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: t + PAUSA, ...suyo, c: 0 } }));
      await hasta(t + PAUSA + 20_000);
      expect(ganadores()).toEqual([]);
      escribe(sellada({ x: "m", m: 1 }));
      await pasar(7_000);
      expect(ganadores()).toEqual(salen(1));
    });
  });

  describe("si la sala no empezó ese show", () => {
    /** El primero sale solo, a la hora que ya se sabía. */
    const solo = async (): Promise<void> => {
      abrir();
      await pasar(1_000);
      escribe(sellada({ u: 1 }));
      await hasta(NACE + 5_000);
      expect(show(0).jugar).not.toBeNull();
    };

    it("se la espera, y lo dice: no hay nadie que se haya adelantado", async () => {
      await solo();
      llega();
      await pasar(60_000);
      expect([puede(), telon()]).toEqual([false, "Esperamos a la pantalla de la sala para no adelantarnos."]);
      // Sin poder leer no se sabe: ahí sí sigue solo.
      red = false;
      await pasar(12_000);
      expect(puede()).toBe(true);
    });

    it("tampoco lo lee quien no ve el juego", async () => {
      await solo();
      show(0).fin?.(false);
      await pasar(2 * 60_000);
      expect(ganadores()).toEqual([]);
      expect(texto()).toContain("El show sigue en la pantalla de la sala");
    });

    it("y si lo anuncia con su reloj sin medir, el plazo cuenta desde lo más tarde que terminaría", async () => {
      await solo();
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() - 5 * 60_000, d: 1, c: 0 } }));
      await pasar(4_000);
      llega();
      await pasar(15_000);
      expect([puede(), h.corregir.mock.calls.length]).toEqual([false, 0]);
      await pasar(60_000);
      expect(puede()).toBe(true);
    });
  });

  it("sin show acá (menos movimiento) vale la misma regla: si no llega nada, cuando el juego de la sala ya terminó dice quién salió", async () => {
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(4_000);
    show(0).fin?.(false);
    red = false;
    await hasta(t + 10_000);
    expect(texto()).toContain("El show sigue en la pantalla de la sala");
    expect(ganadores()).toEqual([]);
    await hasta(t + 60_000);
    expect(ganadores()).toEqual(salen(1));
  });

  it.each([["la sala se frena justo antes de esa hora", -1_000, false], ["la sala se frena con el teléfono apagado", -6_000, true], ["el teléfono se apaga justo a esa hora", 500, true]])("sin show acá, si %s, no lo dice con lo que leyó antes", async (_, cuando, apagado) => {
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(4_000);
    const termina = arranca(0) + segundosDelJuego(paceSeconds("normal"), true) * 1000;
    show(0).fin?.(false);
    await hasta(termina + cuando);
    const visible = apagado ? vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden") : null;
    if (apagado) document.dispatchEvent(new Event("visibilitychange"));
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: 1, c: 0 } }));
    await hasta(termina + 20_000);
    expect(ganadores()).toEqual([]);
    visible?.mockRestore();
    if (apagado) document.dispatchEvent(new Event("visibilitychange"));
    await pasar(10_000);
    expect(ganadores()).toEqual([]);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(ganadores()).toEqual(salen(1));
  });

  it("lo que el teléfono estuvo bloqueado no cuenta como espera: al volver pregunta antes de mostrar a nadie", async () => {
    let lecturas = 0;
    const { horario, llega } = await enElBorde((d) => (lecturas++, leer(d)));
    llega();
    await pasar(500);
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await pasar(60_000);
    visible.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(horario.yaSePuede()).toBe(false);
    const antes = lecturas;
    await pasar(1_250);
    expect(lecturas - antes).toBeGreaterThanOrEqual(2);
    expect(horario.yaSePuede()).toBe(false);
    await pasar(750);
    expect(horario.yaSePuede()).toBe(true);
  });

  it("Te ponemos al día es para quien llega tarde: un tropezón se recupera callado, y a quien ganó no lo tapa nunca", async () => {
    await enMarcha();
    const { avisos } = show(0).jugar as NonNullable<(typeof h.shows)[number]["jugar"]>;
    // Estuvo desde el principio, y su teléfono va lento.
    for (const atraso of [0.7, 9]) {
      avisos.alPonerseAlDia?.(true, atraso);
      expect(telon()).toBe("");
      avisos.alPonerseAlDia?.(false, 0);
    }
    // Se le apagó la pantalla un rato.
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    visible.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    avisos.alPonerseAlDia?.(true, 0.7);
    expect(telon()).toBe("");
    avisos.alPonerseAlDia?.(true, 9);
    expect(telon()).toContain("Te ponemos al día");
    avisos.alCoronar?.();
    expect(telon()).toBe("");
    h.estado = { coronado: true } as never;
    avisos.alPonerseAlDia?.(true, 9);
    expect(telon()).toBe("");
  });

  it("quien entró con el show ya dicho y sin poder medir su reloj no se adelanta: el plazo cuenta desde lo más tarde que la sala terminaría", async () => {
    h.comprobado = false;
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(1_000);
    llega();
    await pasar(10_000);
    expect(puede()).toBe(false);
    await hasta(t + 60_000);
    expect(puede()).toBe(true);
  });

  it("si acá va el mundo sin WebGL, que corona a su propio tiempo, el plazo cuenta desde que el juego termina en la sala", async () => {
    h.estado = { aSuTiempo: true };
    const t = await enMarcha();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await hasta(t + 5_000);
    llega();
    await pasar(5_000);
    expect(puede()).toBe(false);
    await hasta(t + 60_000);
    expect(puede()).toBe(true);
  });

  it("quien entra cuando la compu de la sala se apagó en pleno juego pregunta igual antes de verlo, y no queda trabado", async () => {
    vi.setSystemTime(NACE + 100_000);
    const t = Date.now() - 60_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 }, b: h.firma }));
    abrir();
    await pasar(2_000);
    llega();
    await pasar(1_250);
    expect(puede()).toBe(false);
    expect(document.body.textContent).not.toContain(salen(1)[0]);
    await pasar(500);
    expect([puede(), telon()]).toEqual([true, ""]);
  });

  it("si la sala cambia de juego con el show ya en marcha acá, se corta el de antes y sale el que se ve en la sala", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ u: 1 }));
    await hasta(NACE + 3_000);
    expect(h.shows).toHaveLength(1);
    expect(app.game).toBe("race");
    // La sala lo cambió justo antes de que naciera el número, y al empezar lo dice con su hora.
    const t = arranqueDelShow(R, true).juego * 1000;
    escribe(sellada({ x: "j", m: 0, g: "wheel", j: { n: 1, t, p: t + 60_000, c: 0 } }));
    await pasar(4_000);
    expect(show(0).cancelado).toBe(true);
    expect(h.shows).toHaveLength(2);
    expect(app.game).toBe("wheel");
    expect(arranca(1)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
    // Elegir otro para el premio que sigue, con este ya mostrado, no corta el final que se está viendo.
    llega(1);
    escribe(sellada({ x: "m", m: 1, g: "sapo" }));
    await pasar(8_000);
    expect(puede(1)).toBe(true);
    expect(show(1).cancelado).toBe(false);
  });

  it("y si cambia la duración, sale a la hora nueva, recién cuando el de antes terminó de cerrarse", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ u: 1 }));
    await hasta(arranqueDelShow(R, true).tarjeta * 1000 + 1_000);
    expect(h.shows).toHaveLength(1);
    let cerrado: () => void = () => undefined;
    h.cierre = new Promise((r) => (cerrado = r));
    escribe(sellada({ u: 1, p: "rapido" }));
    await hasta(NACE + 4_000);
    expect(show(0).cancelado).toBe(true);
    expect(h.shows).toHaveLength(1);
    cerrado();
    await pasar(500);
    expect(h.shows).toHaveLength(2);
    expect(arranca(1)).toBeCloseTo(arranqueDelShow(R, false).juego * 1000 + DETRAS_DE_LA_SALA_MS, -2);
  });

  it("si salió solo y la sala empezó más tarde, se corrige con el show en marcha y sin cortarlo", async () => {
    abrir();
    await pasar(1_000);
    escribe(sellada({ u: 1 }));
    await hasta(NACE + 5_000);
    expect(h.shows).toHaveLength(1);
    expect(show(0).jugar).not.toBeNull();
    const t = arranqueDelShow(R, true).juego * 1000 + 4_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, c: 0 } }));
    await pasar(4_000);
    expect(h.corregir).toHaveBeenCalledTimes(1);
    expect(enPared(h.corregir.mock.calls[0]?.[0] as number)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
    expect(show(0).cancelado).toBe(false);
    // Con unas décimas de diferencia no se toca: ya va detrás.
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: t + 200 } }));
    await pasar(4_000);
    expect(h.corregir).toHaveBeenCalledTimes(1);
  });

  for (const corrida of [-5 * 60_000, 5 * 60_000]) {
    it(`si la sala no midió su reloj y su hora está corrida ${corrida / 60_000} minutos, arranca como recién anunciado y espera su final`, async () => {
      vi.setSystemTime(NACE + 40_000);
      abrir();
      await pasar(1_000);
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + corrida, d: 1, c: 0 }, b: h.firma }));
      await pasar(7_000);
      expect(h.shows).toHaveLength(1);
      const falta = arranca(0) - Date.now();
      expect(falta).toBeGreaterThan(-1_000);
      expect(falta).toBeLessThan(7_100);
      llega();
      expect(puede()).toBe(false);
      expect(h.corregir).not.toHaveBeenCalled();
    });
  }

  /** Un reloj corrido que se termina de medir recién a los `tarda` ms, como el de verdad: espera a que nazca una ronda. */
  const relojCorrido = (segundos: number, tarda = 2_500): Opciones => {
    vi.setSystemTime(NACE + 40_000 + segundos * 1000);
    h.comprobado = false;
    return {
      medir: () =>
        new Promise<void>((r) =>
          setTimeout(() => {
            partirDelDesfase(-segundos);
            h.comprobado = true;
            r();
          }, tarda),
        ),
    };
  };
  for (const segundos of [240, -240]) {
    it(`un celular corrido ${segundos} segundos que entra con el show por empezar espera a medir su reloj, y recién ahí calcula su hora`, async () => {
      const op = relojCorrido(segundos);
      const t = NACE + 40_000 + 5_000;
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 }, b: h.firma }));
      abrir(op);
      await pasar(2_000);
      expect(h.shows).toHaveLength(0);
      await pasar(1_500);
      // La hora de la sala, vista desde el reloj corrido de este celular.
      expect(arranca(0)).toBeCloseTo(t + segundos * 1000 + DETRAS_DE_LA_SALA_MS, -2);
    });
  }

  it("si la medida del reloj no termina, el show sale igual y su final espera a que la sala lo muestre", async () => {
    const op = relojCorrido(240, 30_000);
    const t = Date.now() + 9_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 }, b: h.firma }));
    abrir(op);
    await pasar(8_000);
    expect(h.shows).toHaveLength(1);
    // La medida que llega después no vuelve de fiar una hora ya calculada sin ella.
    await pasar(23_500);
    expect(h.comprobado).toBe(true);
    llega();
    await pasar(1_500);
    expect(puede()).toBe(false);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(puede()).toBe(true);
  });

  it("con el teléfono cambiado de hora y sin poder medirla de nuevo, no confía en la medida de antes", async () => {
    const FIRMA = "ab".repeat(48);
    // El servicio que retiene la ronda que no nació, sobre el reloj de mentira.
    const conRed = (async (url: string) => {
      const m = /\/public\/(latest|\d+)$/.exec(String(url));
      const ahora = R + Math.floor((Date.now() - NACE) / 3_000);
      const ronda = m?.[1] === "latest" ? ahora : Number(m?.[1]);
      const falta = roundTime(ronda) * 1000 - Date.now();
      if (falta > 0) await new Promise((r) => setTimeout(r, falta + 80));
      return { ok: true, status: 200, json: async () => ({ round: ronda, signature: FIRMA }) } as Response;
    }) as unknown as typeof fetch;
    const sinRed = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    let conInternet = true;
    vi.setSystemTime(NACE + 10_500);
    escribe(sellada({ x: "s" }));
    abrir({ comprobado: relojComprobado, medir: () => medirElReloj({ fetchFn: conInternet ? conRed : sinRed }) });
    await pasar(5_000);
    expect(relojComprobado()).toBe(true);
    conInternet = false;
    vi.setSystemTime(Date.now() + 30_000);
    await pasar(1_000);
    expect(relojComprobado()).toBe(false);
    // La sala empieza dentro de 6 segundos de verdad, y para este celular ya pasaron 24.
    const t = Date.now() - 30_000 + 6_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t, p: t + 60_000, c: 0 }, b: h.firma }));
    await pasar(6_000);
    expect(h.shows).toHaveLength(1);
    llega();
    expect(puede()).toBe(false);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(puede()).toBe(true);
  });

  it("un reloj adelantado unos segundos y sin medir no arranca delante de la sala: cuenta desde el aviso", async () => {
    h.comprobado = false;
    const corrido = 12_000;
    vi.setSystemTime(NACE + 40_000 + corrido);
    escribe(sellada({ w: 3, o: 1, x: "m", m: 1, b: h.firma }));
    abrir({ medir: async () => undefined });
    await pasar(5_000);
    // La sala lo anuncia seis segundos y medio antes. Para este celular, esa hora ya pasó.
    const t = Date.now() + 6_500;
    escribe(sellada({ w: 3, o: 1, x: "j", m: 1, j: { n: 2, t: t - corrido }, b: h.firma }));
    await pasar(4_000);
    expect(h.shows).toHaveLength(1);
    expect(arranca(0)).toBeGreaterThanOrEqual(t);
    expect(arranca(0)).toBeLessThan(t + 5_000);
  });

  for (const segundos of [240, -240]) {
    it(`corrido ${segundos} segundos y sin poder medirse, no cuenta nada ni lanza solo: sale con el aviso de la sala`, async () => {
      h.comprobado = false;
      vi.setSystemTime(NACE - 40_000 + segundos * 1000);
      escribe(sellada({ u: 1 }));
      abrir({ medir: () => new Promise(() => undefined) });
      await pasar(20_000);
      expect(h.shows).toHaveLength(0);
      expect(cara()).toBe("cuenta");
      expect(texto()).toContain("Falta un momento");
      expect(texto()).not.toContain("Ya casi");
      // La sala lo anuncia, con la hora de verdad.
      await pasar(21_500);
      const falta = 4_000;
      escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() - segundos * 1000 + falta }, b: h.firma }));
      await pasar(3_500);
      expect(h.shows).toHaveLength(1);
      // Con el reloj atrasado, la hora escrita parece estar a minutos: igual arranca en segundos.
      expect(arranca(0) - Date.now()).toBeLessThan(7_100);
    });
  }

  it("quien esperaba el final lo ve entero, aunque el aviso de la sala llegue con el cartel recién puesto", async () => {
    const t = await enMarcha();
    await hasta(t + 10_000);
    llega();
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(puede()).toBe(true);
    expect(show(0).cancelado).toBe(false);
  });

  describe("el aviso de la sala llega cuando acá ya pasó el momento decisivo, sin haber esperado a nadie", () => {
    /** Otra cara cualquiera: acá importa que la haya, no cómo se ve. */
    const conOtraCara = (): Vestido => {
      const capa = document.createElement("div");
      capa.innerHTML = `<div class="espera-top"><span class="en-vivo"></span><button class="jv-sonido"></button></div><p class="jv-red" hidden></p><div class="jv-cuerpo"></div>`;
      document.body.append(capa);
      return { capa, caras: crearCaras, soy: cajaDeSoy, alLeer: () => undefined, lista: () => undefined, alVerseElJuego: () => undefined, salioAntes: () => undefined, ponerSoy: () => undefined, roto: () => undefined, irse: () => undefined };
    };
    it("si la noche ya se había borrado al abrir, su aviso no tiene botón de sonido: queda callado", async () => {
      for (const r of ["no-esta", "no-se-entiende"] as const) {
        silenciarPorAhora(false);
        const roto = vi.fn(() => expect([isMuted(), document.querySelector(".juntos")]).toEqual([true, null]));
        abrir({ leer: async () => r, vestido: { ...conOtraCara(), roto } });
        await pasar(15_000);
        expect(roto).toHaveBeenCalledWith(r);
        expect(isMuted()).toBe(true);
      }
      silenciarPorAhora(false);
    });
    it("con la cara del mundo no se corta: va medio segundo detrás, y lo mejor está por verse", async () => {
      const t = await enMarcha({}, { vestido: conOtraCara() });
      await hasta(t + 10_000);
      h.estado = { falta: -2, faltaParaVerse: 1 };
      escribe(sellada({ x: "m", m: 1 }));
      await pasar(4_000);
      expect(show(0).cancelado).toBe(false);
    });
    it("en la vista de siempre tampoco se corta (#955)", async () => {
      const t = await enMarcha();
      await hasta(t + 10_000);
      h.estado = { falta: -2, faltaParaVerse: 1 };
      escribe(sellada({ x: "m", m: 1 }));
      await pasar(4_000);
      expect([show(0).cancelado, h.corregir.mock.calls.length]).toEqual([false, 0]);
    });
    it("lo que dejó el show anterior no cuenta: si este recién arranca y la sala lo saltó, corre hasta poco antes de quién gana", async () => {
      h.estado = { falta: -2, faltaParaVerse: 1 };
      const t = await enMarcha({}, { vestido: conOtraCara() });
      await hasta(t + 3_000);
      escribe(sellada({ x: "m", m: 1 }));
      await pasar(4_000);
      expect([show(0).cancelado, h.corregir.mock.calls.length]).toEqual([false, 1]);
    });
    it("si la sala ya va por el premio que sigue, no se queda mirando este", async () => {
      const t = await enMarcha({ w: 3, o: 1 }, { vestido: conOtraCara() });
      await hasta(t + 10_000);
      h.estado = { falta: -2, faltaParaVerse: 1 };
      escribe(sellada({ w: 3, o: 1, x: "j", m: 1, j: { n: 2, t: Date.now() + 6_500 } }));
      await pasar(4_000);
      expect(show(0).cancelado).toBe(true);
      expect(h.shows).toHaveLength(2);
    });
  });

  it("si la sala lo salta acá no se corta: el juego corre hasta cuatro segundos antes de quién gana, eso se ve entero, y recién ahí se dice (#955)", async () => {
    const t = await enMarcha(), iba = show(0).jugar?.horario.inicio as number;
    await hasta(t + 3_000);
    h.estado = { faltaParaVerse: 24, atraso: 1 };
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(show(0).cancelado).toBe(false);
    // Le faltaban veintitrés segundos de reloj: el juego se adelanta diecinueve.
    expect(h.corregir.mock.calls[0]?.[0]).toBeCloseTo(iba - 19_000, -2);
    h.estado = { faltaParaVerse: 3, atraso: 0 };
    await pasar(4_000);
    expect(h.corregir).toHaveBeenCalledTimes(1);
    expect(puede()).toBe(true);
    expect(ganadores()).toEqual([]);
    show(0).fin?.(true);
    await pasar(500);
    expect(ganadores()).toEqual(salen(1));
  });

  it("a quien sigue la noche de punta a punta no se le repite ningún show, y a quien llega tarde, uno por premio (#955)", async () => {
    const t = await enMarcha({ w: 2, o: 1 });
    await hasta(t + 30_000);
    show(0).fin?.(true);
    escribe(sellada({ w: 2, o: 1, x: "m", m: 1 }));
    await pasar(12_000);
    escribe(sellada({ w: 2, o: 1, x: "j", m: 1, j: { n: 2, t: Date.now() + 6_500 } }));
    await pasar(8_000);
    show(1).fin?.(true);
    escribe(sellada({ w: 2, o: 1, x: "m", m: 2 }));
    await pasar(20_000);
    expect([h.repasos, ganadores().length]).toEqual([[], 2]);
    cerrarJuntos();
    localStorage.clear();
    abrir();
    await pasar(20_000);
    expect(h.repasos).toEqual(["2: 7 0", "2: 7 1"]);
  });

  it("con el teléfono bloqueado el juego no se adelanta: su atraso es el de antes de esconderse. Y si allá ya terminó, sigue a su propio tiempo (#955)", async () => {
    for (const como of [{ oculto: true }, { sigueSolo: true }]) {
      h.shows.length = 0;
      h.estado = null;
      const t = await enMarcha();
      await hasta(t + 3_000);
      h.estado = { faltaParaVerse: 24, atraso: 1, ...como };
      escribe(sellada({ x: "m", m: 1 }));
      await pasar(4_000);
      expect([show(0).cancelado, h.corregir.mock.calls.length]).toEqual([false, 0]);
      cerrarJuntos();
    }
  });

  it("el que sigue a su propio tiempo no hace esperar al premio que sigue: manda la sala, salvo que esté por verse quién gana (#955)", async () => {
    for (const [falta, corta] of [[24, true], [3, false]] as const) {
      h.shows.length = 0;
      h.estado = null;
      const t = await enMarcha({ w: 2, o: 1 });
      await hasta(t + 60_000);
      // Volvió con ese juego ya terminado en la sala.
      h.estado = { faltaParaVerse: falta, atraso: 0, sigueSolo: true };
      escribe(sellada({ w: 2, o: 1, x: "m", m: 1 }));
      await pasar(3_000);
      expect(show(0).cancelado).toBe(false);
      escribe(sellada({ w: 2, o: 1, x: "j", m: 1, j: { n: 2, t: Date.now() + 6_500 } }));
      await pasar(4_000);
      expect([show(0).cancelado, h.shows.length, ganadores()]).toEqual([corta, corta ? 2 : 1, []]);
      cerrarJuntos();
      localStorage.clear();
    }
  });

  it("con premios distintos que salen juntos, si acá el show no se pudo ver no se lo prueba otra vez: cuenta tres y se dice (#955)", async () => {
    const z = "1.er premio: Bici, 2.º premio: Termo";
    const t = await enMarcha({ w: 2, z });
    await hasta(t + 5_000);
    show(0).fin?.(false);
    escribe(sellada({ w: 2, z, x: "m", m: 1 }));
    await pasar(4_000);
    expect([h.repasos, document.querySelector(".jv-tres") !== null || ganadores().length === 2]).toEqual([[], true]);
    await pasar(4_000);
    expect(ganadores()).toHaveLength(2);
  });

  it("a quien escribe su nombre con un show por ver no se le saca el campo ni lo que lleva escrito (#955)", async () => {
    vi.setSystemTime(NACE + 90_000);
    escribe(base());
    abrir();
    await pasar(1_000);
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.focus();
    q.value = "Cam";
    q.dispatchEvent(new Event("input"));
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(12_000);
    expect([q.isConnected, q.value, h.repasos]).toEqual([true, "Cam", []]);
    await pasar(20_000);
    expect(h.repasos).toHaveLength(1);
  });

  it("si la página de la sala se recarga a mitad del juego, se corta y no dice quién ganó", async () => {
    await enMarcha();
    escribe({ ...base(), x: "c" });
    await pasar(4_000);
    expect(show(0).cancelado).toBe(true);
    expect(texto()).toContain("Se cortó la pantalla de la sala");
    expect(ganadores()).toEqual([]);
  });

  it("si la sala se cortó y retoma el mismo sorteo, el juego vuelve a salir cuando lo anuncia, y no antes", async () => {
    await enMarcha();
    escribe({ ...base(), x: "c" });
    await pasar(4_000);
    expect(show(0).cancelado).toBe(true);
    escribe(sellada({ u: 1 }));
    await pasar(9_000);
    expect(h.shows).toHaveLength(1);
    const t = Date.now() + 6_500;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t } }));
    await pasar(5_000);
    expect(h.shows).toHaveLength(2);
    expect(arranca(1)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
  });

  it("si la sala deja de escribir a mitad del juego, a los minutos lo dice en vez de esperar para siempre", async () => {
    const t = await enMarcha();
    await hasta(t + 20_000);
    await hasta(t + 5 * 60_000 + 5_000);
    expect(show(0).cancelado).toBe(true);
    expect(texto()).toContain("Se cortó la pantalla de la sala");
    // Quien entra después no arranca un juego que ya no tiene final.
    cerrarJuntos();
    abrir();
    await pasar(2_000);
    expect(h.shows).toHaveLength(1);
    expect(texto()).toContain("Se cortó la pantalla de la sala");
    // La sala vuelve: se sigue donde esté.
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(8_000);
    expect(ganadores()).toEqual(salen(1));
  });

  it("quien durmió el teléfono ese rato no lo toma por cortado: lee primero, y ve lo que salió", async () => {
    vi.setSystemTime(NACE + 10_000);
    const t = Date.now() + 6_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t } }));
    abrir({
      leer: async (d) => {
        await new Promise((r) => setTimeout(r, 400));
        return leer(d);
      },
    });
    await pasar(3_000);
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    // Se termina la lectura que estaba en camino. Mientras duerme, la sala termina y ya espera otro.
    await pasar(1_000);
    escribe({ ...base(), q: 9 });
    await hasta(t + 6 * 60_000);
    visible.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await pasar(2_000);
    visible.mockRestore();
    expect(puede()).toBe(true);
    show(0).fin?.(true);
    expect(ganadores()).toEqual(salen(1));
  });

  it("si la sala lo lanza a mano, puede tardar lo que quiera sin que se dé por cortada", async () => {
    escribe(sellada());
    abrir();
    await hasta(NACE + 10 * 60_000);
    expect(texto()).toContain("Lo está por lanzar quien organiza");
  });

  it("con el lanzamiento a mano, quien organiza bloquea su teléfono un buen rato y a nadie se le dice que se cortó", async () => {
    escribe(sellada());
    abrir();
    for (let i = 0; i < 40; i++) {
      await pasar(60_000);
      expect(texto()).not.toContain("Se cortó");
    }
    expect(texto()).toContain("Lo está por lanzar quien organiza");
  });

  it("si la sala se recargó a mitad y después sigue con otra cosa, lo que no mostró no sale nunca", async () => {
    await enMarcha();
    escribe({ ...base(), x: "c" });
    await pasar(4_000);
    escribe({ ...base(), q: 0, l: undefined } as unknown as Pizarra);
    await pasar(7_000);
    expect(cara()).toBe("espera");
    expect(ganadores()).toEqual([]);
  });

  it("si la sala suelta la lista después de la hora, el celular corta su juego sin decir quién ganaba", async () => {
    escribe(sellada({ u: 1 }));
    abrir();
    await hasta(NACE + 6_000);
    expect(show(0).jugar).not.toBeNull();
    escribe({ ...base(), q: 7 });
    await pasar(4_000);
    expect(show(0).cancelado).toBe(true);
    expect(cara()).toBe("espera");
    expect(ganadores()).toEqual([]);
  });

  it("si la sala lo lanza a mano, espera su hora y lo dice", async () => {
    escribe(sellada());
    abrir();
    await hasta(NACE + 8_000);
    expect(h.shows).toHaveLength(0);
    expect(texto()).toContain("Lo está por lanzar quien organiza");
    const t = Date.now() + 6_500;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t }, b: h.firma }));
    await pasar(3_500);
    expect(arranca(0)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
  });

  it("un número que no pasa su firma no decide nada", async () => {
    escribe(sellada({ x: "m", m: 1, b: "ff".repeat(48) }));
    vi.setSystemTime(NACE + 60_000);
    let deVerdad: (() => void) | null = null;
    abrir({ traer: (round) => new Promise((r) => (deVerdad = () => r({ round, randomness: semilla, signature: h.firma }))) });
    await pasar(5_000);
    expect(ganadores()).toEqual([]);
    (deVerdad as (() => void) | null)?.();
    await pasar(500);
    expect(ganadores()).toEqual(salen(1));
  });

  it("si no puede traer el número, usa el de la pizarra con su firma comprobada", async () => {
    escribe(sellada({ x: "m", m: 1, b: h.firma }));
    vi.setSystemTime(NACE + 60_000);
    abrir({ traer: () => new Promise(() => undefined) });
    await pasar(1_000);
    expect(ganadores()).toEqual(salen(1));
  });

  it("si lo sellado en la cadena es otra lista, lo dice y no muestra nada", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    abrir({
      cadena: async () => ({
        wasm: "w",
        siguiente: 9,
        sello: { id: "7", organizer: "G", listHash: "00".repeat(32), count: 6, numWinners: 1, round: R, sealedAt: 1, meta: "Un termo", drawn: false },
        resultado: null,
      }),
    });
    await pasar(14_000);
    expect(texto()).toContain("no es del sorteo que quedó grabado");
    expect(ganadores()).toEqual([]);
  });
});

describe("lo que falla en un evento", () => {
  it("al salir, el sonido de la página queda como estaba", async () => {
    for (const callada of [false, true]) {
      silenciarPorAhora(callada);
      abrir();
      expect(isMuted()).toBe(true);
      cerrarJuntos();
      expect(isMuted()).toBe(callada);
    }
    silenciarPorAhora(false);
  });

  it("sin internet un rato lo dice sin tapar nada, y al volver está donde está la sala", async () => {
    despues();
    abrir();
    await pasar(1_000);
    red = false;
    await pasar(20_000);
    const aviso = document.querySelector<HTMLElement>(".jv-red");
    expect(aviso?.hidden).toBe(false);
    expect(texto()).toContain("Quedate acá");
    escribe(sellada({ x: "m", m: 1 }));
    red = true;
    window.dispatchEvent(new Event("online"));
    await pasar(2_000);
    expect(aviso?.hidden).toBe(true);
    expect(cara()).toBe("salio");
  });

  it("con una red lenta el ritmo no se estira: lo que tarda una lectura sale de la pausa que sigue", async () => {
    vi.setSystemTime(NACE + 40_000);
    escribe(sellada({ x: "m", m: 1, w: 3, o: 1 }));
    const salidas: number[] = [];
    abrir({
      leer: async (d) => {
        if (d.id === DONDE.id) salidas.push(performance.now());
        await new Promise((r) => setTimeout(r, 1_500));
        return leer(d);
      },
    });
    await pasar(20_000);
    const pasos = salidas.slice(2).map((x, i) => x - (salidas[i + 1] as number));
    expect(pasos.length).toBeGreaterThan(3);
    expect(Math.max(...pasos)).toBeLessThanOrEqual(3_300);
  });

  it("con la pestaña dormida no lee nada, y al volver lee en el acto", async () => {
    despues();
    let lecturas = 0;
    abrir({ leer: async (d) => (lecturas++, leer(d)) });
    await pasar(3_000);
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    const antes = lecturas;
    await pasar(60_000);
    expect(lecturas).toBe(antes);
    escribe(sellada({ x: "m", m: 1 }));
    visible.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await pasar(300);
    expect(cara()).toBe("salio");
    visible.mockRestore();
  });

  it("quien entra con el show empezado se pone al día, sin tarjeta", async () => {
    vi.setSystemTime(NACE + 30_000);
    const t = Date.now() - 12_000;
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t } }));
    abrir();
    await pasar(1_500);
    expect(show(0).o.conTarjeta).toBe(false);
    expect(arranca(0)).toBeCloseTo(t + DETRAS_DE_LA_SALA_MS, -2);
    show(0).jugar?.avisos.alPonerseAlDia?.(true, 12);
    expect(document.querySelector(".espectador-telon")?.textContent).toContain("Te ponemos al día");
  });
});

describe("¿Sos vos?", () => {
  const soyYo = async (nombre: string): Promise<void> => {
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q");
    if (!q) throw new Error("no está el buscador");
    q.value = nombre;
    q.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    await pasar(250);
  };

  it("si sale, el celular festeja y manda a hablar con quien organiza, sin botón de reclamar", async () => {
    despues();
    abrir();
    await pasar(500);
    await soyYo(salen(1)[0] as string);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(7_000);
    const mio = document.querySelector<HTMLElement>(".jv-mio");
    expect(mio?.textContent).toContain("¡Salió tu nombre!");
    expect(mio?.textContent).toContain("Un termo");
    expect(mio?.textContent).toContain("Acercate a quien organiza");
    expect(mio?.querySelector("button, a")).toBeNull();
    // Con el festejo a la vista no se le repite que se le va a avisar.
    expect(document.querySelector(".jv-soy")).toBeNull();
  });

  it("quien gana un premio que quedó sin nombre no lee los premios de los demás como si fueran suyos", async () => {
    const z = "6 en orden: Bici, Termo, - x4.", k = 3;
    despues();
    abrir();
    await pasar(500);
    await soyYo(salen(6)[k] as string);
    escribe(sellada({ w: 6, z, x: "m", m: 6 }));
    await pasar(7_000);
    const mio = document.querySelector<HTMLElement>(".jv-mio");
    expect(mio?.textContent).toContain("¡Salió tu nombre!");
    expect(mio?.textContent).not.toMatch(/Bici|Termo|en orden/);
    expect(mio?.querySelector(".jv-mio-premio")).toBeNull();
  });

  it("si no sale, no dice nada", async () => {
    despues();
    abrir();
    await pasar(500);
    await soyYo(NOMBRES.find((n) => n !== salen(1)[0]) as string);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(7_000);
    expect(document.querySelector(".jv-mio")?.textContent).toBe("");
  });

  it("quien entra con la lista ya cerrada puede decir quién es desde el principio de la espera, y también con el resultado a la vista", async () => {
    escribe(sellada({ u: 1 }));
    abrir();
    for (const hora of [NACE - 59_000, NACE - 50_000, NACE - 6_000]) {
      await hasta(hora);
      expect(cara()).toBe("cuenta");
      expect(document.querySelector("#jv-soy-q")).not.toBeNull();
    }
    await hasta(NACE + 20_000);
    show(0).fin?.(true);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    // Con el resultado a la vista se busca para el que sigue, y si ya había salido, se entera.
    await soyYo(salen(1)[0] as string);
    expect(document.querySelector(".jv-mio")?.textContent).toContain("¡Salió tu nombre!");
  });

  it("y entre un premio y otro: si ya había salido, se entera en ese momento", async () => {
    despues();
    escribe(sellada({ w: 3, o: 1, x: "m", m: 1 }));
    abrir();
    await pasar(3_000);
    const [ya = ""] = ganadores();
    expect(ya).not.toBe("");
    await soyYo(ya);
    expect(document.querySelector(".jv-mio")?.textContent).toContain("¡Salió tu nombre!");
  });

  it("si la sala se corta a mitad del sorteo no aparece ninguna pregunta, y quien se encontró ve su saludo", async () => {
    vi.setSystemTime(NACE + 10_000);
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 4_000 } }));
    abrir();
    await pasar(2_000);
    escribe({ ...base(), x: "c" });
    await pasar(4_000);
    expect(texto()).toContain("Se cortó la pantalla de la sala");
    expect(document.querySelector(".jv-soy")).toBeNull();
    cerrarJuntos();
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: "Cami", t: Date.now() }));
    abrir();
    await pasar(1_000);
    expect(document.querySelector(".jv-soy-hola")?.textContent).toBe("Hola, Cami");
    expect(document.querySelector(".jv-soy button, .jv-soy input")).toBeNull();
  });

  it("quien se encontró antes ve su saludo en la cuenta, sin nada que tocar", async () => {
    abrir();
    await pasar(500);
    await soyYo("Cami");
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("cuenta");
    expect(document.querySelector(".jv-soy-hola")?.textContent).toBe("Hola, Cami");
    expect(document.querySelector(".jv-soy button, .jv-soy input")).toBeNull();
  });

  it("el saludo sale también si el celular se recargó con la lista ya cerrada", async () => {
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: "Cami", t: Date.now() }));
    escribe(sellada({ u: 1 }));
    abrir();
    await pasar(1_000);
    expect(document.querySelector(".jv-soy-hola")?.textContent).toBe("Hola, Cami");
  });

  it("a quien estaba escribiendo su nombre cuando se cerró la lista no se le borra nada: termina y listo", async () => {
    abrir();
    await pasar(500);
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q");
    if (!q) throw new Error("no está el buscador");
    q.focus();
    q.value = "Cam";
    q.dispatchEvent(new Event("input"));
    escribe(sellada({ u: 1 }));
    await hasta(NACE - 3_000);
    expect(cara()).toBe("cuenta");
    expect(document.querySelector("#jv-soy-q")).toBe(q);
    expect(q.value).toBe("Cam");
    expect(document.activeElement).toBe(q);
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    await pasar(500);
    expect(document.querySelector(".jv-soy-hola")?.textContent).toBe("Hola, Cami");
    expect(document.querySelector(".jv-soy input")).toBeNull();
  });
});

describe("un sorteo que la sala mostró y este celular no vio (#593)", () => {
  const gano = salen(1)[0] as string, quedan = NOMBRES.filter((n) => n !== gano);
  const T: NonNullable<Pizarra["t"]> = { r: R, net: "testnet", k: CONTRATO, i: "7", m: 1, w: 1, q: NOMBRES.length, z: "Un termo", g: [[0, gano]] };
  const suya = { i: "Lista002", k: L.k, h: huellaDeLaLista(quedan) };
  const armando = (): Pizarra => ({ ...base(), q: quedan.length, z: "Gorra", l: suya, t: T });
  const elQueSigue = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...sellada({ q: quedan.length, z: "Gorra", l: suya, t: T, d: { r: R + 200, net: "testnet", k: CONTRATO, i: "8" } }), ...extra });
  const mio = (): string => document.querySelector(".jv-mio")?.textContent ?? "";
  const guardado = (): Record<string, unknown> => JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}") as Record<string, unknown>;
  const soy = (nombre: string): void => localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre, t: Date.now() }));
  /** Escribe ese nombre y toca el que aparece. */
  const elegir = (nombre: string): void => {
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = nombre;
    q.dispatchEvent(new Event("input"));
    expect(document.querySelector("[data-avisar]")).toBeNull();
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
  };
  const DICE = "Salió tu nombre en el sorteo anteriorUn termoAcercate a quien organiza.";
  /** El 3, 2, 1 de quien se entera de algo que no vio. */
  const cuenta = (): string => document.querySelector(".jv-tres")?.textContent ?? "";
  beforeEach(() => {
    soy(gano);
    despues();
    otras["Lista002"] = { n: quedan };
  });

  it("con la página recién abierta y la sala armando otra lista, quien ganó se entera después de contar tres, y queda anotado (#955)", async () => {
    escribe(armando());
    abrir();
    await pasar(500);
    expect([mio(), cuenta()]).toEqual(["", "3"]);
    expect(guardado().salio).toBeUndefined();
    await pasar(3_500);
    expect([mio(), cuenta()]).toEqual([DICE, ""]);
    expect(guardado()).toMatchObject({ nombre: gano, salio: true, premio: "Un termo" });
    // Se decide varias veces por segundo: el lector lo oye una sola.
    const puesto = document.querySelector(".jv-mio")?.firstChild;
    await pasar(7_000);
    expect(document.querySelector(".jv-mio")?.firstChild).toBe(puesto);
  });

  it("con el que sigue ya sellado nada sale solo: tiene algo para abrir, con su cuenta de tres, y si no lo toca se entera cuando ese termina (#955)", async () => {
    for (const toca of [true, false]) {
      localStorage.clear();
      soy(gano);
      escribe(elQueSigue());
      abrir();
      await pasar(8_000);
      expect([cara(), mio(), cuenta(), guardado().salio]).toEqual(["cuenta", "Tocá acá", "", undefined]);
      if (toca) {
        document.querySelector<HTMLElement>(".jv-mio button")?.click();
        expect(cuenta()).toBe("3");
      } else escribe(armando());
      await pasar(toca ? 3_500 : 12_000);
      expect([cara(), mio(), guardado().salio]).toEqual([toca ? "cuenta" : "espera", DICE, true]);
      cerrarJuntos();
    }
  });

  it("a quien no ganó, la espera no le nombra a nadie ni le habla de lo que se perdió: le dice que lo que viene lo ve solo (#955)", async () => {
    soy(quedan[0] as string);
    escribe(armando());
    abrir();
    await pasar(3_000);
    expect(texto()).toContain("Cuando empiece, lo vas a ver solo.");
    expect(texto()).not.toContain(gano);
  });

  it.each([["la sala arma otra lista", armando, "espera"], ["ya selló el que sigue", elQueSigue, "cuenta"]])("quien recién entra y elige su nombre cuando %s se entera en ese toque, aunque ya lo hayan sacado", async (_, pone, donde) => {
    localStorage.clear();
    escribe(pone());
    abrir();
    await pasar(3_000);
    expect([cara(), mio()]).toEqual([donde, ""]);
    elegir(gano);
    expect([mio(), cuenta()]).toEqual(["", "3"]);
    await pasar(3_000);
    expect(mio()).toBe(DICE);
    // No va en el que sigue: no se lo saluda como si fuera.
    expect(texto()).not.toContain(`Hola, ${gano}`);
    await pasar(8_000);
    expect([mio(), guardado().salio]).toEqual([DICE, true]);
  });

  it("durante la cuenta, los nombres que se le ofrecen no se rehacen mientras los toca", async () => {
    localStorage.clear();
    vi.setSystemTime(roundTime(R + 200) * 1000 - 40_000);
    escribe(elQueSigue());
    abrir();
    await pasar(3_000);
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = gano;
    q.dispatchEvent(new Event("input"));
    await pasar(500);
    const b = document.querySelector<HTMLButtonElement>(".jv-soy-op");
    expect(b?.textContent).toBe(`Soy ${gano}`);
    await pasar(3_000);
    expect([cara(), document.querySelector(".jv-soy-op") === b]).toEqual(["cuenta", true]);
  });

  it("también sin ninguna lista a la que buscar: la sala no invitó a mirar la que arma", async () => {
    localStorage.clear();
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: T });
    abrir();
    await pasar(3_000);
    elegir(gano);
    await pasar(3_000);
    expect(mio()).toBe(DICE);
  });

  it("sin esa lista, a quien no ganó no se le dice que no está, ni se le ofrece avisarlo: no se sabe", async () => {
    localStorage.clear();
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: T });
    abrir();
    await pasar(3_000);
    const busca = (n: string): (string | null | undefined)[] => {
      const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
      q.value = n;
      q.dispatchEvent(new Event("input"));
      return [document.querySelector(".jv-soy-linea")?.textContent, document.querySelector("[data-avisar]")?.textContent];
    };
    expect(busca("Zoe Marca")).toEqual(["Todavía se está armando la lista. Quedate acá.", undefined]);
    // Con la lista acá sí se sabe.
    escribe(armando());
    await pasar(9_000);
    expect(busca("Zoe Marca")).toEqual(["No te encontramos. Probá solo con el apellido.", expect.stringContaining("Avisar")]);
  });

  it("si hay dudas de quién es, no le asegura el premio: dos que se llaman igual, también a quien eligió el otro número, y un nombre que se eligió después", async () => {
    const CUAL = "Hay 2 personas con ese nombre. Preguntale a quien organiza cuál es.", YA = "Ese nombre ya salió antes. Si sos vos, acercate a quien organiza.";
    const dos = { ...T, g: [[0, "Ana Paz (2)"]] as [number, string][], n: ["Ana Paz"] };
    for (const [quien, t, q, dice, duda] of [["Ana Paz (2)", dos, quedan, CUAL, 2], ["Ana Paz", dos, quedan, CUAL, undefined], [gano, T, [...NOMBRES, "Zoe"], YA, 1], [gano, T, quedan, "Acercate a quien organiza.", 0]] as const) {
      soy(quien);
      otras["Lista002"] = { n: q };
      escribe({ ...armando(), q: q.length, l: { ...suya, h: huellaDeLaLista(q) }, t: t as never });
      abrir();
      await pasar(6_000);
      expect([mio(), guardado().duda], quien).toEqual([`Salió tu nombre en el sorteo anteriorUn termo${dice}`, duda]);
      cerrarJuntos();
    }
  });

  it("con el resultado de otro sorteo a la vista lo lee igual, al volver y al elegirse", async () => {
    // El que está a la vista salió después, y ahí ganó otra persona.
    const otroGana = quedan[select(randomnessOf(h.firma), hexToBytes(suya.h), quedan.length, 1)[0] as number] as string;
    vi.setSystemTime(roundTime(R + 200) * 1000 + 60_000);
    for (const recien of [false, true]) {
      if (recien) localStorage.clear();
      escribe(elQueSigue({ x: "m", m: 1 }));
      abrir();
      await pasar(3_000);
      expect([cara(), ganadores()]).toEqual(["salio", [otroGana]]);
      if (recien) elegir(gano);
      await pasar(6_000);
      expect(mio()).toBe(DICE);
      cerrarJuntos();
    }
  });

  it("si acá no llegó el número de ese sorteo, lo que dice la sala entre un sorteo y otro alcanza para enterarse", async () => {
    // Lo venía siguiendo, y su internet no llega a la fuente del número.
    vi.setSystemTime(NACE - 20_000);
    escribe({ ...armando(), x: "s", q: NOMBRES.length, z: "Un termo", l: L, d: { r: T.r, net: T.net, k: T.k, i: T.i } });
    abrir({ traer: () => new Promise(() => undefined) });
    await pasar(40_000);
    escribe(armando());
    await pasar(12_000);
    expect([mio(), guardado().salio]).toEqual([DICE, true]);
  });

  it("quien ya supo de uno de sus dos premios de ese sorteo tiene la cuenta de tres para el otro, que no vio (#955)", async () => {
    for (const lugares of [[0], [0, 1]]) {
      const z = "1.er premio: Bici, 2.º premio: Termo";
      localStorage.clear();
      localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gano, t: Date.now(), salio: true, premio: "Bici", ronda: T.r, lugares, sellado: z }));
      escribe({ ...armando(), t: { ...T, w: 2, m: 2, z, g: [[0, gano], [1, gano]] } });
      abrir();
      await pasar(1_500);
      const sabe = lugares.length > 1;
      expect([document.querySelector(".jv-tres") !== null, mio().includes("Termo")]).toEqual([!sabe, sabe]);
      await pasar(4_000);
      expect([document.querySelector(".jv-tres"), mio().includes("Termo")]).toEqual([null, true]);
      cerrarJuntos();
    }
  });

  it("si a quien ganó se le quitó el premio, el resultado viejo a la vista se lo dice, aunque la sala ya vaya por otro (#744)", async () => {
    escribe({ ...armando(), t: undefined as never, x: "m", m: 1, q: NOMBRES.length, l: L, d: { r: T.r, net: T.net, k: T.k, i: T.i } });
    abrir();
    await pasar(3_000);
    expect(mio()).toContain("Acercate a quien organiza.");
    red = false;
    await pasar(10_000);
    escribe({ ...armando(), t: { ...T, i: "9", r: T.r + 5, g: [[0, quedan[0] as string]] }, f: [marcaDeQuitado(T.r, gano)] });
    red = true;
    await pasar(12_000);
    expect(mio()).not.toContain("Acercate a quien organiza.");
    expect(texto()).toContain("Tu premio se sorteó de nuevo porque no estabas.");
  });

  it("a quien conserva un premio pagado se le va solo el que se sorteó de nuevo, y se le dice cuál (#744)", async () => {
    // Con su línea dos veces en la lista, en este sorteo gana los dos premios.
    const dos = Array.from({ length: 400 }, (_, i) => [...Array.from({ length: i % 7 }, (_x, k) => `Relleno ${i} ${k}`), gano, ...NOMBRES]).find((l) => select(hexToBytes(semilla), listHash(l), l.length, 2).every((i) => l[i] === gano)) as string[];
    const l = { i: "Lista003", k: L.k, h: huellaDeLaLista(dos) };
    otras["Lista003"] = { n: dos };
    const aLaVista: Pizarra = { ...armando(), t: undefined as never, x: "m", w: 2, m: 2, q: dos.length, z: "1.er premio: Bici, 2.º premio: Termo", l, d: { r: T.r, net: T.net, k: T.k, i: T.i } };
    escribe(aLaVista);
    abrir();
    await pasar(3_000);
    expect([mio(), guardado().lugares]).toEqual(["¡Salió tu nombre!Bici, TermoAcercate a quien organiza.", [0, 1]]);
    red = false;
    await pasar(10_000);
    escribe({ ...armando(), t: { ...T, i: "9", r: T.r + 5, g: [[0, quedan[0] as string]] }, f: [marcaDeQuitado(T.r, gano, 1)] });
    red = true;
    await pasar(12_000);
    expect([mio(), guardado().premio, guardado().lugares]).toEqual(["¡Salió tu nombre!BiciAcercate a quien organiza.", "Bici", [0]]);
    expect(texto()).toContain("Esto se sorteó de nuevo porque no estabas: Termo. Si tenés dudas, hablá con quien organiza.");
  });

  it("a quien no ganó no se le dice nada, y a quien se corrige el nombre tampoco", async () => {
    soy(quedan[0] as string);
    escribe(armando());
    abrir();
    await pasar(3_000);
    expect([mio(), guardado().salio]).toEqual(["", undefined]);
  });

  it("si ganó un premio que quedó sin nombre en lo sellado, no se le anotan los premios de los demás", async () => {
    // Lo eligió antes de que saliera.
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: salen(6)[3], t: NACE - 30_000 }));
    escribe({ ...armando(), t: { ...T, w: 6, m: 6, z: "6 en orden: Bici, Termo, - x4.", g: salen(6).map((n, k): [number, string] => [k, n]) } });
    abrir();
    await pasar(6_000);
    expect(mio()).toBe("Salió tu nombre en el sorteo anteriorAcercate a quien organiza.");
    expect(guardado()).toMatchObject({ salio: true, premio: "" });
  });

  it("alcanza con la pizarra: no baja ninguna lista ni pide ningún número de ese sorteo", async () => {
    const pedidas: string[] = [], rondas: number[] = [];
    escribe(armando());
    abrir({ leer: async (d) => (pedidas.push(d.id), leer(d)), traer: async (round) => (rondas.push(round), { round, randomness: semilla, signature: h.firma }) });
    await pasar(9_000);
    expect(mio()).toBe(DICE);
    expect([[...new Set(pedidas)].sort(), rondas.includes(R)]).toEqual([["Lista002", DONDE.id].sort(), false]);
  });

  it("si lo sellado de ese sorteo no era lo que decía la pizarra, acá no se dice que alguien ganó en él", async () => {
    vi.setSystemTime(NACE - 40_000);
    escribe(sellada());
    abrir({ cadena: async () => ({ sello: { id: "7", listHash: "ab".repeat(32), count: 6, numWinners: 1, round: R, meta: "Un termo" } }) as never });
    await pasar(30_000);
    expect(texto()).toContain("no es del sorteo que quedó grabado");
    vi.setSystemTime(NACE + 90_000);
    escribe(armando());
    await pasar(8_000);
    expect([mio(), guardado().salio]).toEqual(["", undefined]);
  });
});

describe("una pizarra inventada no corona a nadie", () => {
  const [gano = ""] = salen(1), quedan = NOMBRES.filter((n) => n !== gano);
  const T: NonNullable<Pizarra["t"]> = { r: R, net: "testnet", k: CONTRATO, i: "7", m: 1, w: 1, q: NOMBRES.length, z: "Un termo", g: [[0, gano]] };
  const conElDeAntes = (t: Partial<typeof T> = {}): Pizarra => ({ ...base(), q: quedan.length, z: "Gorra", l: { i: "Lista002", k: L.k, h: huellaDeLaLista(quedan) }, t: { ...T, ...t } });
  const NO_ESTA = { wasm: "w", siguiente: 9, sello: null, resultado: null } as never;
  const COLGADA: Opciones["cadena"] = async () => { throw new Error("sin red"); };
  /** Todo lo que festeja: la cuenta de tres, su premio a la vista, y que quede anotado que ganó. */
  const fiesta = (): unknown[] => [document.querySelector(".jv-tres"), document.querySelector(".jv-mio")?.textContent ?? "", (JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}") as { salio?: true }).salio, document.querySelector("dialog")];
  const NADA_QUE_FESTEJAR = [null, "", undefined, null];
  beforeEach(() => {
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gano, t: NACE - 30_000 }));
    otras["Lista002"] = { n: quedan };
    despues();
  });

  it.each<[string, Partial<typeof T>, Opciones["cadena"]]>([
    ["no existe", {}, async () => NO_ESTA],
    ["salió con otro número", { r: R + 5 }, undefined],
    ["tenía otra cantidad de premios", { w: 2, m: 2 }, undefined],
    ["tenía otro premio", { z: "Un auto 0 km" }, undefined],
    ["tenía menos gente", { q: NOMBRES.length + 1 }, undefined],
    ["tiene un lugar con dos personas", { g: [[0, gano], [0, "Nora"]] }, undefined],
  ])("el sorteo de antes que %s no le dice a nadie que ganó", async (_, mas, leerla) => {
    escribe(conElDeAntes());
    // Lo que dice la pizarra cambia, y lo guardado no.
    pizarra = conElDeAntes(mas);
    abrir(leerla ? { cadena: leerla } : {});
    await pasar(40_000);
    expect(fiesta()).toEqual(NADA_QUE_FESTEJAR);
  });

  it("el sorteo de antes que está guardado y todavía no se sorteó tampoco, hasta que se sortea", async () => {
    escribe(conElDeAntes());
    let salio = false;
    abrir({ cadena: async (...a) => { const r = await cadena.leer(...a); return salio ? r : { ...r, resultado: null }; } });
    await pasar(30_000);
    expect(fiesta()).toEqual(NADA_QUE_FESTEJAR);
    salio = true;
    await pasar(20_000);
    expect(document.querySelector(".jv-mio")?.textContent).toContain("Un termo");
  });

  it("si la red no contesta por el de antes, lo manda a mirar la sala, sin fiesta. Cuando contesta, tiene su momento", async () => {
    escribe(conElDeAntes());
    let contesta = false;
    abrir({ cadena: async (...a) => (contesta ? cadena.leer(...a) : COLGADA(...a)) });
    await pasar(12_000);
    expect([fiesta(), texto()]).toEqual([NADA_QUE_FESTEJAR, expect.stringContaining("Mirá la pantalla de la sala")]);
    contesta = true;
    await pasar(20_000);
    expect(document.querySelector(".jv-mio")?.textContent).toContain("Un termo");
  });

  it("a quien no nombra no le cambia nada que la red no conteste: sigue en la espera", async () => {
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: quedan[0], t: NACE - 30_000 }));
    escribe(conElDeAntes());
    abrir({ cadena: COLGADA });
    await pasar(12_000);
    expect([cara(), texto().includes("Mirá la pantalla de la sala")]).toEqual(["espera", false]);
  });

  it("el sorteo de ahora con un número que no existe no corre su show: lo dice, sin nombrar a nadie ni dejar mandar nada", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    abrir({ cadena: async () => NO_ESTA });
    await pasar(3_000);
    expect([h.repasos, ganadores()]).toEqual([[], []]);
    // Puede ser un servidor que va atrás: mientras se le da su tiempo, manda a mirar la sala.
    await pasar(40_000);
    expect([h.repasos, ganadores(), texto().includes("Mirá la pantalla de la sala mientras")]).toEqual([[], [], true]);
    await pasar(LARGA_IGUAL_TRAS_MS);
    expect(texto()).toContain("no es del sorteo que quedó grabado");
    expect([h.repasos, ganadores(), document.querySelector("[data-compartir]"), ...fiesta()]).toEqual([[], [], null, ...NADA_QUE_FESTEJAR]);
  });

  it("tampoco si dice que se está jugando ahora, con un número que ya había salido", async () => {
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 2_000 } }));
    abrir({ cadena: async () => NO_ESTA });
    await pasar(25_000 + LARGA_IGUAL_TRAS_MS);
    expect(h.shows).toHaveLength(0);
    expect(texto()).toContain("no es del sorteo que quedó grabado");
  });

  it("un servidor que va atrás no lo da por inventado: cuando aparece, sale su show", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    let vueltas = 0;
    abrir({ cadena: async (...a) => (++vueltas < 3 ? NO_ESTA : cadena.leer(...a)) });
    await pasar(20_000);
    expect([h.repasos.length, ganadores()]).toEqual([1, [gano]]);
  });

  it("un servidor atrasado un buen rato no corta el show de quien ya tenía la lista, y al ponerse al día se puede mandar", async () => {
    vi.setSystemTime(NACE - 40_000);
    escribe(sellada({ u: 1 }));
    let atrasado = true;
    abrir({ cadena: async (...a) => (atrasado ? NO_ESTA : cadena.leer(...a)) });
    await hasta(arranqueDelShow(R, true).juego * 1000 + 1_000);
    expect([h.shows.length, show(0).cancelado, texto().includes("no es del sorteo")]).toEqual([1, false, false]);
    atrasado = false;
    show(0).jugar?.avisos.alCoronar?.();
    show(0).fin?.(true);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(12_000);
    expect([ganadores(), document.querySelector(".juntos")?.hasAttribute("data-sin-saber")]).toEqual([[gano], false]);
  });

  it("si pasado el tope la red sigue diciendo que no está, el show que ya corre termina, y ahí se dice", async () => {
    vi.setSystemTime(NACE - 40_000);
    escribe(sellada({ u: 1 }));
    abrir({ cadena: async () => NO_ESTA });
    await hasta(arranqueDelShow(R, true).juego * 1000 + 1_000);
    await pasar(LARGA_IGUAL_TRAS_MS);
    expect([h.shows.length, show(0).cancelado]).toEqual([1, false]);
    show(0).fin?.(true);
    await pasar(1_000);
    expect([ganadores(), texto().includes("no es del sorteo que quedó grabado")]).toEqual([[], true]);
  });

  it("con un solo servidor que dice que no está, y el otro callado, no se lo da por inventado: manda a mirar la sala", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    let primero = "";
    abrir({ cadena: async (c) => { primero ||= c.rpcUrl; if (c.rpcUrl !== primero) throw new Error("sin red"); return NO_ESTA; } });
    await pasar(3 * LARGA_IGUAL_TRAS_MS);
    expect([h.repasos, texto().includes("Mirá la pantalla de la sala mientras")]).toEqual([[], true]);
  });

  // La pizarra repite el número de un sorteo ajeno como el de antes y como el de ahora, con otra lista. Lo de antes no mira la lista.
  it.each([["llega enseguida", 0], ["llega con ese número ya visto", 8_000]])("otra lista con el número de un sorteo que existe no corre su show, aunque sea también el de antes: %s", async (_, tarda) => {
    const ajena = cadenaDeLaNoche();
    ajena.escribe(sellada({ q: NOMBRES.length, l: { ...L, h: "ab".repeat(32) } }));
    escribe(sellada({ x: "m", m: 1, t: { ...T, q: 1, g: [] } }));
    abrir({ cadena: (...a) => ajena.leer(...a), leer: async (d) => { if (d.id === L.i) await new Promise((r) => setTimeout(r, tarda)); return leer(d); } });
    await pasar(30_000);
    expect(texto()).toContain("no es del sorteo que quedó grabado");
    expect([h.repasos, ganadores(), document.querySelector("[data-compartir]"), ...fiesta()]).toEqual([[], [], null, ...NADA_QUE_FESTEJAR]);
  });

  it("si la red no contesta por el de ahora, no corona: manda a mirar la sala, y el show sale cuando contesta", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    let contesta = false;
    abrir({ cadena: async (...a) => (contesta ? cadena.leer(...a) : COLGADA(...a)) });
    await pasar(12_000);
    expect([h.repasos, ganadores(), texto().includes("Mirá la pantalla de la sala")]).toEqual([[], [], true]);
    contesta = true;
    await pasar(20_000);
    expect([h.repasos.length, ganadores()]).toEqual([1, [gano]]);
  });

  it("quien ya estaba con su lista antes de que naciera el número ve el show a la hora de la sala aunque la red no conteste, y manda recién al verlo guardado", async () => {
    vi.setSystemTime(NACE - 40_000);
    escribe(sellada({ u: 1 }));
    let contesta = false;
    abrir({ cadena: async (...a) => (contesta ? cadena.leer(...a) : COLGADA(...a)) });
    await hasta(arranqueDelShow(R, true).juego * 1000 + 1_000);
    expect(h.shows).toHaveLength(1);
    show(0).jugar?.avisos.alCoronar?.();
    show(0).fin?.(true);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(6_000);
    const capa = document.querySelector<HTMLElement>(".juntos") as HTMLElement;
    expect([ganadores(), capa.hasAttribute("data-sin-saber")]).toEqual([[gano], true]);
    contesta = true;
    await pasar(90_000);
    expect(capa.hasAttribute("data-sin-saber")).toBe(false);
  });

  it("el que se siguió acá no se vuelve a preguntar cuando la sala pasa al que sigue", async () => {
    vi.setSystemTime(NACE - 40_000);
    escribe(sellada());
    const leidas: string[] = [];
    abrir({ cadena: async (c, id) => (leidas.push(id), cadena.leer(c, id)) });
    await pasar(40_000 + 20_000);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(8_000);
    escribe(conElDeAntes());
    await pasar(12_000);
    expect(leidas).toEqual(["7"]);
    expect(document.querySelector(".jv-mio")?.textContent).toContain("Un termo");
  });
});

describe("Comprobar yo, cuando ya salió", () => {
  /** La ventana de mentira: anota con qué la abrieron y cuántas veces se cerró. */
  const conVentana = () => {
    const cerrar = vi.fn();
    const abrirPanel = vi.fn((_: ParaComprobar, __: HTMLElement) => cerrar);
    const bajar = vi.fn(async () => ({ abrirPanel }));
    return { cerrar, abrirPanel, bajar };
  };
  const boton = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>("[data-comprobar]") as HTMLButtonElement;

  it("con el nombre que eligió, coteja su lugar y los dos que salieron, con una sola descarga", async () => {
    despues();
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: "Cami", t: Date.now() }));
    escribe(sellada({ x: "m", m: 1, w: 2 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    expect(boton().textContent).toBe("Comprobar yo");
    expect(v.bajar).not.toHaveBeenCalled();
    boton().click();
    boton().click();
    await pasar(100);
    expect(v.bajar).toHaveBeenCalledTimes(1);
    const [para, volverA] = v.abrirPanel.mock.calls[0]!;
    expect(volverA).toBe(boton());
    expect(para.quien).toBe("nombre");
    expect(para.consulta()).toEqual({
      red: "testnet", contrato: CONTRATO, sorteo: "7", ronda: R, lista: NOMBRES, ganadoras: salen(2), persona: "Cami", suyas: ["Cami"],
    });
    // En las pruebas el navegador no arma el comprobante: en su lugar no va una dirección que no le dice nada a nadie.
    expect(para.detalles).toBeNull();
  });

  it("sin haber dicho quién es comprueba igual, y sin conexión lo dice", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    v.bajar.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    boton().click();
    await pasar(100);
    expect(document.querySelector(".espectador-aviso")?.textContent).toBe("No hay conexión. Probá de nuevo.");
    boton().click();
    await pasar(100);
    expect(document.querySelector(".espectador-aviso")?.textContent).toBe("");
    const para = v.abrirPanel.mock.calls[0]?.[0];
    expect(para?.quien).toBe("sin-decir");
    expect(para?.consulta()).toMatchObject({ persona: null, ganadoras: salen(1) });
  });

  /** Una lista de personas de seis líneas, con el nombre de las primeras. */
  const dePersonas = (conNombre: readonly string[]): void => {
    const n = [..."abcdef"].map((l) => `p1:${l.repeat(25)}a`);
    otras["Lista003"] = { n, e: conNombre.map((nombre, i) => [n[i], nombre]), q: 1 };
    escribe(sellada({ x: "m", m: 1, q: n.length, l: { i: "Lista003", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(n) } }));
  };

  it.each([
    ["con todos los nombres se puede buscar", ["Ana", "Beto", "Cami", "Dani", "Eva", "Fede"], "sin-decir", true],
    ["con algunos nombres no dice que no hay ninguno", ["Ana", "Beto"], "sin-decir", false],
    ["sin ningún nombre lo dice", [], "anonima", false],
  ] as const)("una lista de personas %s", async (_, nombres, quien, seBusca) => {
    despues();
    dePersonas(nombres);
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    boton().click();
    await pasar(100);
    const para = v.abrirPanel.mock.calls[0]?.[0];
    expect(para?.quien).toBe(quien);
    expect(!!para?.buscarme?.()).toBe(seBusca);
  });

  it("si la ventana no baja, el comprobante entero queda a mano hasta que baje", async () => {
    // Sin compresión el comprobante se arma igual, un poco más largo.
    vi.stubGlobal("CompressionStream", undefined);
    const abierto = vi.fn();
    vi.stubGlobal("open", abierto);
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    v.bajar.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    const detalles = () => document.querySelector<HTMLButtonElement>("[data-detalles]");
    expect(detalles()).toBeNull();
    boton().click();
    await pasar(100);
    expect(detalles()?.textContent).toBe("Ver todos los detalles");
    // Con el zoom al doble en un celular de los botones queda solo el dibujo: sin él, este quedaba vacío.
    expect(detalles()?.dataset.ico).toBe("registro");
    detalles()?.click();
    expect(new URL(String(abierto.mock.calls[0]?.[0]), location.href).pathname).toBe("/verificar.html");
    boton().click();
    await pasar(100);
    expect(detalles()).toBeNull();
    vi.unstubAllGlobals();
  });

  it("ofrece buscarse mientras hay dónde, y terminada la noche ya no", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    let borrada = false;
    abrir({ comprobar: v.bajar, leer: async (d) => (borrada ? "no-esta" : leer(d)) });
    await pasar(2_000);
    boton().click();
    await pasar(100);
    const para = v.abrirPanel.mock.calls[0]?.[0];
    para?.buscarme?.()?.();
    expect(document.activeElement?.id).toBe("jv-soy-q");
    borrada = true;
    await pasar(60_000);
    expect(texto()).toContain("El sorteo en vivo terminó.");
    expect(para?.buscarme?.()).toBeNull();
  });

  /** El sorteo que sigue, con la lista sin quien ya ganó. */
  const sinQuienGano = (quien: string): void => {
    const quedan = NOMBRES.filter((n) => n !== quien);
    otras["Lista002"] = { n: quedan };
    escribe(sellada({ x: "m", m: 1, q: quedan.length, l: { i: "Lista002", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(quedan) }, d: { r: R, net: "testnet", k: CONTRATO, i: "8" } }));
  };

  it.each([["siguiendo en la página", false], ["aunque haya recargado", true]])("quien ganó y salió de la lista del sorteo que sigue no tiene nada que reclamar, %s", async (_, recarga) => {
    const gano = salen(1)[0]!;
    despues();
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gano, t: Date.now() }));
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    expect(texto()).toContain("¡Salió tu nombre!");
    if (recarga) {
      cerrarJuntos();
      abrir({ comprobar: v.bajar });
    }
    sinQuienGano(gano);
    await pasar(8_000);
    expect(ganadores()).not.toContain(gano);
    boton().click();
    await pasar(100);
    const para = v.abrirPanel.mock.calls[0]?.[0];
    expect(para?.quien).toBe("ya-salio");
    expect(para?.consulta()).toMatchObject({ sorteo: "8", persona: null, suyas: [] });
  });

  it("si descubrió que había ganado al buscarse más tarde, tampoco le dice que no está en la lista", async () => {
    const gano = salen(1)[0]!;
    despues();
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gano, t: Date.now() }));
    sinQuienGano(gano);
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    // La cara del mundo lo anota cuando se lo muestra (`mundo/cara.ts`).
    anotarQueSalio(DONDE.id, gano, "Un termo");
    boton().click();
    await pasar(100);
    expect(v.abrirPanel.mock.calls[0]?.[0]?.quien).toBe("ya-salio");
  });

  it("quien no salió y no está en la lista que sigue se entera de que no está", async () => {
    const otra = NOMBRES.find((n) => !salen(1).includes(n))!;
    despues();
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: otra, t: Date.now() }));
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    sinQuienGano(otra);
    await pasar(8_000);
    boton().click();
    await pasar(100);
    const para = v.abrirPanel.mock.calls[0]?.[0];
    expect(para?.quien).toBe("nombre");
    expect(para?.consulta()).toMatchObject({ persona: otra, suyas: [] });
  });

  /** Va a buscarse desde la ventana y elige ese nombre. */
  const buscarseDesdeLaVentana = async (v: ReturnType<typeof conVentana>, nombre: string): Promise<void> => {
    boton().click();
    await pasar(100);
    v.abrirPanel.mock.calls[0]?.[0].buscarme?.()?.();
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = nombre;
    q.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    await pasar(100);
  };

  it("quien se fue a buscar desde la ventana vuelve a ella con su nombre, una sola vez", async () => {
    const otra = NOMBRES.find((n) => !salen(1).includes(n))!;
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    await buscarseDesdeLaVentana(v, otra);
    expect(v.abrirPanel).toHaveBeenCalledTimes(2);
    expect(v.abrirPanel.mock.calls[1]?.[0].consulta()).toMatchObject({ persona: otra, suyas: [otra] });
    // Si después cambia de nombre por su cuenta, la ventana no aparece sola.
    document.querySelector<HTMLButtonElement>(".jv-soy [data-otro]")?.click();
    const q = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
    q.value = otra;
    q.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    await pasar(100);
    expect(v.abrirPanel).toHaveBeenCalledTimes(2);
  });

  it("si al buscarse descubre que salió, queda el festejo y no se le pone la ventana encima", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    await buscarseDesdeLaVentana(v, salen(1)[0]!);
    expect(texto()).toContain("¡Salió tu nombre!");
    expect(v.abrirPanel).toHaveBeenCalledTimes(1);
  });

  it("si el resultado del sorteo que sigue llega sin su show, la ventana del anterior no queda encima", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    boton().click();
    await pasar(100);
    escribe(sellada({ x: "m", m: 1, d: { r: R, net: "testnet", k: CONTRATO, i: "8" } }));
    await pasar(8_000);
    expect(h.shows).toHaveLength(0);
    expect(cara()).toBe("salio");
    expect(v.cerrar).toHaveBeenCalledTimes(1);
  });

  it("cuando arranca el sorteo que sigue, la ventana se cierra y no compite con el show", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    const v = conVentana();
    abrir({ comprobar: v.bajar });
    await pasar(2_000);
    boton().click();
    await pasar(100);
    expect(v.cerrar).not.toHaveBeenCalled();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 1_000 }, d: { r: R, net: "testnet", k: CONTRATO, i: "8" } }));
    await pasar(8_000);
    expect(h.shows.length).toBeGreaterThan(0);
    expect(v.cerrar).toHaveBeenCalledTimes(1);
  });
});

describe("quien ganó y no estaba (#744)", () => {
  const sigue = (): string => document.querySelector(".juntos .jv-sigue")?.textContent ?? "";

  it("con premios por salir dice que se sortea de nuevo al final, y si aparece deja de decirlo", async () => {
    despues();
    const tres = { w: 3, o: 1 as const, z: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" };
    escribe(sellada({ ...tres, x: "m", m: 1 }));
    abrir();
    await pasar(3_000);
    expect(sigue()).toBe("Faltan 2 premios. Quedate, empiezan solos.");
    const [,, gano = ""] = salen(3);
    escribe(sellada({ ...tres, x: "m", m: 1, r: [gano] }));
    await pasar(6_000);
    expect(sigue()).toBe(`${gano} no está. Su premio se sortea de nuevo al final. Faltan 2 premios. Quedate, empiezan solos.`);
    escribe(sellada({ ...tres, x: "m", m: 1 }));
    await pasar(6_000);
    expect(sigue()).toBe("Faltan 2 premios. Quedate, empiezan solos.");
  });

  it("mientras se arma el reemplazo no dice que es otro sorteo: dice que no estaba y que se sortea de nuevo", async () => {
    despues();
    escribe(sellada({ x: "m", m: 1 }));
    abrir();
    await pasar(3_000);
    expect(sigue()).toBe("Si hay otro sorteo, aparece acá solo.");
    // Marcada, con el resultado todavía a la vista de la sala: nadie pidió el reemplazo, y no se promete que empieza.
    escribe(sellada({ x: "m", m: 1, r: ["Ana"] }));
    await pasar(6_000);
    expect(sigue()).toBe("Ana no estaba. Su premio se sortea de nuevo. Si hay otro sorteo, aparece acá solo.");
    escribe({ ...base(), q: 5, r: ["Ana"] });
    await pasar(6_000);
    expect(cara()).toBe("salio");
    expect(sigue()).toBe("Ana no estaba. Su premio se sortea de nuevo. Quedate, empieza solo.");
    escribe({ ...base(), q: 5, r: ["Ana", "Beto", "Cami"] });
    await pasar(6_000);
    expect(sigue()).toBe("Ana, Beto y Cami no estaban. Sus premios se sortean de nuevo. Quedate, empieza solo.");
  });

  it("sellado el reemplazo, a quien no estaba le dice qué pasó con su premio, antes y después de que salga", async () => {
    otras = { Lista008: { n: NOMBRES.slice(1) } };
    const [fuera = "", otra = ""] = NOMBRES, nueva = { l: { ...L, i: "Lista008", h: huellaDeLaLista(NOMBRES.slice(1)) }, q: NOMBRES.length - 1, d: { r: R, net: "testnet" as const, k: CONTRATO, i: "8" }, v: [fuera] };
    const dice = "Tu premio se sortea de nuevo porque no estabas. Si estás, hablá con quien organiza.";
    for (const quien of [fuera, otra]) {
      vi.setSystemTime(roundTime(R) * 1000 - 60_000);
      localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: quien, t: Date.now() }));
      escribe(sellada(nueva));
      abrir();
      await pasar(3_000);
      expect([cara(), sigue()]).toEqual(["cuenta", quien === fuera ? dice : ""]);
      // Y quien llega, o desbloquea el teléfono, cuando ya salió.
      cerrarJuntos();
      despues();
      escribe(sellada({ ...nueva, x: "m", m: 1 }));
      abrir();
      await pasar(3_000);
      // Su premio ya es de otra persona: no le dice que todavía se sortea.
      expect(sigue()).toBe(`${quien === fuera ? "Tu premio se sorteó de nuevo porque no estabas. Si tenés dudas, hablá con quien organiza. " : ""}Si hay otro sorteo, aparece acá solo.`);
      cerrarJuntos();
    }
  });

  it.each([["lo marcaron", "r", "Te marcaron como que no estás."], ["ya se sortea de nuevo", "f", "Tu premio se sortea de nuevo porque no estabas."], ["está", "", ""]])("a quien termina de ver lo que ganó, si %s, se le dice con quién ganó a la vista y no antes", async (_, que, dice) => {
    despues();
    const [gana = ""] = salen(1);
    let coronar = (): void => undefined;
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gana, t: Date.now() }));
    escribe(sellada({ x: "m", m: 1, ...(que === "r" ? { r: [gana] } : que === "f" ? { f: [marcaDeQuitado(R, gana)] } : {}) }));
    abrir({ show: async () => ({ ...showDeMentira, showALaPar: () => ({ actualizar: () => undefined, cancelar: () => undefined, jugar: (x) => void (coronar = () => x.avisos?.alCoronar?.()) }) }) });
    await pasar(3_000);
    expect(telon()).toBe("");
    coronar();
    expect(dice ? telon().startsWith(dice) : telon() === "").toBe(true);
  });

  it("a quien marcaron le habla de vos, y no le dice además que vaya a buscar su premio", async () => {
    despues();
    const [gana = ""] = salen(1), mio = (): string => document.querySelector(".juntos .jv-mio")?.textContent ?? "";
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: DONDE.id, nombre: gana, t: Date.now() }));
    escribe(sellada({ x: "m", m: 1 }));
    abrir();
    await pasar(3_000);
    expect(mio()).toContain("Acercate a quien organiza.");
    escribe(sellada({ x: "m", m: 1, r: [gana] }));
    await pasar(6_000);
    expect(sigue()).toBe("Te marcaron como que no estás. Si estás, acercate ya a quien organiza.");
    expect(mio()).toContain("¡Salió tu nombre!");
    expect(mio()).not.toContain("Acercate");
    // Llegó a tiempo.
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(6_000);
    expect(mio()).toContain("Acercate a quien organiza.");
    expect(sigue()).toBe("Si hay otro sorteo, aparece acá solo.");
  });
});
