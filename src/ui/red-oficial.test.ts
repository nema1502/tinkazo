// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import type { EstadoDelPatrocinio } from "../stellar/patrocinador";

/**
 * La caja de la red con el cobro por uso del modo Oficial: el chequeo de fondo (900 ms después de la cuenta y la lista)
 * lee `/cupo`, y ahí los sellos que quedan son lo menor entre el mes y los sorteos oficiales. Una cuenta sin acceso, o
 * sin sorteos, tiene cero sellos sin haber llegado al tope del mes: la caja no puede decir «Ya usaste los sorteos
 * gratis de este mes» ni quedarse con el botón de sellar, que es lo que lleva a la caja del cupón. La red, el portero y
 * la cuenta son de mentira.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const LIBERA = Date.UTC(2026, 11, 1);

const h = vi.hoisted(() => ({ estado: null as unknown, consultas: 0, cobro: true, sinChequeo: false, sinSaldo: false, caro: false, sinModulo: false, traba: null as Promise<void> | null, practicar: vi.fn(() => true) }));

vi.mock("./wallet-ui", () => ({ canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" }) }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => h.practicar() }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return h.sinSaldo ? { ...o.network, name: "mainnet" } : o.network;
    },
  };
});
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ verError: () => undefined }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => false }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => h.cobro, redPrincipalConPollar: () => !h.sinSaldo }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null, xlmBalance: async () => 0 }));
vi.mock("../stellar/evento-pagado", async (orig) => {
  const real = await orig<typeof import("../stellar/evento-pagado")>();
  return { ...real, siLoPago: (...a: Parameters<typeof real.siLoPago>) => (h.sinModulo ? Promise.reject(new Error("sin-modulo")) : real.siLoPago(...a)) };
});
vi.mock("../stellar/chequeo-red", async (orig) => {
  const real = await orig<typeof import("../stellar/chequeo-red")>();
  const verde: Diagnostico = {
    nivel: "verde",
    caso: null,
    casos: [],
    red: "mainnet",
    rpc: null,
    pagador: "patrocinado",
    costoXlm: 0.2,
    rojoXlm: 1,
    ms: 300,
    ledger: 1,
    protocolo: 29,
    inclusionP90: 100,
    saldoXlm: null,
    restaurar: false,
    sinInternet: false,
    sinChequeo: false,
    motivo: "x",
    hora: 0,
  };
  return { ...real, chequearRed: async () => ({
      ...verde,
      ...(h.sinSaldo ? { nivel: "rojo", caso: "sin-saldo", casos: [{ caso: "sin-saldo", nivel: "rojo" }], pagador: "propio", saldoXlm: 0.01 } : {}),
      ...(h.caro ? { nivel: "rojo", caso: "costo-alto", casos: [{ caso: "costo-alto", nivel: "rojo" }], costoXlm: 0.6, rojoXlm: 0.33 } : {}),
      sinChequeo: h.sinChequeo,
      hora: Date.now(),
    }),
  };
});
vi.mock("../stellar/patrocinador", async (orig) => {
  const real = await orig<typeof import("../stellar/patrocinador")>();
  return {
    ...real,
    estadoDelPatrocinio: async (g: string) => {
      h.consultas++;
      await h.traba;
      const estado = h.estado as EstadoDelPatrocinio;
      // Como el de verdad: cada respuesta se avisa a la página.
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: g, estado } }));
      return estado;
    },
  };
});
// El sello de muestra del chequeo: no hace falta, la red es de mentira.
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => CUENTA, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("../stellar/rpc-red", () => ({ rpcRed: () => ({ actual: () => "https://rpc", lista: () => ["https://rpc"], cambiar: () => undefined }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));

const oficial = (sellos: number, acceso: boolean, quedan: number): EstadoDelPatrocinio => ({
  rige: "portero",
  cupo: { sellos: { usados: 0, max: 100, quedan: sellos }, sorteos: { usados: 0, max: 100, quedan: 100 }, liberaEn: LIBERA },
  oficial: { acceso, sorteos: { quedan, proximoVence: null } },
});

/** Lo mismo, con el servicio que cuenta el evento entero como uno: con lugar para otro sello hoy, o sin él. */
const conEvento = (lugar: boolean): EstadoDelPatrocinio => {
  const e = oficial(9, true, 5) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
  const evento = { prendida: true, horas: 12, tandas: 2, premios: 50, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, lugar, tope: { quedan: 9, max: 12, vuelve: null } };
  return { ...e, oficial: { ...e.oficial, evento } } as EstadoDelPatrocinio;
};

const caja = (): HTMLElement => document.getElementById("red-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const visible = (): boolean => caja().style.display === "block";

let r: typeof import("./red");
const sellar = vi.fn(async () => undefined);

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML =
    '<button id="btn-freeze">Sellar la lista</button><aside id="red-estado" style="display:none"></aside><div id="red-fila"></div><button id="btn-red"><span id="btn-red-txt"></span></button><div id="names"></div>';
  h.consultas = 0;
  h.cobro = true;
  h.sinChequeo = false;
  h.practicar.mockClear();
  h.sinSaldo = false;
  h.caro = false;
  h.sinModulo = false;
  h.traba = null;
  r = await import("./red");
  sellar.mockClear();
  r.iniciarRed({ sellar });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Dos nombres y la cuenta: lo que dispara el chequeo de fondo, 900 ms después. */
async function hayListaYMira(): Promise<void> {
  const names = document.getElementById("names") as HTMLElement;
  names.replaceChildren(document.createElement("span"), document.createElement("span"));
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
  await vi.waitFor(() => expect(h.consultas).toBeGreaterThan(0), { timeout: 4000, interval: 20 });
  await new Promise((x) => setTimeout(x, 50));
}

it("cuando la cuenta de quien ya salió en otra pestaña se tapa, su dirección se va de la caja, y el motivo queda", async () => {
  h.sinSaldo = true;
  const { taparLaCuenta } = await import("./cuenta-tapada");
  document.getElementById("names")?.replaceChildren(document.createElement("span"), document.createElement("span"));
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
  await vi.waitFor(() => expect(caja().textContent).toContain(CUENTA), { timeout: 10_000, interval: 20 });
  const motivo = caja().querySelector(".red-frase")?.textContent;
  taparLaCuenta(true);
  expect(caja().textContent).not.toContain(CUENTA);
  expect(visible()).toBe(true);
  expect(caja().querySelector(".red-frase")?.textContent).toBe(motivo);
});

describe("el chequeo de fondo con el cobro por uso", () => {
  it("una cuenta sin acceso no ve el tope del mes: el botón sigue siendo «Sellar la lista»", async () => {
    h.estado = oficial(0, false, 0);
    await hayListaYMira();
    expect(visible()).toBe(false);
    expect(r.hayAccionDeRed()).toBe(false);
    expect(r.alApretarSellar()).toBe(false);
    expect(boton().textContent).not.toContain("sin sello");
  });

  it("si la revisión de la red no pudo correr, igual se le pregunta al portero con la página quieta: el toque ya no le pregunta (#576)", async () => {
    h.sinChequeo = true;
    h.estado = oficial(5, true, 5);
    await hayListaYMira();
    expect(h.consultas).toBe(1);
    expect(visible()).toBe(false);
    // En el toque de Sellar no sale ninguna consulta por esto.
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    try {
      expect(await r.chequearAntesDeSellar()).toBe(true);
      expect(h.consultas).toBe(1);
      r.limpiarRed();
      expect(await r.chequearAntesDeSellar()).toBe(true);
      expect(h.consultas).toBe(1);
    } finally {
      marcarTocoSellar(false);
    }
  });

  it("una cuenta que gastó sus sorteos oficiales tampoco: «Se te acabaron» es de la compuerta del sello", async () => {
    h.estado = oficial(0, true, 0);
    await hayListaYMira();
    expect(visible()).toBe(false);
    expect(r.alApretarSellar()).toBe(false);
  });

  it("con sorteos de sobra y cero sellos sí es el tope del mes, como siempre", async () => {
    h.estado = oficial(0, true, 5);
    await hayListaYMira();
    expect(visible()).toBe(true);
    expect(caja().dataset.caso).toBe("sin-patrocinio");
    expect(r.hayAccionDeRed()).toBe(true);
  });

  it("si el acceso cambia (se canjeó un cupón), la caja del cupo de antes se va y se vuelve a mirar", async () => {
    h.estado = oficial(0, true, 5);
    await hayListaYMira();
    expect(visible()).toBe(true);
    const antes = h.consultas;
    // El canje: el portero ahora cuenta 3 sorteos más y el mes no está lleno.
    h.estado = oficial(8, true, 8);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: h.estado } }));
    expect(visible()).toBe(false);
    expect(r.hayAccionDeRed()).toBe(false);
    // Se vuelve a mirar, sin lo medido antes del canje.
    await vi.waitFor(() => expect(h.consultas).toBeGreaterThan(antes), { timeout: 4000, interval: 20 });
    await new Promise((x) => setTimeout(x, 50));
    expect(visible()).toBe(false);
  });

  it("la misma respuesta otra vez no borra nada ni vuelve a mirar sin parar", async () => {
    h.estado = oficial(0, true, 5);
    await hayListaYMira();
    // Las páginas de las pruebas de antes escuchan lo mismo, y para ellas el tope lleno es nuevo: miran una vez, y se las espera.
    for (let vistas = -1; vistas !== h.consultas; await new Promise((x) => setTimeout(x, 1200))) vistas = h.consultas;
    const antes = h.consultas;
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: h.estado } }));
    expect(visible()).toBe(true);
    await new Promise((x) => setTimeout(x, 1200));
    expect(h.consultas).toBe(antes);
  });

  it("sin acceso, la caja de la red ofrece «Usar un cupón» como principal y sella con el paso abierto en el cupón", async () => {
    const { t } = await import("../i18n");
    await r.mostrarSinPatrocinio({ motivo: "ajena" });
    expect(boton().textContent).toBe(t("cupoOfUsarCupon"));
    expect(caja().textContent).toContain(t("errAnchor.porteroSinAlta"));
    // «Seguir sin sello» queda en chiquito, con su confirmación de siempre.
    const chicos = [...caja().querySelectorAll("button")].map((b) => b.textContent);
    expect(chicos).toContain(t("redAccSinSello"));
    expect(r.alApretarSellar()).toBe(true);
    expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, conCupon: true });
    expect(visible()).toBe(false);
  });
});

describe("el chequeo de fondo con el cobro por uso apagado (VITE_ALTA sin prender)", () => {
  // Sin el cobro por uso no corre la compuerta del acceso: el chequeo de fondo es lo que frena, como antes. Si no frenara,
  // una cuenta de Google sin acceso firmaría un sello que el portero rechaza, y esa firma cuesta igual.
  it("una cuenta sin acceso sigue frenada: la caja dice el tope y «Sellar la lista» no sella", async () => {
    h.cobro = false;
    h.estado = oficial(0, false, 0);
    await hayListaYMira();
    expect(visible()).toBe(true);
    expect(caja().dataset.caso).toBe("sin-patrocinio");
    expect(r.hayAccionDeRed()).toBe(true);
  });

  it("una cuenta con acceso que gastó sus sorteos, también", async () => {
    h.cobro = false;
    h.estado = oficial(0, true, 0);
    await hayListaYMira();
    expect(visible()).toBe(true);
    expect(caja().dataset.caso).toBe("sin-patrocinio");
  });
});

// Al final del archivo: cada prueba deja su página escuchando, y esta cambia lo que se sabe de la cuenta con la página quieta.
describe("contando el evento entero como uno", () => {
  /** Lo que dice el servicio de una cuenta con un evento de empresa pagado, o sin él. */
  const conEmpresa = (empresa?: unknown): EstadoDelPatrocinio => {
    const e = conEvento(true) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
    return { ...e, oficial: { ...e.oficial, evento: { ...e.oficial?.evento, empresa } } } as EstadoDelPatrocinio;
  };

  // Las pruebas de antes dejan su módulo escuchando en la misma página, y también pinta la caja: cada una espera a la suya.
  it("una noche cara, con un evento de empresa pagado: avisa y deja sellar", async () => {
    h.caro = true;
    h.estado = conEmpresa({ cierres: 4 });
    await hayListaYMira();
    await vi.waitFor(() => expect(caja().textContent).toContain("Hoy sellar cuesta más de lo normal, pero se puede."), { timeout: 4000, interval: 20 });
    await vi.waitFor(() => expect(r.hayAccionDeRed()).toBe(false), { timeout: 4000, interval: 20 });
  });

  it("una noche cara, sin él: la caja roja sale antes del toque, como siempre", async () => {
    h.caro = true;
    h.estado = conEmpresa();
    await hayListaYMira();
    await vi.waitFor(() => expect(caja().dataset.caso).toBe("costo-alto"), { timeout: 4000, interval: 20 });
    await vi.waitFor(() => expect(r.hayAccionDeRed()).toBe(true), { timeout: 4000, interval: 20 });
  });

  it("una noche cara, si recién después se sabe que lo pagó, la caja roja se va sola con la página quieta", async () => {
    h.caro = true;
    h.estado = conEmpresa({ cierres: 4 });
    // El servicio tarda más que el tope: la caja no lo espera.
    let soltar: () => void = () => undefined;
    h.traba = new Promise((listo) => (soltar = listo));
    await hayListaYMira();
    await vi.waitFor(() => expect(r.hayAccionDeRed()).toBe(true), { timeout: 10_000, interval: 20 });
    expect(caja().dataset.caso).toBe("costo-alto");
    soltar();
    await vi.waitFor(() => expect(caja().textContent).toContain("Hoy sellar cuesta más de lo normal, pero se puede."), { timeout: 4000, interval: 20 });
    await vi.waitFor(() => expect(r.hayAccionDeRed()).toBe(false), { timeout: 4000, interval: 20 });
  });

  it("una noche cara, si no se puede saber si lo pagó, la caja roja sale igual antes del toque", async () => {
    h.caro = true;
    h.sinModulo = true;
    h.estado = conEmpresa({ cierres: 4 });
    // Sin ese módulo no se le pregunta nada al servicio: se espera la caja, y no una consulta.
    (document.getElementById("names") as HTMLElement).append(document.createElement("span"), document.createElement("span"));
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
    await vi.waitFor(() => expect(caja().dataset.caso).toBe("costo-alto"), { timeout: 4000, interval: 20 });
    await vi.waitFor(() => expect(r.hayAccionDeRed()).toBe(true), { timeout: 4000, interval: 20 });
  });

  it("si el servicio se queda sin lugar con la página quieta, la caja lo dice y la tecla pasa a Prueba. Con lugar otra vez, se va", async () => {
    h.estado = conEvento(true);
    await hayListaYMira();
    expect(visible()).toBe(false);
    h.estado = conEvento(false);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: h.estado } }));
    // Las páginas de las pruebas de antes pintan en la misma caja, y pueden llegar primero: se espera a que la acción sea de esta.
    await vi.waitFor(() => expect([visible(), r.hayAccionDeRed()]).toEqual([true, true]), { timeout: 4000, interval: 20 });
    expect(caja().textContent).toContain("Hoy ya hubo muchos sorteos y ahora no entra otro.");
    expect(boton().textContent).toContain("Sortear en Prueba");
    expect(r.alApretarSellar()).toBe(true);
    expect(h.practicar).toHaveBeenCalledTimes(1);
    expect(sellar).not.toHaveBeenCalled();
    h.estado = conEvento(true);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: h.estado } }));
    await vi.waitFor(() => expect(visible()).toBe(false), { timeout: 4000, interval: 20 });
    expect(r.hayAccionDeRed()).toBe(false);
  });

  it("si se llena el tope de los sorteos gratis la caja lo dice antes del toque, y si se levanta con la caja puesta, vuelve Sellar", async () => {
    // Solo cambia el tope: los mismos sorteos, el mismo acceso y el mismo lugar.
    const conTope = (lleno: boolean): EstadoDelPatrocinio => {
      const e = conEvento(true) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
      const tope = lleno ? { quedan: 0, max: 8, vuelve: Date.now() + 3_600_000, deRegalo: true as const } : { quedan: 1, max: 12, vuelve: null, deRegalo: true as const, crece: true as const };
      return { ...e, cupo: { ...e.cupo, sellos: { usados: 8, max: 8, quedan: lleno ? 0 : 1 } }, oficial: { ...e.oficial, evento: { ...e.oficial?.evento, tope } } } as EstadoDelPatrocinio;
    };
    const llega = (lleno: boolean): void => {
      h.estado = conTope(lleno);
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: h.estado } }));
    };
    h.estado = conTope(false);
    await hayListaYMira();
    expect(r.hayAccionDeRed()).toBe(false);
    llega(true);
    await vi.waitFor(() => expect([visible(), r.hayAccionDeRed()]).toEqual([true, true]), { timeout: 4000, interval: 20 });
    expect(caja().dataset.caso).toBe("sin-patrocinio");
    llega(false);
    await vi.waitFor(() => expect([visible(), r.hayAccionDeRed()]).toEqual([false, false]), { timeout: 4000, interval: 20 });
    expect(r.alApretarSellar()).toBe(false);
  });
});
