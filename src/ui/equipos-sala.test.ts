// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel de equipos de quien organiza, con un DOM de mentira y la red simulada: abrir el registro, aceptar, mirar
 * quién ya sorteó, dar cupones (solo a quien le toca), qué se ve si la cuenta del evento es la de Google y la lista
 * que sale de los cupones.
 */

const h = vi.hoisted(() => ({ app: { frozen: null as unknown }, red: null as "testnet" | "mainnet" | null, oficial: null as boolean | null }));
vi.mock("../state", async (orig) => ({ ...(await orig<typeof import("../state")>()), app: h.app }));
// El modo de la pestaña, que las pruebas de "una sala es del modo en que se abrió" cambian a mano.
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    topeDeGanadores: () => 300,
    get hayModoOficial() {
      return h.oficial ?? real.hayModoOficial;
    },
    network: new Proxy(real.network, { get: (t, k) => (k === "name" && h.red ? h.red : Reflect.get(t, k)) }),
  };
});
vi.mock("./participants", () => ({ setList: () => undefined, listaBloqueada: () => false }));
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { setLang, t } from "../i18n";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { cifrarEquipo, descifrarEquipo } from "../equipos/datos";
import { type Pago } from "../equipos/horizon";
import { CUPON_MONTO, EVENTO_POR_DEFECTO, memoCupon } from "../equipos/modelo";
import type { Aprobacion } from "../equipos/envio";
import type { Mandado } from "./mandar";
import { type DepsDelPanel, crearPanelDeEquipos, depsReales, initEquiposSala } from "./equipos-sala";
import { crearPantallaDelStand } from "./pantalla-stand";
import type { Escucha, EquipoDeSala, Sala } from "../sala/cliente";


const cuenta = (): string => Keypair.random().publicKey();
const EVENTO = cuenta();
const SALA: Sala = { id: "AbCd1234", token: "T".repeat(22), clave: "A".repeat(22), vence: Date.now() + 3_600_000, servicio: "https://s.test" };

const almacenFalso = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage;
};

function pago(id: number, a: string, de = EVENTO, evento = EVENTO_POR_DEFECTO): Pago {
  return { orden: BigInt(id), hash: `hash${id}`, creado: "", de, a, monto: CUPON_MONTO, nativo: true, memo: memoCupon(evento) };
}

interface Mundo {
  deps: DepsDelPanel;
  escucha: () => Escucha;
  pagos: Pago[];
  /** Las cuentas que "ya sortearon" en el contrato. */
  sortearon: Set<string>;
  activas: Map<string, boolean>;
  estados: Array<[number, string]>;
  armadas: string[][];
  aprobacion: { r: Aprobacion };
  lista: string[];
  etiquetas: Map<string, string>[];
  sellada: { si: boolean };
  quitados: number[];
  /** El reloj de la pantalla del stand. */
  ahora: number;
}

function mundo(): Mundo {
  let escucha: Escucha | null = null;
  const m: Mundo = {
    deps: undefined as never,
    escucha: () => escucha as Escucha,
    pagos: [],
    sortearon: new Set(),
    activas: new Map(),
    estados: [],
    armadas: [],
    aprobacion: { r: { tipo: "enviado", hash: "TXHASH" } },
    lista: [],
    etiquetas: [],
    sellada: { si: false },
    quitados: [],
    ahora: new Date(2026, 10, 14, 17, 30, 0).getTime(),
  };
  m.deps = {
    tx: t,
    ahora: () => m.ahora,
    cuentaDeLaSesion: () => null,
    crearSala: async () => SALA,
    cerrarSala: async () => true,
    configurar: async () => true,
    escuchar: ((_s: Sala, e: Escucha) => {
      escucha = e;
      return { parar: () => undefined, consultar: async () => undefined };
    }) as never,
    cambiarEstado: (async (_s: Sala, n: number, estado: string) => {
      m.estados.push([n, estado]);
      return true;
    }) as never,
    quitar: (async (_s: Sala, n: number) => {
      m.quitados.push(n);
      return true;
    }) as never,
    descifrar: descifrarEquipo,
    pagos: async () => [...m.pagos],
    sorteos: async (cs) => ({
      porCuenta: new Map(cs.filter((c) => m.sortearon.has(c)).map((c) => [c, { id: "1", contrato: "C", sellado: 1, prize: "" }])),
      truncado: false,
    }),
    activas: async (cs) => new Map(cs.map((c) => [c, m.activas.get(c) ?? true])),
    leerCuenta: async () => ({ existe: true, secuencia: "10", xlm: 5 }),
    armar: async (p) => {
      m.armadas.push([...p.destinos]);
      return { xdr: "XDR-DE-PRUEBA", destinos: [...p.destinos], memo: memoCupon(p.evento) };
    },
    aprobar: async () => m.aprobacion.r,
    listaCerrada: () => m.sellada.si,
    ponerLista: (texto) => {
      if (m.sellada.si) return false;
      m.lista = texto.split("\n");
      return true;
    },
    ponerEtiquetas: (e) => void m.etiquetas.push(new Map(e)),
    qr: async () => undefined,
    precargarQr: async () => undefined,
    cada: () => () => undefined,
    esperar: async () => undefined,
    almacen: almacenFalso(),
    origen: () => "https://tinkazo.app",
    passphrase: "Test SDF Network ; September 2015",
    verCuenta: (c) => `https://explorador/cuenta/${c}`,
    verTransaccion: (x) => `https://explorador/tx/${x}`,
    portapapeles: async () => true,
    pantalla: (datos) =>
      crearPantallaDelStand({
        tx: t,
        idioma: () => "es",
        datos,
        qr: async () => undefined,
        ahora: () => m.ahora,
        cada: () => () => undefined,
        ventana: () => ({ ancho: 1920, alto: 1080 }),
      }),
  };
  return m;
}

async function equipoLlega(m: Mundo, n: number, cuentaDelEquipo: string, nombre: string, estado = "solicitud", v = n): Promise<void> {
  const d = await cifrarEquipo(SALA.clave, { nombre, integrantes: ["Ana", "Beto"] });
  m.escucha().alEquipo?.({ n, cuenta: cuentaDelEquipo, d, estado, v } satisfies EquipoDeSala);
}

const $q = <T extends HTMLElement>(p: ReturnType<typeof crearPanelDeEquipos>, sel: string): T => p.raiz.querySelector<T>(sel) as T;
const filas = (p: ReturnType<typeof crearPanelDeEquipos>): HTMLElement[] => [...p.raiz.querySelectorAll<HTMLElement>("#eq-equipos > li")];
const espera = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function abrirRegistro(m: Mundo, modo: "sorteo" | "cupon"): Promise<ReturnType<typeof crearPanelDeEquipos>> {
  const p = crearPanelDeEquipos(m.deps);
  document.body.append(p.raiz);
  p.raiz.hidden = false;
  $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
  // El nombre del evento ya no viene puesto: se escribe el de los pagos de prueba.
  $q<HTMLInputElement>(p, "#eq-evento").value = EVENTO_POR_DEFECTO;
  $q<HTMLInputElement>(p, `input[name="eq-modo"][value="${modo}"]`).checked = true;
  $q<HTMLButtonElement>(p, "#eq-abrir").click();
  await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
  return p;
}

afterEach(() => ponerEtiquetas(new Map()));

beforeEach(() => {
  document.body.innerHTML = "";
  h.app.frozen = null;
  h.red = null;
  h.oficial = null;
});

describe("abrir el registro de equipos", () => {
  it("pide una cuenta que sirva antes de abrir nada", async () => {
    const m = mundo();
    const crear = vi.spyOn(m.deps, "crearSala");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = "GMALA";
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrCuenta"));
    expect(crear).not.toHaveBeenCalled();
  });

  it("el nombre del evento no viene puesto con un ejemplo y, por defecto, el modo es con sorteo propio", () => {
    const p = crearPanelDeEquipos(mundo().deps);
    expect($q<HTMLInputElement>(p, "#eq-evento").value).toBe("");
    expect($q<HTMLInputElement>(p, 'input[name="eq-modo"][value="sorteo"]').checked).toBe(true);
  });

  it("abre la sala, la configura con el modo y la cuenta del evento, y muestra el QR", async () => {
    const m = mundo();
    const configurar = vi.spyOn(m.deps, "configurar");
    const p = await abrirRegistro(m, "sorteo");
    expect(configurar).toHaveBeenCalledWith(SALA, { modo: "sorteo", evento: EVENTO_POR_DEFECTO, cuenta: EVENTO });
    expect($q(p, "#eq-config").hidden).toBe(true);
    expect($q(p, "#eq-cuenta-n").textContent).toBe(t("eqVacia"));
    expect(JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}").config.modo).toBe("sorteo");
  });

  it("si la sala no guarda la configuración, se cierra y se dice", async () => {
    const m = mundo();
    m.deps.configurar = async () => false;
    const cerrar = vi.spyOn(m.deps, "cerrarSala");
    const p = crearPanelDeEquipos(m.deps);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-error").textContent).toBe(t("eqErrConfigurar")));
    expect(cerrar).toHaveBeenCalled();
    expect($q(p, "#eq-sala").hidden).toBe(true);
  });
});

describe("los equipos que se anotan", () => {
  it("aparecen con su nombre, sus integrantes y la cuenta acortada; el nombre va como texto, nunca como HTML", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const g = cuenta();
    await equipoLlega(m, 1, g, "<img src=x onerror=alert(1)>Cóndores");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    const fila = filas(p)[0] as HTMLElement;
    expect(fila.querySelector(".eq-nombre")?.textContent).toContain("Cóndores");
    expect(fila.querySelector("img")).toBeNull();
    expect(fila.textContent).toContain("Ana, Beto");
    expect(fila.querySelector(".eq-cuenta")?.textContent).toBe(`${g.slice(0, 4)}…${g.slice(-4)}`);
    expect(fila.dataset.estado).toBe("solicitud");
    expect($q(p, "#eq-cuenta-n").textContent).toBe(t("eqCuenta1"));
  });

  it("lo que no se puede leer (otra clave) no se muestra y se saca de la sala", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    m.escucha().alEquipo?.({ n: 7, cuenta: cuenta(), d: "AAAA", estado: "solicitud", v: 1 });
    await vi.waitFor(() => expect(m.quitados).toEqual([7]));
    expect(filas(p)).toHaveLength(0);
  });

  it("un nombre con una palabra fea queda para revisar, y no sale hasta que quien organiza lo deja", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "Los pendejos");
    await vi.waitFor(() => expect($q(p, "#eq-para-revisar").hidden).toBe(false));
    expect(filas(p)).toHaveLength(0);
    expect($q(p, "#eq-para-revisar-lista").textContent).not.toContain("pendejos");
    ($q(p, "#eq-para-revisar-lista button") as HTMLButtonElement).click();
    expect(filas(p)).toHaveLength(1);
    expect(filas(p)[0]?.textContent).toContain("Los pendejos");
  });

  it("quien organiza acepta un equipo y la sala lo guarda", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "Cóndores");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    const aceptar = [...(filas(p)[0] as HTMLElement).querySelectorAll("button")].find((b) => b.textContent === t("eqAceptar")) as HTMLButtonElement;
    aceptar.click();
    await vi.waitFor(() => expect(m.estados).toContainEqual([1, "aceptado"]));
    await vi.waitFor(() => expect(filas(p)[0]?.dataset.estado).toBe("aceptado"));
  });

  it("'Aceptar a todos' acepta a todos los que esperan, y es la acción que se marca", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "Uno");
    await equipoLlega(m, 2, cuenta(), "Dos");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    const todos = $q<HTMLButtonElement>(p, "#eq-aceptar-todos");
    expect(todos.hidden).toBe(false);
    expect(todos.textContent).toBe(t("eqAceptarTodos").replace("{n}", "2"));
    expect(todos.dataset.sugerida).toBe("1");
    expect($q<HTMLButtonElement>(p, "#eq-dar").dataset.sugerida).toBe("");
    todos.click();
    await vi.waitFor(() => expect(m.estados.filter(([, e]) => e === "aceptado")).toHaveLength(2));
  });

  it("un equipo quitado desde otra pantalla desaparece", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "Uno");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.escucha().alEquipoQuitado?.(1);
    expect(filas(p)).toHaveLength(0);
  });
});

describe("con sorteo propio: el cupón solo va a quien ya sorteó", () => {
  it("marca 'ya sorteó' a los aceptados que sellaron un sorteo con su cuenta y le avisa a la sala", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const a = cuenta();
    const b = cuenta();
    const c = cuenta();
    await equipoLlega(m, 1, a, "Sí sorteó", "aceptado");
    await equipoLlega(m, 2, b, "No sorteó", "aceptado");
    await equipoLlega(m, 3, c, "Sorteó pero sin aceptar", "solicitud");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    m.sortearon = new Set([a, c]);
    await p.revisar(true);
    const estado = (n: number): string | undefined => filas(p).find((f) => f.dataset.n === String(n))?.dataset.estado;
    expect(estado(1)).toBe("sorteo");
    expect(estado(2)).toBe("aceptado");
    expect(estado(3)).toBe("solicitud");
    expect(m.estados).toContainEqual([1, "sorteo"]);
    expect(m.estados.find(([n]) => n === 2)).toBeUndefined();
    expect(m.estados.find(([n]) => n === 3)).toBeUndefined();
    expect($q<HTMLButtonElement>(p, "#eq-dar").textContent).toBe(t("eqDarCupones").replace("{n}", "1"));
  });

  it("'Dar cupones' arma UNA transacción solo con los que cumplen", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const a = cuenta();
    const b = cuenta();
    await equipoLlega(m, 1, a, "Sí sorteó", "aceptado");
    await equipoLlega(m, 2, b, "No sorteó", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.sortearon = new Set([a]);
    // La red muestra el cupón en cuanto se manda.
    m.deps.aprobar = async () => {
      m.pagos.push(pago(100, a));
      return { tipo: "enviado", hash: "TXHASH" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[a]]);
    expect(filas(p).find((f) => f.dataset.n === "1")?.dataset.estado).toBe("cupon");
    expect(filas(p).find((f) => f.dataset.n === "2")?.dataset.estado).toBe("aceptado");
    expect($q(p, "#eq-progreso").textContent).toContain(t("eqCuponesListos").replace("{n}", "1"));
    expect($q<HTMLAnchorElement>(p, "#eq-progreso a").href).toBe("https://explorador/tx/TXHASH");
    expect(m.estados).toContainEqual([1, "cupon"]);
  });

  it("si nadie cumple, no arma nada y lo dice", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "No sorteó", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqSinQuienDar"));
  });

  it("si todos ya tienen su cupón, lo dice así y no que no hay a quién darle", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    const b = cuenta();
    await equipoLlega(m, 1, a, "Primeros", "aceptado");
    await equipoLlega(m, 2, b, "Segundos", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    // Los dos ya recibieron el suyo: la red lo muestra y la pantalla lo sube a la sala.
    m.pagos.push(pago(10, a), pago(20, b));
    await p.revisar(true);
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqTodosConCupon"));
  });

  it("una cuenta que todavía no existe en la red no recibe el cupón y se avisa, sin fallar", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const viva = cuenta();
    const nueva = cuenta();
    m.activas.set(nueva, false);
    await equipoLlega(m, 1, viva, "Activa", "aceptado");
    await equipoLlega(m, 2, nueva, "Nueva", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.sortearon = new Set([viva, nueva]);
    await p.revisar(true);
    const fila = filas(p).find((f) => f.dataset.n === "2") as HTMLElement;
    expect(fila.textContent).toContain(t("eqInactiva"));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(5, viva));
      return { tipo: "enviado", hash: "H" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[viva]]);
  });

  it("un equipo que corrige su cuenta vuelve a preguntar si la nueva existe y no entra a la tanda si no existe", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const viva = cuenta();
    const vieja = cuenta();
    const nueva = cuenta();
    m.activas.set(nueva, false);
    await equipoLlega(m, 1, viva, "Activa", "aceptado");
    await equipoLlega(m, 2, vieja, "Corregida", "aceptado", 2);
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.sortearon = new Set([viva, vieja, nueva]);
    await p.revisar(true);
    const fila = (): HTMLElement => filas(p).find((f) => f.dataset.n === "2") as HTMLElement;
    expect(fila().textContent).not.toContain(t("eqInactiva"));
    // El mismo celular corrige la cuenta: la fila es la misma y la cuenta nueva todavía no existe en la red.
    await equipoLlega(m, 2, nueva, "Corregida", "aceptado", 3);
    await vi.waitFor(() => expect(fila().textContent).toContain(t("eqInactiva")));
    await p.revisar(true);
    m.deps.aprobar = async () => {
      m.pagos.push(pago(5, viva));
      return { tipo: "enviado", hash: "H" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[viva]]);
  });

  it("un equipo que no cambia de cuenta conserva lo que ya se sabía de ella", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const g = cuenta();
    m.activas.set(g, false);
    const preguntas: string[][] = [];
    m.deps.activas = async (cs) => {
      preguntas.push([...cs]);
      return new Map(cs.map((c) => [c, m.activas.get(c) ?? true] as [string, boolean]));
    };
    await equipoLlega(m, 1, g, "Los Cóndores", "aceptado", 1);
    await vi.waitFor(() => expect(filas(p)[0]?.textContent).toContain(t("eqInactiva")));
    const antes = preguntas.length;
    // Solo cambia el nombre: la cuenta es la misma y no hace falta volver a preguntar por ella.
    await equipoLlega(m, 1, g, "Los Cóndores del Sur", "aceptado", 2);
    await vi.waitFor(() => expect(filas(p)[0]?.textContent).toContain("Los Cóndores del Sur"));
    expect(filas(p)[0]?.textContent).toContain(t("eqInactiva"));
    expect(preguntas.length).toBe(antes);
  });

  it("una cuenta mal escrita se deja afuera, se dice cuál es y los demás reciben su cupón", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const buena1 = cuenta();
    const buena2 = cuenta();
    const g = cuenta();
    // La última letra cambiada: tiene la forma de una cuenta, pero Stellar la rechazaría y tiraría abajo toda la tanda.
    const mala = `${g.slice(0, 55)}${g[55] === "A" ? "B" : "A"}`;
    await equipoLlega(m, 1, buena1, "Los Cóndores", "aceptado");
    await equipoLlega(m, 2, mala, "Los Pumas", "aceptado");
    await equipoLlega(m, 3, buena2, "Los Halcones", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    // La mala se marca en la lista antes de dar los cupones, para poder quitarla.
    expect(filas(p).find((f) => f.dataset.n === "2")?.textContent).toContain(t("eqCuentaMala"));
    expect(filas(p).find((f) => f.dataset.n === "1")?.textContent).not.toContain(t("eqCuentaMala"));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, buena1), pago(2, buena2));
      return { tipo: "enviado", hash: "TXHASH" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[buena1, buena2]]);
    expect(m.estados).toContainEqual([1, "cupon"]);
    expect(m.estados).toContainEqual([3, "cupon"]);
    expect(m.estados.find(([n]) => n === 2)).toBeUndefined();
    const nota = $q(p, "#eq-progreso").textContent ?? "";
    expect(nota).toContain(t("eqCuponesListos").replace("{n}", "2"));
    expect(nota).toContain("Los Pumas");
    expect($q(p, "#eq-error").hidden).toBe(true);
  });

  it("si solo queda una cuenta mala, no se arma nada y se dice cuál es, no «sin conexión»", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const g = cuenta();
    await equipoLlega(m, 1, `${g.slice(0, 55)}${g[55] === "A" ? "B" : "A"}`, "Los Pumas", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toContain("Los Pumas");
    expect($q(p, "#eq-error").textContent).not.toBe(t("eqErrRed"));
  });

  it("con una cuenta mal copiada y otra sin activar, se dicen las dos notas, en la lista y al dar los cupones", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const g = cuenta();
    const nueva = cuenta();
    m.activas.set(nueva, false);
    await equipoLlega(m, 1, `${g.slice(0, 55)}${g[55] === "A" ? "B" : "A"}`, "Los Pumas", "aceptado");
    await equipoLlega(m, 2, nueva, "Los Halcones", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    await p.revisar(true);
    const nota = $q(p, "#eq-progreso").textContent ?? "";
    expect(nota).toContain("Los Pumas");
    expect(nota).toContain(t("eqNoActivas").replace("{n}", "1"));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    const error = $q(p, "#eq-error").textContent ?? "";
    expect(error).toContain("Los Pumas");
    expect(error).toContain(t("eqNoActivas").replace("{n}", "1"));
  });

  it("un equipo que se anotó sin cuenta se ve con lo que le falta, sin preguntar a la red por él, y al dar los cupones se dice quién espera su cuenta (issue 575)", async () => {
    const m = mundo();
    const preguntadas: string[] = [];
    const activas = m.deps.activas;
    m.deps.activas = async (cs) => {
      preguntadas.push(...cs);
      return activas(cs);
    };
    const p = await abrirRegistro(m, "cupon");
    const buena = cuenta();
    const sin = `pendiente-${"b".repeat(22)}`;
    await equipoLlega(m, 1, buena, "Los Cóndores", "aceptado");
    await equipoLlega(m, 2, sin, "Las Wawas", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    const fila2 = filas(p).find((f) => f.dataset.n === "2") as HTMLElement;
    expect(fila2.textContent).toContain(t("eqSinCuentaFila"));
    expect(fila2.textContent).not.toContain(t("eqCuentaMala"));
    expect(fila2.querySelector("a.eq-cuenta")).toBeNull();
    await p.revisar(true);
    expect(preguntadas).not.toContain(sin);
    expect($q(p, "#eq-progreso").textContent ?? "").toContain("Las Wawas");
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, buena));
      return { tipo: "enviado", hash: "TXHASH" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[buena]]);
    const nota = $q(p, "#eq-progreso").textContent ?? "";
    expect(nota).toContain(t("eqCuponesListos").replace("{n}", "1"));
    expect(nota).toContain(t("eqSinCuentaNota").replace("{quienes}", "Las Wawas"));
  });

  it("si el único que queda espera su cuenta, no se arma nada y se dice que le falta la cuenta", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, `pendiente-${"c".repeat(22)}`, "Las Wawas", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqSinCuentaNota").replace("{quienes}", "Las Wawas"));
  });

  it("un error que no es de conexión no se muestra como «No hay conexión»", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.deps.armar = async () => {
      throw new Error("destination is invalid");
    };
    await p.darCupones();
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrInesperado"));
    // Un fallo de conexión de verdad sí.
    m.deps.armar = async () => {
      throw new TypeError("Failed to fetch");
    };
    await p.darCupones();
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrRed"));
  });

  it("si la lectura de los sorteos falla, no se afirma nada: se avisa y nadie recibe el cupón", async () => {
    const m = mundo();
    m.deps.sorteos = async () => null;
    const p = await abrirRegistro(m, "sorteo");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.revisar(true);
    expect($q(p, "#eq-error").textContent).toBe(t("eqSorteosNoLeidos"));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
  });
});

describe("el modo de reserva: cupón gratis", () => {
  it("a todos los anotados, sin pedir ningún sorteo", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    const b = cuenta();
    // En este modo la sala los deja directamente 'aceptado'.
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await equipoLlega(m, 2, b, "Dos", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    expect($q<HTMLButtonElement>(p, "#eq-aceptar-todos").hidden).toBe(true);
    expect(filas(p)[0]?.textContent).toContain(t("eqEstAnotado"));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, a), pago(2, b));
      return { tipo: "enviado", hash: "H" };
    };
    await p.darCupones();
    expect(m.armadas).toEqual([[a, b]]);
    expect(filas(p).map((f) => f.dataset.estado)).toEqual(["cupon", "cupon"]);
  });
});

describe("aprobar los cupones", () => {
  it("nunca aparece un código para pegar en otra herramienta", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    for (const motivo of ["sin-billetera", "otra-cuenta", "con-google"] as const) {
      m.aprobacion.r = { tipo: "fallo", motivo };
      await p.darCupones();
      expect(p.raiz.querySelector("textarea, #eq-xdr, a[href*='lab.stellar.org']")).toBeNull();
      expect(p.raiz.textContent).not.toMatch(/Stellar Lab|c[oó]digo|llave/i);
    }
  });

  it("si la red no la acepta, dice por qué", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.aprobacion.r = { tipo: "fallo", motivo: "sin-saldo" };
    await p.darCupones();
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrSinSaldo"));
    expect($q<HTMLButtonElement>(p, "#eq-dar").disabled).toBe(false);
  });

  it("si la cuenta del evento no existe en la red, no arma nada", async () => {
    const m = mundo();
    m.deps.leerCuenta = async () => ({ existe: false });
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrCuentaEvento"));
  });

  it("con más de 100 equipos manda la primera tanda y avisa cuántos quedan", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const todas = Array.from({ length: 103 }, cuenta);
    // Nombres sin números: el filtro de palabras deshace las cifras por letras, y alguno de "Equipo 87" podría quedar para revisar.
    const letra = (k: number): string => String.fromCharCode(97 + (k % 26));
    for (const [i, c] of todas.entries()) await equipoLlega(m, i + 1, c, `Equipo ${letra(i)}${letra(Math.floor(i / 26) + 11)}`, "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(103));
    m.deps.aprobar = async () => {
      todas.slice(0, 100).forEach((c, i) => m.pagos.push(pago(i + 1, c)));
      return { tipo: "enviado", hash: "H" };
    };
    await p.darCupones();
    expect(m.armadas[0]).toHaveLength(100);
    expect($q(p, "#eq-progreso").textContent).toContain(t("eqCuponesTanda").replace("{n}", "100").replace("{m}", "3"));
  });
});

describe("la lista que se sella sale de los cupones", () => {
  async function conCupones(m: Mundo): Promise<{ p: ReturnType<typeof crearPanelDeEquipos>; a: string; b: string; c: string }> {
    const p = await abrirRegistro(m, "cupon");
    const [a, b, c] = [cuenta(), cuenta(), cuenta()] as [string, string, string];
    await equipoLlega(m, 1, a, "Primeros en anotarse", "aceptado");
    await equipoLlega(m, 2, b, "Segundos", "aceptado");
    await equipoLlega(m, 3, c, "Sin cupón", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    // El cupón llegó primero a los segundos.
    m.pagos.push(pago(10, b), pago(20, a));
    await p.revisar(true);
    return { p, a, b, c };
  }

  it("las cuentas, una por línea, en el orden en que recibieron el cupón; el nombre queda como etiqueta", async () => {
    const m = mundo();
    const { p, a, b } = await conCupones(m);
    const boton = $q<HTMLButtonElement>(p, "#eq-lista");
    expect(boton.hidden).toBe(false);
    let cerrar = 0;
    const contar = (): void => void cerrar++;
    document.addEventListener("tinkazo:lista-de-equipos", contar);
    boton.click();
    document.removeEventListener("tinkazo:lista-de-equipos", contar);
    expect(m.lista).toEqual([b, a]);
    // Con todos los equipos con cupón adentro no hay nada más que decir: el panel se cierra y lo que sigue está en la ficha.
    expect(cerrar).toBe(1);
    expect([...(m.etiquetas[0]?.entries() ?? [])]).toEqual([
      [b, "Segundos"],
      [a, "Primeros en anotarse"],
    ]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqListaPuesta").replace("{n}", "2"));
  });

  it("con la lectura de la red en curso, espera a que termine y recién arma la lista", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const [a, b] = [cuenta(), cuenta()] as [string, string];
    await equipoLlega(m, 1, a, "Primeros", "aceptado");
    await equipoLlega(m, 2, b, "Segundos", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    // La lectura de los pagos tarda: un toque en «Usar los equipos con cupón como lista» no puede decir «hacen falta dos».
    let soltar: (x: Pago[]) => void = () => undefined;
    m.deps.pagos = () => new Promise<Pago[]>((r) => (soltar = r));
    const lectura = p.revisar(true);
    const lista = p.usarComoLista();
    expect(m.lista).toEqual([]);
    expect($q(p, "#eq-error").textContent).not.toBe(t("eqListaPocos"));
    soltar([pago(10, a), pago(20, b)]);
    await lectura;
    await lista;
    expect(m.lista).toEqual([a, b]);
  });

  it("el botón de la lista sale con los pagos, sin esperar a los sorteos que tardan", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const [a, b] = [cuenta(), cuenta()] as [string, string];
    await equipoLlega(m, 1, a, "Primeros", "aceptado");
    await equipoLlega(m, 2, b, "Segundos", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.pagos.push(pago(10, a), pago(20, b));
    // Los sorteos tardan: la lectura queda en curso.
    let soltar: (x: Awaited<ReturnType<DepsDelPanel["sorteos"]>>) => void = () => undefined;
    m.deps.sorteos = () => new Promise((r) => (soltar = r));
    const lectura = p.revisar(true);
    // Los cupones ya están a la vista: el botón no espera a los sorteos.
    await vi.waitFor(() => expect($q<HTMLButtonElement>(p, "#eq-lista").hidden).toBe(false));
    soltar({ porCuenta: new Map(), truncado: false });
    await lectura;
    // Y la lista sale igual, en el orden en que llegaron los cupones.
    $q<HTMLButtonElement>(p, "#eq-lista").click();
    expect(m.lista).toEqual([a, b]);
  });

  it("tras recargar, el botón se ve enseguida si la sala ya dice que hay cupones", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    // La red tarda, pero la sala ya trae el punto: se recargó con los cupones repartidos.
    m.deps.pagos = () => new Promise<Pago[]>(() => undefined);
    await equipoLlega(m, 1, cuenta(), "Primeros", "cupon");
    await equipoLlega(m, 2, cuenta(), "Segundos", "cupon");
    await vi.waitFor(() => expect($q(p, "#eq-cuenta-n").textContent).toContain("2"));
    expect($q<HTMLButtonElement>(p, "#eq-lista").hidden).toBe(false);
    p.detener();
  });

  it("un equipo que entra después de la foto de cuentas entra a la lista si su pago ya viene en la respuesta", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const [a, b, c] = [cuenta(), cuenta(), cuenta()] as [string, string, string];
    await equipoLlega(m, 1, a, "Primeros", "cupon");
    await equipoLlega(m, 2, b, "Segundos", "cupon");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    // La lectura sale con la foto de A y B; C entra al panel mientras la red contesta, y su pago ya viene en esa respuesta.
    let soltar: (x: Pago[]) => void = () => undefined;
    m.deps.pagos = () => new Promise<Pago[]>((r) => (soltar = r));
    const lectura = p.revisar(true);
    await equipoLlega(m, 3, c, "Terceros", "cupon");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    soltar([pago(10, a), pago(20, b), pago(30, c)]);
    await lectura;
    $q<HTMLButtonElement>(p, "#eq-lista").click();
    await vi.waitFor(() => expect(m.lista).toEqual([a, b, c]));
  });

  it("un equipo que entra después de la última lectura terminada hace leer de nuevo antes de armar la lista, y el botón muestra que trabaja", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const [a, b, c] = [cuenta(), cuenta(), cuenta()] as [string, string, string];
    await equipoLlega(m, 1, a, "Primeros", "cupon");
    await equipoLlega(m, 2, b, "Segundos", "cupon");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.pagos.push(pago(10, a), pago(20, b), pago(30, c));
    await p.revisar(true);
    // C entra después de esa lectura, con su cupón ya en la red.
    await equipoLlega(m, 3, c, "Terceros", "cupon");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    let soltar: (x: Pago[]) => void = () => undefined;
    let lecturas = 0;
    m.deps.pagos = () => {
      lecturas++;
      return new Promise<Pago[]>((r) => (soltar = r));
    };
    const boton = $q<HTMLButtonElement>(p, "#eq-lista");
    boton.click();
    await vi.waitFor(() => expect(lecturas).toBe(1));
    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toBe(t("eqRevisando"));
    // Un segundo toque mientras espera no lanza otra lectura.
    boton.click();
    void p.usarComoLista();
    expect(lecturas).toBe(1);
    soltar([pago(10, a), pago(20, b), pago(30, c)]);
    await vi.waitFor(() => expect(m.lista).toEqual([a, b, c]));
    expect(boton.disabled).toBe(false);
    expect(boton.textContent).toBe(t("eqUsarLista"));
  });

  it("un equipo que figura con cupón en la sala pero no se lee en la red no entra a la lista, y eso se avisa", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const [a, b, c] = [cuenta(), cuenta(), cuenta()] as [string, string, string];
    await equipoLlega(m, 1, a, "Primeros", "cupon");
    await equipoLlega(m, 2, b, "Segundos", "cupon");
    await equipoLlega(m, 3, c, "Terceros", "cupon");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(3));
    // De C no hay pago en la red: nunca entra solo por lo que dice la sala.
    m.pagos.push(pago(10, a), pago(20, b));
    // El panel no se cierra: el aviso de quién quedó afuera se escribe adentro y tiene que quedar a la vista.
    let cerrar = 0;
    const contar = (): void => void cerrar++;
    document.addEventListener("tinkazo:lista-de-equipos", contar);
    try {
      await p.usarComoLista();
    } finally {
      document.removeEventListener("tinkazo:lista-de-equipos", contar);
    }
    expect(m.lista).toEqual([a, b]);
    expect(m.lista).not.toContain(c);
    expect(cerrar).toBe(0);
    expect($q(p, "#eq-error").textContent).toContain(t("eqListaPuesta").replace("{n}", "2"));
    expect($q(p, "#eq-error").textContent).toContain(t("eqListaSinConfirmar1"));
    expect($q(p, "#eq-error").closest("[hidden]")).toBeNull();
  });

  it("las etiquetas se ponen antes que la lista: el resumen de Sellar, en la pantalla, dice equipos desde la primera vez", async () => {
    // La herramienta de verdad: el index.html real y participants.ts real, y el panel entrega la lista y las etiquetas
    // con la misma conexión que depsReales. Lo que se lee es #sellar-resumen después de usarComoLista.
    const real = await vi.importActual<typeof import("./participants")>("./participants");
    const ganadores = await import("./ganadores");
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "index.html"), "utf8"), "text/html").body.innerHTML;
    setLang("es");
    real.bindParticipants();
    ganadores.montarGanadores();
    const m = mundo();
    const { p, a, b } = await conCupones(m);
    m.deps.ponerEtiquetas = (e) => ponerEtiquetas(e);
    m.deps.listaCerrada = () => real.listaBloqueada();
    m.deps.ponerLista = (texto) => {
      if (real.listaBloqueada()) return false;
      real.setList(texto);
      return true;
    };
    await p.usarComoLista();
    expect((document.getElementById("ta") as HTMLTextAreaElement).value).toBe([b, a].join("\n"));
    const resumen = document.getElementById("sellar-resumen") as HTMLElement;
    expect(resumen.style.display).toBe("");
    expect(resumen.textContent).toContain("2 equipos, 1 ganador");
    expect(resumen.textContent).not.toContain("personas");
    expect(document.getElementById("lista-cuenta")?.textContent).toBe("2 equipos");
  });

  it("con la lista sellada tampoco se tocan las etiquetas: los nombres de la lista sellada no cambian", async () => {
    const m = mundo();
    const { p } = await conCupones(m);
    m.sellada.si = true;
    await p.usarComoLista();
    expect(m.etiquetas).toEqual([]);
    expect(m.lista).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqListaSellada"));
  });

  it("con la lista ya sellada no se cambia y se explica", async () => {
    const m = mundo();
    const { p } = await conCupones(m);
    m.sellada.si = true;
    $q<HTMLButtonElement>(p, "#eq-lista").click();
    expect(m.lista).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqListaSellada"));
  });

  it("si los pagos no se pudieron leer, ni da cupones ni arma la lista con lo que ya conocía, y lo dice", async () => {
    const m = mundo();
    const { p, c } = await conCupones(m);
    // Horizon deja de contestar: lo que se sabía de antes puede estar incompleto.
    m.deps.pagos = async () => null;
    await p.revisar(true);
    expect($q(p, "#eq-error").textContent).toBe(t("eqPagosNoLeidos"));
    expect($q<HTMLButtonElement>(p, "#eq-dar").disabled).toBe(true);
    expect($q<HTMLButtonElement>(p, "#eq-lista").disabled).toBe(true);
    // Aunque se llame igual (un toque que llegó antes de pintar): ni la lista ni el cupón para `c`.
    await p.usarComoLista();
    expect(m.lista).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqPagosNoLeidos"));
    await p.darCupones();
    expect(m.armadas).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqPagosNoLeidos"));
    // Cuando la red vuelve a contestar, todo vuelve.
    m.deps.pagos = async () => [...m.pagos];
    await p.revisar(true);
    expect($q<HTMLButtonElement>(p, "#eq-lista").disabled).toBe(false);
    await p.darCupones();
    expect(m.armadas).toEqual([[c]]);
  });

  it("con tantos pagos que no se leen en una vuelta, sigue leyendo enseguida y mientras tanto no deja armar la lista", async () => {
    const m = mundo();
    const { p, a, b } = await conCupones(m);
    let pendientes = 2;
    m.deps.pagos = async () => (pendientes > 0 ? null : [...m.pagos]);
    m.deps.pagosPendientes = () => pendientes > 0;
    const esperas: number[] = [];
    let seguir: () => void = () => undefined;
    m.deps.esperar = (ms) => {
      esperas.push(ms);
      return new Promise<void>((r) => (seguir = r));
    };
    await p.revisar(true);
    expect($q(p, "#eq-error").textContent).toBe(t("eqPagosLeyendo"));
    expect($q<HTMLButtonElement>(p, "#eq-lista").disabled).toBe(true);
    await p.usarComoLista();
    expect(m.lista).toEqual([]);
    // La próxima vuelta no espera la revisión periódica (20 s).
    expect(esperas).toHaveLength(1);
    expect(esperas[0]).toBeLessThan(20_000);
    pendientes = 1;
    seguir();
    await vi.waitFor(() => expect(esperas).toHaveLength(2));
    pendientes = 0;
    seguir();
    await vi.waitFor(() => expect($q<HTMLButtonElement>(p, "#eq-lista").disabled).toBe(false));
    expect($q(p, "#eq-error").hidden).toBe(true);
    expect(esperas).toHaveLength(2);
    await p.usarComoLista();
    expect(m.lista).toEqual([b, a]);
  });

  it("con menos de dos equipos con cupón no arma la lista", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    await equipoLlega(m, 1, a, "Solo", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.pagos.push(pago(1, a));
    await p.revisar(true);
    $q<HTMLButtonElement>(p, "#eq-lista").click();
    expect(m.lista).toEqual([]);
    expect($q(p, "#eq-error").textContent).toBe(t("eqListaPocos"));
  });

  it("la lista ocupa buena parte del alto: con 26 equipos se trabaja sin una caja de dos", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/equipos/equipos.css", "utf8");
    const regla = /\.eq-equipos\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(Number(/max-height:\s*([\d.]+)vh/.exec(regla)?.[1] ?? 0)).toBeGreaterThanOrEqual(60);
  });
});

describe("las lecturas que quedan esperando", () => {
  it("si los pagos fallan, las de sorteos y cuentas no quedan sin nadie que las atienda", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const g = cuenta();
    m.activas.set(g, false);
    await equipoLlega(m, 1, g, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.deps.pagos = async () => {
      throw new Error("pagos caídos");
    };
    m.deps.sorteos = async () => {
      throw new Error("sorteos caídos");
    };
    m.deps.activas = async () => {
      throw new Error("cuentas caídas");
    };
    await expect(p.revisar(true)).rejects.toThrow("pagos caídos");
    // Si alguna de las que esperaban quedara sin destino, la prueba terminaría con un rechazo sin atrapar.
    await espera(20);
  });

  it("una lectura de cuentas de la sala anterior no escribe sobre la sala nueva", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const g = cuenta();
    let soltarVieja: () => void = () => undefined;
    m.deps.activas = () =>
      new Promise<Map<string, boolean | null>>((r) => {
        soltarVieja = () => r(new Map([[g, true]]));
      });
    await equipoLlega(m, 1, g, "Los Cóndores", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    $q<HTMLButtonElement>(p, "#eq-cerrar").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(true));
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    m.activas.set(g, false);
    m.deps.activas = async (cs) => new Map(cs.map((c) => [c, m.activas.get(c) ?? true] as [string, boolean]));
    await equipoLlega(m, 1, g, "Los Cóndores", "aceptado");
    await vi.waitFor(() => expect(filas(p)[0]?.textContent).toContain(t("eqInactiva")));
    // La lectura vieja recién contesta, diciendo que la cuenta sí está activa: no vale para esta sala.
    soltarVieja();
    await espera(20);
    expect(filas(p)[0]?.textContent).toContain(t("eqInactiva"));
  });
});

describe("cerrar y retomar", () => {
  it("cerrar el registro lo borra y vuelve a la configuración", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    $q<HTMLButtonElement>(p, "#eq-cerrar").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(true));
    expect($q(p, "#eq-config").hidden).toBe(false);
    expect(m.deps.almacen.getItem("tinkazo.equipos.sala")).toBeNull();
    expect($q(p, "#eq-error").textContent).toBe(t("eqCerradaMsg"));
  });

  it("si se recarga la pantalla, el registro sigue donde estaba", async () => {
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    expect($q(otra, "#eq-sala").hidden).toBe(false);
    expect($q(otra, "#eq-config").hidden).toBe(true);
  });
});

describe("la sala es del modo en que se abrió", () => {
  const CLAVE = "tinkazo.equipos.sala";

  it("la sala guardada lleva su modo", async () => {
    h.red = "testnet";
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    expect(JSON.parse(m.deps.almacen.getItem(CLAVE) ?? "{}").red).toBe("testnet");
  });

  it("al cambiar de modo y recargar, la sala del otro modo no se retoma y se borra", async () => {
    h.red = "testnet";
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    expect(m.deps.almacen.getItem(CLAVE)).not.toBeNull();
    // Pasa a Oficial: la pestaña recarga en el otro modo con la misma memoria de la pestaña.
    h.red = "mainnet";
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    expect($q(otra, "#eq-sala").hidden).toBe(true);
    expect($q(otra, "#eq-config").hidden).toBe(false);
    expect(m.deps.almacen.getItem(CLAVE)).toBeNull();
  });

  it("y a la inversa: la sala de Oficial no se retoma en Prueba", async () => {
    h.red = "mainnet";
    const m = mundo();
    await abrirRegistro(m, "cupon");
    h.red = "testnet";
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    expect($q(otra, "#eq-sala").hidden).toBe(true);
    expect(m.deps.almacen.getItem(CLAVE)).toBeNull();
  });

  it("el enlace que se copia lleva el modo de la sala solo cuando existe el modo Oficial", async () => {
    const copiados: string[] = [];
    for (const [oficial, red, esperado] of [
      [true, "testnet", "prueba"],
      [true, "mainnet", "oficial"],
      [false, "testnet", null],
    ] as const) {
      h.red = red;
      h.oficial = oficial;
      const m = mundo();
      m.deps.portapapeles = async (x: string) => {
        copiados.push(x);
        return true;
      };
      const p = await abrirRegistro(m, "sorteo");
      $q<HTMLButtonElement>(p, "#eq-copiar").click();
      await vi.waitFor(() => expect(copiados.length).toBeGreaterThan(0));
      expect(new URL(copiados.pop() as string).searchParams.get("red")).toBe(esperado);
      document.body.innerHTML = "";
    }
  });

  it("en el mismo modo, la sala se retoma", async () => {
    h.red = "mainnet";
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    expect($q(otra, "#eq-sala").hidden).toBe(false);
  });

  it("una sala guardada sin modo es de Prueba: sigue retomándose en Prueba y no pasa a Oficial", async () => {
    h.red = "testnet";
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    const vieja = JSON.parse(m.deps.almacen.getItem(CLAVE) ?? "{}");
    delete vieja.red;
    m.deps.almacen.setItem(CLAVE, JSON.stringify(vieja));
    document.body.innerHTML = "";
    expect($q(crearPanelDeEquipos(m.deps), "#eq-sala").hidden).toBe(false);
    h.red = "mainnet";
    document.body.innerHTML = "";
    expect($q(crearPanelDeEquipos(m.deps), "#eq-sala").hidden).toBe(true);
    expect(m.deps.almacen.getItem(CLAVE)).toBeNull();
  });
});

describe("la bandera", () => {
  const armarPagina = (): void => {
    document.body.innerHTML = '<div id="origenes"></div><button id="btn-stand"></button>';
  };

  it("prendida (por defecto) agrega el panel, sin abrirlo y sin ningún botón en la ficha", () => {
    armarPagina();
    const panel = initEquiposSala(mundo().deps);
    expect(panel).not.toBeNull();
    expect(document.getElementById("equipos-panel")?.hidden).toBe(true);
    expect(document.getElementById("btn-equipos")).toBeNull();
  });

  it("apagada a propósito (VITE_EQUIPOS=0) no agrega ni un elemento a la herramienta", () => {
    armarPagina();
    vi.stubEnv("VITE_EQUIPOS", "0");
    const antes = document.body.innerHTML;
    expect(initEquiposSala(mundo().deps)).toBeNull();
    expect(document.body.innerHTML).toBe(antes);
  });
});

describe("el registro de equipos no está en la ficha: se entra desde Para empresas y Sorteo para eventos", () => {
  const armar = (): void => {
    document.body.innerHTML = '<div id="lista-cab"></div><textarea id="ta"></textarea><div id="origenes"></div>';
  };

  // La bandera viene prendida por defecto: se limpia la que otra prueba haya apagado a propósito.
  beforeEach(() => void vi.unstubAllEnvs());
  afterEach(() => history.replaceState(null, "", "/"));

  it("con ?equipos en la dirección el panel nace abierto, arriba de la lista", () => {
    history.replaceState(null, "", "/?equipos#sortear");
    armar();
    const panel = initEquiposSala(mundo().deps);
    expect(panel?.raiz.hidden).toBe(false);
    expect(panel?.raiz.nextElementSibling?.id).toBe("lista-cab");
  });

  it("al poner los equipos como lista, la dirección deja de pedir el panel: al recargar no vuelve a tapar la tecla", () => {
    history.replaceState(null, "", "/?equipos&lang=es#sortear");
    armar();
    const panel = initEquiposSala(mundo().deps);
    expect(panel?.raiz.hidden).toBe(false);
    document.dispatchEvent(new CustomEvent("tinkazo:lista-de-equipos"));
    expect(panel?.raiz.hidden).toBe(true);
    expect(location.search).toBe("?lang=es");
    expect(location.hash).toBe("#sortear");
  });

  it("en un navegador sin URLSearchParams.size, cerrar el panel conserva los demás parámetros de la dirección", () => {
    const antes = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, "size");
    Object.defineProperty(URLSearchParams.prototype, "size", { configurable: true, get: () => undefined });
    try {
      history.replaceState(null, "", "/?equipos&lang=en&theme=light#sortear");
      armar();
      const panel = initEquiposSala(mundo().deps);
      panel?.raiz.querySelector<HTMLButtonElement>("#eq-x")?.click();
      expect(panel?.raiz.hidden).toBe(true);
      expect(location.search).toBe("?lang=en&theme=light");
      expect(location.hash).toBe("#sortear");
    } finally {
      if (antes) Object.defineProperty(URLSearchParams.prototype, "size", antes);
      else delete (URLSearchParams.prototype as { size?: number }).size;
    }
  });

  it("sin el parámetro, la ficha no lo nombra", () => {
    armar();
    expect(initEquiposSala(mundo().deps)?.raiz.hidden).toBe(true);
  });

  it("si se recarga con el registro abierto, el panel se ve aunque la dirección ya no lo pida", async () => {
    const m = mundo();
    await abrirRegistro(m, "sorteo");
    armar();
    expect(initEquiposSala(m.deps)?.raiz.hidden).toBe(false);
  });

  it("las dos páginas tienen su botón con esa dirección, la herramienta abre directo con ella y la ficha no tiene ninguno", () => {
    const leer = (f: string): string => readFileSync(join(process.cwd(), f), "utf8");
    expect(leer("sorteo-para-eventos.html")).toContain('id="btn-equipos" href="/?equipos#sortear" data-i="eqEntrada"');
    // Desde crear campaña, con el idioma y el tema de la dirección de donde se sale (`direccionDeEquipos`).
    expect(leer("src/campana/crear/panel.ts")).toContain('equipos.href = direccionDeEquipos(deps.consulta ?? "");');
    expect(leer("src/main.ts")).toMatch(/\["demo", "pose", "instant", "equipos"\]\.some/);
    expect(leer("index.html")).not.toContain("btn-equipos");
  });
});

describe("la pantalla del stand", () => {
  const pantalla = (): HTMLElement => document.getElementById("pantalla-stand") as HTMLElement;
  const tarjetas = (): HTMLElement[] => [...pantalla().querySelectorAll<HTMLElement>(".stp-equipo")];

  it("se abre desde el panel con los equipos, su estado y cuántos tienen cupón, sin lo que hay que revisar", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const a = cuenta();
    await equipoLlega(m, 1, a, "Las Wawas", "aceptado");
    await equipoLlega(m, 2, cuenta(), "Los Cóndores");
    await equipoLlega(m, 3, cuenta(), "Los pendejos");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    await vi.waitFor(() => expect($q(p, "#eq-para-revisar").hidden).toBe(false));
    m.pagos.push(pago(100, a));
    await p.revisar(true);
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    expect(pantalla().hidden).toBe(false);
    expect(pantalla().getAttribute("role")).toBe("dialog");
    expect(tarjetas().map((li) => [li.querySelector(".stp-nombre")?.textContent, li.dataset.estado])).toEqual([
      ["Las Wawas", "cupon"],
      ["Los Cóndores", "anotado"],
    ]);
    expect(tarjetas()[0]?.querySelector(".stp-chip")?.textContent).toBe(t("eqStCupon"));
    expect(pantalla().querySelector("#stp-cupones-n")?.textContent).toBe(t("eqStCuponesN").replace("{c}", "1").replace("{n}", "2"));
    expect(pantalla().querySelector("#stp-cupones-t")?.textContent).toBe(t("eqStCuponesT"));
    // Una sola cosa para tocar.
    expect(pantalla().querySelectorAll("button")).toHaveLength(1);
    // Sin hora fijada, no hay cuenta regresiva.
    expect((pantalla().querySelector("#stp-reloj") as HTMLElement).hidden).toBe(true);
  });

  it("un equipo que llega con la pantalla abierta aparece en ella", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    expect((pantalla().querySelector("#stp-vacia") as HTMLElement).hidden).toBe(false);
    await equipoLlega(m, 1, cuenta(), "Byte Club", "aceptado");
    await vi.waitFor(() => expect(tarjetas()).toHaveLength(1));
    expect(tarjetas()[0]?.dataset.estado).toBe("anotado");
    expect((pantalla().querySelector("#stp-vacia") as HTMLElement).hidden).toBe(true);
  });

  it("con la hora del sorteo fijada muestra cuánto falta, y la hora queda guardada en la pestaña", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const hora = $q<HTMLInputElement>(p, "#eq-hora");
    hora.value = "18:00";
    hora.dispatchEvent(new Event("change"));
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    const reloj = pantalla().querySelector("#stp-reloj") as HTMLElement;
    expect(reloj.hidden).toBe(false);
    expect(reloj.querySelector("#stp-reloj-n")?.textContent).toBe(t("eqStFaltan").replace("{t}", "30:00"));
    expect(JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}").hora).toBe("18:00");
    // Pasada la hora, lo dice.
    m.ahora = new Date(2026, 10, 14, 18, 0, 5).getTime();
    p.pintar();
    expect(reloj.querySelector("#stp-reloj-n")?.textContent).toBe(t("eqStLlego"));
  });

  it("el instante se calcula al fijar la hora: al pasar la medianoche no salta a «faltan 23 horas»", async () => {
    const m = mundo();
    m.ahora = new Date(2026, 10, 14, 23, 0, 0).getTime();
    const p = await abrirRegistro(m, "sorteo");
    const hora = $q<HTMLInputElement>(p, "#eq-hora");
    hora.value = "23:50";
    hora.dispatchEvent(new Event("change"));
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    const n = pantalla().querySelector("#stp-reloj-n") as HTMLElement;
    expect(n.textContent).toBe(t("eqStFaltan").replace("{t}", "50:00"));
    expect(JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}").instante).toBe(new Date(2026, 10, 14, 23, 50).getTime());
    // Pasada la hora y también la medianoche, sigue diciendo que llegó.
    m.ahora = new Date(2026, 10, 14, 23, 55, 0).getTime();
    p.pintar();
    expect(n.textContent).toBe(t("eqStLlego"));
    m.ahora = new Date(2026, 10, 15, 0, 10, 0).getTime();
    p.pintar();
    expect(n.textContent).toBe(t("eqStLlego"));
    // Y si se recarga la pestaña, la hora guardada sigue siendo la misma.
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    document.body.append(otra.raiz);
    $q<HTMLButtonElement>(otra, "#eq-pantalla").click();
    expect((pantalla().querySelector("#stp-reloj-n") as HTMLElement).textContent).toBe(t("eqStLlego"));
  });

  it("«Volver al panel» y Escape la cierran y devuelven el foco al botón", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    const abrir = $q<HTMLButtonElement>(p, "#eq-pantalla");
    abrir.click();
    (pantalla().querySelector(".stp-cerrar") as HTMLButtonElement).click();
    expect(pantalla().hidden).toBe(true);
    expect(document.activeElement).toBe(abrir);
    abrir.click();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(pantalla().hidden).toBe(true);
  });

  it("al cerrar el registro, la pantalla se va", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "sorteo");
    $q<HTMLButtonElement>(p, "#eq-pantalla").click();
    $q<HTMLButtonElement>(p, "#eq-cerrar").click();
    await vi.waitFor(() => expect(pantalla().hidden).toBe(true));
  });
});

describe("dar los cupones en un toque, con la cuenta con que se entró (issue 583)", () => {
  for (const [motivo, clave] of [
    ["sin-billetera", "eqErrEntrarConLaCuenta"],
    ["otra-cuenta", "eqErrEntrarConLaCuenta"],
  ] as const) {
    it(`sin poder aprobar con la cuenta abierta (${motivo}), lo dice y abre la ventana de entrar`, async () => {
      const m = mundo();
      const entrar = vi.fn();
      m.deps.entrar = entrar;
      const p = await abrirRegistro(m, "cupon");
      await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
      await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
      m.aprobacion.r = { tipo: "fallo", motivo };
      await p.darCupones();
      expect($q(p, "#eq-error").textContent).toBe(t(clave));
      expect(entrar).toHaveBeenCalledTimes(1);
      // Al cerrar la ventana de entrar, el foco vuelve a Dar cupones: está a la vista, no dentro de la configuración oculta.
      const volverA = entrar.mock.calls[0]?.[0] as HTMLElement | undefined;
      expect(volverA).toBe($q(p, "#eq-dar"));
      // Y la ventana abre en las billeteras, que es lo que firma el envío (issue 675).
      expect(entrar.mock.calls[0]?.[1]).toBe(true);
      expect(volverA?.closest("[hidden]")).toBeNull();
    });
  }

  it("si la aprobación queda en camino, vuelve a mirar la red y, cuando llegan, dice que están dados", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    let veces = 0;
    m.deps.aprobar = async () => {
      veces++;
      m.pagos.push(pago(1, a));
      return { tipo: "en-camino" };
    };
    await p.darCupones();
    expect(veces).toBe(1);
    expect(filas(p)[0]?.dataset.estado).toBe("cupon");
    expect($q(p, "#eq-progreso").textContent).toContain(t("eqCuponesListos").replace("{n}", "1"));
  });

  it("si la aprobación queda en camino y todavía no se ven, lo dice sin mandar otra vez", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    let veces = 0;
    m.deps.aprobar = async () => {
      veces++;
      return { tipo: "en-camino" };
    };
    await p.darCupones();
    expect(veces).toBe(1);
    expect($q(p, "#eq-progreso").textContent).toBe(t("eqCuponesEnCamino"));
  });

  it("si la aprobación queda en camino, también se dice quién espera su cuenta", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Los Cóndores", "aceptado");
    await equipoLlega(m, 2, `pendiente-${"d".repeat(22)}`, "Las Wawas", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(2));
    m.deps.aprobar = async () => ({ tipo: "en-camino" });
    await p.darCupones();
    const nota = $q(p, "#eq-progreso").textContent ?? "";
    expect(nota).toContain(t("eqCuponesEnCamino"));
    expect(nota).toContain(t("eqSinCuentaNota").replace("{quienes}", "Las Wawas"));
  });

  it("un corte al mandar no se dice sin conexión sin mirar antes la red: si los cupones entraron, se dice que llegaron", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.deps.aprobar = async () => {
      // La cuenta de Google los mandó, y la respuesta se cortó en el camino.
      m.pagos.push(pago(1, a));
      return { tipo: "fallo", motivo: "red" };
    };
    await p.darCupones();
    expect($q(p, "#eq-error").textContent).not.toBe(t("eqErrRed"));
    expect(filas(p)[0]?.dataset.estado).toBe("cupon");
    expect($q(p, "#eq-progreso").textContent).toContain(t("eqCuponesListos").replace("{n}", "1"));
  });

  it("un corte al mandar se dice sin conexión recién después de mirar la red y no ver los cupones", async () => {
    const m = mundo();
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    let aprobado = false;
    let miradasDespues = 0;
    const pagos = m.deps.pagos;
    m.deps.pagos = async (c) => {
      if (aprobado) miradasDespues++;
      return pagos(c);
    };
    m.deps.aprobar = async () => {
      aprobado = true;
      return { tipo: "fallo", motivo: "red" };
    };
    await p.darCupones();
    expect(miradasDespues).toBeGreaterThan(0);
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrRed"));
  });

  /** El panel en Oficial con la cuenta de Google, con las dos salidas a mano. */
  function conGoogleEnOficial(): { m: Mundo; entrar: ReturnType<typeof vi.fn>; pasarAPrueba: ReturnType<typeof vi.fn> } {
    h.red = "mainnet";
    const m = mundo();
    const entrar = vi.fn();
    const pasarAPrueba = vi.fn(async () => true);
    m.deps.entrar = entrar;
    m.deps.pasarAPrueba = pasarAPrueba;
    m.deps.cuentaDeLaSesion = () => EVENTO;
    m.deps.cuentaDeGoogle = () => true;
    return { m, entrar, pasarAPrueba };
  }
  const aLaVista = (el: HTMLElement): boolean => el.closest("[hidden]") === null;
  const GOOGLE = cuenta();

  it("en Oficial, con el registro abierto con la cuenta de Google, entrar con Varial no se ofrece y Dar cupones queda apagado con el motivo a la vista", async () => {
    const { m, entrar } = conGoogleEnOficial();
    const aprobar = vi.spyOn(m.deps, "aprobar");
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    const revisarTodo = (panel: typeof p): void => {
      expect(aLaVista($q(panel, "#eq-google")), "la nota").toBe(true);
      expect($q(panel, "#eq-google").textContent).toBe(t("eqGoogleRegistro"));
      expect(aLaVista($q(panel, "#eq-billetera")), "entrar con Varial").toBe(false);
      expect(aLaVista($q(panel, "#eq-prueba")), "armar otro en Prueba").toBe(true);
      expect($q<HTMLButtonElement>(panel, "#eq-dar").disabled, "Dar cupones").toBe(true);
    };
    revisarTodo(p);
    // Aunque después entre con Varial, este registro sigue siendo de la cuenta de Google.
    m.deps.cuentaDeGoogle = () => false;
    m.deps.cuentaDeLaSesion = () => cuenta();
    p.pintar();
    revisarTodo(p);
    await p.darCupones();
    expect(aprobar).not.toHaveBeenCalled();
    expect(entrar).not.toHaveBeenCalled();
    expect($q(p, "#eq-error").textContent).toBe(t("eqGoogleRegistro"));
    // Y si se recarga la pestaña, también.
    p.detener();
    document.body.innerHTML = "";
    const otra = crearPanelDeEquipos(m.deps);
    document.body.append(otra.raiz);
    otra.raiz.hidden = false;
    await vi.waitFor(() => expect($q(otra, "#eq-sala").hidden).toBe(false));
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(otra)).toHaveLength(1));
    revisarTodo(otra);
  });

  it("si ahora no se puede cambiar de modo, Armar en Prueba queda apagado y se dice por qué antes de tocarlo", () => {
    const { m, pasarAPrueba } = conGoogleEnOficial();
    let puede = false;
    m.deps.puedePasarAPrueba = () => puede;
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    expect($q<HTMLButtonElement>(p, "#eq-prueba").disabled).toBe(true);
    expect($q(p, "#eq-google").textContent).toContain(t("modeSwitchBlocked"));
    $q<HTMLButtonElement>(p, "#eq-prueba").click();
    expect(pasarAPrueba).not.toHaveBeenCalled();
    puede = true;
    p.pintar();
    expect($q<HTMLButtonElement>(p, "#eq-prueba").disabled).toBe(false);
    expect($q(p, "#eq-google").textContent).not.toContain(t("modeSwitchBlocked"));
  });

  it("en Oficial, con la cuenta de Google, el registro se abre igual, y lo de los cupones se dice antes con sus dos salidas", async () => {
    const { m, entrar, pasarAPrueba } = conGoogleEnOficial();
    const crear = vi.spyOn(m.deps, "crearSala");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    p.raiz.hidden = false;
    const nota = $q(p, "#eq-google");
    expect(aLaVista(nota)).toBe(true);
    expect(nota.textContent).toBe(t("eqGoogleOficial"));
    // El botón principal sigue siendo Abrir el registro: recibir anotaciones, el enlace y el QR no piden cupones.
    expect($q(p, "#eq-abrir").textContent).toBe(t("eqAbrir"));
    expect(aLaVista($q(p, "#eq-billetera"))).toBe(true);
    expect($q(p, "#eq-billetera").textContent).toBe(t("eqEntrarConVarial"));
    expect(aLaVista($q(p, "#eq-prueba"))).toBe(true);
    expect($q(p, "#eq-prueba").textContent).toBe(t("eqArmarEnPrueba"));
    for (const id of ["#eq-billetera", "#eq-prueba"]) expect($q(p, id).classList.contains("primary"), id).toBe(false);
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    expect(crear).toHaveBeenCalledTimes(1);
    expect(pasarAPrueba).not.toHaveBeenCalled();
    expect(entrar).not.toHaveBeenCalled();
    // Con la sala abierta con la cuenta de Google, entrar con otra no arregla este registro: queda solo armar otro en Prueba.
    expect(aLaVista(nota)).toBe(true);
    expect(nota.textContent).toBe(t("eqGoogleRegistro"));
    expect(aLaVista($q(p, "#eq-billetera"))).toBe(false);
    expect(aLaVista($q(p, "#eq-prueba"))).toBe(true);
    expect($q(p, "#eq-prueba").textContent).toBe(t("eqArmarOtroEnPrueba"));
  });

  it("en Oficial, con la cuenta de Google, Armar el registro en Prueba pasa a Prueba sin abrir nada acá", async () => {
    const { m, entrar, pasarAPrueba } = conGoogleEnOficial();
    const crear = vi.spyOn(m.deps, "crearSala");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLButtonElement>(p, "#eq-prueba").click();
    await vi.waitFor(() => expect(pasarAPrueba).toHaveBeenCalledTimes(1));
    expect(entrar).not.toHaveBeenCalled();
    expect(crear).not.toHaveBeenCalled();
  });

  it("en un aparato donde no anda ninguna billetera no se ofrece entrar con ella: se dice que es desde una compu, y queda Prueba", () => {
    const { m } = conGoogleEnOficial();
    m.deps.hayBilletera = () => false;
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    p.raiz.hidden = false;
    expect(aLaVista($q(p, "#eq-billetera"))).toBe(false);
    expect($q(p, "#eq-google").textContent).toBe(t("eqGoogleOficialCel"));
    expect(aLaVista($q(p, "#eq-prueba"))).toBe(true);
  });

  it("en Oficial, con la cuenta de Google, Entrar con Varial abre la ventana de entrar en las billeteras y el foco vuelve a ese botón", () => {
    const { m, entrar } = conGoogleEnOficial();
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const otro = $q<HTMLButtonElement>(p, "#eq-billetera");
    otro.click();
    expect(entrar).toHaveBeenCalledWith(otro, true);
  });

  it("en Oficial, con la cuenta de Google y la cuenta del evento escrita a mano, se avisa antes de Dar cupones y el botón lleva a conectarla como billetera", async () => {
    const { m, entrar } = conGoogleEnOficial();
    m.deps.cuentaDeLaSesion = () => GOOGLE;
    const aprobar = vi.spyOn(m.deps, "aprobar");
    const p = await abrirRegistro(m, "cupon");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    // Sin tocar Dar cupones, la nota ya dice qué hacer con este registro.
    expect(aLaVista($q(p, "#eq-google"))).toBe(true);
    expect($q(p, "#eq-google").textContent).toBe(t("eqGoogleAjena"));
    const boton = $q<HTMLButtonElement>(p, "#eq-billetera");
    expect(aLaVista(boton)).toBe(true);
    expect(boton.textContent).toBe(t("eqConectarConVarial"));
    // Dar cupones espera a que se conecte: no se ofrece algo que va a decir que no.
    expect($q<HTMLButtonElement>(p, "#eq-dar").disabled).toBe(true);
    boton.click();
    expect(entrar).toHaveBeenCalledWith(boton, true);
    expect(aprobar).not.toHaveBeenCalled();
  });

  it("lo que la cuenta no puede hacer se anuncia al lector de pantalla cuando cambia, y no a cada repintada", async () => {
    h.red = "mainnet";
    const m = mundo();
    m.deps.entrar = vi.fn();
    let sesion: string | null = EVENTO;
    let google = false;
    m.deps.cuentaDeLaSesion = () => sesion;
    m.deps.cuentaDeGoogle = () => google;
    const p = await abrirRegistro(m, "cupon");
    const vivo = $q(p, "#eq-cuenta-aviso");
    expect(vivo.getAttribute("role")).toBe("status");
    // La región viva está siempre en la página, fuera de lo que se esconde.
    expect(vivo.closest("[hidden]")).toBeNull();
    expect(vivo.textContent).toBe("");
    // Entra con otra cuenta: la nota de entrar con la del evento aparece y se anuncia.
    sesion = cuenta();
    p.pintar();
    expect(vivo.textContent).toBe(t("eqErrEntrarConLaCuenta"));
    const cambios: MutationRecord[] = [];
    const obs = new MutationObserver((r) => cambios.push(...r));
    obs.observe(vivo, { childList: true, characterData: true, subtree: true });
    p.pintar();
    p.pintar();
    cambios.push(...obs.takeRecords());
    expect(cambios, "repintar con lo mismo no lo vuelve a decir").toHaveLength(0);
    // Con Google en Oficial y la cuenta del evento ajena, el aviso cambia y se anuncia.
    google = true;
    p.pintar();
    cambios.push(...obs.takeRecords());
    obs.disconnect();
    expect(cambios.length).toBeGreaterThan(0);
    expect(vivo.textContent).toBe(t("eqGoogleAjena"));
    // Con la cuenta del evento abierta no hay nada que decir.
    google = false;
    sesion = EVENTO;
    p.pintar();
    expect(vivo.textContent).toBe("");
  });

  it("en Oficial, si no se puede pasar a Prueba (un sorteo esperando), lo dice y no abre nada", async () => {
    const { m } = conGoogleEnOficial();
    m.deps.pasarAPrueba = async () => false;
    const crear = vi.spyOn(m.deps, "crearSala");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLButtonElement>(p, "#eq-prueba").click();
    await vi.waitFor(() => expect($q(p, "#eq-error").textContent).toBe(t("modeSwitchBlocked")));
    expect(crear).not.toHaveBeenCalled();
  });

  it("en Oficial, con la cuenta de Google y el registro de otra cuenta, Dar cupones lo dice sin abrir la ventana de entrar, con las dos salidas a la vista", async () => {
    const { m, entrar } = conGoogleEnOficial();
    // La cuenta del evento se escribió a mano: no es la de Google con que se entró.
    m.deps.cuentaDeLaSesion = () => GOOGLE;
    const p = await abrirRegistro(m, "cupon");
    // Antes de tocar Dar cupones ya se dice que esta cuenta se conecta como billetera.
    expect($q(p, "#eq-google").textContent).toBe(t("eqGoogleAjena"));
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    m.aprobacion.r = { tipo: "fallo", motivo: "con-google" };
    await p.darCupones();
    expect($q(p, "#eq-error").textContent).toBe(t("eqErrConGoogle"));
    // Esa persona ya entró con Google: otra ventana de entrar no la lleva a ningún lado.
    expect(entrar).not.toHaveBeenCalled();
    expect(aLaVista($q(p, "#eq-billetera"))).toBe(true);
    expect(aLaVista($q(p, "#eq-prueba"))).toBe(true);
  });

  it("con la sesión propia (el Google de Tinkazo) en Oficial, las dos salidas están a la vista antes de abrir el registro", () => {
    h.red = "mainnet";
    const m = mundo();
    m.deps.entrar = vi.fn();
    m.deps.pasarAPrueba = async () => true;
    // Con la sesión propia, en producción la sesión no da ninguna cuenta de Stellar: es null, no una dirección.
    m.deps.cuentaDeLaSesion = () => null;
    m.deps.cuentaDeGoogle = () => true;
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    p.raiz.hidden = false;
    const nota = $q(p, "#eq-google");
    expect(aLaVista(nota)).toBe(true);
    expect(nota.textContent).toBe(t("eqGoogleOficial"));
    const billetera = $q<HTMLButtonElement>(p, "#eq-billetera");
    const prueba = $q<HTMLButtonElement>(p, "#eq-prueba");
    expect(aLaVista(billetera)).toBe(true);
    expect(aLaVista(prueba)).toBe(true);
    expect(billetera.textContent).toBe(t("eqEntrarConVarial"));
    expect(prueba.textContent).toBe(t("eqArmarEnPrueba"));
    // Cada salida lleva su icono y su nombre para el lector de pantalla.
    expect(billetera.dataset.ico).toBe("persona");
    expect(prueba.dataset.ico).toBe("registro");
    expect(billetera.getAttribute("aria-label")).toBe(t("eqEntrarConVarial"));
    expect(prueba.getAttribute("aria-label")).toBe(t("eqArmarEnPrueba"));
    // Nada de ventanas de Google del proveedor antes de abrir nada.
    expect(m.deps.entrar).not.toHaveBeenCalled();
  });

  it.each(["testnet", "mainnet"] as const)("sin ninguna cuenta (%s), Abrir va al primer paso, con todas las formas a la vista", (red) => {
    h.red = red;
    const m = mundo(), entrar = vi.fn();
    Object.assign(m.deps, { entrar, cuentaDeLaSesion: () => null, cuentaDeGoogle: () => false });
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const abrir = $q<HTMLButtonElement>(p, "#eq-abrir");
    abrir.click();
    expect(entrar).toHaveBeenCalledWith(abrir, false);
  });

  it("la ventana de entrar recibe para qué se entra, y el paso de las billeteras solo cuando se pidió", async () => {
    const openPicker = vi.fn(async () => undefined);
    vi.doMock("./wallet-ui", () => ({ openPicker }));
    try {
      const b = document.createElement("button"), { entrar } = depsReales();
      entrar?.(b, false);
      await vi.waitFor(() => expect(openPicker).toHaveBeenLastCalledWith({ volverA: b, conDireccion: true, motivo: t("eqEntrarParaAbrir") }));
      entrar?.(b, true);
      await vi.waitFor(() => expect(openPicker).toHaveBeenLastCalledWith({ volverA: b, conDireccion: true, paso: "billetera" }));
    } finally {
      vi.doUnmock("./wallet-ui");
    }
  });

  it("con la sesión propia en Oficial, Abrir sin cuenta lleva directo a las billeteras", () => {
    h.red = "mainnet";
    const m = mundo();
    const entrar = vi.fn();
    m.deps.entrar = entrar;
    m.deps.cuentaDeLaSesion = () => null;
    m.deps.cuentaDeGoogle = () => true;
    const crear = vi.spyOn(m.deps, "crearSala");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const abrir = $q<HTMLButtonElement>(p, "#eq-abrir");
    abrir.click();
    expect(entrar).toHaveBeenCalledWith(abrir, true);
    expect(crear).not.toHaveBeenCalled();
  });

  it("con la sesión propia en Oficial y sin ninguna billetera que ande, Abrir no abre la ventana de entrar: trae a la vista lo que sí se puede, con el foco en Prueba", () => {
    const { m, entrar } = conGoogleEnOficial();
    Object.assign(m.deps, { cuentaDeLaSesion: () => null, hayBilletera: () => false });
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    p.raiz.hidden = false;
    const caja = $q(p, "#eq-google-caja"), traer = vi.fn();
    caja.scrollIntoView = traer;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    expect(entrar).not.toHaveBeenCalled();
    expect(traer).toHaveBeenCalledTimes(1);
    expect($q(p, "#eq-google").textContent).toBe(t("eqGoogleOficialCel"));
    const prueba = $q<HTMLButtonElement>(p, "#eq-prueba");
    expect(document.activeElement).toBe(prueba);
    expect(prueba.getAttribute("aria-describedby")).toBe("eq-google");
    // Si ahora no se puede cambiar de modo, el foco va a la nota, que dice por qué.
    m.deps.puedePasarAPrueba = () => false;
    p.pintar();
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    expect(document.activeElement).toBe($q(p, "#eq-google"));
  });

  it("con la sesión propia en Oficial, Dar cupones espera y dice antes qué hacer, con sus dos salidas a la vista", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { mirarLaSesionCon } = await import("./sesion-sin-billetera");
    h.red = "mainnet";
    try {
      // La sesión propia como la ve la pantalla de verdad: sin billetera, y con la cuenta de Google que sale del cableado real.
      mirarLaSesionCon(() => ({ label: "Tinkazo", address: `tk:${"a".repeat(64)}` }), () => null);
      const m = mundo();
      const entrar = vi.fn();
      m.deps.entrar = entrar;
      m.deps.pasarAPrueba = async () => true;
      const reales = depsReales();
      // Sin billetera la sesión no da ninguna cuenta de Stellar: es null, no una dirección. La del evento se escribe a mano abajo.
      m.deps.cuentaDeLaSesion = reales.cuentaDeLaSesion;
      m.deps.cuentaDeGoogle = reales.cuentaDeGoogle;
      expect(m.deps.cuentaDeLaSesion()).toBeNull();
      const aprobar = vi.spyOn(m.deps, "aprobar");
      // Con los cupones por cuenta, para que el equipo aceptado esté listo y Dar cupones llegaría a mandarlos si nada lo frenara.
      const p = await abrirRegistro(m, "cupon");
      await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
      await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
      const dar = $q<HTMLButtonElement>(p, "#eq-dar");
      expect(dar.disabled).toBe(true);
      const billetera = $q<HTMLButtonElement>(p, "#eq-billetera");
      expect(aLaVista(billetera)).toBe(true);
      expect(aLaVista($q(p, "#eq-prueba"))).toBe(true);
      // El toque en el botón apagado no hace nada: ni manda, ni abre otra ventana. Lo que frena es el botón: darCupones() llamado
      // a mano llegaría a aprobar, y ahí la respuesta de la sesión propia es con-google (la prueba de la cuenta de otra, más arriba).
      dar.click();
      await espera(0);
      expect(aprobar).not.toHaveBeenCalled();
      expect(entrar).not.toHaveBeenCalled();
      // Las dos salidas llevan a las billeteras, con el botón que se tocó para que el foco vuelva a él.
      billetera.click();
      expect(entrar).toHaveBeenLastCalledWith(billetera, true);
      const conLaDelEvento = $q<HTMLButtonElement>(p, "#eq-entrar");
      conLaDelEvento.click();
      expect(entrar).toHaveBeenLastCalledWith(conLaDelEvento, true);
      expect(entrar).toHaveBeenCalledTimes(2);
      p.detener();
    } finally {
      mirarLaSesionCon(() => null, () => null);
      vi.unstubAllEnvs();
    }
  });

  it("la cuenta de quien ya salió en otra pestaña no se propone, no abre un registro ni da cupones: se dice qué hacer (#718)", async () => {
    const { setActiveWallet } = await import("../stellar/wallet-lite");
    const tapa = await import("./cuenta-tapada");
    const alTocar = vi.fn();
    let salio = false;
    tapa.mirarSiLaCuentaYaSalio(() => salio);
    tapa.alTocarLaCuentaQueSalio(alTocar);
    const signAndSubmit = vi.fn(async () => "HASH");
    setActiveWallet({ address: EVENTO, submitsItself: true, signAndSubmit } as never);
    vi.stubEnv("VITE_EQUIPOS", "1");
    document.body.innerHTML = '<div id="lista-cab"></div>';
    try {
      const m = mundo();
      const reales = depsReales();
      Object.assign(m.deps, { cuentaDeLaSesion: reales.cuentaDeLaSesion, cuentaDeGoogle: reales.cuentaDeGoogle, entrar: reales.entrar, aprobar: reales.aprobar });
      const crear = vi.spyOn(m.deps, "crearSala");
      const p = initEquiposSala(m.deps) as ReturnType<typeof crearPanelDeEquipos>;
      const campo = $q<HTMLInputElement>(p, "#eq-cuenta");
      expect(campo.value).toBe(EVENTO);
      // Sale en otra pestaña con esta a la vista: el panel todavía no se repintó, y el toque no usa esa cuenta.
      salio = true;
      $q<HTMLButtonElement>(p, "#eq-abrir").click();
      await espera(0);
      expect(crear).not.toHaveBeenCalled();
      expect(alTocar).toHaveBeenCalledTimes(1);
      expect(campo.value).toBe("");
      // Con la cabecera tapada, la cuenta tampoco queda a la vista en el panel.
      salio = false;
      p.pintar();
      expect(campo.value).toBe(EVENTO);
      salio = true;
      tapa.taparLaCuenta(true);
      expect(campo.value).toBe("");
      // Con un registro ya abierto, dar cupones no firma con ella.
      expect(await m.deps.aprobar("XDR", EVENTO)).toEqual({ tipo: "fallo", motivo: "sin-billetera" });
      expect(signAndSubmit).not.toHaveBeenCalled();
      // Sin ningún Salir, todo como siempre.
      salio = false;
      expect(reales.cuentaDeLaSesion()).toBe(EVENTO);
      expect(reales.cuentaDeGoogle?.()).toBe(true);
      p.detener();
    } finally {
      tapa.taparLaCuenta(false);
      tapa.mirarSiLaCuentaYaSalio(() => false);
      tapa.alTocarLaCuentaQueSalio(() => undefined);
      setActiveWallet(null);
      vi.unstubAllEnvs();
    }
  });

  it("la sesión propia cuenta como cuenta de Google en depsReales: no es una billetera y en Oficial no da cupones", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { mirarLaSesionCon } = await import("./sesion-sin-billetera");
    const propia = { label: "Tinkazo", address: `tk:${"a".repeat(64)}` };
    try {
      mirarLaSesionCon(() => propia, () => null);
      expect(depsReales().cuentaDeGoogle?.()).toBe(true);
      // Con una billetera que firma (Varial), no: nada cambia.
      mirarLaSesionCon(() => ({ label: "Varial", address: EVENTO }), () => ({ address: EVENTO }));
      expect(depsReales().cuentaDeGoogle?.()).toBe(false);
      mirarLaSesionCon(() => null, () => null);
      expect(depsReales().cuentaDeGoogle?.()).toBe(false);
    } finally {
      mirarLaSesionCon(() => null, () => null);
      vi.unstubAllEnvs();
    }
  });

  it("en Prueba, con la cuenta de Google, el registro se abre como siempre", async () => {
    h.red = "testnet";
    const m = mundo();
    m.deps.cuentaDeLaSesion = () => EVENTO;
    m.deps.cuentaDeGoogle = () => true;
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    expect($q(p, "#eq-google").closest("[hidden]")).not.toBeNull();
    expect($q(p, "#eq-billetera").closest("[hidden]")).not.toBeNull();
    expect($q(p, "#eq-prueba").closest("[hidden]")).not.toBeNull();
    expect($q(p, "#eq-abrir").textContent).toBe(t("eqAbrir"));
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
  });

  it("sin escribir un nombre, el evento sale de la fecha de hoy", async () => {
    const m = mundo();
    const configurar = vi.spyOn(m.deps, "configurar");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect(configurar).toHaveBeenCalled());
    expect(configurar).toHaveBeenCalledWith(SALA, { modo: "sorteo", evento: "2026-11-14-abcd1234", cuenta: EVENTO });
  });

  it("bajo el nombre del evento se ve cómo va a salir, y si lo escrito no se puede usar, se dice", () => {
    const m = mundo();
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const campo = $q<HTMLInputElement>(p, "#eq-evento");
    const vista = $q(p, "#eq-evento-vista");
    // La ayuda se lee junto con el campo.
    expect(campo.getAttribute("aria-describedby")).toBe("eq-evento-vista");
    expect(vista.textContent).toBe(t("eqEventoAyuda"));
    const escribir = (v: string): void => {
      campo.value = v;
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir("Space Apps Santa Cruz de la Sierra 2026");
    expect(vista.textContent).toBe(t("eqEventoVista").replace("{nombre}", "space-apps-santa-cr"));
    escribir("日本語");
    expect(vista.textContent).toBe(t("eqEventoDescartado"));
    escribir("   ");
    expect(vista.textContent).toBe(t("eqEventoAyuda"));
    // Y no se pisa al pintar de nuevo.
    escribir("Feria");
    p.pintar();
    expect(vista.textContent).toBe(t("eqEventoVista").replace("{nombre}", "feria"));
  });

  it("lo que se escribe se convierte solo, y la regla del formato no se muestra nunca", async () => {
    const m = mundo();
    const configurar = vi.spyOn(m.deps, "configurar");
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const formato = /min[uú]sculas|guiones|lowercase|hyphens/i;
    expect(p.raiz.textContent).not.toMatch(formato);
    const { TEXTOS_EQUIPOS } = await import("../equipos/textos");
    for (const l of ["es", "en"] as const) for (const k of ["eqEvento", "eqEventoAyuda"]) expect(TEXTOS_EQUIPOS[l][k], `${l} ${k}`).not.toMatch(formato);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLInputElement>(p, "#eq-evento").value = "Space Apps Ñandú";
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect(configurar).toHaveBeenCalled());
    expect(configurar).toHaveBeenCalledWith(SALA, { modo: "sorteo", evento: "space-apps-nandu", cuenta: EVENTO });
  });

  it("el enlace del registro se manda con un toque, con el mensaje ya escrito, antes que copiarlo", async () => {
    const m = mundo();
    const mandar = vi.fn(async (_texto: string): Promise<Mandado> => "whatsapp");
    m.deps.mandar = mandar;
    const p = await abrirRegistro(m, "sorteo");
    const boton = $q<HTMLButtonElement>(p, "#eq-mandar");
    expect(boton.hidden).toBe(false);
    expect(boton.textContent).toBe(t("eqMandarEnlace"));
    // Va antes que Copiar el enlace, que queda de respaldo.
    expect(boton.compareDocumentPosition($q(p, "#eq-copiar")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    boton.click();
    expect(mandar).toHaveBeenCalledTimes(1);
    const texto = String(mandar.mock.calls[0]?.[0]);
    const enlace = /https:\/\/tinkazo\.app\/\S+/.exec(texto)?.[0] ?? "";
    expect(enlace).not.toBe("");
    expect(texto).toBe(t("eqMandarMensaje").replace("{enlace}", enlace));
  });

  it("si mandar el enlace no llegó a ningún lado (se cerró la hoja de compartir), el enlace queda a la vista", async () => {
    const m = mundo();
    let resultado: Mandado = "cancelado";
    m.deps.mandar = vi.fn(async () => resultado);
    const p = await abrirRegistro(m, "sorteo");
    $q<HTMLButtonElement>(p, "#eq-mandar").click();
    await vi.waitFor(() => expect($q(p, "#eq-enlace-ver").hidden).toBe(false));
    expect($q<HTMLInputElement>(p, "#eq-enlace-campo").value).toMatch(/^https:\/\/tinkazo\.app\//);
    // No dice que falló copiar: nadie tocó Copiar.
    expect($q(p, "#eq-enlace-ver").textContent).toContain(t("eqEnlaceNoSeMando"));
    expect($q(p, "#eq-enlace-ver").textContent).not.toContain(t("eqNoSeCopio"));
    // Si después sale, el respaldo se guarda.
    resultado = "native";
    $q<HTMLButtonElement>(p, "#eq-mandar").click();
    await vi.waitFor(() => expect($q(p, "#eq-enlace-ver").hidden).toBe(true));
  });

  it("el campo del enlace a la vista no hace zoom en el iPhone y se elige entero con un toque", () => {
    const css = readFileSync(join(process.cwd(), "src/equipos/equipos.css"), "utf8");
    const regla = /\.eq-enlace-ver input\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const tam = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(regla)?.[1] ?? 0);
    expect(tam).toBeGreaterThanOrEqual(16);
    expect(regla).toMatch(/(?:^|[;\s])user-select:\s*all/);
  });

  it("sin dónde mandarlo, el botón de mandar no aparece y queda copiar", async () => {
    const p = await abrirRegistro(mundo(), "sorteo");
    expect($q(p, "#eq-mandar").hidden).toBe(true);
    expect($q(p, "#eq-copiar").hidden).toBe(false);
  });

  it("si el enlace del registro no se puede copiar, queda a la vista para llevarlo a mano", async () => {
    const m = mundo();
    m.deps.portapapeles = async () => false;
    const p = await abrirRegistro(m, "sorteo");
    expect($q(p, "#eq-enlace-ver").hidden).toBe(true);
    $q<HTMLButtonElement>(p, "#eq-copiar").click();
    await vi.waitFor(() => expect($q(p, "#eq-enlace-ver").hidden).toBe(false));
    expect($q<HTMLInputElement>(p, "#eq-enlace-campo").value).toMatch(/^https:\/\/tinkazo\.app\//);
    expect($q(p, "#eq-enlace-ver").textContent).toContain(t("eqNoSeCopio"));
    // Y si después se copia bien, el respaldo se guarda.
    m.deps.portapapeles = async () => true;
    $q<HTMLButtonElement>(p, "#eq-copiar").click();
    await vi.waitFor(() => expect($q(p, "#eq-enlace-ver").hidden).toBe(true));
    expect($q(p, "#eq-copiar").textContent).toBe(t("eqCopiado"));
  });
});

describe("la cuenta del evento sigue a la sesión (issue 583)", () => {
  it("al conectar otra cuenta, la que se propuso cambia sola; la que se escribió a mano queda", () => {
    const m = mundo();
    let sesion = cuenta();
    m.deps.cuentaDeLaSesion = () => sesion;
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    expect($q<HTMLInputElement>(p, "#eq-cuenta").value).toBe(sesion);
    sesion = cuenta();
    p.pintar();
    expect($q<HTMLInputElement>(p, "#eq-cuenta").value).toBe(sesion);
    const aMano = cuenta();
    $q<HTMLInputElement>(p, "#eq-cuenta").value = aMano;
    sesion = cuenta();
    p.pintar();
    expect($q<HTMLInputElement>(p, "#eq-cuenta").value).toBe(aMano);
  });
});

describe("dar cupones sin repetirlos (issue 583)", () => {
  async function conUnEquipo(): Promise<{ m: Mundo; p: ReturnType<typeof crearPanelDeEquipos>; a: string; secuencias: string[] }> {
    const m = mundo();
    const secuencias: string[] = [];
    m.deps.armar = async (x) => {
      m.armadas.push([...x.destinos]);
      secuencias.push(x.secuencia);
      return { xdr: "XDR-DE-PRUEBA", destinos: [...x.destinos], memo: memoCupon(x.evento) };
    };
    const p = await abrirRegistro(m, "cupon");
    const a = cuenta();
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    await p.revisar(true);
    return { m, p, a, secuencias };
  }

  it("la cuenta del evento se lee antes que los cupones: una tanda que entra en el medio no sale dos veces", async () => {
    const { m, p, a } = await conUnEquipo();
    // Una tanda anterior entra justo después de la primera lectura de este toque: sube la secuencia y aparece el cupón.
    let secuencia = 10;
    let entro = false;
    const entra = (): void => {
      if (entro) return;
      entro = true;
      m.pagos.push(pago(1, a));
      secuencia = 11;
    };
    m.deps.pagos = async () => {
      const r = [...m.pagos];
      entra();
      return r;
    };
    m.deps.leerCuenta = async () => {
      const r = { existe: true as const, secuencia: String(secuencia), xlm: 5 };
      entra();
      return r;
    };
    await p.darCupones();
    // Con la secuencia vieja y el cupón ya a la vista, no se arma otra tanda para el mismo equipo.
    expect(m.armadas).toEqual([]);
    expect(filas(p)[0]?.dataset.estado).toBe("cupon");
  });

  it("con una tanda en camino, otro toque no arma otra hasta que llega o pasa un minuto", async () => {
    const { m, p, a, secuencias } = await conUnEquipo();
    let veces = 0;
    m.deps.aprobar = async () => {
      veces++;
      return { tipo: "en-camino" };
    };
    await p.darCupones();
    expect(veces).toBe(1);
    // Un segundo toque enseguida: se mira la red, se dice que están saliendo y no se firma otra vez.
    m.ahora += 20_000;
    await p.darCupones();
    expect(veces).toBe(1);
    expect(m.armadas).toHaveLength(1);
    expect($q(p, "#eq-progreso").textContent).toBe(t("eqCuponesEnCamino"));
    // Pasado el minuto sin que lleguen, se puede volver a dar.
    m.ahora += 41_000;
    await p.darCupones();
    expect(veces).toBe(2);
    expect(secuencias).toHaveLength(2);
    // Y si llegan, la tanda en camino se da por cumplida.
    m.pagos.push(pago(1, a));
    m.ahora += 1_000;
    await p.darCupones();
    expect(veces).toBe(2);
    expect($q(p, "#eq-error").textContent).toBe(t("eqTodosConCupon"));
  });

  it("si la cuenta del evento no es la de la sesión, se dice antes de dar cupones, con el botón para entrar", async () => {
    const m = mundo();
    const entrar = vi.fn();
    m.deps.entrar = entrar;
    let sesion: string | null = null;
    m.deps.cuentaDeLaSesion = () => sesion;
    const p = await abrirRegistro(m, "cupon");
    const caja = $q(p, "#eq-entrar-caja");
    expect(caja.closest("[hidden]")).toBeNull();
    expect(caja.textContent).toContain(t("eqErrEntrarConLaCuenta"));
    const boton = $q<HTMLButtonElement>(p, "#eq-entrar");
    expect(boton.textContent).toBe(t("eqEntrarConLaCuenta"));
    expect(boton.classList.contains("primary")).toBe(false);
    boton.click();
    // Lleva directo a las billeteras (la lista con Varial), nunca a otra ventana de Google del proveedor (issue 675).
    expect(entrar).toHaveBeenCalledWith(boton, true);
    // Con la cuenta del evento abierta, no se dice nada.
    sesion = EVENTO;
    p.pintar();
    expect(caja.closest("[hidden]")).not.toBeNull();
  });

  it("si mandar el enlace no salió, el campo con el enlace recibe el foco, como al no poder copiar", async () => {
    const m = mundo();
    m.deps.mandar = async () => null;
    const p = await abrirRegistro(m, "sorteo");
    $q<HTMLButtonElement>(p, "#eq-mandar").click();
    const campo = $q<HTMLInputElement>(p, "#eq-enlace-campo");
    await vi.waitFor(() => expect(document.activeElement).toBe(campo));
    expect(campo.labels?.[0]?.textContent).toBe(t("eqEnlaceNoAbrio"));
  });

  // Lo que pasó se lee al llegar el foco: la etiqueta ya lo dice cuando el campo se enfoca, y es distinto según el caso.
  for (const [r, clave] of [
    ["cancelado", "eqEnlaceNoSeMando"],
    [null, "eqEnlaceNoAbrio"],
    ["copy", "eqEnlaceYaCopiado"],
  ] as const) {
    it(`si mandar el enlace sale ${String(r)}, el enlace a la vista dice qué pasó antes de enfocarse`, async () => {
      const m = mundo();
      m.deps.mandar = async () => r;
      const p = await abrirRegistro(m, "sorteo");
      const campo = $q<HTMLInputElement>(p, "#eq-enlace-campo");
      let alEnfocarse = "";
      campo.addEventListener("focus", () => (alEnfocarse = campo.labels?.[0]?.textContent ?? ""));
      $q<HTMLButtonElement>(p, "#eq-mandar").click();
      await vi.waitFor(() => expect(document.activeElement).toBe(campo));
      expect(alEnfocarse).toBe(t(clave));
      expect(campo.selectionStart).toBe(0);
      expect(campo.selectionEnd).toBe(campo.value.length);
    });
  }

  it("si el compartir se cancela después de cerrar el registro, el enlace no queda a la vista en el siguiente", async () => {
    const m = mundo();
    let soltar: (r: Mandado) => void = () => undefined;
    m.deps.mandar = () => new Promise<Mandado>((r) => (soltar = r));
    const p = await abrirRegistro(m, "sorteo");
    $q<HTMLButtonElement>(p, "#eq-mandar").click();
    $q<HTMLButtonElement>(p, "#eq-cerrar").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(true));
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    soltar("cancelado");
    await espera(10);
    expect($q(p, "#eq-enlace-ver").hidden).toBe(true);
    expect(document.activeElement).not.toBe($q(p, "#eq-enlace-campo"));
  });

  it("si el compartir se cancela con el panel cerrado, al volver a abrirlo el enlace no está a la vista", async () => {
    const m = mundo();
    let soltar: (r: Mandado) => void = () => undefined;
    m.deps.mandar = () => new Promise<Mandado>((r) => (soltar = r));
    const p = await abrirRegistro(m, "sorteo");
    $q<HTMLButtonElement>(p, "#eq-mandar").click();
    p.raiz.hidden = true;
    soltar("cancelado");
    await espera(10);
    p.raiz.hidden = false;
    p.pintar();
    expect($q(p, "#eq-enlace-ver").hidden).toBe(true);
    expect(document.activeElement).not.toBe($q(p, "#eq-enlace-campo"));
  });
});

describe("dos registros con el mismo nombre no comparten los cupones (issue 616)", () => {
  /** Abre un registro en modo cupón con el nombre de evento escrito (vacío es la fecha del día) y espera la primera lectura. */
  async function abrirCupon(m: Mundo, nombre: string): Promise<ReturnType<typeof crearPanelDeEquipos>> {
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLInputElement>(p, "#eq-evento").value = nombre;
    $q<HTMLInputElement>(p, 'input[name="eq-modo"][value="cupon"]').checked = true;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    await p.revisar(true);
    return p;
  }

  /** Cierra el registro abierto, suelta la pantalla y deja la lista de tandas vacía para el registro siguiente. */
  async function cerrarRegistro(p: ReturnType<typeof crearPanelDeEquipos>, m: Mundo): Promise<void> {
    $q<HTMLButtonElement>(p, "#eq-cerrar").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(true));
    p.detener();
    document.body.innerHTML = "";
    m.armadas = [];
  }

  /** La nota con la que se mandó la última tanda armada: el nombre del evento del registro. */
  const nombreDelRegistroAbierto = (m: Mundo): string => {
    const guardada = JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}") as { config?: { evento?: string } };
    return guardada.config?.evento ?? "";
  };

  it("dos registros del mismo día sin nombre y un equipo en los dos: el segundo le da su cupón", async () => {
    const m = mundo();
    const a = cuenta();
    // Cada registro tiene su propia sala: sus nombres no se pisan.
    let salas = 0;
    m.deps.crearSala = async () => ({ ...SALA, id: `Sala${++salas}Abcd` });
    const primero = await abrirCupon(m, "");
    const notaPrimero = nombreDelRegistroAbierto(m);
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(primero)).toHaveLength(1));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, a, EVENTO, notaPrimero));
      return { tipo: "enviado", hash: "TX1" };
    };
    await primero.darCupones();
    expect(m.armadas).toEqual([[a]]);
    expect(filas(primero)[0]?.dataset.estado).toBe("cupon");
    await cerrarRegistro(primero, m);
    const segundo = await abrirCupon(m, "");
    const notaSegundo = nombreDelRegistroAbierto(m);
    // La nota del segundo registro es otra: el cupón del primero no cuenta como propio.
    expect(notaSegundo).not.toBe(notaPrimero);
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(segundo)).toHaveLength(1));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(2, a, EVENTO, notaSegundo));
      return { tipo: "enviado", hash: "TX2" };
    };
    await segundo.darCupones();
    expect(m.armadas).toEqual([[a]]);
    expect(filas(segundo)[0]?.dataset.estado).toBe("cupon");
  });

  it("cerrar y volver a abrir el mismo evento con nombre no da un segundo cupón al mismo equipo", async () => {
    const m = mundo();
    const a = cuenta();
    const primero = await abrirCupon(m, "Feria del libro");
    expect(nombreDelRegistroAbierto(m)).toBe("feria-del-libro");
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(primero)).toHaveLength(1));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, a, EVENTO, "feria-del-libro"));
      return { tipo: "enviado", hash: "TX1" };
    };
    await primero.darCupones();
    expect(m.armadas).toEqual([[a]]);
    await cerrarRegistro(primero, m);
    const segundo = await abrirCupon(m, "Feria del libro");
    // Al abrir se dice que ya hay cupones con ese nombre, con su acción para seguir.
    expect($q(segundo, "#eq-antes").textContent).toBe(t("eqCuponesDeAntes"));
    expect($q(segundo, "#eq-antes-caja").hidden).toBe(false);
    $q<HTMLButtonElement>(segundo, "#eq-antes-ok").click();
    expect($q(segundo, "#eq-antes-caja").hidden).toBe(true);
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(segundo)).toHaveLength(1));
    await segundo.darCupones();
    // Ya tiene su cupón de este nombre: no se manda otro.
    expect(m.armadas).toEqual([]);
    expect(filas(segundo)[0]?.dataset.estado).toBe("cupon");
  });

  it("dos nombres distintos que se cortan al mismo texto avisan al abrir y no mandan un segundo cupón al mismo equipo", async () => {
    const m = mundo();
    const a = cuenta();
    const NOTA = "space-apps-santa-cr";
    const primero = await abrirCupon(m, "Space Apps Santa Cruz A");
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(primero)).toHaveLength(1));
    m.deps.aprobar = async () => {
      m.pagos.push(pago(1, a, EVENTO, NOTA));
      return { tipo: "enviado", hash: "TX1" };
    };
    await primero.darCupones();
    expect(m.armadas).toEqual([[a]]);
    await cerrarRegistro(primero, m);
    const segundo = await abrirCupon(m, "Space Apps Santa Cruz B");
    expect($q(segundo, "#eq-antes-caja").hidden).toBe(false);
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(segundo)).toHaveLength(1));
    await segundo.darCupones();
    // Ya tiene un cupón con esa nota: no se le manda otro.
    expect(m.armadas).toEqual([]);
    expect(filas(segundo)[0]?.dataset.estado).toBe("cupon");
  });

  it("dos pestañas sobre el mismo registro nunca dan dos cupones", async () => {
    const m = mundo();
    const a = cuenta();
    const p1 = await abrirCupon(m, "Feria");
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p1)).toHaveLength(1));
    // La segunda pestaña abre el mismo registro guardado (misma sala y mismo nombre).
    const p2 = crearPanelDeEquipos(m.deps);
    document.body.append(p2.raiz);
    await p2.revisar(true);
    await equipoLlega(m, 1, a, "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p2)).toHaveLength(1));
    let enviados = 0;
    m.deps.aprobar = async () => {
      enviados++;
      m.pagos.push(pago(enviados, a, EVENTO, "feria"));
      return { tipo: "enviado", hash: `TX${enviados}` };
    };
    await p1.darCupones();
    expect(m.armadas).toEqual([[a]]);
    // La segunda pestaña lee la red de nuevo y ve el cupón: no manda otro.
    await p2.darCupones();
    expect(enviados).toBe(1);
    expect(m.armadas).toEqual([[a]]);
    p1.detener();
    p2.detener();
  });
});

describe("el aviso de cupones de otro registro con el mismo nombre (issue 683)", () => {
  const NOTA = "feria-del-libro";

  /** Abre un registro en modo cupón con ese nombre y espera la primera lectura. */
  async function abrirCupon(m: Mundo, nombre: string): Promise<ReturnType<typeof crearPanelDeEquipos>> {
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLInputElement>(p, "#eq-evento").value = nombre;
    $q<HTMLInputElement>(p, 'input[name="eq-modo"][value="cupon"]').checked = true;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    await p.revisar(true);
    return p;
  }

  /** Recarga la página: para el panel y arma otro que retoma el registro guardado, como al volver a entrar. */
  function recargar(p: ReturnType<typeof crearPanelDeEquipos>, m: Mundo): ReturnType<typeof crearPanelDeEquipos> {
    p.detener();
    document.body.innerHTML = "";
    const otro = crearPanelDeEquipos(m.deps);
    document.body.append(otro.raiz);
    return otro;
  }

  const guardado = (m: Mundo): { antes?: string } => JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}") as { antes?: string };

  it("sin cupones de antes con ese nombre, el aviso no sale ni queda guardado", async () => {
    const m = mundo();
    const p = await abrirCupon(m, "Feria del libro");
    expect($q(p, "#eq-antes-caja").hidden).toBe(true);
    expect($q(p, "#eq-antes").textContent).toBe("");
    expect(guardado(m).antes).toBeUndefined();
    p.detener();
  });

  it("al retomar un registro guardado sin aviso, sus propios cupones no hacen salir el aviso", async () => {
    const m = mundo();
    const p = await abrirCupon(m, "Feria del libro");
    // Este mismo registro da un cupón con su nota, y después se recarga la página.
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const retomado = recargar(p, m);
    await retomado.revisar(true);
    expect($q(retomado, "#eq-antes-caja").hidden).toBe(true);
    retomado.detener();
  });

  it("al recargar con el aviso sin confirmar, el registro retomado lo muestra hasta que se confirma", async () => {
    const m = mundo();
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const p = await abrirCupon(m, "Feria del libro");
    expect($q(p, "#eq-antes-caja").hidden).toBe(false);
    expect(guardado(m).antes).toBe("a-la-vista");
    const retomado = recargar(p, m);
    expect($q(retomado, "#eq-antes-caja").hidden).toBe(false);
    expect($q(retomado, "#eq-antes").textContent).toBe(t("eqCuponesDeAntes"));
    // Confirmado, se borra de lo guardado y no vuelve al recargar otra vez.
    $q<HTMLButtonElement>(retomado, "#eq-antes-ok").click();
    expect($q(retomado, "#eq-antes-caja").hidden).toBe(true);
    expect(guardado(m).antes).toBeUndefined();
    const otraVez = recargar(retomado, m);
    await otraVez.revisar(true);
    expect($q(otraVez, "#eq-antes-caja").hidden).toBe(true);
    otraVez.detener();
  });

  it("si la primera lectura falla y se recarga, el aviso queda pendiente y sale en la primera lectura que anda", async () => {
    const m = mundo();
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const leerPagos = m.deps.pagos;
    let falla = true;
    m.deps.pagos = async (c) => (falla ? null : leerPagos(c));
    const p = await abrirCupon(m, "Feria del libro");
    expect($q(p, "#eq-antes-caja").hidden).toBe(true);
    expect(guardado(m).antes).toBe("por-mirar");
    // Se recarga antes de que una lectura salga bien: el registro retomado todavía tiene que mirar.
    const retomado = recargar(p, m);
    falla = false;
    await retomado.revisar(true);
    expect($q(retomado, "#eq-antes-caja").hidden).toBe(false);
    expect(guardado(m).antes).toBe("a-la-vista");
    retomado.detener();
  });

  /** Si algo entre el elemento y el panel está escondido (el panel mismo se muestra y se esconde aparte). */
  const escondidoEnElPanel = (el: Element | null, raiz: HTMLElement): boolean => {
    for (let n = el; n && n !== raiz; n = n.parentElement) if (n instanceof HTMLElement && n.hidden) return true;
    return el === null;
  };

  it("el aviso llega al lector de pantalla por una región que ya estaba en la página, fuera de la caja escondida", async () => {
    const m = mundo();
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    // Antes del aviso la región ya existe, vacía y sin ningún ancestro escondido: así el lector anuncia lo que se escribe.
    const region = $q(p, "#eq-antes-aviso");
    expect(region.getAttribute("role")).toBe("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(escondidoEnElPanel(region, p.raiz)).toBe(false);
    expect(region.textContent).toBe("");
    $q<HTMLInputElement>(p, "#eq-cuenta").value = EVENTO;
    $q<HTMLInputElement>(p, "#eq-evento").value = "Feria del libro";
    $q<HTMLInputElement>(p, 'input[name="eq-modo"][value="cupon"]').checked = true;
    $q<HTMLButtonElement>(p, "#eq-abrir").click();
    await vi.waitFor(() => expect($q(p, "#eq-sala").hidden).toBe(false));
    await p.revisar(true);
    expect($q(p, "#eq-antes-caja").hidden).toBe(false);
    expect($q(p, "#eq-antes-aviso")).toBe(region);
    expect(escondidoEnElPanel(region, p.raiz)).toBe(false);
    expect(region.textContent).toBe(t("eqCuponesDeAntes"));
    // El párrafo de la caja no es otra región viva: el aviso se anuncia una sola vez.
    expect($q(p, "#eq-antes").getAttribute("role")).toBeNull();
    expect($q(p, "#eq-antes").getAttribute("aria-live")).toBeNull();
    p.detener();
  });

  it("guardia de regresión: el aviso no ofrece cerrar el registro, y Seguir con este registro no toca la sala, sus equipos ni lo guardado", async () => {
    const m = mundo();
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const p = await abrirCupon(m, "Feria del libro");
    await equipoLlega(m, 1, cuenta(), "Uno", "aceptado");
    await vi.waitFor(() => expect(filas(p)).toHaveLength(1));
    const cerrar = vi.spyOn(m.deps, "cerrarSala");
    const botones = [...$q(p, "#eq-antes-caja").querySelectorAll("button")];
    expect(botones.map((b) => b.id)).toEqual(["eq-antes-ok"]);
    const antes = JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}") as Record<string, unknown>;
    expect(antes.antes).toBe("a-la-vista");
    const nombres = filas(p).map((f) => f.textContent);
    botones[0]?.click();
    expect(cerrar).not.toHaveBeenCalled();
    expect($q(p, "#eq-sala").hidden).toBe(false);
    // Los equipos siguen en la lista, y lo guardado es lo mismo salvo la marca del aviso, que ya se confirmó.
    expect(filas(p).map((f) => f.textContent)).toEqual(nombres);
    const despues = JSON.parse(m.deps.almacen.getItem("tinkazo.equipos.sala") ?? "{}") as Record<string, unknown>;
    expect(despues).toEqual({ ...antes, antes: undefined });
    expect(despues.sala).toEqual(antes.sala);
    expect(despues.config).toEqual(antes.config);
    const { TEXTOS_EQUIPOS } = await import("../equipos/textos");
    expect(TEXTOS_EQUIPOS.es.eqCuponesDeAntesOtro).toBeUndefined();
    expect(TEXTOS_EQUIPOS.en.eqCuponesDeAntesOtro).toBeUndefined();
    p.detener();
  });

  it("Seguir con este registro esconde el aviso y el foco pasa a la siguiente acción del registro, no al principio", async () => {
    const m = mundo();
    m.pagos.push(pago(1, cuenta(), EVENTO, NOTA));
    const p = await abrirCupon(m, "Feria del libro");
    const seguir = $q<HTMLButtonElement>(p, "#eq-antes-ok");
    seguir.focus();
    expect(document.activeElement).toBe(seguir);
    seguir.click();
    expect($q(p, "#eq-antes-caja").hidden).toBe(true);
    const foco = document.activeElement as HTMLElement | null;
    expect(foco).not.toBe(document.body);
    expect(escondidoEnElPanel(foco, p.raiz)).toBe(false);
    expect($q(p, "#eq-sala").contains(foco)).toBe(true);
    // Lo que oye el lector se vacía con el aviso confirmado.
    expect($q(p, "#eq-antes-aviso").textContent).toBe("");
    p.detener();
  });

  it("antes de abrir, la vista del nombre dice que va la fecha con unas letras propias del registro, en es y en", async () => {
    const m = mundo();
    const p = crearPanelDeEquipos(m.deps);
    document.body.append(p.raiz);
    const campo = $q<HTMLInputElement>(p, "#eq-evento");
    campo.value = "日本語";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    // Lo que se guarda lleva unas letras del registro: la vista no muestra la fecha sola.
    expect($q(p, "#eq-evento-vista").textContent).not.toContain("2026-11-14");
    const { TEXTOS_EQUIPOS } = await import("../equipos/textos");
    for (const k of ["eqEventoAyuda", "eqEventoDescartado"]) {
      expect(TEXTOS_EQUIPOS.es[k], `es ${k}`).toMatch(/letras propias/);
      expect(TEXTOS_EQUIPOS.en[k], `en ${k}`).toMatch(/letters of its own/);
    }
  });
});
