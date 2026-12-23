// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quien organiza siempre tiene cómo mandar el premio en dólares (issues 584 y 159), con cualquiera de sus sesiones: la propia de Tinkazo
 * con la cuenta que paga guardada en el navegador o sin ella, la de correo, otra billetera, una vencida y ninguna. Con el panel, lo que
 * decide si se puede mandar y la retoma de verdad. La página, la billetera, la sala y la ventana de Mandar son de mentira: acá no se
 * firma nada ni se mueve plata.
 */

interface Billetera {
  address: string;
  submitsItself?: true;
  label?: string;
  votaPorContenido?: () => boolean;
  sesionPerdida?: () => boolean;
}
const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  mandar: true,
  billetera: null as unknown,
  sesion: null as { label: string; address: string } | null,
  abiertas: [] as { address: string; llega: bigint; para: string; alSoltar?: () => void }[],
  entradas: 0,
  /** Termina la entrada con Google que está abierta, con cuenta o sin ella. */
  terminar: null as (() => void) | null,
}));
vi.mock("../stellar/config", async (original) => {
  const real = await original<typeof import("../stellar/config")>();
  return { ...real, network: new Proxy(real.network, { get: (t, k) => (k === "name" ? h.red : Reflect.get(t, k)) }) };
});
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("./mandar-usdc", () => ({ mandarPermitido: () => h.mandar, abrirMandar: (o: (typeof h.abiertas)[number]) => void h.abiertas.push(o) }));
vi.mock("./pagar-premio", () => ({ saldoDeLaCuenta: async () => 1_000_000_000n }));
vi.mock("../stellar/wallet-pollar", () => ({
  MARCA_DEL_RETIRO: "marca",
  leerMarcaDeLaCuenta: () => null,
  submitsItself: (w: Billetera | null) => w?.submitsItself === true,
}));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion, entrar: async () => undefined, trasLaRetoma: () => Promise.resolve(), claveDeSellar: () => "freeze", entraConGoogle: () => true, openPicker: async () => undefined }));

import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { leerCampana } from "../campana/modelo";
import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { olvidarLoDeAntes, ponerLoDeAntes } from "../ingreso/las-de-antes";
import { guardarOrg } from "../sala/campana-org";
import type { Comprobado, PremioEnSala } from "../sala/campana-premios";
import { mandarPremioReal } from "./campana-mandar-real";
import { TOPE_DE_LA_GUARDADA_MS, cuentaDelPremioReal } from "./campana-premio-cuenta";
import { SALA, type Mundo, type Panel, campanaDeArchivo, cerrarTodos, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";
import { type ParaLaQuePaga, retomarLaQuePagaCon } from "./cuenta-que-paga";

const PERSONA = `tk:${"a".repeat(64)}`;
const LA_QUE_PAGA = cuentaDePrueba(5);
const OTRA = cuentaDePrueba(6);
const DE_ANA = cuentaDePrueba(7);
const FALTA = "Para mandarlo falta la cuenta con que pagaste.";
const ELEGIR = "Elegir mi cuenta de Google";
const CON_MANDAR = "Mirá el código en el celular de quien ganó, compará sus letras con las de su fila y tocá Mandar. Si falta su cuenta, pedile que toque Recibir mi premio.";
const SIN_CUENTA = "Mirá el código en el celular de quien ganó. Para mandar su premio, elegí la cuenta de Google con que pagaste.";

const deGoogle = (address = LA_QUE_PAGA): Billetera => ({ address, submitsItself: true, label: "Google", votaPorContenido: () => true, sesionPerdida: () => false });

/** La página de mentira: qué cuenta tiene puesta y la que quedó guardada en el navegador. */
const pagina = { guardada: null as string | null, retomas: 0, vueltas: 0, espera: null as Promise<void> | null, sinRed: false, soltadas: [] as number[], dice: { como: "en-camino" } as Comprobado };
const avisar = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: h.sesion?.address ?? null }));
function ponerLaPropia(): void {
  h.sesion = { label: "Tinkazo", address: PERSONA };
  h.billetera = null;
  avisar();
}
function ponerGoogle(address = LA_QUE_PAGA): void {
  h.sesion = { label: "Google", address };
  h.billetera = deGoogle(address);
  avisar();
  terminarLaEntrada();
}
/** La ventana de Google se cerró: con la cuenta ya puesta en la página o, si la persona la canceló, sin ninguna. */
function terminarLaEntrada(): void {
  h.terminar?.();
  h.terminar = null;
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
  reiniciarElPuente();
  Object.assign(h, { red: "mainnet", mandar: true, billetera: null, sesion: null, abiertas: [], entradas: 0, terminar: null });
  Object.assign(pagina, { guardada: null, retomas: 0, vueltas: 0, espera: null, sinRed: false, soltadas: [], dice: { como: "en-camino" } });
  let retomada = false;
  retomarLaQuePagaCon({
    hay: () => h.sesion?.label === "Tinkazo" && pagina.guardada !== null,
    retomar: async (esSuya: (cuenta: string) => boolean, para?: ParaLaQuePaga) => {
      pagina.retomas++;
      await pagina.espera;
      if (pagina.sinRed) return null;
      if (pagina.guardada === null || !esSuya(pagina.guardada) || para?.sigue() === false) return null;
      retomada = true;
      ponerGoogle(pagina.guardada);
      return pagina.guardada;
    },
    volver: () => {
      if (!retomada) return;
      retomada = false;
      pagina.vueltas++;
      ponerLaPropia();
    },
    // Se anota con cuántas entradas se la cerró: tiene que ser antes de abrir Google.
    soltar: () => {
      pagina.soltadas.push(h.entradas);
      pagina.guardada = null;
    },
  });
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
  olvidarLoDeAntes();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

interface Compu {
  m: Mundo;
  p: Panel;
}
const premiosDeAhora = (): PremioEnSala[] => [{ cuenta: DE_ANA, letras: "QX7", dejada: 1 }, {}];

/** El resultado a la vista en una compu, con la sala `premios`, que comparten todas las que se le abran. */
async function resultado(premios: PremioEnSala[] = premiosDeAhora(), idioma: "es" | "en" = "es", avisada = true): Promise<Compu> {
  const m = mundo();
  m.idioma = idioma;
  Object.defineProperty(m, "cuenta", { get: () => (h.billetera as Billetera | null)?.address ?? null });
  m.deps.entrar = () => {
    h.entradas++;
    return new Promise<void>((listo) => (h.terminar = listo));
  };
  const real = mandarPremioReal();
  m.deps.mandarPremio = {
    puede: real.puede,
    abrir: real.abrir,
    cuenta: cuentaDelPremioReal(),
    enSala: {
      leer: async () => structuredClone(premios),
      apartar: async (_s, puesto, x) => {
        const p = premios[puesto] as PremioEnSala;
        if (p.estado) return p.estado === "mandado" ? "mandado" : "en-camino";
        Object.assign(p, { estado: "apartado", destino: x.destino, tx: x.tx });
        return "ok";
      },
      anotar: async () => "red",
      descartar: async () => "red",
      mandado: async (_s, puesto) => {
        (premios[puesto] as PremioEnSala).estado = "mandado";
        return true;
      },
      soltar: async () => false,
      fallo: async () => false,
      comprobar: async () => pagina.dice,
      enLaRed: async () => "duda",
      ayuda: () => "#",
    },
  };
  const leida = leerCampana(JSON.parse(JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: ["400000000", "400000000"] }))));
  if (!leida.ok) throw new Error(leida.campo);
  m.deps.campanaDeSala = async () => leida.campana;
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada", cuenta: LA_QUE_PAGA });
  m.sala.fase = "sorteada";
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  await suelta(3);
  ponerPaso({
    paso: "resultado",
    otraBilletera: false,
    enMano: true,
    filas: [
      { cuenta: lineaDePrueba(1), nombre: "Ana P.", avisada, alta: "esperando", codigo: "0421" },
      { cuenta: lineaDePrueba(2), nombre: "Beto R.", avisada, alta: "esperando", codigo: "7310" },
    ],
  });
  await vi.waitFor(() => expect(fila({ m, p }, 0).textContent).not.toContain(idioma === "es" ? "Un momento" : "One moment"));
  await suelta(6);
  return { m, p };
}

const fila = (c: Compu, n: number): HTMLElement => c.p.raiz.querySelectorAll<HTMLElement>("#cpo-ganadoras > li")[n] as HTMLElement;
const rotulos = (c: Compu, n: number): string[] => [...fila(c, n).querySelectorAll("button")].map((b) => b.textContent ?? "");
const boton = (c: Compu, n: number, rotulo: string): HTMLButtonElement => {
  const b = [...fila(c, n).querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent === rotulo);
  if (!b) throw new Error(`la fila ${n} no tiene "${rotulo}": ${rotulos(c, n).join(" | ")}`);
  return b;
};
/** El botón principal, arriba de la lista, junto a la línea. */
const principal = (c: Compu): HTMLButtonElement => {
  const suyos = [...c.p.raiz.querySelectorAll<HTMLButtonElement>("button.primary")];
  expect(suyos).toHaveLength(1);
  return suyos[0] as HTMLButtonElement;
};
const linea = (c: Compu): string => texto(c.p, "#cpo-linea");
const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 5_000 });

/** Quien entró con el Google de Tinkazo, con su cuenta de antes. `guardada`: la que quedó en el navegador. */
function conLaPropia(guardada: string | null): void {
  ponerLoDeAntes(PERSONA, { cuentas: [LA_QUE_PAGA], marcas: [] });
  pagina.guardada = guardada;
  ponerLaPropia();
}

/** Las sesiones que no tienen puesta la cuenta que paga, ni la dejaron guardada. */
const SIN_LA_CUENTA: [string, () => void][] = [
  ["la propia de Tinkazo, sin la cuenta que paga guardada", () => conLaPropia(null)],
  [
    "la de correo",
    () => {
      h.sesion = { label: "Email", address: LA_QUE_PAGA };
      h.billetera = { ...deGoogle(), label: "Email" };
    },
  ],
  [
    "otra billetera",
    () => {
      h.sesion = { label: "Varial", address: LA_QUE_PAGA };
      h.billetera = { address: LA_QUE_PAGA };
    },
  ],
  [
    "una de Google que venció",
    () => {
      h.sesion = { label: "Google", address: LA_QUE_PAGA };
      h.billetera = { ...deGoogle(), sesionPerdida: () => true };
    },
  ],
  ["ninguna", () => undefined],
];

describe("sin la cuenta que paga a mano, un solo botón la elige, junto a la línea que lo pide", () => {
  it.each(SIN_LA_CUENTA)("con la sesión: %s", async (_cual, preparar) => {
    preparar();
    const c = await resultado();
    // Lo que ya se sabe de la cuenta de quien ganó se ve igual, con sus letras.
    expect(fila(c, 0).textContent).toContain("Letras: QX7");
    // La línea de arriba no habla de un botón que no está, y las filas no lo repiten.
    expect(linea(c)).toBe(SIN_CUENTA);
    expect(principal(c).textContent).toBe(ELEGIR);
    for (const n of [0, 1]) expect(rotulos(c, n)).toEqual(["Ver código"]);
    principal(c).click();
    expect(h.entradas).toBe(1);
    // Vuelve con la cuenta que paga: la primera fila por mandar, lista y con el foco, y la principal ya no está.
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 1)).toContain("Mandar 40,00"));
    expect(document.activeElement).toBe(boton(c, 0, "Mandar 40,00"));
    expect(c.p.raiz.querySelector("button.primary")).toBeNull();
    expect(linea(c)).toBe(CON_MANDAR);
    // Elegirla no abre nada solo: Mandar lo toca la persona.
    expect(h.abiertas).toEqual([]);
  });

  it("con alguien por avisar la principal es Avisar, y cada fila trae el suyo: al volver, el foco queda en esa fila", async () => {
    const c = await resultado(premiosDeAhora(), "es", false);
    expect(principal(c).textContent).toContain("Ana P.");
    for (const n of [0, 1]) {
      expect(fila(c, n).textContent).toContain(FALTA);
      expect(rotulos(c, n)).toContain(ELEGIR);
    }
    expect(boton(c, 0, ELEGIR).getAttribute("aria-label")).toBe(`${ELEGIR}: Ana P., lugar 1`);
    boton(c, 1, ELEGIR).click();
    expect(h.entradas).toBe(1);
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 1)).toContain("Mandar 40,00"));
    expect(document.activeElement).toBe(boton(c, 1, "Mandar 40,00"));
  });

  it("con el primero ya mandado, el foco vuelve al que falta", async () => {
    const c = await resultado([{ estado: "mandado", destino: DE_ANA, tx: "ab".repeat(32) }, {}]);
    principal(c).click();
    ponerGoogle();
    await hasta(() => expect(document.activeElement).toBe(boton(c, 1, "Mandar 40,00")));
  });

  it("en inglés lo dice en inglés", async () => {
    const c = await resultado(premiosDeAhora(), "en", false);
    expect(fila(c, 0).textContent).toContain("To send it you need the account you paid with.");
    expect(rotulos(c, 0)).toContain("Choose my Google account");
    expect(linea(c)).toBe("Check the code on the winner's phone. To send their prize, choose the Google account you paid with.");
  });

  it("si eligió otra cuenta de Google, dice con cuál entrar y ofrece elegir de nuevo: la campaña vuelve sola", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    ponerGoogle(OTRA);
    await hasta(() => expect(vistaDe(c.p)).toBe("elegir"));
    // La línea acompaña al botón: no pide un archivo que no hace falta.
    expect(linea(c)).toBe("Para mandar el premio, elegí la cuenta con que pagaste.");
    expect(texto(c.p, "#cpo-aviso")).toBe(`Entrá con la cuenta que termina en ${LA_QUE_PAGA.slice(-4)}.`);
    const otraVez = [...c.p.raiz.querySelectorAll<HTMLButtonElement>("button.primary")];
    expect(otraVez.map((b) => b.textContent)).toEqual([ELEGIR]);
    otraVez[0]?.click();
    expect(h.entradas).toBe(2);
    ponerGoogle();
    await hasta(() => expect(vistaDe(c.p)).toBe("sorteada"));
  });

  it("si elige mal dos veces, la segunda también dice con cuál entrar", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    ponerGoogle(OTRA);
    await hasta(() => expect(vistaDe(c.p)).toBe("elegir"));
    principal(c).click();
    // La cuenta equivocada se cierra y la página vuelve un momento a la sesión propia, mientras se elige.
    ponerLaPropia();
    await suelta(1);
    ponerGoogle(cuentaDePrueba(8));
    await hasta(() => expect(texto(c.p, "#cpo-aviso")).toBe(`Entrá con la cuenta que termina en ${LA_QUE_PAGA.slice(-4)}.`));
    expect(principal(c).textContent).toBe(ELEGIR);
  });

  it("si la sesión venció en el medio, el aviso que pide entrar de nuevo se va cuando esa cuenta ya puede mandar", async () => {
    ponerGoogle();
    const c = await resultado();
    let vencida = false;
    (h.billetera as Billetera).sesionPerdida = () => vencida;
    const mandar = boton(c, 0, "Mandar 40,00");
    vencida = true;
    mandar.click();
    await hasta(() => expect(texto(c.p, "#cpo-aviso")).toBe("Con esta sesión ya no se puede mandar el premio. Entrá de nuevo con Google."));
    await hasta(() => expect(principal(c).textContent).toBe(ELEGIR));
    principal(c).click();
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 0)).toContain("Mandar 40,00"));
    expect(texto(c.p, "#cpo-aviso")).toBe("");
  });

  it("donde no se puede mandar con ninguna cuenta no se ofrece elegirla, y la línea no lo promete", async () => {
    h.red = "testnet";
    const c = await resultado();
    expect(rotulos(c, 0)).toEqual(["Ver código"]);
    expect(linea(c)).toBe("Mirá el código en el celular de quien ganó y mandale su premio a la dirección que te pase.");
  });
});

describe("con la cuenta que paga guardada en el navegador", () => {
  it("la fila lleva Mandar: el toque la retoma sin ninguna ventana, abre el premio y al cerrar vuelve a la sesión propia", async () => {
    conLaPropia(LA_QUE_PAGA);
    const c = await resultado();
    expect(rotulos(c, 0)).toEqual(["Ver código", "Mandar 40,00"]);
    expect(linea(c)).toBe(CON_MANDAR);
    // Mirar el resultado no retoma nada.
    expect(pagina.retomas).toBe(0);
    boton(c, 0, "Mandar 40,00").focus();
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(h.abiertas).toHaveLength(1));
    // Sale de la misma cuenta, con el mismo monto y para la misma persona que siempre.
    expect(h.abiertas[0]).toMatchObject({ address: LA_QUE_PAGA, llega: 400_000_000n, para: "Ana P., lugar 1", enSala: { destino: DE_ANA } });
    expect(h.entradas).toBe(0);
    expect(pagina.vueltas).toBe(0);
    h.abiertas[0]?.alSoltar?.();
    await hasta(() => expect(pagina.vueltas).toBe(1));
    await suelta(8);
    expect(h.sesion?.address).toBe(PERSONA);
    // El premio que sigue se manda igual, y el foco no se perdió.
    expect(document.activeElement).toBe(boton(c, 0, "Mandar 40,00"));
    boton(c, 1, "Mandar 40,00").click();
    await hasta(() => expect(h.abiertas).toHaveLength(2));
    expect(pagina.retomas).toBe(2);
  });

  it("la que quedó guardada no es suya: no se usa, se ofrece elegir la suya y se cierra antes de abrir Google", async () => {
    conLaPropia(OTRA);
    const c = await resultado();
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(rotulos(c, 0)).toEqual(["Ver código"]));
    expect(h.sesion?.address).toBe(PERSONA);
    expect(h.abiertas).toEqual([]);
    expect(texto(c.p, "#cpo-aviso")).toBe("Tu cuenta de Google no se abrió. Elegila para mandar el premio.");
    expect(document.activeElement).toBe(principal(c));
    expect(linea(c)).toBe(SIN_CUENTA);
    // Otra lectura de la sesión no vuelve a ofrecer lo que ya no sirvió.
    document.dispatchEvent(new Event("tinkazo:leido"));
    await suelta(8);
    expect(rotulos(c, 0)).toEqual(["Ver código"]);
    // Con ella guardada, entrar la devolvería sin preguntar.
    expect(pagina.soltadas).toEqual([]);
    principal(c).click();
    expect(pagina.soltadas).toEqual([0]);
    expect(h.entradas).toBe(1);
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 0)).toContain("Mandar 40,00"));
    expect(texto(c.p, "#cpo-aviso")).toBe("");
  });

  it("es suya, pero no es la que organiza esta campaña: tampoco se usa", async () => {
    ponerLoDeAntes(PERSONA, { cuentas: [LA_QUE_PAGA, OTRA], marcas: [] });
    pagina.guardada = OTRA;
    ponerLaPropia();
    const c = await resultado();
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(principal(c).textContent).toBe(ELEGIR));
    expect(vistaDe(c.p)).toBe("sorteada");
    expect(h.sesion?.address).toBe(PERSONA);
  });

  it("si tarda demasiado deja probar de nuevo o elegirla, y la que llega tarde no se pone", async () => {
    conLaPropia(LA_QUE_PAGA);
    const c = await resultado();
    let llega = (): void => undefined;
    pagina.espera = new Promise((r) => (llega = r));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    boton(c, 0, "Mandar 40,00").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(rotulos(c, 0)).toEqual(["Ver código", "Un momento…"]);
    // Los módulos de la retoma bajan antes de que empiece a contar.
    while (pagina.retomas === 0) await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_GUARDADA_MS + 10);
    vi.useRealTimers();
    await hasta(() => expect(rotulos(c, 0)).toEqual(["Ver código", "Mandar 40,00", ELEGIR]));
    expect(texto(c.p, "#cpo-aviso")).toBe("Tu cuenta de Google tarda en abrir. Probá de nuevo o elegila.");
    expect(linea(c)).toBe(CON_MANDAR);
    llega();
    await suelta(8);
    expect(h.sesion?.address).toBe(PERSONA);
    expect(h.abiertas).toEqual([]);
    // Ya contestó: el mismo botón la abre, sin otra ventana.
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(h.abiertas).toHaveLength(1));
    expect(h.entradas).toBe(0);
    expect(rotulos(c, 0)).toEqual(["Ver código", "Mandar 40,00"]);
    expect(texto(c.p, "#cpo-aviso")).toBe("");
  });

  it("sin conexión lo dice, no la descarta, y al volver la red el mismo Mandar anda", async () => {
    conLaPropia(LA_QUE_PAGA);
    pagina.sinRed = true;
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const c = await resultado();
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(texto(c.p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo."));
    expect(rotulos(c, 0)).toEqual(["Ver código", "Mandar 40,00", ELEGIR]);
    document.dispatchEvent(new Event("tinkazo:leido"));
    await suelta(8);
    expect(rotulos(c, 0)).toContain("Mandar 40,00");
    pagina.sinRed = false;
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(h.abiertas).toHaveLength(1));
    expect(h.entradas).toBe(0);
  });

  it("si tarda y prefiere elegirla, la guardada se cierra antes de abrir Google", async () => {
    conLaPropia(LA_QUE_PAGA);
    pagina.sinRed = true;
    const c = await resultado();
    boton(c, 1, "Mandar 40,00").click();
    await hasta(() => expect(rotulos(c, 1)).toContain(ELEGIR));
    boton(c, 1, ELEGIR).click();
    expect(pagina.soltadas).toEqual([0]);
    expect(h.entradas).toBe(1);
    ponerGoogle();
    await hasta(() => expect(document.activeElement).toBe(boton(c, 1, "Mandar 40,00")));
  });

  it("si se deja la vista mientras se la espera, no queda descartada", async () => {
    const cuenta = cuentaDelPremioReal();
    conLaPropia(LA_QUE_PAGA);
    expect(await cuenta.retomar({ sirve: () => true, sigue: () => false })).toBe("no-llego");
    expect(await cuenta.retomar({ sirve: () => false, sigue: () => true })).toBe("no-sirve");
    pagina.guardada = null;
    expect(await cuenta.retomar({ sirve: () => true, sigue: () => true })).toBe("no-sirve");
  });

  it("cuando el servicio dice cuáles son sus cuentas, la fila pasa a ofrecer Mandar sin recargar", async () => {
    pagina.guardada = LA_QUE_PAGA;
    ponerLaPropia();
    const c = await resultado();
    expect(principal(c).textContent).toBe(ELEGIR);
    ponerLoDeAntes(PERSONA, { cuentas: [LA_QUE_PAGA], marcas: [] });
    document.dispatchEvent(new Event("tinkazo:leido"));
    await hasta(() => expect(rotulos(c, 0)).toContain("Mandar 40,00"));
  });
});

describe("un premio no se manda dos veces", () => {
  it("dos toques seguidos, y uno en otra fila, retoman una sola vez y abren una sola ventana", async () => {
    conLaPropia(LA_QUE_PAGA);
    const c = await resultado();
    let llega = (): void => undefined;
    pagina.espera = new Promise((r) => (llega = r));
    const mandar = boton(c, 0, "Mandar 40,00");
    const otra = boton(c, 1, "Mandar 40,00");
    mandar.click();
    mandar.click();
    otra.click();
    await hasta(() => expect(pagina.retomas).toBe(1));
    boton(c, 0, "Un momento…").click();
    llega();
    await hasta(() => expect(h.abiertas).toHaveLength(1));
    await suelta(8);
    expect(pagina.retomas).toBe(1);
    expect(h.abiertas).toHaveLength(1);
  });

  it("si se recarga con el premio saliendo, la fila dice que está en camino y no lleva Mandar ni elegir la cuenta", async () => {
    conLaPropia(LA_QUE_PAGA);
    const c = await resultado([{ cuenta: DE_ANA, estado: "apartado", destino: DE_ANA, tx: "ab".repeat(32) }, {}]);
    expect(fila(c, 0).textContent).toContain("Premio en camino");
    expect(rotulos(c, 0)).not.toContain("Mandar 40,00");
    expect(rotulos(c, 0)).not.toContain(ELEGIR);
    expect(rotulos(c, 1)).toContain("Mandar 40,00");
  });

  it("con el mismo resultado en dos pestañas, la segunda no abre el premio que la primera ya apartó, y vuelve a la sesión propia", async () => {
    conLaPropia(LA_QUE_PAGA);
    const premios = premiosDeAhora();
    const c = await resultado(premios);
    // La otra pestaña lo apartó después de que esta dibujó su fila.
    Object.assign(premios[0] as PremioEnSala, { estado: "apartado", destino: DE_ANA, tx: "ab".repeat(32) });
    boton(c, 0, "Mandar 40,00").click();
    await hasta(() => expect(texto(c.p, "#cpo-aviso")).toBe("Ese premio ya se está mandando o ya salió. No hace falta mandarlo de nuevo."));
    expect(h.abiertas).toEqual([]);
    await hasta(() => expect(h.sesion?.address).toBe(PERSONA));
  });
});

describe("la línea de arriba dice lo que se ve en las filas", () => {
  it("con todos mandados dice que ya salieron, con cualquier sesión", async () => {
    const mandado: PremioEnSala = { estado: "mandado", destino: DE_ANA, tx: "ab".repeat(32) };
    const c = await resultado([mandado, mandado]);
    expect(linea(c)).toBe("Todos los premios ya salieron.");
    expect(rotulos(c, 0)).toEqual(["Ver código"]);
  });

  it("sin ninguno libre y alguno en camino, manda a mirar las filas", async () => {
    ponerGoogle();
    const c = await resultado([{ estado: "mandado", destino: DE_ANA }, { estado: "apartado", destino: DE_ANA, tx: "ab".repeat(32) }]);
    expect(linea(c)).toBe("Mirá en cada fila cómo va su premio.");
  });
});

describe("el pedido de elegir la cuenta no queda para otra persona", () => {
  /** Entró otra persona en esta compu: la campaña se aparta como siempre, sin pedirle la cuenta que paga. */
  async function comoSiempre(c: Compu): Promise<void> {
    await hasta(() => expect(vistaDe(c.p)).toBe("elegir"));
    await suelta(3);
    expect(linea(c)).toBe("Elegí el archivo de tu campaña.");
    expect(texto(c.p, "#cpo-aviso")).toBe("");
    expect(principal(c).textContent).toBe("Elegir el archivo");
  }

  it("si se cierra la ventana de Google", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    terminarLaEntrada();
    await suelta(3);
    expect(principal(c).textContent).toBe(ELEGIR);
    ponerGoogle(OTRA);
    await comoSiempre(c);
  });

  it("si después de elegir mal sale, y entra otra persona", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    ponerGoogle(OTRA);
    await hasta(() => expect(principal(c).textContent).toBe(ELEGIR));
    // El perfil de la misma cuenta llega tarde y la página vuelve a avisar: sigue siendo la que se eligió.
    avisar();
    await suelta(3);
    expect(principal(c).textContent).toBe(ELEGIR);
    ponerLaPropia();
    await hasta(() => expect(vistaDe(c.p)).toBe("sorteada"));
    ponerGoogle(cuentaDePrueba(8));
    await comoSiempre(c);
  });

  it("si entró con esa cuenta, pero por el correo, que no puede mandar", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    h.sesion = { label: "Email", address: LA_QUE_PAGA };
    h.billetera = { ...deGoogle(), label: "Email" };
    avisar();
    terminarLaEntrada();
    await suelta(8);
    expect(principal(c).textContent).toBe(ELEGIR);
    ponerGoogle(OTRA);
    await comoSiempre(c);
  });

  it("si se deja la campaña con la ventana de Google abierta, y después se la retoma", async () => {
    conLaPropia(null);
    const c = await resultado();
    principal(c).click();
    const tocar = (rotulo: string): void => {
      const b = [...c.p.raiz.querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent === rotulo);
      if (!b) throw new Error(`falta "${rotulo}": ${[...c.p.raiz.querySelectorAll("button")].map((x) => x.textContent).join(" | ")}`);
      b.click();
    };
    tocar("Elegir otro archivo");
    await hasta(() => expect(vistaDe(c.p)).toBe("olvidar"));
    tocar("Sí, dejarla");
    await hasta(() => expect(vistaDe(c.p)).toBe("elegir"));
    guardarOrg(c.m.almacen, { sala: SALA, fase: "sorteada", cuenta: LA_QUE_PAGA });
    avisar();
    await hasta(() => expect(vistaDe(c.p)).toBe("sorteada"));
    ponerGoogle(OTRA);
    await comoSiempre(c);
  });
});

describe("anotar un premio como pagado es solo de quien tiene la cuenta que paga en la página", () => {
  const PAGADO = "Ya lo pagué por otro lado";
  const NO_LLEGO = "No le llegó";
  const COMPROBAR = "Comprobar si llegó";
  /** Los dos premios en camino, con su hora ya pasada: uno que nadie ve llegar. */
  const vencidos = (): PremioEnSala[] => [0, 1].map((n) => ({ cuenta: DE_ANA, estado: "apartado", destino: DE_ANA, tx: `${n}a`.repeat(32), vencio: true }));

  it.each([...SIN_LA_CUENTA, ["la propia de Tinkazo, con la cuenta que paga guardada", () => conLaPropia(LA_QUE_PAGA)] as [string, () => void]])(
    "con la sesión: %s, la fila dice cómo va y como mucho deja comprobar",
    async (_cual, preparar) => {
      preparar();
      const c = await resultado(vencidos());
      expect(fila(c, 0).textContent).toContain("Premio en camino");
      expect(rotulos(c, 0)).toEqual(["Ver código", COMPROBAR]);
      expect(linea(c)).toBe("Mirá en cada fila cómo va su premio.");
      boton(c, 0, COMPROBAR).click();
      // Comprobado y sin llegar, nadie queda sin salida: la línea y el botón de arriba piden la cuenta que paga.
      await hasta(() => expect(principal(c).textContent).toBe(ELEGIR));
      expect(linea(c)).toBe("Para mandar el premio, elegí la cuenta con que pagaste.");
      expect(rotulos(c, 0)).toEqual(["Ver código", COMPROBAR]);
      // Lo que dice la fila no nombra botones que ahí no están.
      expect(fila(c, 0).textContent).toContain("Ya podés tocar Comprobar si llegó.");
      expect(fila(c, 0).textContent).not.toContain("Ya lo pagué");
      principal(c).click();
      ponerGoogle();
      await hasta(() => expect(rotulos(c, 0)).toContain(PAGADO));
      expect(c.p.raiz.querySelector("button.primary")).toBeNull();
    },
  );

  it("con la prueba de que no salió tampoco se ofrece No le llegó, y con la cuenta que paga sí", async () => {
    conLaPropia(null);
    pagina.dice = { como: "en-camino", confirmable: true };
    const c = await resultado(vencidos());
    await hasta(() => expect(fila(c, 0).textContent).toContain(FALTA));
    expect(rotulos(c, 0)).toEqual(["Ver código", COMPROBAR]);
    expect(principal(c).textContent).toBe(ELEGIR);
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 0)).toEqual(["Ver código", COMPROBAR, NO_LLEGO, PAGADO]));
  });

  it("si la cuenta sale de la página con la pregunta abierta, la pregunta se cierra y no vuelve sola", async () => {
    ponerGoogle();
    pagina.dice = { como: "en-camino", confirmable: true };
    const c = await resultado(vencidos());
    boton(c, 0, PAGADO).click();
    expect(rotulos(c, 0)).toContain("Sí, ya lo pagué");
    conLaPropia(null);
    expect(rotulos(c, 0)).toEqual(["Ver código", COMPROBAR]);
    await hasta(() => expect(principal(c).textContent).toBe(ELEGIR));
    ponerGoogle();
    await hasta(() => expect(rotulos(c, 0)).toContain(PAGADO));
    expect(rotulos(c, 0)).not.toContain("Sí, ya lo pagué");
  });
});
