import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { PAGOS_POR_PAGINA, activarCampana } from "../../workers/sala/src/activar";
import { verificarFirma } from "../../workers/sala/src/firma";
import {
  CORTE_DE_LA_PRUEBA,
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
 * del día y de pedir el acceso al portero. Siguen dos, que la sala de antes ya activaba: la que ya se activó de cuentas con su
 * pago, y la que pagó antes del corte (la primera vez que corrió esta sala) aunque no haya llegado a activarse. Una nota tomada
 * por una campaña de personas no deja pasar a una de cuentas con el mismo evento. Las de personas no cambian.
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
  it("pagada después del corte y con fondos, no se firma: 409 cuentas-con-dolares sin pedir el acceso al portero", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const texto = JSON.stringify(m.campana(DE_CUENTAS));
    expect(JSON.parse(texto)).not.toHaveProperty("identidad");
    const r = await m.activar({ texto, sesion: m.organizadora.token });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
    expect(m.portero.llamadas).toEqual([]);
  });

  it("sin ningún pago también es 409 y no pide pagar: pagar ahora no la abre", async () => {
    m.horizon.pagos = [];
    const r = await m.activar(pedido());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
  });

  it("pagada antes del corte y sin activar todavía, se firma como con la sala de antes, y después sigue como ya activada", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60 })];
    const r = await m.activar(pedido());
    expect(r.status).toBe(200);
    const c = (await r.json()) as { texto: string; firma: string };
    expect(JSON.parse(c.texto)).not.toHaveProperty("identidad");
    expect(verificarFirma(c.texto, c.firma, LLAVE_AUTO_PUBLICA)).toBe(true);
    expect(m.mundo.ejecutar("cupos", "SELECT cuentas FROM activar_nota WHERE evento = ?", EVENTO)).toEqual([{ cuentas: 1 }]);
    // Ya activada de cuentas: vuelve a activarse aunque el pago que alcanza sea de después del corte.
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    expect((await m.activar(pedido())).status).toBe(200);
  });

  it("con una parte pagada antes del corte y el resto después, es 409: solo cuenta lo de antes", async () => {
    const antes = Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60;
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: "1.0000000" }), m.pagoCompleto(EVENTO, { monto: "1.0000000", cuandoS: antes })];
    const r = await m.activar(pedido());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
  });

  it("con muchos pagos de después del corte, igual llega al de antes: mira más páginas que las 3 de siempre", async () => {
    const despues = Array.from({ length: 3 * PAGOS_POR_PAGINA + 50 }, () => m.pagoCompleto("otro-evento-k7p2", { monto: "1.0000000" }));
    m.horizon.pagos = [...despues, m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60 })];
    const r = await m.activar(pedido());
    expect(r.status).toBe(200);
    expect(m.horizon.paginasPedidas).toBe(4);
  });

  it("con tantos pagos que las 10 páginas se acaban ya en los de antes del corte y ninguno alcanza, es 409 y no 502 (issue 376)", async () => {
    const antes = Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60;
    const otros = (cuandoS?: number, cuantos = 10 * PAGOS_POR_PAGINA + 5) =>
      Array.from({ length: cuantos }, () => m.pagoCompleto("otro-evento-k7p2", { monto: "1.0000000", ...(cuandoS === undefined ? {} : { cuandoS }) }));
    m.horizon.pagos = [...otros(undefined, 30), ...otros(antes)];
    const r = await m.activar(pedido());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(10);
    expect(m.portero.llamadas).toEqual([]);
  });

  it("con las 10 páginas llenas de pagos de después del corte todavía no se sabe: sigue siendo 502 red", async () => {
    m.horizon.pagos = Array.from({ length: 10 * PAGOS_POR_PAGINA + 5 }, () => m.pagoCompleto("otro-evento-k7p2", { monto: "1.0000000" }));
    const r = await m.activar(pedido());
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "red" });
    expect(m.horizon.paginasPedidas).toBe(10);
  });

  it("una campaña sin corte sigue mirando 3 páginas: una de personas con el pago más atrás es 502 red, como siempre", async () => {
    const otros = Array.from({ length: 3 * PAGOS_POR_PAGINA + 50 }, () => m.pagoCompleto("otro-evento-k7p2", { monto: "1.0000000" }));
    m.horizon.pagos = [...otros, m.pagoCompleto(EVENTO)];
    const r = await m.activar(pedido({}));
    expect(r.status).toBe(502);
    expect(m.horizon.paginasPedidas).toBe(3);
  });

  it("con la red caída es 502 red, como siempre: con la duda no se dice que no se abre", async () => {
    m.horizon.caido = true;
    const r = await m.activar(pedido());
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "red" });
  });

  it("personas primero y cuentas después con el mismo evento: la de cuentas es 409 sin mirar la red", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60 })];
    expect((await m.activar(pedido({}))).status).toBe(200);
    const miradas = m.horizon.paginasPedidas;
    const r = await m.activar(pedido());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(miradas);
    expect(m.portero.llamadas).toHaveLength(1);
    // Lo guardado en Tus campañas sigue siendo la de personas.
    const guardado = m.mundo.ejecutar("cupos", "SELECT texto FROM campanas_de_cuenta WHERE evento = ?", EVENTO);
    expect(JSON.parse(String(guardado[0]?.texto))).toMatchObject({ identidad: "persona" });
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
  /** La activación directa, con topes de mentira: `forma` es con qué forma ya se activó el evento. */
  async function activarConForma(
    forma: "cuentas" | "otra" | null,
    cambios: Record<string, unknown> = DE_CUENTAS,
    o: { corte?: number; cupoLleno?: boolean } = {},
  ): Promise<{ estado: number; cuerpo: Record<string, unknown>; miradas: string[]; tomadas: string[]; cupos: number }> {
    const miradas: string[] = [];
    const tomadas: string[] = [];
    let cupos = 0;
    const r = await activarCampana(pedido(cambios), {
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
        cuenta: async () => {
          cupos++;
          return o.cupoLleno === true ? { ok: false, esperaS: 600 } : { ok: true };
        },
        anotar: async () => undefined,
        nota: async (nota, evento, cuentas) => {
          tomadas.push(`${nota}:${evento}:${cuentas}`);
          return true;
        },
        formaDeLaNota: async (nota, evento) => {
          miradas.push(`${nota}:${evento}`);
          return forma;
        },
        corteDeCuentas: async () => o.corte ?? CORTE_DE_LA_PRUEBA,
        eventoLibre: async () => true,
        guardarCampana: async () => ({ ok: true }),
      },
    });
    return { ...r, miradas, tomadas, cupos };
  }

  const NOTA = (): string => notaDeLaComision(EVENTO);

  it("ya activada de cuentas se vuelve a firmar como siempre, con un pago de después del corte: las ya activadas siguen como están", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma("cuentas");
    expect(r.estado).toBe(200);
    expect(r.miradas).toEqual([`${NOTA()}:${EVENTO}`]);
    expect(r.tomadas).toEqual([`${NOTA()}:${EVENTO}:true`]);
    expect(JSON.parse(String(r.cuerpo.texto))).not.toHaveProperty("identidad");
  });

  it("con la nota tomada por una de personas es 409 cuentas-con-dolares sin mirar la red", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma("otra");
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(r.tomadas).toEqual([]);
  });

  it("sin la nota tomada y con el pago de después del corte es 409 cuentas-con-dolares", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma(null);
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
    expect(r.tomadas).toEqual([]);
  });

  it("sin la nota tomada y con el pago de antes del corte se firma, y la nota queda de cuentas", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 1 })];
    const r = await activarConForma(null);
    expect(r.estado).toBe(200);
    expect(r.tomadas).toEqual([`${NOTA()}:${EVENTO}:true`]);
  });

  it("una de personas no mira la forma de la nota y la toma como de personas", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma(null, {});
    expect(r.estado).toBe(200);
    expect(r.miradas).toEqual([]);
    expect(r.tomadas).toEqual([`${NOTA()}:${EVENTO}:false`]);
  });

  it("pasados los 30 días del corte es 409 sin mirar la red ni el tope por cuenta: ningún pago de antes cuenta ya", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60 })];
    const corte = HORA_DE_LA_PRUEBA - 31 * 86_400_000;
    const r = await activarConForma(null, DE_CUENTAS, { corte, cupoLleno: true });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(r.cupos).toBe(0);
  });

  it("con el tope por cuenta lleno y sin pago de antes del corte es 409, no 429: no se manda a esperar una que no abre", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma(null, DE_CUENTAS, { cupoLleno: true });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
  });

  it("con el tope por cuenta lleno y el pago de antes del corte es 429, como siempre", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: Math.floor(CORTE_DE_LA_PRUEBA / 1000) - 60 })];
    const r = await activarConForma(null, DE_CUENTAS, { cupoLleno: true });
    expect(r.estado).toBe(429);
    expect(r.cuerpo).toEqual({ error: "cupo-cuenta" });
    expect(r.tomadas).toEqual([]);
  });

  it("una de personas con el tope lleno sigue siendo 429 antes de mirar la red", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma(null, {}, { cupoLleno: true });
    expect(r.estado).toBe(429);
    expect(m.horizon.paginasPedidas).toBe(0);
  });

  it("ya activada de cuentas (con su nota) y con el tope lleno es 429 sin pedirle ninguna página a Horizon: el tope va antes del pago", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await activarConForma("cuentas", DE_CUENTAS, { cupoLleno: true });
    expect(r.estado).toBe(429);
    expect(r.cuerpo).toEqual({ error: "cupo-cuenta" });
    expect(r.cupos).toBe(1);
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(m.horizon.cuentasMiradas).toEqual([]);
    expect(r.tomadas).toEqual([]);
    expect(m.portero.llamadas).toEqual([]);
  });

  /** Los segundos Unix desde donde cuenta un pago: 30 días antes de la hora de la prueba. */
  const DESDE_S = Math.floor(HORA_DE_LA_PRUEBA / 1000) - 30 * 86_400;

  it("el borde del corte: justo a los 30 días (corteS === desdeS) es 409 sin mirar el tope ni la red, aunque haya un pago de ese segundo", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: DESDE_S })];
    const r = await activarConForma(null, DE_CUENTAS, { corte: DESDE_S * 1000 });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
    expect(r.cupos).toBe(0);
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(r.tomadas).toEqual([]);
  });

  it("el borde del corte: un segundo después (desdeS + 1) todavía queda la ventana del pago de ese segundo, y se firma", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: DESDE_S })];
    const r = await activarConForma(null, DE_CUENTAS, { corte: (DESDE_S + 1) * 1000 });
    expect(r.estado).toBe(200);
    expect(r.cupos).toBe(1);
    expect(m.horizon.paginasPedidas).toBe(1);
    expect(r.tomadas).toEqual([`${NOTA()}:${EVENTO}:true`]);
  });

  it("el borde del corte: con desdeS + 1 un pago de un segundo antes de la ventana no cuenta, y es 409", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { cuandoS: DESDE_S - 1 })];
    const r = await activarConForma(null, DE_CUENTAS, { corte: (DESDE_S + 1) * 1000 });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: "cuentas-con-dolares" });
  });
});
