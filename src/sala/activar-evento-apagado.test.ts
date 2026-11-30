import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { configDelEvento, leerParaActivar } from "../../workers/sala/src/activar";
import { HORA_DE_LA_PRUEBA, UMBRAL_DE_DOS, VARIABLES_DE_ACTIVAR, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Con el cobro del evento apagado nada cambia en la sala: las cuatro variables sin poner, en "0" o vacías, o un interruptor
 * prendido sin sus precios. El premio en mano sigue sin activarse solo, la campaña de personas con dólares cobra lo de hoy con
 * el campo `aforo` o sin él, el lector con dos argumentos es el de siempre y la pregunta pública de personas contesta el mismo
 * cuerpo, letra por letra. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const EVENTO = "casa-andina-k7p2";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const PRENDIDAS = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE };
const EN_MANO = { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };

const APAGADOS: [string, Record<string, string>][] = [
  ["sin las cuatro variables", {}],
  ["con los interruptores en 0 y los precios vacíos", { EVENTO_AL_PAGAR: "0", EVENTO_CON_DOLARES: "0", EVENTO_PRECIO_CHICO: "", EVENTO_PRECIO_GRANDE: "" }],
  ["con las cuatro vacías", { EVENTO_AL_PAGAR: "", EVENTO_CON_DOLARES: "", EVENTO_PRECIO_CHICO: "", EVENTO_PRECIO_GRANDE: "" }],
  ["con los interruptores en 0 y los precios puestos", { EVENTO_AL_PAGAR: "0", EVENTO_CON_DOLARES: "0", EVENTO_PRECIO_CHICO: "7", EVENTO_PRECIO_GRANDE: "12" }],
  ["con el premio en mano prendido y los precios vacíos", { EVENTO_AL_PAGAR: "1", EVENTO_CON_DOLARES: "0", EVENTO_PRECIO_CHICO: "", EVENTO_PRECIO_GRANDE: "" }],
  ["con los dos prendidos y los precios vacíos", { EVENTO_AL_PAGAR: "1", EVENTO_CON_DOLARES: "1", EVENTO_PRECIO_CHICO: "", EVENTO_PRECIO_GRANDE: "" }],
  ["con los dos prendidos y un precio mal escrito", { EVENTO_AL_PAGAR: "1", EVENTO_CON_DOLARES: "1", EVENTO_PRECIO_CHICO: "7,00", EVENTO_PRECIO_GRANDE: "12" }],
  ["con los dos prendidos y el grande menor que el chico", { EVENTO_AL_PAGAR: "1", EVENTO_CON_DOLARES: "1", EVENTO_PRECIO_CHICO: "12", EVENTO_PRECIO_GRANDE: "7" }],
];

let m: MundoDeActivar;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedido = (cambios: Record<string, unknown>) => ({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });

for (const [nombre, variables] of APAGADOS) {
  describe(nombre, () => {
    beforeEach(async () => {
      m = await montarMundoDeActivar({ ...PRENDIDAS, ...variables });
    });

    it("no hay cobro del evento", () => {
      expect(configDelEvento(m.mundo.env as never)).toBeNull();
    });

    it("el premio en mano da 400 forma con el campo premio_en_mano, con el aforo o sin él, sin mirar la red", async () => {
      m.horizon.pagos = [m.pagoCompleto(EVENTO)];
      for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 150 }, { ...EN_MANO, aforo: 300 }]) {
        const r = await m.activar(pedido(cambios));
        expect(r.status, JSON.stringify(cambios)).toBe(400);
        expect(await r.json()).toEqual({ error: "forma", campo: "premio_en_mano" });
      }
      expect(m.horizon.cuentasMiradas).toEqual([]);
    });

    it("la campaña de personas con dólares cobra lo de hoy, con el aforo o sin él", async () => {
      for (const cambios of [{ identidad: "persona" }, { identidad: "persona", aforo: 150 }, { identidad: "persona", aforo: 300 }, { identidad: "persona", aforo: 200 }]) {
        m.horizon.pagos = [];
        const sinPago = await m.activar(pedido(cambios));
        expect(sinPago.status, JSON.stringify(cambios)).toBe(402);
        expect(await sinPago.json()).toEqual({ error: "no-pagada", falta: UMBRAL_DE_DOS.toString(), nota: notaDeLaComision(EVENTO) });
        m.horizon.pagos = [m.pagoCompleto(EVENTO)];
        const pagada = await m.activar(pedido(cambios));
        expect(pagada.status, JSON.stringify(cambios)).toBe(200);
        expect(((await pagada.json()) as { texto: string }).texto).toBe(JSON.stringify(m.campana(cambios)));
      }
    });

    it("una campaña de cuentas ya no se activa sola: 409 cuentas-con-dolares", async () => {
      m.horizon.pagos = [m.pagoCompleto(EVENTO)];
      const r = await m.activar(pedido({}));
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
    });

    it("el lector con dos argumentos da lo mismo que con el cobro en null", () => {
      const textos = [{}, { identidad: "persona" }, { identidad: "persona", aforo: 150 }, EN_MANO, { ...EN_MANO, aforo: 150 }, { aforo: 150 }];
      for (const cambios of textos) {
        const texto = JSON.stringify(m.campana(cambios));
        expect(leerParaActivar(texto, HORA_DE_LA_PRUEBA), JSON.stringify(cambios)).toEqual(leerParaActivar(texto, HORA_DE_LA_PRUEBA, null));
        expect(leerParaActivar(texto, HORA_DE_LA_PRUEBA, configDelEvento(m.mundo.env as never))).toEqual(leerParaActivar(texto, HORA_DE_LA_PRUEBA));
      }
    });

    it("la pregunta pública de personas contesta el cuerpo de hoy, letra por letra", async () => {
      const r = await m.mundo.pedir("/v1/personas/estado");
      expect(r.status).toBe(200);
      expect(await r.text()).toBe(JSON.stringify({ prendido: true, cliente: CLIENTE }));
    });
  });
}

describe("con los cobros prendidos y la activación apagada", () => {
  it("no hay cobro del evento, y la pregunta pública contesta lo de hoy", async () => {
    m = await montarMundoDeActivar({
      ...PRENDIDAS,
      ACTIVAR_AL_PAGAR: "0",
      EVENTO_AL_PAGAR: "1",
      EVENTO_CON_DOLARES: "1",
      EVENTO_PRECIO_CHICO: "7",
      EVENTO_PRECIO_GRANDE: "12",
    });
    expect(configDelEvento(m.mundo.env as never)).toBeNull();
    const r = await m.mundo.pedir("/v1/personas/estado");
    expect(await r.text()).toBe(JSON.stringify({ prendido: true, cliente: CLIENTE }));
    const activar = await m.activar(pedido(EN_MANO));
    expect(activar.status).toBe(503);
    expect(await activar.json()).toEqual({ error: "apagada" });
  });

  it("con las personas apagadas en la sala y todo lo demás apagado, la pregunta pública es la de hoy", async () => {
    m = await montarMundoDeActivar({});
    const r = await m.mundo.pedir("/v1/personas/estado");
    expect(await r.text()).toBe(JSON.stringify({ prendido: false, cliente: "" }));
  });

  it("las variables de la activación de la prueba no traen ninguna del evento", () => {
    expect(Object.keys(VARIABLES_DE_ACTIVAR).filter((k) => k.startsWith("EVENTO_"))).toEqual([]);
  });
});
