import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { servicioDeLaCampana } from "../campana/cobro-evento";
import { CENTAVO, DOLAR, comisionDe, umbralPagado } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { comisionTexto, premiosDelEjemplo } from "../comision-texto";
import { HORA_DE_LA_PRUEBA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El ejemplo de Precios (para repartir 120 en 3 premios de 40, carga 123,90) contra lo que de verdad exige la sala al activar:
 * con la cuenta vacía, lo que falta para los premios y sus envíos más el servicio que ya se paga aparte tiene que dar el número
 * que dice el texto. La configuración de la sala de la prueba es la de producción (2 %, mínimo 1,50, envío 0,50).
 */
const EVENTO = "casa-andina-k7p2";
const CONFIGURADA = {
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};

let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar({ DIFERIDA: "1", GOOGLE_CLIENT_ID: "cliente-de-prueba.apps.example.org" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("el ejemplo de Precios contra la sala", () => {
  it("con la cuenta vacía, lo que falta más el servicio es el número del texto", async () => {
    const premios = premiosDelEjemplo();
    const servicio = servicioDeLaCampana({ premios, enMano: false }, 200n, 15_000_000n, 0n);
    expect(servicio).toBe(comisionDe(premios, 200n, 15_000_000n));
    const umbral = umbralPagado(servicio, 5_000_000n);
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: `${umbral / DOLAR}.${(umbral % DOLAR).toString().padStart(7, "0")}` })];
    m.horizon.saldo = "0.0000000";
    const r = await m.activar({
      texto: JSON.stringify(m.campana({ identidad: "persona", premios: premios.map(String) })),
      sesion: m.organizadora.token,
    });
    expect(r.status).toBe(402);
    const cuerpo = (await r.json()) as { error: string; falta: string };
    expect(cuerpo.error).toBe("sin-fondos");
    const total = BigInt(cuerpo.falta) + servicio;
    const dicho = comisionTexto("es", CONFIGURADA)?.e ?? "";
    expect(dicho).toMatch(/^\d+,\d\d$/);
    expect(total).toBe(BigInt(dicho.replace(",", "")) * CENTAVO);
  });
});
