// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La cara nueva del registro de equipos y de su pantalla del stand: agrega dibujos y marca un solo botón, y nada más. Lo que se lee y lo que
 * se puede tocar tiene que ser lo mismo con ella y sin ella. Sin el mundo y sin el sitio con la cara nueva, no baja.
 */
vi.mock("./participants", () => ({ setList: () => undefined, listaBloqueada: () => false }));
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
const prepara = vi.hoisted(() => vi.fn());
vi.mock("../personajes/retrato", async (deVerdad) => ({ ...(await deVerdad<object>()), prepararRetratosDe: prepara }));

import { type CaraDelRegistro, caraDelRegistro, ponerCaraDelRegistro } from "../equipos/cara-del-registro";
import { cifrarEquipo, descifrarEquipo } from "../equipos/datos";
import type { Pago } from "../equipos/horizon";
import { CUPON_MONTO, memoCupon } from "../equipos/modelo";
import { t } from "../i18n";
import type { Escucha, Sala } from "../sala/cliente";
import { ATAJO_EQUIPOS, type DepsDelPanel, type PanelDeEquipos, crearPanelDeEquipos } from "./equipos-sala";
import { PIDE_EQUIPOS, REGISTRO_GUARDADO, conOtraVuelta, TOPE_DE_LA_CARA_MS } from "./equipos-arranque";
import "./equipos-vestida";
import { TOPE_DEL_MUNDO_MS } from "./mundo/bandera";
import { clavesSinGuardar } from "./mundo/claves";
import { crearPantallaDelStand } from "./pantalla-stand";

const vestida = caraDelRegistro() as CaraDelRegistro;
const EVENTO = Keypair.random().publicKey();
const SALA: Sala = { id: "AbCd1234", token: "T".repeat(22), clave: "A".repeat(22), vence: Date.now() + 3_600_000, servicio: "https://s.test" };
const GENTE = ["Quinua Uno", "Quinua Dos", "Quinua Tres"];

interface Mundo {
  deps: DepsDelPanel;
  llega: (n: number, nombre: string, estado?: string, integrantes?: readonly string[]) => Promise<void>;
  pagos: Pago[] | null;
  cuentas: Map<number, string>;
}
function mundo(mas: Partial<DepsDelPanel> = {}): Mundo {
  let escucha: Escucha | null = null;
  const guardado = new Map<string, string>(), cuentas = new Map<number, string>();
  const m: Mundo = {
    cuentas,
    pagos: [],
    llega: async (n, nombre, estado = "solicitud", integrantes = GENTE) => {
      const cuenta = cuentas.get(n) ?? Keypair.random().publicKey();
      cuentas.set(n, cuenta);
      escucha?.alEquipo?.({ n, cuenta, d: await cifrarEquipo(SALA.clave, { nombre, integrantes: [...integrantes] }), estado, v: n });
    },
    deps: {
      tx: t,
      ahora: () => new Date(2026, 10, 14, 17, 30).getTime(),
      cuentaDeLaSesion: () => EVENTO,
      crearSala: async () => SALA,
      cerrarSala: async () => true,
      configurar: async () => true,
      escuchar: ((_s: Sala, e: Escucha) => {
        escucha = e;
        return { parar: () => undefined, consultar: async () => undefined };
      }) as never,
      cambiarEstado: (async () => true) as never,
      quitar: (async () => true) as never,
      descifrar: descifrarEquipo,
      pagos: async () => m.pagos,
      sorteos: async () => ({ porCuenta: new Map(), truncado: false }),
      activas: async (cs) => new Map(cs.map((c) => [c, true])),
      leerCuenta: async () => ({ existe: true, secuencia: "10", xlm: 5 }),
      armar: async (p) => ({ xdr: "XDR-DE-PRUEBA", destinos: [...p.destinos], memo: memoCupon(p.evento) }),
      aprobar: async () => ({ tipo: "enviado", hash: "TXHASH" }),
      listaCerrada: () => false,
      ponerLista: () => true,
      ponerEtiquetas: () => undefined,
      qr: async () => undefined,
      precargarQr: async () => undefined,
      cada: () => () => undefined,
      esperar: async () => undefined,
      almacen: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => void guardado.set(k, v), removeItem: (k) => void guardado.delete(k) } as Storage,
      origen: () => "https://tinkazo.app",
      passphrase: "Test SDF Network ; September 2015",
      verCuenta: (c) => `https://explorador.test/cuenta/${c}`,
      verTransaccion: (x) => `https://explorador.test/tx/${x}`,
      portapapeles: async () => true,
      pantalla: (datos) => crearPantallaDelStand({ tx: t, idioma: () => "es", datos, qr: async () => undefined, ahora: () => new Date(2026, 10, 14, 17, 30).getTime(), cada: () => () => undefined, ventana: () => ({ ancho: 1920, alto: 1080 }) }),
      ...mas,
    },
  };
  return m;
}

const $q = <T extends HTMLElement>(p: PanelDeEquipos, sel: string): T => p.raiz.querySelector<T>(sel) as T;
const dibujos = (e: Element): Element[] => [...e.querySelectorAll('[class^="eqv-"], [class*=" eqv-"]')];
const sigue = (p: PanelDeEquipos): string[] => [...p.raiz.querySelectorAll("[data-sigue]")].map((b) => b.id);
const abiertos: PanelDeEquipos[] = [];
/** Los selectores de una regla: las comas de adentro de un paréntesis no los separan. */
function partes(selector: string): string[] {
  let hondo = 0;
  return [...selector].map((c) => (c === "(" ? hondo++ : c === ")" ? hondo-- : 0, c === "," && hondo === 0 ? "\n" : c)).join("").split("\n").filter((x) => x.trim());
}

function nuevo(m: Mundo): PanelDeEquipos {
  const p = crearPanelDeEquipos(m.deps);
  abiertos.push(p);
  document.body.append(p.raiz);
  p.raiz.hidden = false;
  p.pintar();
  return p;
}
async function abrir(m: Mundo, modo: "sorteo" | "cupon"): Promise<PanelDeEquipos> {
  const p = nuevo(m);
  $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
  $q<HTMLInputElement>(p, "#eq-evento").value = "feria";
  $q<HTMLInputElement>(p, `input[name="eq-modo"][value="${modo}"]`).checked = true;
  $q<HTMLButtonElement>(p, "#eq-abrir").click();
  await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
  return p;
}
const hayFilas = (p: PanelDeEquipos, n: number): Promise<void> => vi.waitFor(() => expect(p.raiz.querySelectorAll(".eq-equipo")).toHaveLength(n));

/** Lo que lee y toca una persona, sin los dibujos ni la marca del botón que sigue. Las cuentas de prueba cambian en cada corrida. */
function loQueDice(raiz: Element, cuentas: Iterable<string>): string[] {
  const copia = raiz.cloneNode(true) as HTMLElement;
  for (const d of dibujos(copia)) {
    // En la pantalla del stand el estado y la gente comparten renglón: el estado se queda.
    if (d.className === "eqv-pie") d.replaceWith(...d.querySelectorAll(".stp-chip"));
    else d.remove();
  }
  for (const b of copia.querySelectorAll("[data-sigue]")) b.removeAttribute("data-sigue");
  delete copia.dataset.equipos;
  let html = copia.outerHTML;
  for (const c of cuentas) html = html.split(c).join("CUENTA").split(`${c.slice(0, 4)}…${c.slice(-4)}`).join("CORTA");
  return [html];
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.body.dataset.mundo = "1";
  ponerCaraDelRegistro(null);
});
afterEach(() => {
  for (const p of abiertos.splice(0)) p.detener();
  delete document.body.dataset.mundo;
});

describe("sin la cara nueva", () => {
  it("el registro y su pantalla salen sin un solo dibujo y sin ningún botón marcado", async () => {
    const m = mundo(), p = await abrir(m, "sorteo");
    await m.llega(1, "Los Pumas");
    await hayFilas(p, 1);
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    expect(dibujos(document.body)).toEqual([]);
    expect(sigue(p)).toEqual([]);
    expect(p.raiz.dataset.equipos).toBeUndefined();
  });

  it("no baja si falta el mundo o si el sitio se armó sin la cara nueva", () => {
    const codigo = readFileSync("src/ui/equipos-arranque.ts", "utf8");
    expect(codigo).toContain('import.meta.env.VITE_SITIO_NUEVO === "1" ? cargaOpcional(import("./equipos-vestida"))');
    expect(codigo.match(/import\("\.\/equipos-vestida"\)/g)).toHaveLength(1);
    for (const f of ["src/ui/equipos-sala.ts", "src/ui/pantalla-stand.ts", "src/main.ts"]) expect(readFileSync(f, "utf8"), f).not.toContain("equipos-vestida");
  });

  it("su hoja no toca nada que no esté en el mundo", () => {
    const hoja = readFileSync("src/equipos/equipos-vestida.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const reglas = [...hoja.matchAll(/(?:^|[{}])\s*([^@{}]*(?:\.eq-|\.stp|#eq|#sec-participants|button)[^{}]*)\{/g)];
    expect(reglas.length).toBeGreaterThan(40);
    for (const regla of reglas) for (const parte of partes(regla[1] ?? "")) expect(parte.trim()).toMatch(/^(?::root\S* )?body\[data-mundo\]/);
  });
});

describe("con la cara nueva dice y hace lo mismo", () => {
  /** Cada momento del registro, para mirarlo con ella y sin ella. */
  async function recorrido(cara: CaraDelRegistro | null): Promise<string[]> {
    document.body.innerHTML = "";
    ponerCaraDelRegistro(cara);
    const m = mundo(), visto: string[] = [];
    const anotar = (p: PanelDeEquipos): void => void visto.push(...loQueDice(p.raiz, m.cuentas.values()));
    const cerrado = nuevo(m);
    anotar(cerrado);
    cerrado.raiz.remove();
    const p = await abrir(m, "cupon");
    anotar(p);
    await m.llega(1, "Los Pumas", "aceptado");
    await m.llega(2, "Los pendejos", "aceptado");
    await m.llega(3, "Los Pumas", "cupon");
    await hayFilas(p, 3);
    anotar(p);
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    visto.push(...loQueDice(document.querySelector(".stp") as Element, m.cuentas.values()));
    return visto;
  }
  it("en cada momento, letra por letra y botón por botón", async () => {
    const sin = await recorrido(null), con = await recorrido(vestida);
    expect(sin).toHaveLength(4);
    expect(con).toEqual(sin);
  });
});

describe("cada equipo con su gente", () => {
  it("se ve a cada integrante, escondido para el lector de pantalla, y no se vuelve a armar en cada pintada", async () => {
    ponerCaraDelRegistro(vestida);
    const m = mundo(), p = await abrir(m, "sorteo");
    expect(p.raiz.querySelectorAll(".eqv-esperan > .eqv-p")).toHaveLength(5);
    await m.llega(1, "Los Pumas");
    await hayFilas(p, 1);
    expect(p.raiz.querySelector(".eqv-esperan")).toBeNull();
    const gente = $q(p, ".eq-equipo > .eqv-gente");
    expect(gente.getAttribute("aria-hidden")).toBe("true");
    expect(gente.children).toHaveLength(GENTE.length);
    expect([...gente.children].every((x) => x.querySelector(".fig") !== null)).toBe(true);
    p.pintar();
    expect($q(p, ".eq-equipo > .eqv-gente")).toBe(gente);
  });

  it("la de un equipo para revisar va en sombra: su cara no sale de un nombre que nadie miró", async () => {
    ponerCaraDelRegistro(vestida);
    const m = mundo(), p = await abrir(m, "sorteo");
    await m.llega(1, "Los pendejos");
    await vi.waitFor(() => expect($q(p, "#eq-para-revisar").hidden).toBe(false));
    const gente = $q(p, "#eq-para-revisar .eqv-gente"), enSombra = gente.innerHTML;
    expect(new Set([...gente.children].map((x) => x.innerHTML)).size).toBe(1);
    [...p.raiz.querySelectorAll<HTMLButtonElement>("#eq-para-revisar button")].find((b) => b.textContent === t("eqMostrar"))?.click();
    expect($q(p, "#eq-equipos .eqv-gente").innerHTML).not.toBe(enSombra);
  });

  it("si el mundo se va queda el registro de siempre, y si vuelve se viste otra vez", async () => {
    ponerCaraDelRegistro(vestida);
    const m = mundo(), p = await abrir(m, "sorteo");
    await m.llega(1, "Los Pumas");
    await hayFilas(p, 1);
    delete document.body.dataset.mundo;
    p.pintar();
    expect(dibujos(p.raiz)).toEqual([]);
    expect(sigue(p)).toEqual([]);
    document.body.dataset.mundo = "1";
    p.pintar();
    expect(p.raiz.querySelectorAll(".eqv-gente")).toHaveLength(1);
  });
});

describe("un solo botón en color, el que sigue", () => {
  beforeEach(() => {
    ponerCaraDelRegistro(vestida);
    prepara.mockClear();
  });

  it("de abrir el registro a usar la lista, siempre uno y el que toca", async () => {
    const m = mundo(), cerrado = nuevo(m);
    expect(sigue(cerrado)).toEqual(["eq-abrir"]);
    cerrado.raiz.remove();
    const p = await abrir(m, "sorteo");
    // Nadie se anotó: se muestra el QR en grande.
    expect(sigue(p)).toEqual(["eq-pantalla"]);
    await m.llega(1, "Los Pumas");
    await hayFilas(p, 1);
    expect(sigue(p)).toEqual(["eq-aceptar-todos"]);
    await m.llega(1, "Los Pumas", "sorteo");
    await m.llega(2, "Los Jaguares", "sorteo");
    await hayFilas(p, 2);
    await vi.waitFor(() => expect(sigue(p)).toEqual(["eq-dar"]));
    expect(prepara).not.toHaveBeenCalled();
    m.pagos = [1, 2].map((n) => ({ orden: BigInt(n), hash: `h${n}`, creado: "", de: EVENTO, a: m.cuentas.get(n) ?? "", monto: CUPON_MONTO, nativo: true, memo: memoCupon("feria") }));
    await p.revisar(true);
    expect(sigue(p)).toEqual(["eq-lista"]);
    // Los que van a la lista se dibujan mientras tanto, cada uno con el muñeco que va a tener en el mundo.
    expect(prepara).toHaveBeenLastCalledWith(clavesSinGuardar(["Los Pumas", "Los Jaguares"]));
  });

  it("al volver con todos los cupones dados, la lista: la sala ya lo dice aunque la red todavía no se haya leído", async () => {
    const m = mundo(), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "cupon");
    await hayFilas(p, 1);
    // Con un solo equipo no hay lista para sortear.
    expect(sigue(p)).toEqual(["eq-pantalla"]);
    await m.llega(2, "Los Jaguares", "cupon");
    await hayFilas(p, 2);
    expect(sigue(p)).toEqual(["eq-lista"]);
  });

  it("en un celular y sin equipos, lo que sigue es mandar el enlace", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => undefined }));
    const p = await abrir(mundo({ mandar: async () => "native" }), "cupon");
    expect(sigue(p)).toEqual(["eq-mandar"]);
    vi.unstubAllGlobals();
  });

  it("si la cuenta abierta no es la del evento, primero se entra con ella", async () => {
    const m = mundo({ cuentaDeLaSesion: () => Keypair.random().publicKey(), entrar: () => undefined }), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "aceptado");
    await hayFilas(p, 1);
    await vi.waitFor(() => expect(sigue(p)).toEqual(["eq-entrar"]));
  });

  it("si la red no se pudo leer, lo que sigue es mirarla de nuevo", async () => {
    const m = mundo(), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "aceptado");
    await hayFilas(p, 1);
    m.pagos = null;
    await p.revisar(true);
    expect($q<HTMLButtonElement>(p, "#eq-dar").disabled).toBe(true);
    expect(sigue(p)).toEqual(["eq-revisar"]);
  });

  it("mientras se mandan los cupones ningún botón cambia de lugar, y la lista no se puede tocar: un toque doble cae en el mismo, apagado", async () => {
    let seguir = (): void => undefined;
    const m = mundo({ aprobar: () => new Promise((r) => (seguir = () => r({ tipo: "enviado", hash: "TXHASH" }))) }), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "aceptado");
    // Otro ya tiene su cupón: el botón de la lista está a la vista, al lado.
    await m.llega(2, "Los Jaguares", "cupon");
    await hayFilas(p, 2);
    expect(sigue(p)).toEqual(["eq-dar"]);
    const usar = $q<HTMLButtonElement>(p, "#eq-lista");
    expect([usar.hidden, usar.disabled]).toEqual([false, false]);
    const dando = p.darCupones();
    // En el mismo toque, antes de esperar nada.
    expect($q<HTMLButtonElement>(p, "#eq-dar").disabled).toBe(true);
    expect(sigue(p)).toEqual(["eq-dar"]);
    expect(usar.disabled).toBe(true);
    await vi.waitFor(() => {
      seguir();
      expect($q<HTMLButtonElement>(p, "#eq-revisar").disabled).toBe(false);
    });
    await dando;
  });
});

describe("un toque doble en los otros botones que siguen", () => {
  beforeEach(() => ponerCaraDelRegistro(vestida));

  it("al usar la lista y al revisar, el botón que se tocó queda en su lugar mientras hace lo suyo", async () => {
    const m = mundo(), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "cupon");
    await m.llega(2, "Los Jaguares", "cupon");
    await hayFilas(p, 2);
    expect(sigue(p)).toEqual(["eq-lista"]);
    const usando = p.usarComoLista();
    expect($q<HTMLButtonElement>(p, "#eq-lista").disabled).toBe(true);
    expect(sigue(p)).toEqual(["eq-lista"]);
    await usando;
    m.pagos = null;
    await p.revisar(true);
    expect(sigue(p)).toEqual(["eq-revisar"]);
    const revisando = p.revisar(true);
    expect($q<HTMLButtonElement>(p, "#eq-revisar").disabled).toBe(true);
    expect(sigue(p)).toEqual(["eq-revisar"]);
    await revisando;
  });
});

describe("la pantalla del stand", () => {
  it("un nombre repetido lo dice en su propio renglón: el estado y la gente no pierden su lugar", async () => {
    ponerCaraDelRegistro(vestida);
    const m = mundo(), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "aceptado");
    await m.llega(2, "Los Pumas", "aceptado");
    await hayFilas(p, 2);
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    const repetidas = [...document.querySelectorAll(".stp-equipo[data-repetido]")];
    expect(repetidas.length).toBeGreaterThan(0);
    for (const x of repetidas) {
      expect(x.querySelectorAll(".eqv-pie > .stp-chip")).toHaveLength(1);
      expect(x.querySelector(".eqv-pie + .stp-chip")?.textContent).toBe(t("eqStRepetido"));
    }
  });

  it("cada tarjeta lleva a su gente, y la que no se ve no se dibuja", async () => {
    ponerCaraDelRegistro(vestida);
    const m = mundo(), p = await abrir(m, "cupon");
    await m.llega(1, "Los Pumas", "aceptado");
    await m.llega(2, "Los Jaguares", "cupon");
    await hayFilas(p, 2);
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    const tarjetas = [...document.querySelectorAll(".stp-equipo")];
    expect(tarjetas).toHaveLength(2);
    for (const x of tarjetas) {
      expect(x.querySelectorAll(".eqv-stp-gente > .eqv-p > .fig")).toHaveLength(GENTE.length);
      expect(x.querySelector(".eqv-stp-gente")?.getAttribute("aria-hidden")).toBe("true");
      expect(x.querySelector(".eqv-pie > .stp-chip")?.textContent).toBeTruthy();
    }
  });
});

describe("la entrada", () => {
  it("sabe con los mismos nombres que el registro si se va a ver al abrir la página", () => {
    expect(PIDE_EQUIPOS).toBe(ATAJO_EQUIPOS);
    expect(readFileSync("src/ui/equipos-sala.ts", "utf8")).toContain(`const CLAVE = "${REGISTRO_GUARDADO}";`);
  });

  it("deja de esperar la cara antes de que la herramienta deje de esperar al mundo", () => {
    expect(TOPE_DE_LA_CARA_MS).toBeLessThan(TOPE_DEL_MUNDO_MS);
  });

  it("si la cara no baja se prueba una vez más, y ninguna otra", async () => {
    const baja = vi.fn(async () => ({})), noBaja = vi.fn(async () => undefined);
    await conOtraVuelta(baja, 0);
    await conOtraVuelta(noBaja, 0);
    expect([baja.mock.calls.length, noBaja.mock.calls.length]).toEqual([1, 2]);
    expect([await conOtraVuelta(baja, 0), await conOtraVuelta(noBaja, 0)]).toEqual([true, false]);
  });

  it("la herramienta aparece con el registro ya puesto", () => {
    const codigo = readFileSync("src/main.ts", "utf8").replaceAll("\r\n", "\n");
    expect(codigo).toMatch(/\.finally\(\(\) => losEquipos\)\s+\.finally\(mundoListo\)/);
    expect(codigo).toContain("losEquipos = arrancarEquipos(conMundo)");
  });
});
