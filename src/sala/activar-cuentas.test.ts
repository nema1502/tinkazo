import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { activarCampana } from "../../workers/sala/src/activar";
import { verificarFirma } from "../../workers/sala/src/firma";
import {
  HORA_DE_LA_PRUEBA,
  LLAVE_AUTO_PUBLICA,
  PERSONAS_PRENDIDAS,
  VARIABLES_DE_ACTIVAR,
  montarMundoDeActivar,
  type MundoDeActivar,
} from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Desde el 30 de noviembre de 2026 `POST /v1/activar` no firma una campaña de cuentas: tiene siempre premios en dólares y le crea
 * una cuenta a cada persona que se anota. Contesta `409 cuentas-con-dolares` con la sesión verificada y antes de gastar un lugar
 * del día, de mirar la red y de pedir el acceso al portero. La única que sigue es la que ya se activó con su pago (su nota ya es
 * de su evento). Las de personas, con dólares o con premio en mano, no cambian.
 */
const EVENTO = "casa-andina-k7p2";
/** Sin la identidad de personas: una campaña de cuentas. */
const DE_CUENTAS = { identidad: undefined };

let m: MundoDeActivar;

const pedido = (cambios: Record<string, unknown> = DE_CUENTAS, sesion: string = m.organizadora.token) => ({
  texto: JSON.stringify(m.campana(cambios)),
  sesion,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  // La campaña de la prueba es de personas y la sala las tiene prendidas: una de cuentas se pide con `DE_CUENTAS`.
  m = await montarMundoDeActivar({}, { campana: "personas" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("una campaña de cuentas en el Worker entero", () => {
  it("pagada y con fondos, no se firma: 409 cuentas-con-dolares sin mirar la red ni pedir el acceso al portero", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const texto = JSON.stringify(m.campana(DE_CUENTAS));
    expect(JSON.parse(texto)).not.toHaveProperty("identidad");
    const r = await m.activar({ texto, sesion: m.organizadora.token });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(m.horizon.cuentasMiradas).toEqual([]);
    expect(m.portero.llamadas).toEqual([]);
  });

  it("con un valor de identidad que no es persona también: es de cuentas", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    for (const identidad of ["cuenta", "Persona", "personas"]) {
      const r = await m.activar(pedido({ identidad }));
      // El lector de la sala puede rechazar el valor antes, como forma: lo que nunca pasa es que se firme.
      expect([400, 409], identidad).toContain(r.status);
      expect(r.status, identidad).not.toBe(200);
    }
    expect(m.portero.llamadas).toEqual([]);
  });

  it("la sesión se verifica antes: una sesión mala da 401 sesion, como siempre", async () => {
    const r = await m.activar(pedido(DE_CUENTAS, "x.y.z"));
    expect(r.status).toBe(401);
  });

  it("no gasta el lugar del día: después, la misma cuenta activa cinco campañas de personas", async () => {
    for (let i = 0; i < 3; i++) expect((await m.activar(pedido({ identidad: undefined, evento: `cuentas-${i}-k7p2` }))).status).toBe(409);
    for (let i = 0; i < 5; i++) {
      const evento = `personas-${i}-k7p2`;
      m.horizon.pagos = [m.pagoCompleto(evento)];
      const r = await m.activar(pedido({ evento }));
      expect(r.status, evento).toBe(200);
    }
  });

  it("una campaña de personas con premios en dólares sigue firmándose", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await m.activar(pedido({}));
    expect(r.status).toBe(200);
    const c = (await r.json()) as { texto: string; firma: string };
    expect(JSON.parse(c.texto)).toMatchObject({ identidad: "persona" });
    expect(verificarFirma(c.texto, c.firma, LLAVE_AUTO_PUBLICA)).toBe(true);
  });

  it("una de premio en mano sigue como estaba: sin el cobro del evento no se activa sola, con 400 forma", async () => {
    const r = await m.activar(pedido({ premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "forma", campo: "premio_en_mano" });
  });
});

describe("una campaña de cuentas que ya se activó con su pago", () => {
  /** La activación directa, con topes de mentira: `yaActivada` dice si la nota del evento ya es suya. */
  async function activarConNotaDelEvento(yaActivada: boolean): Promise<{ estado: number; cuerpo: Record<string, unknown>; miradas: string[] }> {
    const miradas: string[] = [];
    const r = await activarCampana(pedido(), {
      env: { ...VARIABLES_DE_ACTIVAR, ...PERSONAS_PRENDIDAS },
      ahora: HORA_DE_LA_PRUEBA,
      ip: "190.129.10.20",
      f: (u, i) => fetch(u, i),
      proveedor: {
        verificar: async () => ({ ok: true, usuario: "usuario-1", vence: HORA_DE_LA_PRUEBA + 3_600_000, cuenta: m.organizadora.cuenta, via: "google" }),
        billeteraDe: async () => ({ ok: true, cuenta: m.organizadora.cuenta }),
      },
      topes: {
        antes: async () => ({ ok: true }),
        rechazo: async () => undefined,
        cuenta: async () => ({ ok: true }),
        anotar: async () => undefined,
        nota: async () => true,
        notaDelEvento: async (nota, evento) => {
          miradas.push(`${nota}:${evento}`);
          return yaActivada;
        },
        eventoLibre: async () => true,
        guardarCampana: async () => ({ ok: true }),
      },
    });
    return { ...r, miradas };
  }

  it("con la nota ya de su evento se vuelve a firmar como siempre: las ya activadas siguen como están", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConNotaDelEvento(true);
    expect(r.estado).toBe(200);
    expect(r.miradas).toEqual([`${notaDeLaComision(EVENTO)}:${EVENTO}`]);
    expect(JSON.parse(String(r.cuerpo.texto))).not.toHaveProperty("identidad");
  });

  it("sin la nota tomada es 409 cuentas-con-dolares", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConNotaDelEvento(false);
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(0);
  });
});
