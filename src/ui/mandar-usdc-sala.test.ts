// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { USDC_MAINNET } from "../stellar/pagos";
import type { CostoDelRetiro } from "../stellar/pagos-regla";
import type { CuentaMirada, LecturaDeCuenta } from "../stellar/usdc-cuenta";
import type { Apartado } from "../sala/campana-premios";
import type { PagoMandado } from "../stellar/pagos-mandados";
import type { CuentaDejada, PremioParaMandar } from "./campana-premios";
import { type DatosDelEnvio, type DepsDeMandar, type ResultadoDelEnvio, abrirMandar, depsDelSitio, puedeRecibir } from "./mandar-usdc";

const h = vi.hoisted(() => ({ billetera: null as unknown }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("../stellar/wallet-pollar", () => ({
  submitsItself: (w: { propia?: boolean }) => w.propia !== true,
  MARCA_DEL_RETIRO: "marca-del-retiro",
  leerMarcaDeLaCuenta: () => null,
}));

/**
 * Mandar un premio que lleva la sala de la campaña (`enSala`, issue 584): se aparta justo antes de firmar, sin un sí no se firma, y a
 * la sala se le dice que no salió solo cuando se sabe. Todo con cuentas de mentira: nada sale de la prueba.
 */
const YO = Keypair.random().publicKey();
const SUYA = Keypair.random().publicKey();
const OTRA = Keypair.random().publicKey();
const D = 10_000_000n;
const COSTO: CostoDelRetiro = { stroops: D / 2n, destino: Keypair.random().publicKey() };
const HUELLA = "cd".repeat(32);
const DE_DONDE = "La dejó desde su celular, a las 21:40. Letras: KXRP";
/** El pago de otro premio, que la sala ya tiene anotado. */
const DE_OTRO = "0a".repeat(32);

const mirada = (saldo: string | null): CuentaMirada => ({
  secuencia: "500",
  saldos: saldo === null ? [] : [{ code: "USDC", issuer: USDC_MAINNET.issuer, saldo, limite: "922337203685.4775807", autorizada: true, patrocinador: null }],
  xlm: "2.0000000",
  xlmComprometido: "0.0000000",
  subentradas: 1,
  patrocinando: 0,
  patrocinadas: 1,
});

interface Mundo {
  deps: Partial<DepsDeMandar>;
  sala: PremioParaMandar;
  lecturas: Record<string, LecturaDeCuenta>;
  /** Lo que pasó, en orden. */
  pasos: string[];
  enviados: (DatosDelEnvio | undefined)[];
  /** La cuenta que cada pedido de apartar dijo que se veía. */
  vistas: (string | null)[];
}

function mundo(o: { resultado?: () => Promise<ResultadoDelEnvio>; apartar?: PremioParaMandar["apartar"]; destino?: string | null; yaEsta?: Apartado; releer?: CuentaDejada | "no-libre" | "red"; descartar?: Apartado; deps?: Partial<DepsDeMandar> } = {}): Mundo {
  const m: Mundo = {
    lecturas: {},
    pasos: [],
    enviados: [],
    vistas: [],
    sala: {
      ...(o.destino === null ? {} : { destino: o.destino ?? SUYA, deDonde: DE_DONDE }),
      apartar: async (p) => {
        m.pasos.push(`apartar ${p.destino} ${p.tx}`);
        m.vistas.push(p.cuenta);
        return o.apartar ? o.apartar(p) : "ok";
      },
      salio: async (tx) => void m.pasos.push(`salio ${tx}`),
      noSalio: async (tx) => void m.pasos.push(`no-salio ${tx}`),
      desde: 1_766_000_000,
      sabidos: () => [DE_OTRO],
      yaEsta: async (p) => {
        m.pasos.push(p === null ? "ya-esta sin saber cual" : `ya-esta ${p.destino} ${p.tx}`);
        return o.yaEsta ?? "ok";
      },
      releer: async () => o.releer ?? {},
      descartar: async (cuenta) => {
        m.pasos.push(`descartar ${cuenta}`);
        return o.descartar ?? "ok";
      },
    },
    deps: {
      red: "mainnet",
      costo: async () => COSTO,
      mirar: async (c) => (c === YO ? mirada("121.5000000") : (m.lecturas[c] ?? mirada("0.0000000"))),
      preparar: async (d) =>
        puedeRecibir(m.lecturas[d.destino] ?? mirada("0.0000000"), d.red, d.monto) ? { ok: true, xdr: `ARMADO:${d.destino}` } : { ok: false, motivo: "no-recibe" },
      pegar: async () => OTRA,
      huella: async () => HUELLA,
      ocupada: async () => false,
      yaMandado: async () => "ninguno",
      enviar: async (_xdr, _origen, datos) => {
        m.pasos.push("firmar");
        m.enviados.push(datos);
        return o.resultado ? o.resultado() : "listo";
      },
      ...o.deps,
    },
  };
  return m;
}

const abrir = (m: Mundo): void => abrirMandar({ address: YO, saldo: 1_215_000_000n, llega: 40n * D, para: "Ana P., lugar 1", enSala: m.sala, premio: { evento: "evt-1", puesto: 0 } }, m.deps);
const boton = (k: string): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(`[data-mandar="${k}"]`);
const dir = (): string | null => document.querySelector('[data-mandar="dir"]')?.textContent ?? null;
const principal = (): HTMLButtonElement => document.querySelector(".dlg-main") as HTMLButtonElement;
const dicho = (): string => document.querySelector(".dlg-estado")?.textContent ?? "";
const listo = (): Promise<void> => vi.waitFor(() => expect(principal().disabled).toBe(false));

beforeEach(() => {
  document.body.innerHTML = "";
  setLang("es");
  h.billetera = null;
});
afterEach(() => vi.restoreAllMocks());

describe("la cuenta que dejó quien ganó", () => {
  it("la ventana abre con ella puesta y Mandar listo, sin pegar nada, y Usar otra dirección queda de apoyo", async () => {
    const m = mundo();
    abrir(m);
    await listo();
    expect(dir()).toBe(SUYA);
    expect(boton("pegar-dir")).toBeNull();
    expect(boton("pegar-nota")).toBeNull();
    expect(boton("otra")?.textContent).toBe("Usar otra dirección");
  });

  it("Usar otra dirección trae Pegar dirección, y se puede volver a la que dejó", async () => {
    const m = mundo();
    abrir(m);
    await listo();
    boton("otra")?.click();
    expect(dir()).toBeNull();
    expect(principal().disabled).toBe(true);
    boton("pegar-dir")?.click();
    await vi.waitFor(() => expect(dir()).toBe(OTRA));
    boton("dejada")?.click();
    await listo();
    expect(dir()).toBe(SUYA);
    expect(boton("pegar-dir")).toBeNull();
  });

  it("dice de dónde vino y con qué letras compararla, y con otra dirección puesta dice que no es esa", async () => {
    const m = mundo();
    const pista = (): string | null => document.querySelector('[data-mandar="de-donde"]')?.textContent ?? null;
    abrir(m);
    await listo();
    expect(pista()).toBe(DE_DONDE);
    boton("otra")?.click();
    expect(pista()).toBeNull();
    boton("pegar-dir")?.click();
    await vi.waitFor(() => expect(pista()).toBe("Esta no es la cuenta que dejó desde su celular."));
    // Quien organiza la eligió a propósito: se manda ahí, y la sala sabe qué cuenta estaba a la vista.
    await listo();
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toContain("firmar"));
    expect(m.enviados[0]?.destino).toBe(OTRA);
    expect(m.vistas).toEqual([SUYA]);
  });

  it("si la cambió con la ventana abierta no se firma nada: muestra la nueva, lo dice, y recién con otro toque la manda", async () => {
    let primera = true;
    const nueva = Keypair.random().publicKey();
    const apartar = async (): Promise<Apartado> => {
      const r = primera ? "cambio" : "ok";
      primera = false;
      return r;
    };
    const m = mundo({ apartar, releer: { destino: nueva, deDonde: "La dejó desde su celular, a las 21:52. Letras: TDHG" } });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(dicho()).toBe("Cambió la cuenta donde recibe su premio y no mandamos nada. Mirala de nuevo antes de mandar."));
    expect(dir()).toBe(nueva);
    expect(document.querySelector('[data-mandar="de-donde"]')?.textContent).toContain("TDHG");
    expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`]);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`, `apartar ${nueva} ${HUELLA}`, "firmar", `salio ${HUELLA}`]));
    expect(m.vistas).toEqual([SUYA, nueva]);
  });

  it("si la dejó recién, con una dirección pegada en la ventana, también se muestra la suya y no se manda a la pegada", async () => {
    const m = mundo({ destino: null, apartar: async (p) => (p.cuenta === SUYA ? "ok" : "cambio"), releer: { destino: SUYA, deDonde: DE_DONDE } });
    abrir(m);
    boton("pegar-dir")?.click();
    await listo();
    expect(dir()).toBe(OTRA);
    principal().click();
    await vi.waitFor(() => expect(dir()).toBe(SUYA));
    expect(m.vistas).toEqual([null]);
    expect(m.pasos).not.toContain("firmar");
  });

  it("si cambió y no se puede leer la nueva, o el premio ya no está libre, no se manda y lo dice", async () => {
    for (const [r, texto, termina] of [["red", "no mandamos nada", false], ["no-libre", "Se está mandando", true]] as const) {
      document.body.innerHTML = "";
      const m = mundo({ apartar: async () => "cambio", releer: r });
      abrir(m);
      await listo();
      principal().click();
      await vi.waitFor(() => expect(dicho(), r).toContain(texto));
      await listo();
      expect(principal().textContent === "Cerrar", r).toBe(termina);
      expect(m.pasos, r).toEqual([`apartar ${SUYA} ${HUELLA}`]);
    }
  });

  it("Descartar esta cuenta la saca, dice qué pedirle y deja pegar una dirección", async () => {
    const m = mundo();
    abrir(m);
    await listo();
    expect(boton("descartar")?.textContent).toBe("Descartar esta cuenta");
    boton("descartar")?.click();
    await vi.waitFor(() => expect(dicho()).toBe("Listo, esa cuenta ya no está. Pedile que toque de nuevo Recibir mi premio en su celular."));
    expect(m.pasos).toEqual([`descartar ${SUYA}`]);
    expect(dir()).toBeNull();
    expect(principal().disabled).toBe(true);
    expect(boton("descartar")).toBeNull();
    expect(document.activeElement).toBe(boton("pegar-dir"));
  });

  it("si no se pudo descartar lo dice y la cuenta sigue, y si ya era otra muestra esa", async () => {
    abrir(mundo({ descartar: "red" }));
    await listo();
    boton("descartar")?.click();
    await vi.waitFor(() => expect(dicho()).toContain("Se cortó la conexión"));
    expect(dir()).toBe(SUYA);
    document.body.innerHTML = "";
    abrir(mundo({ descartar: "cambio", releer: { destino: OTRA, deDonde: DE_DONDE } }));
    await listo();
    boton("descartar")?.click();
    await vi.waitFor(() => expect(dir()).toBe(OTRA));
    await vi.waitFor(() => expect(dicho()).toContain("Cambió la cuenta"));
  });

  it("si todavía no puede recibir dice qué pedirle, y Mirar de nuevo la vuelve a mirar", async () => {
    const m = mundo();
    m.lecturas[SUYA] = mirada(null);
    abrir(m);
    await vi.waitFor(() => expect(dicho()).toContain("Preparar mi cuenta"));
    expect(principal().disabled).toBe(true);
    delete m.lecturas[SUYA];
    boton("mirar")?.click();
    await listo();
    expect(dir()).toBe(SUYA);
  });

  it("si es la misma cuenta que manda, lo dice y no se manda", async () => {
    abrir(mundo({ destino: YO }));
    await vi.waitFor(() => expect(dicho()).toContain("La cuenta que dejó es la tuya"));
    expect(principal().disabled).toBe(true);
  });

  it("si no dejó ninguna, la ventana es la de siempre, con Pegar dirección", async () => {
    abrir(mundo({ destino: null }));
    expect(boton("pegar-dir")).not.toBeNull();
    expect(boton("otra")).toBeNull();
    expect(boton("dejada")).toBeNull();
  });
});

describe("apartar antes de firmar", () => {
  it("aparta el premio con la huella del pago, después firma ese mismo pago y le dice a la sala que salió", async () => {
    const m = mundo();
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`, "firmar", `salio ${HUELLA}`]));
    expect(m.enviados[0]).toMatchObject({ destino: SUYA, apartado: HUELLA, premio: { evento: "evt-1", puesto: 0 } });
    await vi.waitFor(() => expect(principal().textContent).toBe("Cerrar"));
  });

  it("al apartar le manda a la sala el pago armado, entero y sin firmar: es el mismo que después se firma", async () => {
    let dado: { sobre: string; tx: string } | undefined;
    const firmados: string[] = [];
    const m = mundo({
      apartar: async (p) => {
        dado = p;
        return "ok";
      },
      deps: {
        enviar: async (xdr) => {
          firmados.push(xdr);
          return "listo";
        },
      },
    });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(firmados).toEqual([`ARMADO:${SUYA}`]));
    expect(dado).toMatchObject({ tx: HUELLA, sobre: `ARMADO:${SUYA}` });
  });

  it("sin un sí no firma nada, y lo dice", async () => {
    for (const [r, texto, termina] of [
      ["en-camino", "Se está mandando", true],
      ["mandado", "ya se mandó", true],
      ["red", "no mandamos nada", false],
      ["de-otro", "Ese pago ya es el de otro premio", false],
      ["ocupada", "Hay otro envío en camino", false],
      ["reloj", "La hora de este aparato está mal", false],
      // La sala y el sitio no están de acuerdo, por ejemplo en el costo: se dice, y la ventana queda para probar más tarde.
      ["sobre", "El servicio se está poniendo al día y no mandamos nada", false],
    ] as const) {
      document.body.innerHTML = "";
      const m = mundo({ apartar: async () => r });
      abrir(m);
      await listo();
      principal().click();
      await vi.waitFor(() => expect(m.pasos, r).toEqual([`apartar ${SUYA} ${HUELLA}`]));
      await vi.waitFor(() => expect(dicho(), r).toContain(texto));
      // Terminado: con el botón listo otra vez, no quedó nada por firmar.
      await listo();
      expect(m.pasos, r).toEqual([`apartar ${SUYA} ${HUELLA}`]);
      expect(principal().textContent === "Cerrar", r).toBe(termina);
    }
  });

  it("si la sala todavía no conoce el costo nuevo, la ventana muestra el de antes y recién con otro toque lo manda", async () => {
    const DE_ANTES = { ...COSTO, stroops: 5_000_000n };
    const NUEVO = { ...COSTO, stroops: 12_000_000n };
    const cifra = (k: string): string | null => document.querySelector(`[data-mandar="${k}"]`)?.textContent ?? null;
    let vez = 0;
    const m = mundo({
      apartar: async () => (++vez === 1 ? "sobre" : "ok"),
      deps: { costo: async () => NUEVO, costoMenorDeAntes: (c) => (c.stroops > DE_ANTES.stroops ? DE_ANTES : null) },
    });
    abrir(m);
    await listo();
    expect([cifra("sale"), cifra("costo")]).toEqual(["41,20 dólares digitales", "1,20 dólares digitales"]);
    principal().click();
    await vi.waitFor(() => expect(cifra("costo")).toBe("0,50 dólares digitales"));
    await listo();
    expect([cifra("sale"), cifra("llega")]).toEqual(["40,50 dólares digitales", "40,00 dólares digitales"]);
    expect(dicho()).toBe("Todavía no se mandó. El costo bajó a 0,50 dólares digitales. Tocá Mandar otra vez.");
    expect(m.pasos).not.toContain("firmar");
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toContain("firmar"));
    expect(m.enviados).toHaveLength(1);
    expect(m.enviados[0]).toMatchObject({ monto: 405_000_000n, costo: DE_ANTES, envio: true });
  });

  it("en inglés dice lo mismo, con el nombre del botón", async () => {
    setLang("en");
    const m = mundo({
      apartar: async () => "sobre",
      deps: { costo: async () => ({ ...COSTO, stroops: 12_000_000n }), costoMenorDeAntes: () => ({ ...COSTO, stroops: 5_000_000n }) },
    });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(dicho()).toBe("It hasn't been sent yet. The cost went down to 0.50 digital dollars. Tap Send again."));
    expect(principal().textContent).toBe("Send");
    expect(m.pasos).not.toContain("firmar");
  });

  it("si con el de antes tampoco lo aparta, lo dice y no sigue probando", async () => {
    const m = mundo({
      apartar: async () => "sobre",
      deps: { costo: async () => ({ ...COSTO, stroops: 12_000_000n }), costoMenorDeAntes: (c) => (c.stroops > 5_000_000n ? COSTO : null) },
    });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toHaveLength(1));
    await listo();
    principal().click();
    await vi.waitFor(() => expect(dicho()).toContain("El servicio se está poniendo al día"));
    expect(m.pasos).toHaveLength(2);
    expect(m.pasos).not.toContain("firmar");
  });

  it("sin poder leer la huella no se aparta ni se firma, y no le echa la culpa a la conexión ni invita a repetir", async () => {
    const m = mundo({ deps: { huella: async () => null } });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(dicho()).toContain("No pudimos comprobar el envío, así que no mandamos nada."));
    expect(dicho()).toContain("escribinos a hola@tinkazo.app");
    expect(dicho()).not.toContain("conexión");
    expect(principal().textContent).toBe("Cerrar");
    expect(m.pasos).toEqual([]);
  });

  it("un pago sin su costo, que vive más de lo que la sala espera y la billetera no manda, no se aparta ni se firma", async () => {
    const m = mundo({ deps: { costo: async () => null } });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(dicho()).toContain("No se pudo mandar. Tus dólares digitales siguen en tu cuenta."));
    expect(m.pasos).toEqual([]);
  });

  it("si la ventana se cierra mientras se aparta, no firma y lo suelta", async () => {
    let soltar: (r: "ok") => void = () => undefined;
    const m = mundo({ apartar: () => new Promise((r) => (soltar = r)) });
    abrir(m);
    await listo();
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toHaveLength(1));
    document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
    soltar("ok");
    await vi.waitFor(() => expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`, `no-salio ${HUELLA}`]));
  });
});

describe("un premio que quizás ya se pagó por fuera de la sala", () => {
  const PREVIO: PagoMandado = { tx: "ef".repeat(32), a: OTRA, monto: 40n * D, cuando: 1_766_300_000 };
  const pregunta = (): string => document.querySelector('[data-mandar="previo"]')?.textContent ?? "";
  const pie = (): string => (principal().parentElement as HTMLElement).style.display;
  const hasta = (texto: string): Promise<void> => vi.waitFor(() => expect(pregunta()).toContain(texto));

  it("lo busca con la cuenta que manda, el premio entero y los pagos que la sala ya conoce, y sin contestar no manda nada", async () => {
    const pedidos: unknown[] = [];
    const m = mundo({ deps: { yaMandado: async (b) => (pedidos.push(b), PREVIO) } });
    abrir(m);
    await listo();
    principal().click();
    await hasta(`Ya mandaste 40,00 dólares digitales a ${OTRA.slice(0, 4)}…${OTRA.slice(-4)} el `);
    expect(pregunta()).toContain("¿Era este premio?");
    expect(pedidos).toEqual([{ origen: YO, destino: SUYA, llega: 40n * D, desde: 1_766_000_000, sabidos: [DE_OTRO] }]);
    expect(m.pasos).toEqual([]);
    // Sin contestar no hay otra acción, y el foco está en la que no mueve plata.
    expect(pie()).toBe("none");
    expect(document.activeElement).toBe(boton("previo-si"));
  });

  it("Sí, ya lo mandé: la sala lo anota como mandado con ese pago y no se firma nada", async () => {
    const m = mundo({ deps: { yaMandado: async () => PREVIO } });
    abrir(m);
    await listo();
    principal().click();
    await hasta("¿Era este premio?");
    boton("previo-si")?.click();
    await vi.waitFor(() => expect(dicho()).toContain("Este premio quedó como mandado"));
    expect(m.pasos).toEqual([`ya-esta ${OTRA} ${PREVIO.tx}`]);
    expect(pie()).toBe("");
    expect(principal().textContent).toBe("Cerrar");
    expect(document.activeElement).toBe(principal());
  });

  it("un pago que salió mientras se armaba este también se ve: se busca con el pago ya armado", async () => {
    // El otro aparato lo mandó justo después de tocar Mandar acá. Si la búsqueda fuera antes de armar, este saldría con la secuencia nueva.
    let armado = false;
    const m = mundo();
    const preparar = m.deps.preparar as DepsDeMandar["preparar"];
    m.deps.preparar = async (d) => {
      armado = true;
      return preparar(d);
    };
    m.deps.yaMandado = async () => (armado ? PREVIO : "ninguno");
    abrir(m);
    await listo();
    principal().click();
    await hasta("¿Era este premio?");
    expect(m.pasos).toEqual([]);
  });

  it("si ese pago ya era el de otro premio lo dice, y al probar de nuevo no pregunta otra vez por él", async () => {
    const m = mundo({ yaEsta: "de-otro", deps: { yaMandado: async (b) => (b.sabidos.includes(PREVIO.tx) ? "ninguno" : PREVIO) } });
    abrir(m);
    await listo();
    principal().click();
    await hasta("¿Era este premio?");
    boton("previo-si")?.click();
    await vi.waitFor(() => expect(dicho()).toContain("Ese pago ya es el de otro premio"));
    await listo();
    expect(principal().textContent).not.toBe("Cerrar");
    principal().click();
    await vi.waitFor(() => expect(m.pasos).toEqual([`ya-esta ${OTRA} ${PREVIO.tx}`, `apartar ${SUYA} ${HUELLA}`, "firmar", `salio ${HUELLA}`]));
  });

  it("si la sala no lo pudo anotar lo dice, y si ya estaba mandado también", async () => {
    for (const [r, texto, termina] of [["red", "no mandamos nada", false], ["mandado", "ya se mandó", true]] as const) {
      document.body.innerHTML = "";
      const m = mundo({ yaEsta: r, deps: { yaMandado: async () => PREVIO } });
      abrir(m);
      await listo();
      principal().click();
      await hasta("¿Era este premio?");
      boton("previo-si")?.click();
      await vi.waitFor(() => expect(dicho(), r).toContain(texto));
      await listo();
      expect(principal().textContent === "Cerrar", r).toBe(termina);
      expect(m.pasos, r).toEqual([`ya-esta ${OTRA} ${PREVIO.tx}`]);
    }
  });

  it("No, mandar el premio: vuelve a buscar sin ese pago, pregunta por el que siga y recién sin ninguno lo manda", async () => {
    const otro = { ...PREVIO, tx: "ee".repeat(32), a: SUYA };
    const m = mundo({ deps: { yaMandado: async (b) => [PREVIO, otro].find((p) => !b.sabidos.includes(p.tx)) ?? "ninguno" } });
    abrir(m);
    await listo();
    principal().click();
    await hasta(OTRA.slice(-4));
    boton("previo-no")?.click();
    await hasta(SUYA.slice(-4));
    expect(m.pasos).toEqual([]);
    boton("previo-no")?.click();
    await vi.waitFor(() => expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`, "firmar", `salio ${HUELLA}`]));
  });

  it("con demasiados movimientos para mirarlos todos pregunta igual, y con el no lo manda", async () => {
    const m = mundo({ deps: { yaMandado: async () => "muchos" } });
    abrir(m);
    await listo();
    principal().click();
    await hasta("¿Ya mandaste este premio?");
    boton("previo-no")?.click();
    await vi.waitFor(() => expect(m.pasos).toContain("firmar"));
  });

  it("con demasiados movimientos, el sí también queda anotado: ese premio no se vuelve a ofrecer", async () => {
    const m = mundo({ deps: { yaMandado: async () => "muchos" } });
    abrir(m);
    await listo();
    principal().click();
    await hasta("¿Ya mandaste este premio?");
    boton("previo-si")?.click();
    await vi.waitFor(() => expect(dicho()).toContain("Este premio quedó como mandado"));
    expect(m.pasos).toEqual(["ya-esta sin saber cual"]);
    expect(principal().textContent).toBe("Cerrar");
  });

  it("sin poder mirar la red no aparta ni firma, y deja probar de nuevo", async () => {
    for (const yaMandado of [async () => "red" as const, async () => Promise.reject(new Error("sin red"))]) {
      document.body.innerHTML = "";
      const m = mundo({ deps: { yaMandado } });
      abrir(m);
      await listo();
      principal().click();
      await vi.waitFor(() => expect(dicho()).toContain("no mandamos nada"));
      await listo();
      expect(m.pasos).toEqual([]);
    }
  });
});

describe("cómo terminó", () => {
  it("cuando se sabe que no salió, lo suelta y se puede probar de nuevo", async () => {
    for (const r of ["no-salio", "no-aprobado", "no-coincide"] as const) {
      document.body.innerHTML = "";
      const m = mundo({ resultado: async () => r });
      abrir(m);
      await listo();
      principal().click();
      await vi.waitFor(() => expect(m.pasos, r).toEqual([`apartar ${SUYA} ${HUELLA}`, "firmar", `no-salio ${HUELLA}`]));
      await listo();
    }
  });

  it("con cualquier duda no le dice nada a la sala: queda en camino y no se ofrece mandar de nuevo", async () => {
    for (const resultado of [async () => "en-curso" as const, async () => Promise.reject(new Error("se cortó"))]) {
      document.body.innerHTML = "";
      const m = mundo({ resultado });
      abrir(m);
      await listo();
      principal().click();
      await vi.waitFor(() => expect(principal().textContent).toBe("Cerrar"));
      expect(dicho()).toBe("Se está mandando. No lo mandes de nuevo.");
      expect(m.pasos).toEqual([`apartar ${SUYA} ${HUELLA}`, "firmar"]);
    }
  });
});

describe("la billetera del sitio con un premio apartado", () => {
  const datos: DatosDelEnvio = { red: "mainnet", origen: YO, destino: SUYA, monto: 40n * D, nota: { tipo: "ninguna" }, apartado: HUELLA };
  const con = (r: unknown): void => {
    h.billetera = { address: YO, votaPorContenido: () => true, retirar: async () => r };
  };

  it("salió solo si el pago que salió es este: el de otro envío que seguía en camino queda en duda", async () => {
    con({ estado: "salio", hash: HUELLA });
    expect(await depsDelSitio().enviar("XDR", YO, datos)).toBe("listo");
    con({ estado: "salio", hash: "ef".repeat(32) });
    expect(await depsDelSitio().enviar("XDR", YO, datos)).toBe("en-curso");
    con({ estado: "incierto" });
    expect(await depsDelSitio().enviar("XDR", YO, datos)).toBe("en-curso");
  });

  it("no va por ningún camino que no sepa decir que un pago no salió: no firma nada", async () => {
    const signAndSubmit = vi.fn();
    const signTransaction = vi.fn();
    h.billetera = { address: YO, signAndSubmit, signTransaction };
    expect(await depsDelSitio().enviar("XDR", YO, datos)).toBe("no-salio");
    h.billetera = { address: YO, propia: true, signAndSubmit, signTransaction };
    expect(await depsDelSitio().enviar("XDR", YO, datos)).toBe("no-salio");
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(signTransaction).not.toHaveBeenCalled();
  });
});
