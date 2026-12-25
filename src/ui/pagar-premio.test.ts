// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { T, setLang } from "../i18n";
import { passphraseDe } from "../stellar/oficiales";
import { txUrl } from "../stellar/config";
import { type LecturaDePago, montoDePago, stroopsDe } from "../stellar/pagos";
import type { Envio, Preparacion } from "../stellar/pagos-envio";
import {
  type Billetera,
  type ContextoDePago,
  type Dependencias,
  type PedidoDePago,
  type Resultado,
  mensajeDe,
  montoFijoDelPremio,
  montoPropuestoDelPremio,
  pagarPremioEn,
  pagarUnPremio,
  textoDelAviso,
} from "./pagar-premio";
import { parecePremioEnPlata } from "./premio-plata";
import { premioParaElCuadro } from "../campana/formato";

const [ORG, GANA, OTRA, PAGA] = [Keypair.random().publicKey(), Keypair.random().publicKey(), Keypair.random().publicKey(), Keypair.random().publicKey()] as [string, string, string, string];
const EMISOR = Keypair.random().publicKey();
const ACTIVO = { code: "USDC", issuer: EMISOR };
const HASH = "cd".repeat(32);
const XDR_ARMADO = "AAAAAgAAAAArmado";
const XDR_FIRMADO = "AAAAAgAAAAFirmado";

const DESDE = 1_800_000_000;
const PEDIDO: PedidoDePago = { red: "testnet", raffleId: "777", puesto: 2, destino: GANA, activo: ACTIVO, monto: "50", desde: DESDE };

const LISTO: Preparacion = { ok: true, xdr: XDR_ARMADO, nota: "tk:premio:777:2", monto: "50.0000000" };

interface Armado {
  deps: Dependencias;
  buscar: ReturnType<typeof vi.fn>;
  preparar: ReturnType<typeof vi.fn>;
  mandar: ReturnType<typeof vi.fn>;
  firmar: ReturnType<typeof vi.fn>;
  pasos: string[];
}

/** Dependencias de mentira: lo que contesta la red y la billetera, y quién fue llamado. */
function armar(
  o: { prep?: Preparacion; envio?: Envio; billetera?: Partial<Billetera> | null; firma?: "firma" | "rechaza"; previo?: LecturaDePago | (() => Promise<LecturaDePago>) } = {},
): Armado {
  const buscar = vi.fn(async (): Promise<LecturaDePago> => (typeof o.previo === "function" ? o.previo() : (o.previo ?? { tipo: "no-hay" })));
  const preparar = vi.fn(async () => o.prep ?? LISTO);
  const mandar = vi.fn(async () => o.envio ?? ({ ok: true, hash: HASH } as Envio));
  const firmar = vi.fn(async () => {
    if (o.firma === "rechaza") throw new Error("wallet-rejected");
    return XDR_FIRMADO;
  });
  const pasos: string[] = [];
  const billetera: Billetera | null =
    o.billetera === null
      ? null
      : { direccion: ORG, firmaAdentro: true, red: async () => passphraseDe("testnet"), firmar, ...o.billetera };
  return { deps: { buscar, preparar, mandar, billetera, alAvanzar: (p) => pasos.push(p) }, buscar, preparar, mandar, firmar, pasos };
}

describe("los pasos de un pago de premio", () => {
  it("con la billetera de quien organiza: mira la red, pide la firma, manda y devuelve el hash", async () => {
    const a = armar();
    const r = await pagarUnPremio(a.deps, PEDIDO);
    expect(r).toEqual({ tipo: "listo", hash: HASH, origen: ORG });
    expect(a.pasos).toEqual(["mirando", "firmando", "enviando"]);
    expect(a.preparar).toHaveBeenCalledWith({ red: "testnet", origen: ORG, destino: GANA, activo: ACTIVO, monto: "50.0000000", raffleId: "777", puesto: 2 });
    expect(a.firmar).toHaveBeenCalledWith(XDR_ARMADO, passphraseDe("testnet"), ORG);
    expect(a.mandar).toHaveBeenCalledWith("testnet", XDR_FIRMADO);
  });

  it("con la billetera abierta paga su cuenta, no la que se haya escrito", async () => {
    const a = armar();
    await pagarUnPremio(a.deps, { ...PEDIDO, cuentaQuePaga: OTRA });
    expect(a.preparar.mock.calls[0]?.[0].origen).toBe(ORG);
  });

  it("un monto que no vale no llega a la red", async () => {
    for (const monto of ["", "0", "-5", "abc", "1.23456789", "50 USDC"]) {
      const a = armar();
      expect(await pagarUnPremio(a.deps, { ...PEDIDO, monto }), monto).toEqual({ tipo: "monto-malo" });
      expect(a.preparar).not.toHaveBeenCalled();
    }
  });

  it("un monto escrito como 1.000 no se paga como un dólar: la persona lo aclara", async () => {
    for (const monto of ["1.000", "2,500", "12.345", "999,999"]) {
      const a = armar();
      expect(await pagarUnPremio(a.deps, { ...PEDIDO, monto }), monto).toEqual({ tipo: "monto-ambiguo" });
      expect(a.preparar).not.toHaveBeenCalled();
    }
  });

  it("un monto que solo puede llevar miles no se paga, y se distingue del que puede ser un decimal", async () => {
    const conMiles = ["1.000.000", "1,000,000", "1.000,50", "1,000.50", "1 000 000", "1 000", "1 000,50", "1\u00a0000", "1'000", "1\u2019000.50", "12.345.678"];
    for (const monto of conMiles) {
      const a = armar();
      expect(await pagarUnPremio(a.deps, { ...PEDIDO, monto }), monto).toEqual({ tipo: "monto-con-miles" });
      expect(a.buscar).not.toHaveBeenCalled();
      expect(a.preparar).not.toHaveBeenCalled();
    }
  });

  it("un decimal que no puede ser un millar se paga tal cual: 0.125 es 0.125", async () => {
    const casos = [["0.125", "0.1250000"], ["0,500", "0.5000000"], ["1000.500", "1000.5000000"], ["1.0000", "1.0000000"]] as const;
    for (const [monto, exacto] of casos) {
      const a = armar();
      expect(await pagarUnPremio(a.deps, { ...PEDIDO, monto }), monto).toMatchObject({ tipo: "listo" });
      expect(a.preparar.mock.calls[0]?.[0].monto, monto).toBe(exacto);
    }
  });

  it("si la cuenta ganadora no puede recibir, lo dice y no pide firmar ni manda nada", async () => {
    for (const motivo of ["destino-sin-linea", "destino-sin-cuenta", "destino-lleno", "origen-sin-saldo", "origen-sin-linea", "origen-sin-cuenta", "sin-red", "datos-invalidos"] as const) {
      const a = armar({ prep: { ok: false, motivo, ...(motivo === "origen-sin-saldo" ? { saldo: "10.0000000" } : {}) } });
      const r = await pagarUnPremio(a.deps, PEDIDO);
      expect(r, motivo).toMatchObject({ tipo: "no-se-puede", motivo });
      expect(a.firmar).not.toHaveBeenCalled();
      expect(a.mandar).not.toHaveBeenCalled();
    }
  });

  it("con una cuenta de Google (Pollar) no se firma acá: devuelve el pago armado, para firmarlo afuera", async () => {
    const a = armar({ billetera: { direccion: PAGA, firmaAdentro: false } });
    const r = await pagarUnPremio(a.deps, PEDIDO);
    expect(r).toEqual({ tipo: "afuera", xdr: XDR_ARMADO, nota: "tk:premio:777:2", origen: PAGA });
    expect(a.firmar).not.toHaveBeenCalled();
    expect(a.mandar).not.toHaveBeenCalled();
    expect(a.pasos).toEqual(["mirando"]);
  });

  it("firmando afuera se puede elegir la cuenta que paga, y tiene que ser una cuenta de verdad", async () => {
    const a = armar({ billetera: { direccion: PAGA, firmaAdentro: false } });
    const r = await pagarUnPremio(a.deps, { ...PEDIDO, cuentaQuePaga: OTRA });
    expect(r).toMatchObject({ tipo: "afuera", origen: OTRA });
    expect(a.preparar.mock.calls[0]?.[0].origen).toBe(OTRA);
    for (const mala of ["Ana", "GABC", `${OTRA}x`]) {
      const b = armar({ billetera: { direccion: PAGA, firmaAdentro: false } });
      expect(await pagarUnPremio(b.deps, { ...PEDIDO, cuentaQuePaga: mala }), mala).toEqual({ tipo: "cuenta-mala" });
      expect(b.preparar).not.toHaveBeenCalled();
    }
  });

  it("sin billetera y sin cuenta escrita, no hay quién pague", async () => {
    const a = armar({ billetera: null });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "cuenta-mala" });
    const b = armar({ billetera: null });
    expect(await pagarUnPremio(b.deps, { ...PEDIDO, cuentaQuePaga: OTRA })).toMatchObject({ tipo: "afuera", origen: OTRA });
  });

  it("si la billetera está en otra red, no pide firmar", async () => {
    const a = armar({ billetera: { red: async () => passphraseDe("mainnet") } });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "otra-red" });
    expect(a.firmar).not.toHaveBeenCalled();
    expect(a.mandar).not.toHaveBeenCalled();
    // Si no se sabe en qué red está, se sigue: la billetera avisa si no es.
    const b = armar({ billetera: { red: async () => null } });
    expect((await pagarUnPremio(b.deps, PEDIDO)).tipo).toBe("listo");
    const c = armar({ billetera: { red: async () => Promise.reject(new Error("sin respuesta")) } });
    expect((await pagarUnPremio(c.deps, PEDIDO)).tipo).toBe("listo");
  });

  it("si no se firma, no se manda nada", async () => {
    const a = armar({ firma: "rechaza" });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "no-firmado" });
    expect(a.mandar).not.toHaveBeenCalled();
    expect(a.pasos).toEqual(["mirando", "firmando"]);
  });

  it("si la red lo rechaza o no contesta, lo dice distinto", async () => {
    const r1 = await pagarUnPremio(armar({ envio: { ok: false, rechazo: "sin-linea", codigos: ["op_no_trust"] } }).deps, PEDIDO);
    expect(r1).toEqual({ tipo: "rechazado", rechazo: "sin-linea" });
    const r2 = await pagarUnPremio(armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } }).deps, PEDIDO);
    expect(r2).toMatchObject({ tipo: "sin-respuesta", busqueda: { destino: GANA, nota: "tk:premio:777:2", desde: DESDE } });
  });
});

describe("lo que se le dice a la persona", () => {
  const todos: Resultado[] = [
    { tipo: "monto-malo" },
    { tipo: "monto-ambiguo" },
    { tipo: "monto-con-miles" },
    { tipo: "cuenta-mala" },
    ...(["destino-sin-cuenta", "destino-sin-linea", "destino-lleno", "origen-sin-cuenta", "origen-sin-linea", "origen-sin-saldo", "sin-red", "datos-invalidos"] as const).map((motivo): Resultado => ({ tipo: "no-se-puede", motivo, saldo: "3.5000000" })),
    { tipo: "afuera", xdr: "x", nota: "n", origen: ORG },
    { tipo: "otra-red" },
    { tipo: "no-firmado" },
    ...(["sin-saldo", "sin-linea", "sin-cuenta", "lleno", "secuencia", "vencido", "firma", "otro"] as const).map((rechazo): Resultado => ({ tipo: "rechazado", rechazo })),
    { tipo: "sin-respuesta", busqueda: { red: "testnet", destino: GANA, activo: ACTIVO, nota: "tk:premio:777:2", pagadoras: [ORG], desde: DESDE } },
    { tipo: "ya-pagado", hash: HASH, origen: ORG },
    { tipo: "sin-consulta" },
    { tipo: "listo", hash: HASH, origen: ORG },
  ];

  it("cada resultado tiene un texto en español y en inglés, sin dejar variables sin reemplazar", () => {
    for (const r of todos) {
      const m = mensajeDe(r, { quien: "Equipo Cohete", red: "testnet", monto: "50" });
      for (const l of ["es", "en"] as const) {
        const texto = T[l][m.clave];
        expect(typeof texto, `${l} ${m.clave}`).toBe("string");
        let s = texto as string;
        for (const [k, v] of Object.entries(m.vars)) s = s.split(`{${k}}`).join(v);
        expect(s, `${l} ${m.clave}`).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it("ofrece 'Avisarle' cuando el problema se arregla del lado de quien ganó", () => {
    const avisa = todos.filter((r) => mensajeDe(r, { quien: "x", red: "testnet", monto: "1" }).avisar);
    expect(avisa).toEqual([
      { tipo: "no-se-puede", motivo: "destino-sin-cuenta", saldo: "3.5000000" },
      { tipo: "no-se-puede", motivo: "destino-sin-linea", saldo: "3.5000000" },
      { tipo: "rechazado", rechazo: "sin-linea" },
      { tipo: "rechazado", rechazo: "sin-cuenta" },
    ]);
  });

  it("nombra a la persona, el saldo y la red cuando hace falta", () => {
    expect(T.es[mensajeDe({ tipo: "no-se-puede", motivo: "destino-sin-linea" }, { quien: "Equipo Cohete", red: "testnet", monto: "50" }).clave]).toContain("{quien}");
    const saldo = mensajeDe({ tipo: "no-se-puede", motivo: "origen-sin-saldo", saldo: "12.5000000" }, { quien: "x", red: "testnet", monto: "50" });
    expect(saldo.vars).toMatchObject({ saldo: "12,50", monto: "50,00" });
    expect(mensajeDe({ tipo: "otra-red" }, { quien: "x", red: "mainnet", monto: "1" }).vars.red).toBe("mainnet");
  });

  it("los textos no dicen memo, hash, transacción ni usan el punto medio", () => {
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(T[l])) {
        if (!k.startsWith("pg") || typeof v !== "string") continue;
        expect(v, `${l} ${k}`).not.toMatch(/\b(memo|hash|xdr|transacci[oó]n|transaction)\b|·/i);
      }
    }
  });

  it("no se amplía la firma de Pollar: este flujo no la toca", () => {
    const fuente = readFileSync(resolve(process.cwd(), "src/ui/pagar-premio.ts"), "utf8");
    const codigo = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(codigo).not.toMatch(/signAndSubmit\(|signUnsponsored\(|atenderFirmas|esperadas/);
    const pollar = readFileSync(resolve(process.cwd(), "src/stellar/wallet-pollar.ts"), "utf8");
    // La lista blanca sigue siendo la de las transacciones que arma la página: dos firmas, las de `signAndSubmit` y `signUnsponsored`.
    expect(pollar).toContain('p.kind !== "sign" && p.kind !== "sign_and_send"');
    expect(pollar).toContain("!esperadas.has(p.unsignedXdr)");
    // La única rama nueva de la puerta es la de la línea del USDC de Circle que la persona pide activar.
    const ramas = pollar.slice(pollar.indexOf("export function atenderFirmas("), pollar.indexOf("/* ------------------------------------------------ activar la cuenta en la red principal"));
    expect(ramas.match(/p\.confirm\(\)/g)).toHaveLength(2);
    expect(ramas).toContain("linea !== null && esLaLineaPedida(p, linea) && linea.tomar()");
  });
});

/* ------------------------------------------------------------------- la pantalla */

const FILA = { puesto: 2, cuenta: GANA, nombre: "Equipo Cohete", nota: "tk:premio:777:2" };

function abrir(dep: Armado, extra: Partial<ContextoDePago> = {}): { caja: HTMLElement; terminados: number[]; pagadoras: Set<string>; form: HTMLFormElement } {
  const caja = document.createElement("div");
  document.body.append(caja);
  const pagadoras = new Set<string>([ORG]);
  const terminados: number[] = [];
  const pagar = pagarPremioEn({ red: "testnet", raffleId: "777", premio: "Beca de 50 USDC", activo: ACTIVO, pagadoras, desde: DESDE, dependencias: async () => dep.deps, ...extra });
  pagar(FILA, caja, () => terminados.push(1));
  return { caja, terminados, pagadoras, form: caja.querySelector("form") as HTMLFormElement };
}

const campos = (caja: HTMLElement): { monto: HTMLInputElement; cuenta: HTMLInputElement; mensaje: HTMLElement; enviar: HTMLButtonElement } => ({
  monto: caja.querySelector(".gan-campo input") as HTMLInputElement,
  cuenta: caja.querySelectorAll<HTMLInputElement>(".gan-campo input")[1] as HTMLInputElement,
  mensaje: caja.querySelector(".gan-msg") as HTMLElement,
  enviar: caja.querySelector("button[type=submit]") as HTMLButtonElement,
});
const enviar = (form: HTMLFormElement): void => void form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
const botonCon = (caja: HTMLElement, texto: string): HTMLButtonElement | undefined => [...caja.querySelectorAll("button")].find((b) => b.textContent === texto);

/** Lo que se dice al volver del menú del teléfono: desde acá no se sabe si el mensaje salió. */
const SIN_AFIRMAR = "Si todavía no se lo mandaste, tocá Avisarle otra vez o copialo de acá:";
/** Elegir el texto de un campo le da el foco, como en los navegadores de verdad (el de las pruebas no lo hace). */
const elegirEnfoca = (): void => {
  const elegir = HTMLTextAreaElement.prototype.select;
  const espia = vi.spyOn(HTMLTextAreaElement.prototype, "select").mockImplementation(function (this: HTMLTextAreaElement) {
    this.focus();
    elegir.call(this);
  });
  onTestFinished(() => espia.mockRestore());
};
/** El sitio como en producción: con las campañas y la ventana de los dólares digitales, donde se abre la del premio. */
const ventanaDelPremioPrendida = (): void => {
  vi.stubEnv("VITE_CAMPANAS", "1");
  vi.stubEnv("VITE_RAMPA", "premios");
};

beforeEach(() => {
  document.body.replaceChildren();
  setLang("es");
  history.replaceState(null, "", "/");
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => undefined) }, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  // El menú de compartir del teléfono no lo quita unstubAllGlobals: se restaura a mano para no dejarlo en las demás pruebas.
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

describe("el formulario de 'Pagar premio'", () => {
  it("se abre debajo de la fila con el monto que dice el premio y la nota del pago", () => {
    const { caja } = abrir(armar());
    const { monto, enviar: boton } = campos(caja);
    expect(monto.value).toBe("50");
    expect(caja.textContent).toContain("Monto en USDC");
    expect(caja.textContent).toContain("Vas a pagar a Equipo Cohete");
    expect(caja.textContent).toContain("tk:premio:777:2");
    expect(boton.textContent).toBe("Firmar y pagar");
    expect(botonCon(caja, "Cerrar")).toBeDefined();
  });

  it("la billetera que se abre en su ventana la aparta en el mismo toque, y al terminar no queda ninguna abierta", async () => {
    const { ponerEnElToque } = await import("../stellar/billeteras/en-el-toque"), apartar = vi.fn(() => 1), soltar = vi.fn();
    ponerEnElToque({ apartar, apartada: () => false, soltar });
    enviar(abrir(armar()).form);
    expect([apartar.mock.calls.length, soltar.mock.calls.length]).toEqual([1, 0]);
    await vi.waitFor(() => expect(soltar).toHaveBeenCalledTimes(1));
    ponerEnElToque(undefined);
  });

  it("el monto propuesto sale de un único número pegado a la moneda, entero o con uno o dos decimales", () => {
    const buenos: [string, string][] = [
      ["1000 USD", "1000"],
      ["USD 50", "50"],
      ["10.5 USD", "10.5"],
      ["0,5 USD", "0,5"],
      ["$25", "25"],
      ["100 dólares", "100"],
      ["Beca de 50 USDC", "50"],
      ["USDC 15", "15"],
      ["30$", "30"],
      ["US$ 20", "20"],
      ["12,50 Dólares", "12,50"],
      ["Premio (USD 50) en efectivo", "50"],
      ["Premio - 50 USD", "50"],
      ["USD50", "50"],
      ["50USD", "50"],
      ["USD 999999999", "999999999"],
    ];
    for (const [premio, esperado] of buenos) {
      expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
      // El camino de Google sale de la misma función: los dos proponen lo mismo.
      expect(montoFijoDelPremio(premio), premio).toBe(stroopsDe(montoDePago(esperado) ?? "0"));
    }
  });

  it("ante la duda el campo queda vacío: listas, fechas, rangos, miles, tres decimales, escalas y números largos", () => {
    const dudosos = [
      // Dos números o más en el texto.
      "30,20,10 USD", "30, 20 y 10 USD", "100,200,300 USD", "1.er premio 50 USD", "Top 3: 50 USD", "50 USD el 12/12",
      "Sorteo del 05.12.2026: 50 USD", "50-100 USD", "USD 50 a 100", "Entre 50 y 100 dólares", "50 USD o 1.000 Bs", "50 USD o 10 Bs",
      // Separadores de miles de cualquier tipo.
      "1.000 USD", "1,000 USD", "$1,000", "USD 1.000.000", "1.000,50 USD", "1,000.50 USD", "2 500 USD", "USD 1 000",
      "1\u00a0000 USD", "1\u202f000 USD", "1\u2009000 USD", "1\u2007000 USD", "1'500 USD", "1\u2019500 USD",
      // Tres decimales o más.
      "0.125 USDC", "12.345 dólares", "1,2345 USD",
      // Escalas pegadas o separadas.
      "$1k", "USD 1.5k", "USD 50 K", "$50 mil", "US$ 2 mil", "USD 2 M", "$1.5M", "USD 1 millón", "USD 2 millones",
      "1 millón de dólares", "50 mil dólares", "50k USD", "USD 5 thousand", "$2 million", "USD 50 mm",
      // Más de nueve cifras.
      "$1234567890", "10000000000 USD", "USD 1234567890,5",
      // Un signo o un separador pegado adelante, o un porcentaje: no es ese número.
      ".5 USD", ",50 USD", "USD .50", "-$50", "Premio -50 USD", "+50 USD", "USD 50%", "50 % USD",
      // Una letra pegada al número que no es la moneda: es parte de otra cosa, o un error al escribir.
      "AB50 USD", "Código X50 USD", "USD 5O", "USD 50x",
      // Sin un monto claro en dólares.
      "Una polera", "", "0 USDC", "Entrada 2026", "050 USD", "R$ 50", "MX$ 50", "50 Bs", "50 USDT", "USD \uff15\uff10",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
  });

  it("con un $ solo, se propone únicamente sin letras antes y sin otra cosa que dólares después", () => {
    const buenos: [string, string][] = [
      ["$500 USD", "500"],
      ["$500 dólares", "500"],
      ["$ 50 dólares digitales", "50"],
      ["$50.", "50"],
      ["$50 dollars", "50"],
      ["30 $", "30"],
    ];
    for (const [premio, esperado] of buenos) {
      expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
      expect(montoFijoDelPremio(premio), premio).toBe(stroopsDe(montoDePago(esperado) ?? "0"));
    }
    const dudosos = [
      // Letras antes del $, pegadas o con espacio: puede ser la moneda de otro país.
      "MX $500", "ARS $500", "CLP $ 1000", "Premio $50", "Bs. $500", "Bs.$500", "S/. $50",
      // Con un $ solo, cualquier puntuación entre las letras y el signo tampoco alcanza: no se sabe de qué país es.
      "ARS: $500", "Bs- $500", "Premio: $50", "Premio - $50",
      // Otra palabra después del número: otra moneda, centavos o una escala.
      "$500 pesos", "$500 MXN", "$50 MXN", "$ 1000 CLP", "$500 Bs", "$50 centavos", "$2 billones", "$3 millardos",
      "$50 para el ganador",
      // Un $ detrás seguido de otra moneda, o con letras justo antes del número.
      "50$ pesos", "50 $ MXN", "ARS 500 $", "MXN 500$", "Bs 500$", "Premio 30$", "Bs. 500$", "Bs. 500 $", "S/. 500$", "ARS: 500 $", "Premio: 30$",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
  });

  it("con la moneda delante, una palabra justo después del número que no está permitida deja el campo vacío", () => {
    const buenos: [string, string][] = [
      ["USD 50 c/u", "50"],
      ["USD 50 para el ganador", "50"],
      ["USD 50 cada uno", "50"],
      ["US$ 20 por persona", "20"],
      ["USD 100 al primero", "100"],
      ["USDC 40 dolares", "40"],
      ["USD 30 de premio", "30"],
    ];
    for (const [premio, esperado] of buenos) {
      expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
      expect(montoFijoDelPremio(premio), premio).toBe(stroopsDe(montoDePago(esperado) ?? "0"));
    }
    const dudosos = [
      "USD 2 billones", "USD 3 millardos", "USD 2 millardo", "US$ 2 mi", "US$ 2 bi", "US$ 2 milhões", "USD 2 trillion",
      "USD 50 centavos", "USD 50 cents", "USD 50 ctvs", "USD 50¢", "USD 50 ¢", "USD 50 pesos", "USD 50 MXN", "USD 50 en Bs",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
  });

  it("con la moneda detrás, una escala u otra palabra después de la moneda deja el campo vacío, como con la moneda delante", () => {
    const buenos: [string, string][] = [
      ["50 USD c/u", "50"],
      ["50 USD para el ganador", "50"],
      ["50 dólares cada uno", "50"],
      ["40 dólares digitales", "40"],
      ["50 USD.", "50"],
    ];
    for (const [premio, esperado] of buenos) {
      expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
      expect(montoFijoDelPremio(premio), premio).toBe(stroopsDe(montoDePago(esperado) ?? "0"));
    }
    const dudosos = [
      "5 USD millones", "5 USD mil", "5 dólares mil", "5 USD M", "5 USD k", "5 USD %", "50 USD%", "50 USD centavos",
      "50 USD cents", "50 usdc centavos", "50 USD ¢", "50 USD pesos", "50 dólares MXN", "50 USD en efectivo",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
  });

  it("una palabra antes del número que lo vuelve un límite o un aproximado deja el campo vacío", () => {
    const dudosos = [
      "Hasta 50 USD", "Premio de hasta 50 USDC", "hasta USD 50", "HASTA 50 dólares", "Desde 50 USD", "Premios desde US$ 50",
      "Mínimo 50 USD", "M\u00cdNIMO 50 USD", "mi\u0301nimo 50 USD", "Monto mínimo: 50 USD", "Máximo USD 50", "Un máximo de 50 dólares", "Máx. 50 USD", "min 50 USD",
      "Al menos 50 USD", "Por lo menos USD 50", "No menos de 50 USD", "Más de 50 USD", "Más de USD 50", "Aprox. 50 USD", "Aproximadamente 50 dólares",
      "Casi 50 USD", "Unos 50 dólares", "Cerca de 50 USD", "Alrededor de USD 50",
      "Up to 50 USD", "Up to USD 50", "From 50 USD", "At least 50 USD", "At most USD 50", "More than 50 USD", "Less than 50 USD", "Minimum 50 USD", "About 50 USD",
      // Una escala escrita justo antes: el número es solo una parte.
      "Mil 50 USD", "Mil con 50 dólares", "Ciento 50 dólares",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    const buenos: [string, string][] = [
      ["Premio para quien haga más puntos: 50 USD", "50"],
      ["Una polera más 50 USD", "50"],
      ["Prize from Acme: 50 USD", "50"],
      ["El minuto feliz: USD 50", "50"],
      ["Beca de 50 USDC", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("después de de, por, al, para o cada, una escala o un límite deja el campo vacío", () => {
    const dudosos = [
      "USD 5 de mil", "USD 50 por mil", "USD 2 de millones", "USD 5 para mil", "USD 5 al mil", "USD 5 cada mil", "USD 5 por cada mil", "USD 5 de k", "USD 5 por M",
      "5 USD de mil", "5 USD por mil", "2 USD de millones", "5 USD cada mil", "5 dólares por cada mil", "5 USD de k", "5 dólares digitales de mil", "USD 5 c/u de mil",
      "USD 5 de billones", "5 USD para miles", "USD 5 de thousand", "USD 50 por ciento", "50 USD por ciento", "USD 50 de cien", "50 USD de %",
      "50 USD al menos", "USD 50 por lo menos", "USD 50 de mínimo", "50 USD (mínimo)", "50 USD, máximo", "50 USD (o más)", "50 USD, aprox.",
      "50 USD para repartir", "USD 50 para dividir entre todos",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    const buenos: [string, string][] = [
      ["USD 50 para el más votado", "50"],
      ["50 USD por persona", "50"],
      ["50 USD para cada ganador", "50"],
      ["50 dólares digitales para Kantuta", "50"],
      ["50 USD para el ganador, hasta el viernes", "50"],
      ["USD 50 para la mejor milonga", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("un premio que multiplica, parte o reparte el número deja el campo vacío, antes o después de él", () => {
    const dudosos = [
      // Una parte o un múltiplo.
      "La mitad de 50 USD", "Mitad de los USD 50", "El doble de 50 USD", "Doble de USD 50", "Triple de 50 dólares", "Un cuarto de 50 USD", "La tercera parte de 50 USD",
      "Half of 50 USD", "Double 50 USD", "Twice USD 50", "A third of 50 USD", "50 USD, el doble",
      // La cantidad escrita con letras.
      "Dos entradas de USD 50", "Tres premios de 20 USD", "DIEZ becas de 50 dólares", "Un par de entradas de 50 USD", "Una docena de premios de 5 USD",
      "Cien premios de 50 USD", "Mil entradas de USD 5", "Varias entradas de 50 USD", "Doscientos 50 USD", "Veintidós premios de 5 USD",
      "Two tickets of USD 50", "Three prizes of 20 USD", "A pair of 50 USD cards", "Los dos primeros: 50 USD", "50 USD para los tres mejores", "50 USD por pareja", "USD 50 por dos",
      // Un monto que se reparte, en cualquier forma, y un total.
      "50 USD repartidos entre los ganadores", "50 USD, repartido entre los ganadores", "50 USD (se reparte)", "50 USD para quienes ganen, se repartirá", "Se reparten 50 USD",
      "50 USD, dividido en partes iguales", "50 USD (se divide)", "50 USD, compartidos", "50 USD, se comparte", "Premio compartido: 50 USD", "50 USD a distribuir",
      "50 USD, distribuidos", "50 USD (shared)", "50 USD (divided)", "50 USD, the winner shares it", "50 USD, splits evenly", "50 USD (among the winners)", "50 USD (between all)",
      "50 USD (entre los ganadores)", "50 USD para sortear entre quienes vengan", "USD 50 para todos", "50 USD para los ganadores", "50 USD (en total)", "Premio total: 50 USD",
      "Total USD 50", "50 USD total", "Pozo de 50 USD", "Prize pool: USD 50",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    // Una cosa, un lugar o "cada" no cambian el monto de quien gana.
    const buenos: [string, string][] = [
      ["Un premio de 50 USD", "50"],
      ["Una beca de USD 50", "50"],
      ["Cuarto premio: 50 USD", "50"],
      ["Tercer lugar: USD 50", "50"],
      ["USD 50 para cada persona que gane", "50"],
      ["50 USD c/u", "50"],
      ["50 USD para la ganadora", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("un premio que se paga cada tanto deja el campo vacío, y el ganador del mes no", () => {
    const dudosos = [
      "50 USD/mes", "USD 50/mes", "USD 50 / mes", "50 USD por mes", "USD 50 por mes", "50 USD al mes", "USD 50 al mes", "50 USD cada mes", "USD 50 cada semana",
      "50 USD por hora", "USD 50 por hora", "50 USD por día", "50 USD al año", "50 USD por cada mes", "50 USD (a la semana)", "50 USD, mensuales", "Beca mensual de 50 USD",
      "Cada mes, 50 USD", "Por hora: 50 USD", "USD 50/month", "50 USD/hour", "50 USD (per week)", "50 USD (every day)", "50 USD, monthly", "Weekly: 50 USD", "50 USD/year",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    const buenos: [string, string][] = [
      ["50 USD para el ganador del mes", "50"],
      ["USD 50 para la mejor foto de la semana", "50"],
      ["Foto del día: 50 USD", "50"],
      ["Photo of the week: USD 50", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("un piso o un tope escrito con signos, o con less, tope o límite, deja el campo vacío", () => {
    const dudosos = [
      "USD 50+", "USD 50 +", "50 USD+", "50 USD (+)", "> 50 USD", ">USD 50", "\u2265 50 USD", "< 50 USD", "\u2264 USD 50", "~50 USD", "~ USD 50", "\u2248 50 USD",
      "USD 50 (or less)", "50 USD, or less", "50 USD (or fewer)", "Tope: 50 USD", "Tope de USD 50", "Límite 50 USD", "50 USD de tope", "USD 50 de límite", "Limit: USD 50", "Cap of 50 USD",
      "50 USD (limit)", "50 USD (and up)", "50 USD, en adelante",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    // Un signo de suma que junta otra cosa con el número no lo vuelve un piso.
    expect(montoPropuestoDelPremio("Una polera + 50 USD")).toBe("50");
  });

  it("mayor, menor, superior o inferior a un monto deja el campo vacío, y el premio mayor no", () => {
    const dudosos = [
      "Mayor a 50 USD", "Un premio mayor a USD 50", "Menor a USD 50", "Menores a 50 dólares", "Superior a 50 USD", "Premios superiores a los 50 USD", "Inferior a USD 50",
      "Mayor que 50 USD", "Mayor o igual a 50 USD", "Igual o superior a USD 50", "Menor o igual que 50 USD", "Por encima de 50 USD", "Por debajo de USD 50", "Arriba de 50 USD",
      "Bajo los 50 USD", "Bajo USD 50", "Supera los 50 USD", "Excede 50 USD", "Algo así como 50 USD",
      "Greater than 50 USD", "Greater than or equal to USD 50", "Higher than 50 USD", "Superior to 50 USD", "Lower than USD 50", "Exceeding 50 USD", "Exceeds USD 50",
      "In excess of 50 USD", "Beyond 50 USD",
      "50 USD (o mayor)", "50 USD, o superior según lo que se junte", "50 USD (or higher)", "50 USD, or greater if we can",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    const buenos: [string, string][] = [
      ["Premio mayor: 50 USD", "50"],
      ["Mayor puntaje: USD 50", "50"],
      ["Categoría superior: 50 USD", "50"],
      ["USD 50 para el mayor puntaje", "50"],
      ["Una polera más 50 USD", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("un premio con cualquier plazo, por cada cosa o en cuotas deja el campo vacío: el número es lo de una vez", () => {
    const dudosos = [
      // Plazos menos comunes y los días de la semana.
      "50 USD por trimestre", "USD 50 al trimestre", "50 USD al bimestre", "50 USD al cuatrimestre", "50 USD al semestre", "50 USD, trimestrales", "Beca semestral de 50 USD",
      "50 USD, mensualmente", "50 USD, a quarter", "50 USD (quarterly)", "50 USD (per semester)", "50 USD, every fortnight", "50 USD cada lunes", "50 USD, los viernes", "Los sábados, 50 USD",
      "50 USD, los fines de semana", "50 USD cada finde", "Fridays: 50 USD", "50 USD (every Monday)", "50 USD, on weekends",
      // "Cada" y "por" de algo que no es quien gana: no hay lista que nombre todo, así que solo pasa quien gana.
      "50 USD por partido", "USD 50 por noche", "50 USD por gol", "50 USD cada feriado", "50 USD por cada venta", "50 USD c/u por fecha", "Por turno: 50 USD", "Cada clase, 50 USD",
      "Cada uno de los partidos: 50 USD", "50 USD por una noche", "50 USD (each one of the rounds)", "50 USD (per night)", "50 USD (each round)", "Every game: 50 USD", "Un cupón cada 50 USD", "Un cupón por cada USD 50 de compra",
      // En partes: cada número es una parte del premio.
      "Cuota de 50 USD", "50 USD, en cuotas", "Cuotas de USD 50", "Pagos de 50 USD", "Primer pago: 50 USD", "50 USD de adelanto", "Anticipo de 50 USD", "50 USD, en partes", "50 dólares, y pico",
      "Installments of 50 USD", "50 USD, in installments", "Monthly payments of USD 50", "Partial payment: 50 USD", "50 USD (upfront)",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(montoFijoDelPremio(premio), premio).toBeNull();
    }
    const buenos: [string, string][] = [
      ["50 USD por persona", "50"],
      ["USD 50 por ganador", "50"],
      ["50 USD para cada participante", "50"],
      ["50 USD (por cada persona)", "50"],
      ["Cada ganador: 50 USD", "50"],
      ["Cada uno: 50 USD", "50"],
      ["50 USD (each)", "50"],
      ["50 USD (per person)", "50"],
      ["50 USD por el primer lugar", "50"],
      ["Vale por 50 USD", "50"],
      ["50 USD para el ganador del trimestre", "50"],
      ["50 USD para la ganadora del viernes", "50"],
      ["50 USD para el ganador del fin de semana", "50"],
      ["Segundo premio: 50 USD", "50"],
    ];
    for (const [premio, esperado] of buenos) expect(montoPropuestoDelPremio(premio), premio).toBe(esperado);
  });

  it("el premio que Tinkazo pone en el cuadro de una campaña se propone y se paga por su monto exacto", () => {
    const casos: [bigint, string][] = [
      [400_000_000n, "40"],
      [10_000_000_000n, "1000"],
      [125_000_000n, "12,50"],
      [5_000_000n, "0,50"],
      [10_000_000n, "1"],
      [9_999_999_990_000_000n, "999999999"],
    ];
    for (const [unidades, esperado] of casos) {
      const cuadro = premioParaElCuadro(unidades);
      // Un solo número, sin separador de miles: nunca la forma de varios premios, que tiene dos y dejaría el campo vacío.
      expect(cuadro.match(/\d+(?:,\d+)?/g), cuadro).toHaveLength(1);
      expect(montoPropuestoDelPremio(cuadro), cuadro).toBe(esperado);
      expect(montoFijoDelPremio(cuadro), cuadro).toBe(unidades);
    }
  });

  it("lo que no se propone por dudoso, el aviso de premio en plata lo sigue viendo", () => {
    const dudosos = [
      "2 500 USD", "1'500 USD", "USD 1.000", "USD 50k", "$1k", "USD 1 mil", "USD 2 millones", "30,20,10 USD", "50 USD o 1.000 Bs",
      "0.125 USDC", "Top 3: 50 USD", "Hasta 50 USD", "USD 5 de mil",
    ];
    for (const premio of dudosos) {
      expect(montoPropuestoDelPremio(premio), premio).toBeNull();
      expect(parecePremioEnPlata(premio), premio).toBe(true);
    }
  });

  it("sin un monto claro en el premio, el campo queda vacío para escribirlo", () => {
    const { caja } = abrir(armar(), { premio: "Una polera" });
    expect(campos(caja).monto.value).toBe("");
  });

  it("con un premio de 1.000 USD el campo no propone uno, y con 1000 USD propone mil", () => {
    expect(campos(abrir(armar(), { premio: "Beca de 1.000 USD" }).caja).monto.value).toBe("");
    expect(campos(abrir(armar(), { premio: "Beca de 1000 USD" }).caja).monto.value).toBe("1000");
  });

  it("con un premio por lugar, el campo trae el monto del lugar de la fila y no el del primero", () => {
    // La fila de las pruebas es la del puesto 2: el 3.er lugar.
    const { caja } = abrir(armar(), { premio: "1.er premio: 50 USDC, 2.º premio: 20 USDC, 3.er premio: 10 USDC" });
    expect(campos(caja).monto.value).toBe("10");
  });

  it("con un premio por lugar y el de la fila sin monto, el campo queda vacío", () => {
    const { caja } = abrir(armar(), { premio: "1.er premio: 50 USDC, 3.er premio: Una polera" });
    expect(campos(caja).monto.value).toBe("");
  });

  it("Cerrar o Escape lo cierran; tocar 'Pagar premio' otra vez también", () => {
    const dep = armar();
    const a = abrir(dep);
    botonCon(a.caja, "Cerrar")?.click();
    expect(a.caja.childElementCount).toBe(0);

    const b = abrir(dep);
    b.form.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(b.caja.childElementCount).toBe(0);

    const c = abrir(dep);
    const pagar = pagarPremioEn({ red: "testnet", raffleId: "777", premio: "", activo: ACTIVO, pagadoras: new Set(), desde: DESDE, dependencias: async () => dep.deps });
    pagar(FILA, c.caja, () => undefined);
    expect(c.caja.childElementCount).toBe(0);
  });

  it("con un monto que no vale, lo dice y no toca la red", async () => {
    const dep = armar();
    const { caja, form } = abrir(dep);
    const { monto, mensaje } = campos(caja);
    monto.value = "abc";
    enviar(form);
    await vi.waitFor(() => expect(mensaje.textContent).toBe("Escribí un monto mayor que cero, con hasta 7 decimales."));
    expect(mensaje.classList.contains("bad")).toBe(true);
    expect(dep.preparar).not.toHaveBeenCalled();
  });

  it("si se escribe 1.000 en el campo, pide aclararlo sin separador de miles y no paga un dólar", async () => {
    const dep = armar();
    const { caja, form } = abrir(dep);
    const { monto, mensaje } = campos(caja);
    monto.value = "1.000";
    enviar(form);
    await vi.waitFor(() =>
      expect(mensaje.textContent).toBe(
        "No se sabe si es mil o un monto con decimales. Si es mil, escribí 1000. Si son decimales, agregale un cero al final, por ejemplo 1,1250.",
      ),
    );
    expect(mensaje.classList.contains("bad")).toBe(true);
    expect(dep.preparar).not.toHaveBeenCalled();
  });

  it("si se escriben los miles separados, dice cómo escribirlo, y siguiendo cualquiera de sus ejemplos se paga ese monto", async () => {
    const casos = [
      ["es", "Escribí el monto sin separar los miles, por ejemplo 1000000. Si lleva decimales, van al final, por ejemplo 1000,50.", ["1000000", "1000,50"]],
      ["en", "Write the amount without separating the thousands, for example 1000000. If it has decimals, they go at the end, for example 1000.50.", ["1000000", "1000.50"]],
    ] as const;
    for (const [idioma, dice, ejemplos] of casos) {
      setLang(idioma);
      for (const escrito of ["1.000.000", "1.000,50", "1,000.50", "1 000 000"]) {
        const dep = armar();
        const { caja, form } = abrir(dep);
        const { monto, mensaje } = campos(caja);
        monto.value = escrito;
        enviar(form);
        await vi.waitFor(() => expect(mensaje.textContent, escrito).toBe(dice));
        expect(mensaje.classList.contains("bad")).toBe(true);
        expect(dep.preparar).not.toHaveBeenCalled();
      }
      const pagados: string[] = [];
      for (const ejemplo of ejemplos) {
        const a = armar();
        await pagarUnPremio(a.deps, { ...PEDIDO, monto: ejemplo });
        pagados.push(a.preparar.mock.calls[0]?.[0].monto);
      }
      expect(pagados).toEqual(["1000000.0000000", "1000.5000000"]);
    }
  });

  it("en el campo, 0.125 se paga tal cual: con un cero adelante no hay millar posible", async () => {
    const dep = armar();
    const { caja, form } = abrir(dep);
    campos(caja).monto.value = "0.125";
    enviar(form);
    await vi.waitFor(() => expect(dep.preparar).toHaveBeenCalledTimes(1));
    expect(dep.preparar.mock.calls[0]?.[0].monto).toBe("0.1250000");
  });

  it("paga con la billetera: dice en qué paso va y al terminar muestra el enlace al pago y avisa", async () => {
    const dep = armar();
    const { caja, form, terminados, pagadoras } = abrir(dep);
    const { mensaje, enviar: boton } = campos(caja);
    enviar(form);
    await vi.waitFor(() => expect(mensaje.textContent).toBe("Listo, el pago salió."));
    expect(dep.firmar).toHaveBeenCalledTimes(1);
    expect(dep.mandar).toHaveBeenCalledWith("testnet", XDR_FIRMADO);
    const enlace = caja.querySelector("a") as HTMLAnchorElement;
    expect(enlace.hidden).toBe(false);
    expect(enlace.href).toBe(txUrl(HASH, "testnet"));
    expect(enlace.textContent).toBe("Ver el pago ↗");
    expect(terminados).toHaveLength(1);
    expect(boton.hidden).toBe(true);
    expect(pagadoras.has(ORG)).toBe(true);
    expect(mensaje.classList.contains("bad")).toBe(false);
  });

  it("con el pago hecho, el monto, la explicación y 'Cerrar' se van: queda la confirmación y el enlace", async () => {
    const dep = armar();
    const { caja, form } = abrir(dep);
    expect(caja.querySelector<HTMLElement>(".gan-campo")?.hidden).toBe(false);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Listo, el pago salió."));
    expect(caja.querySelector<HTMLElement>(".gan-campo")?.hidden).toBe(true);
    expect(caja.querySelector<HTMLElement>(".gan-explica")?.hidden).toBe(true);
    expect(caja.querySelector<HTMLElement>(".row")?.hidden).toBe(true);
    expect(caja.querySelector<HTMLAnchorElement>("a")?.hidden).toBe(false);
  });

  it("mientras espera la firma, lo dice", async () => {
    let firmar: (x: string) => void = () => undefined;
    const dep = armar({ billetera: { firmar: () => new Promise<string>((r) => (firmar = r)) } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Confirmá el pago en tu billetera…"));
    expect(campos(caja).enviar.disabled).toBe(true);
    firmar(XDR_FIRMADO);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Listo, el pago salió."));
  });

  it("si la cuenta ganadora no tiene USDC activado, lo dice sin firmar y ofrece 'Avisarle', que abre el chat con el mensaje", async () => {
    ventanaDelPremioPrendida();
    const compartir = vi.fn(async (_d: ShareData) => undefined);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q }));
    Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form, terminados } = abrir(dep, { red: "mainnet" });
    const { mensaje } = campos(caja);
    enviar(form);
    await vi.waitFor(() => expect(mensaje.textContent).toBe("La cuenta de Equipo Cohete todavía no puede recibir USDC: no lo activó en su billetera."));
    expect(dep.firmar).not.toHaveBeenCalled();
    expect(dep.mandar).not.toHaveBeenCalled();
    expect(terminados).toHaveLength(0);
    const avisar = botonCon(caja, "Avisarle") as HTMLButtonElement;
    expect(avisar.hidden).toBe(false);
    elegirEnfoca();
    avisar.focus();
    avisar.click();
    // El menú del teléfono se cierra igual si la persona copió o si la app no lo mandó: no se afirma que salió.
    await vi.waitFor(() => expect(mensaje.textContent).toBe(SIN_AFIRMAR));
    expect(compartir).toHaveBeenCalledTimes(1);
    const enviado = (compartir.mock.calls[0]?.[0] as ShareData).text as string;
    // El mensaje queda a la vista, entero, y Avisarle sigue ahí para mandarlo otra vez.
    const manual = caja.querySelector("textarea.gan-copia:not(.mono)") as HTMLTextAreaElement;
    expect(manual.hidden).toBe(false);
    expect(manual.value).toBe(enviado);
    // El foco sigue en Avisarle: nadie pidió pasar al mensaje, y en el celular abriría el teclado.
    expect(document.activeElement).toBe(avisar);
    // Un toque en el mensaje lo elige entero: para copiarlo no hay que marcarlo a mano.
    manual.click();
    expect([manual.selectionStart, manual.selectionEnd]).toEqual([0, enviado.length]);
    expect(manual.getAttribute("aria-label")).toBe("Copiá este mensaje y mandáselo:");
    expect(avisar.hidden).toBe(false);
    expect(enviado).toContain("50,00 en dólares digitales");
    // El enlace lleva la red del pago y la entrada para recibir el premio.
    expect(enviado).toContain(`${location.origin}/?red=oficial&premio=1`);
    expect(enviado).toContain(`${GANA.slice(0, 4)}...${GANA.slice(-4)}`);
    expect(enviado).not.toContain(GANA);
    // El nombre de la moneda va solo en la frase de una cuenta que no es de Tinkazo: es lo que ahí hay que activar.
    const siNo = "Si no, activale USDC, el de Circle, en Stellar, donde la abriste.";
    expect(enviado).toContain(siNo);
    expect(enviado.replace(siNo, "")).not.toMatch(/Stellar|Circle|USDC|otra app/);
    expect(enviado).not.toMatch(/\{\w+\}/);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("el mensaje de Avisarle dice a qué cuenta se manda, que no se puede deshacer y cómo dejar lista esa misma, sin ofrecer otra app", async () => {
    ventanaDelPremioPrendida();
    const enlace = `${location.origin}/?red=oficial&premio=1`;
    const compartir = vi.fn(async (_d: ShareData) => undefined);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q }));
    Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const suya = `${GANA.slice(0, 4)}...${GANA.slice(-4)}`;
    const casos = [
      [
        "es",
        "Avisarle",
        `Hola, ganaste en el sorteo. Tu premio de 50,00 en dólares digitales se manda a tu cuenta ${suya}. Mirá que sea la tuya, porque no se puede deshacer. Tiene que estar lista esa misma cuenta, no una nueva. Si es la que usás en Tinkazo, entrá a ${enlace}, tocá tu cuenta, abrí Tus dólares digitales y tocá Preparar mi cuenta. Si no, activale USDC, el de Circle, en Stellar, donde la abriste. Después avisame.`,
      ],
      [
        "en",
        "Let them know",
        `Hi, you won in the draw. Your prize of 50.00 in digital dollars is sent to your account ${suya}. Check that it is yours, because it can't be undone. It has to be that same account, not a new one. If it is the one you use in Tinkazo, go to ${enlace}, tap your account, open Your digital dollars and tap Get my account ready. If not, turn on USDC for it, the one from Circle, on Stellar, where you opened it. Then let me know.`,
      ],
    ] as const;
    for (const [idioma, boton, dice] of casos) {
      setLang(idioma);
      compartir.mockClear();
      const { caja, form } = abrir(armar({ prep: { ok: false, motivo: "destino-sin-cuenta" } }), { red: "mainnet" });
      enviar(form);
      await vi.waitFor(() => expect((botonCon(caja, boton) as HTMLButtonElement).hidden).toBe(false));
      (botonCon(caja, boton) as HTMLButtonElement).click();
      await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
      const enviado = (compartir.mock.calls[0]?.[0] as ShareData).text as string;
      expect(enviado, idioma).toBe(dice);
      // Los signos que no se escriben van como códigos: comillas angulares, punto medio, raya larga y flecha.
      expect(enviado, idioma).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2192]/u);
    }
  });

  it("el mensaje manda a Tinkazo, a la red principal y a la entrada del premio, solo donde esa ventana se abre", () => {
    ventanaDelPremioPrendida();
    const ORIGEN = "https://tinkazo.app";
    const texto = textoDelAviso("mainnet", "50,00", "GABC...WXYZ", ORIGEN);
    expect(texto).toContain("https://tinkazo.app/?red=oficial&premio=1");
    expect(texto).toContain("Preparar mi cuenta");
    expect(texto).not.toContain("red=prueba");
  });

  it.each<[string, () => unknown, "mainnet" | "testnet"]>([
    ["con la ventana de los dólares digitales apagada", () => vi.stubEnv("VITE_RAMPA", ""), "mainnet"],
    ["con las campañas apagadas", () => vi.stubEnv("VITE_CAMPANAS", ""), "mainnet"],
    ["en una página que no graba nada", () => history.replaceState(null, "", "/?demo=wheel"), "mainnet"],
    ["en la red de prueba", () => undefined, "testnet"],
  ])("%s, el mensaje no manda a buscar una ventana que no se abre, y dice igual cómo dejar lista esa cuenta", (_n, apagar, red) => {
    ventanaDelPremioPrendida();
    apagar();
    for (const [idioma, dice] of [
      ["es", "Hola, ganaste en el sorteo. Tu premio de 50,00 en dólares digitales se manda a tu cuenta GABC...WXYZ. Mirá que sea la tuya, porque no se puede deshacer. Para dejarla lista, activale USDC, el de Circle, en Stellar, donde la abriste. Después avisame."],
      ["en", "Hi, you won in the draw. Your prize of 50,00 in digital dollars is sent to your account GABC...WXYZ. Check that it is yours, because it can't be undone. To get it ready, turn on USDC for it, the one from Circle, on Stellar, where you opened it. Then let me know."],
    ] as const) {
      setLang(idioma);
      const texto = textoDelAviso(red, "50,00", "GABC...WXYZ", "https://tinkazo.app");
      expect(texto, idioma).toBe(dice);
      expect(texto, idioma).not.toMatch(/\{\w+\}|[;\u00ab\u00bb\u00b7\u2014\u2192]/u);
    }
  });

  it("en la compu, 'Avisarle' abre WhatsApp con el mensaje escrito y lo deja a la vista para otra app, sin copiar", async () => {
    const abiertas: string[] = [];
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
    vi.stubGlobal("open", (url: string) => {
      abiertas.push(url);
      return { opener: "la página" };
    });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect((botonCon(caja, "Avisarle") as HTMLButtonElement).hidden).toBe(false));
    const avisar = botonCon(caja, "Avisarle") as HTMLButtonElement;
    elegirEnfoca();
    avisar.focus();
    avisar.click();
    const dice = "Se abrió WhatsApp con el mensaje. Si hablás por otra app, copialo de acá:";
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe(dice));
    expect(abiertas).toHaveLength(1);
    expect(new URL(abiertas[0] ?? "").origin).toBe("https://web.whatsapp.com");
    expect(decodeURIComponent(abiertas[0] ?? "")).toContain("50,00 en dólares digitales");
    // Quien habla con esa persona por Telegram o por correo no se queda sin el mensaje.
    const manual = caja.querySelector("textarea.gan-copia:not(.mono)") as HTMLTextAreaElement;
    expect(manual.hidden).toBe(false);
    expect(manual.value).toContain("50,00 en dólares digitales");
    expect(document.activeElement).toBe(avisar);
    manual.click();
    expect([manual.selectionStart, manual.selectionEnd]).toEqual([0, manual.value.length]);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("en inglés, el mensaje de Avisarle va sin tildes ni eñes y dice el monto de uno", async () => {
    ventanaDelPremioPrendida();
    const compartir = vi.fn(async (_d: ShareData) => undefined);
    setLang("en");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q }));
    Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form } = abrir(dep, { red: "mainnet", premio: "1 USD" });
    enviar(form);
    await vi.waitFor(() => expect((botonCon(caja, "Let them know") as HTMLButtonElement).hidden).toBe(false));
    (botonCon(caja, "Let them know") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("If you haven't sent it yet, tap Let them know again or copy it from here:"));
    const enviado = (compartir.mock.calls[0]?.[0] as ShareData).text as string;
    expect(enviado).toContain("1.00 in digital dollars");
    expect(enviado).toContain("/?red=oficial&premio=1");
    expect(enviado).not.toMatch(/[^\x00-\x7F]/);
    expect(enviado).not.toMatch(/\{\w+\}/);
  });

  it("si la persona cierra el menú del teléfono, no abre WhatsApp ni copia nada", async () => {
    const abiertas: string[] = [];
    const compartir = vi.fn(async () => {
      throw new DOMException("cerrado", "AbortError");
    });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q }));
    vi.stubGlobal("open", (url: string) => {
      abiertas.push(url);
      return { opener: "la página" };
    });
    Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect((botonCon(caja, "Avisarle") as HTMLButtonElement).hidden).toBe(false));
    (botonCon(caja, "Avisarle") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    // Se deja correr la cadena de promesas hasta que el menú cerrado se atiende.
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(abiertas).toHaveLength(0);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(campos(caja).mensaje.textContent).toBe("La cuenta de Equipo Cohete todavía no puede recibir USDC: no lo activó en su billetera.");
  });

  it("un segundo toque en Avisarle mientras el menú del teléfono está abierto no abre WhatsApp", async () => {
    const abiertas: string[] = [];
    let cerrar: () => void = () => undefined;
    const compartir = vi.fn(() => new Promise<void>((r) => (cerrar = r)));
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q }));
    vi.stubGlobal("open", (url: string) => {
      abiertas.push(url);
      return { opener: "la página" };
    });
    Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect((botonCon(caja, "Avisarle") as HTMLButtonElement).hidden).toBe(false));
    const avisar = botonCon(caja, "Avisarle") as HTMLButtonElement;
    avisar.click();
    avisar.click();
    expect(compartir).toHaveBeenCalledTimes(1);
    cerrar();
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe(SIN_AFIRMAR));
    expect(abiertas).toHaveLength(0);
  });

  it("sin portapapeles ni ventana para mandar, muestra el mensaje para copiarlo a mano", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
    vi.stubGlobal("open", () => null);
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-cuenta" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect((botonCon(caja, "Avisarle") as HTMLButtonElement).hidden).toBe(false));
    (botonCon(caja, "Avisarle") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Copiá este mensaje y mandáselo:"));
    const manual = caja.querySelector("textarea.gan-copia:not(.mono)") as HTMLTextAreaElement;
    expect(manual.hidden).toBe(false);
    expect(manual.value).toContain("50,00 en dólares digitales");
    expect(manual.value).not.toContain(GANA);
  });

  it("'Avisarle' no se ofrece cuando el problema es de quien paga", async () => {
    const dep = armar({ prep: { ok: false, motivo: "origen-sin-saldo", saldo: "10.0000000" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("La cuenta que paga tiene 10,00 USDC y el premio es de 50,00."));
    expect((botonCon(caja, "Avisarle") as HTMLButtonElement).hidden).toBe(true);
  });

  it("si la billetera no firma, lo dice y no manda nada; se puede volver a intentar", async () => {
    const dep = armar({ firma: "rechaza" });
    const { caja, form, terminados } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("No se firmó el pago, así que no se mandó nada."));
    expect(dep.mandar).not.toHaveBeenCalled();
    expect(terminados).toHaveLength(0);
    expect(campos(caja).enviar.hidden).toBe(false);
    expect(campos(caja).enviar.disabled).toBe(false);
  });

  it("si no se sabe si el pago salió, lo dice y vuelve a mirar la red más tarde", async () => {
    const dep = armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } });
    const { caja, form, terminados } = abrir(dep, { esperaMs: 60_000 });
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toContain("No supimos si el pago salió"));
    expect(terminados).toHaveLength(1);
  });

  it("con una cuenta de Google pide la cuenta que paga y muestra el pago listo para firmar afuera", async () => {
    const dep = armar({ billetera: { direccion: PAGA, firmaAdentro: false } });
    const { caja, form, pagadoras } = abrir(dep);
    await vi.waitFor(() => expect((caja.querySelector(".gan-campo:nth-of-type(2)") as HTMLElement).hidden).toBe(false));
    const { cuenta, mensaje, enviar: boton } = campos(caja);
    expect(cuenta.value).toBe(PAGA);
    expect(boton.textContent).toBe("Armar el pago");
    cuenta.value = OTRA;
    enviar(form);
    await vi.waitFor(() => expect(mensaje.textContent).toContain("entró con Google"));
    const afuera = caja.querySelector("details.gan-afuera") as HTMLDetailsElement;
    expect(afuera.hidden).toBe(false);
    expect(afuera.open).toBe(true);
    expect((afuera.querySelector("textarea") as HTMLTextAreaElement).value).toBe(XDR_ARMADO);
    expect(afuera.querySelector("summary")?.textContent).toBe("El pago listo para firmar");
    expect(dep.preparar.mock.calls[0]?.[0].origen).toBe(OTRA);
    expect(dep.firmar).not.toHaveBeenCalled();
    expect(dep.mandar).not.toHaveBeenCalled();
    // El panel reconoce después el pago de esa cuenta.
    expect(pagadoras.has(OTRA)).toBe(true);
    // Copiar el pago.
    (afuera.querySelector("button") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(afuera.querySelector("button")?.textContent).toBe("Copiado"));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(XDR_ARMADO);
  });

  it("con Freighter no pregunta la cuenta que paga", async () => {
    const { caja } = abrir(armar());
    await vi.waitFor(() => expect(campos(caja).cuenta.closest("label")?.hidden).toBe(true));
  });

  it("al cambiar de idioma, el formulario y el mensaje cambian", async () => {
    const dep = armar({ prep: { ok: false, motivo: "destino-sin-linea" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toContain("todavía no puede recibir USDC"));
    setLang("en");
    expect(campos(caja).mensaje.textContent).toBe("Equipo Cohete's account can't receive USDC yet: it isn't turned on in their wallet.");
    expect(caja.textContent).toContain("Amount in USDC");
    expect(campos(caja).enviar.textContent).toBe("Sign and pay");
    expect(botonCon(caja, "Let them know")).toBeDefined();
  });
});

/* ------------------------------------------------------- un premio se paga una vez */

const PAGADO: LecturaDePago = { tipo: "pagado", hash: HASH, monto: "50.0000000", cuando: DESDE + 60, de: ORG };

/**
 * Una red de mentira con memoria: lo que se manda queda pagado (aunque conteste que no supo), y buscar lo encuentra.
 * Sirve para ver que un premio no se paga dos veces.
 */
function redConMemoria(o: { contesta?: "ok" | "sin-respuesta" } = {}): { armar: () => Armado; mandados: () => number } {
  let pagos = 0;
  const armarUna = (): Armado => {
    const a = armar();
    a.buscar.mockImplementation(async (): Promise<LecturaDePago> => (pagos > 0 ? PAGADO : { tipo: "no-hay" }));
    a.mandar.mockImplementation(async (): Promise<Envio> => {
      pagos++;
      return o.contesta === "sin-respuesta" ? { ok: false, rechazo: "sin-respuesta", codigos: [] } : { ok: true, hash: HASH };
    });
    return a;
  };
  return { armar: armarUna, mandados: () => pagos };
}

describe("antes de armar un pago se mira si el premio ya está pagado", () => {
  it("busca en la red el pago con la nota de ese premio, desde las cuentas que pagan y la que va a pagar", async () => {
    const a = armar();
    await pagarUnPremio(a.deps, { ...PEDIDO, pagadoras: [OTRA] });
    expect(a.buscar).toHaveBeenCalledWith({ red: "testnet", destino: GANA, activo: ACTIVO, nota: "tk:premio:777:2", pagadoras: [OTRA, ORG], desde: DESDE });
    // Primero se mira, después se arma.
    expect(a.buscar.mock.invocationCallOrder[0]).toBeLessThan(a.preparar.mock.invocationCallOrder[0] as number);
  });

  it("si ya tiene su pago, no arma nada, no pide firmar y no manda", async () => {
    const a = armar({ previo: PAGADO });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "ya-pagado", hash: HASH, origen: ORG });
    expect(a.preparar).not.toHaveBeenCalled();
    expect(a.firmar).not.toHaveBeenCalled();
    expect(a.mandar).not.toHaveBeenCalled();
  });

  it("si la red no deja saberlo, no paga a ciegas", async () => {
    const a = armar({ previo: { tipo: "sin-consulta" } });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "sin-consulta" });
    expect(a.preparar).not.toHaveBeenCalled();
    const b = armar({ previo: () => Promise.reject(new Error("se cortó")) });
    expect(await pagarUnPremio(b.deps, PEDIDO)).toEqual({ tipo: "sin-consulta" });
    expect(b.preparar).not.toHaveBeenCalled();
  });

  it("firmando afuera también mira antes: un premio pagado no se vuelve a armar", async () => {
    const a = armar({ billetera: { direccion: PAGA, firmaAdentro: false }, previo: { ...PAGADO, de: PAGA } });
    expect(await pagarUnPremio(a.deps, PEDIDO)).toEqual({ tipo: "ya-pagado", hash: HASH, origen: PAGA });
    expect(a.preparar).not.toHaveBeenCalled();
  });
});

describe("si la red no confirma si el pago salió, no se vuelve a ofrecer pagar a ciegas", () => {
  it("el botón queda en pausa; si el pago estaba, pasa a pagado y no se manda otro", async () => {
    const red = redConMemoria({ contesta: "sin-respuesta" });
    const dep = red.armar();
    let mirar: () => void = () => undefined;
    // La consulta de después tarda: mientras tanto el botón no se puede usar.
    dep.buscar.mockImplementationOnce(async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }));
    dep.buscar.mockImplementationOnce(() => new Promise<LecturaDePago>((r) => (mirar = () => r(PAGADO))));
    const { caja, form, terminados } = abrir(dep, { esperaMs: 0 });
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Mirando en la red si el pago salió…"));
    expect(campos(caja).enviar.disabled).toBe(true);
    // Otro Enter u otro toque no arman nada.
    enviar(form);
    enviar(form);
    mirar();
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Listo, el pago salió."));
    expect(campos(caja).enviar.hidden).toBe(true);
    expect((caja.querySelector("a") as HTMLAnchorElement).href).toBe(txUrl(HASH, "testnet"));
    expect(red.mandados()).toBe(1);
    expect(dep.preparar).toHaveBeenCalledTimes(1);
    expect(terminados.length).toBeGreaterThanOrEqual(1);
  });

  it("si la red dice con certeza que el pago no está, vuelve el botón", async () => {
    const dep = armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } });
    const { caja, form } = abrir(dep, { esperaMs: 0 });
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Miramos en la red y ese pago no está. Podés volver a intentarlo."));
    expect(campos(caja).enviar.disabled).toBe(false);
    expect(campos(caja).enviar.hidden).toBe(false);
  });

  it("si la red no contesta, sigue en pausa, lo explica y deja volver a mirar", async () => {
    const dep = armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } });
    const respuestas: LecturaDePago[] = [{ tipo: "no-hay" }, { tipo: "sin-consulta" }, { tipo: "no-hay" }];
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => respuestas.shift() ?? { tipo: "sin-consulta" });
    const { caja, form } = abrir(dep, { esperaMs: 0 });
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toContain("Todavía no pudimos mirar en la red si el pago salió"));
    // Es texto plano: sin decir que es un botón, Volver a mirar se lee como parte de la frase.
    expect(campos(caja).mensaje.textContent).toContain("En un momento, tocá el botón Volver a mirar.");
    expect(campos(caja).mensaje.classList.contains("bad")).toBe(true);
    expect(campos(caja).enviar.disabled).toBe(true);
    const volver = botonCon(caja, "Volver a mirar") as HTMLButtonElement;
    expect(volver.hidden).toBe(false);
    // Con el botón en pausa, mandar el formulario no hace nada.
    enviar(form);
    await Promise.resolve();
    expect(dep.preparar).toHaveBeenCalledTimes(1);
    volver.click();
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Miramos en la red y ese pago no está. Podés volver a intentarlo."));
    expect(campos(caja).enviar.disabled).toBe(false);
    expect(volver.hidden).toBe(true);
    expect(dep.mandar).toHaveBeenCalledTimes(1);
  });

  it("cerrar y volver a abrir el formulario no devuelve el botón: se ve el mismo, en pausa", async () => {
    const dep = armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } });
    const caja = document.createElement("div");
    document.body.append(caja);
    const pagar = pagarPremioEn({
      red: "testnet",
      raffleId: "777",
      premio: "50 USDC",
      activo: ACTIVO,
      pagadoras: new Set([ORG]),
      desde: DESDE,
      esperaMs: 60_000,
      dependencias: async () => dep.deps,
    });
    pagar(FILA, caja, () => undefined);
    enviar(caja.querySelector("form") as HTMLFormElement);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toContain("No supimos si el pago salió"));
    pagar(FILA, caja, () => undefined);
    expect(caja.childElementCount).toBe(0);
    pagar(FILA, caja, () => undefined);
    expect(campos(caja).mensaje.textContent).toContain("No supimos si el pago salió");
    expect(campos(caja).enviar.disabled).toBe(true);
    enviar(caja.querySelector("form") as HTMLFormElement);
    await Promise.resolve();
    expect(dep.preparar).toHaveBeenCalledTimes(1);
    expect(dep.mandar).toHaveBeenCalledTimes(1);
  });

  it("un toque doble manda un solo pago", async () => {
    const red = redConMemoria();
    const dep = red.armar();
    const { caja, form } = abrir(dep);
    enviar(form);
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Listo, el pago salió."));
    expect(red.mandados()).toBe(1);
    expect(dep.buscar).toHaveBeenCalledTimes(1);
  });
});

describe("el premio pagado desde otra parte", () => {
  it("con la página recargada justo después de pagar: 'Firmar y pagar' encuentra el pago y no arma otro", async () => {
    const red = redConMemoria();
    const antes = red.armar();
    const a = abrir(antes);
    enviar(a.form);
    await vi.waitFor(() => expect(campos(a.caja).mensaje.textContent).toBe("Listo, el pago salió."));
    // La página nueva no sabe nada del pago: el panel todavía lo puede mostrar pendiente.
    document.body.replaceChildren();
    const despues = red.armar();
    const b = abrir(despues);
    enviar(b.form);
    await vi.waitFor(() => expect(campos(b.caja).mensaje.textContent).toBe("Este premio ya estaba pagado. No se pagó de nuevo."));
    expect(campos(b.caja).mensaje.classList.contains("bad")).toBe(false);
    expect(campos(b.caja).enviar.hidden).toBe(true);
    expect((b.caja.querySelector("a") as HTMLAnchorElement).hidden).toBe(false);
    expect(b.terminados).toHaveLength(1);
    expect(despues.firmar).not.toHaveBeenCalled();
    expect(red.mandados()).toBe(1);
  });

  it("con dos pestañas abiertas, la segunda no paga lo que pagó la primera", async () => {
    const red = redConMemoria();
    const una = abrir(red.armar());
    const otra = abrir(red.armar());
    enviar(una.form);
    await vi.waitFor(() => expect(campos(una.caja).mensaje.textContent).toBe("Listo, el pago salió."));
    enviar(otra.form);
    await vi.waitFor(() => expect(campos(otra.caja).mensaje.textContent).toBe("Este premio ya estaba pagado. No se pagó de nuevo."));
    expect(red.mandados()).toBe(1);
  });

  it("si no se puede mirar antes, lo dice, no arma nada y deja volver a probar", async () => {
    const dep = armar({ previo: { tipo: "sin-consulta" } });
    const { caja, form } = abrir(dep);
    enviar(form);
    await vi.waitFor(() =>
      expect(campos(caja).mensaje.textContent).toBe("No pudimos mirar en la red si este premio ya está pagado, así que no armamos el pago. Probá otra vez en un momento."),
    );
    expect(dep.preparar).not.toHaveBeenCalled();
    expect(campos(caja).enviar.disabled).toBe(false);
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }));
    enviar(form);
    await vi.waitFor(() => expect(campos(caja).mensaje.textContent).toBe("Listo, el pago salió."));
    expect(dep.buscar).toHaveBeenCalledTimes(2);
  });

  it("en inglés, los avisos nuevos también", async () => {
    const dep = armar({ envio: { ok: false, rechazo: "sin-respuesta", codigos: [] } });
    const respuestas: LecturaDePago[] = [{ tipo: "no-hay" }, { tipo: "sin-consulta" }];
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => respuestas.shift() ?? { tipo: "sin-consulta" });
    const { caja, form } = abrir(dep, { esperaMs: 0 });
    enviar(form);
    await vi.waitFor(() => expect(botonCon(caja, "Volver a mirar")?.hidden).toBe(false));
    setLang("en");
    expect(campos(caja).mensaje.textContent).toBe("We still couldn't check the network for the payment. So it isn't paid twice, the button stays paused. In a moment, tap the Check again button.");
    expect(botonCon(caja, "Check again")).toBeDefined();
  });
});
