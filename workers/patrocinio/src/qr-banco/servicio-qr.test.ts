/** El límite de pedidos al servicio de cobros (#775): entre todos nunca pasan de 40 por minuto, y a los avisos siempre les queda lugar. */
import { describe, expect, it } from "vitest";
import { CLAVE_FALSA, ServicioFalso, URL_FALSA } from "./falso";
import { type Clase, POR_CLASE, POR_MINUTO, POR_PERSONA, RESERVA, ServicioQr } from "./servicio-qr";

function montar() {
  let ahora = 1_000_000_000;
  const falso = new ServicioFalso(() => ahora);
  const servicio = new ServicioQr({ url: URL_FALSA, clave: CLAVE_FALSA, fetch: falso.fetch, reloj: () => ahora });
  const gastar = async (clase: Clase, veces: number, persona?: string) => {
    let salieron = 0;
    for (let i = 0; i < veces; i++) if ((await servicio.leer("https://cobros.example.org/estado/chk-0001", clase, persona)).ok) salieron++;
    return salieron;
  };
  return { falso, servicio, gastar, mover: (ms: number) => (ahora += ms) };
}

describe("los pedidos por minuto", () => {
  it("el total se respeta, y por más que pidan los demás a cada clase le queda su lugar", async () => {
    const m = montar();
    await m.servicio.crear({ pedido: "ABCD2345-1", centavos: 600 });
    expect(await m.gastar("pagina", 50)).toBe(POR_CLASE.pagina);
    expect(await m.gastar("fondo", 50)).toBeGreaterThanOrEqual(RESERVA.fondo);
    expect(await m.gastar("previa", 50)).toBe(RESERVA.previa);
    for (let i = 2; i <= RESERVA.crear; i++) expect(await m.servicio.crear({ pedido: `ABCD2345-${i}`, centavos: 600 }), String(i)).toMatchObject({ ok: true });
    expect(await m.servicio.crear({ pedido: "ABCD2345-99", centavos: 600 })).toMatchObject({ ok: false, motivo: "ocupado" });
    expect(await m.gastar("aviso", 50)).toBe(RESERVA.aviso);
    expect(m.falso.pedidos).toHaveLength(POR_MINUTO);
    m.mover(60_001);
    expect(await m.gastar("pagina", 1)).toBe(1);
  });

  it("una persona tiene su parte en lo que pide mirando, y no le saca la suya a otra", async () => {
    const m = montar();
    await m.servicio.crear({ pedido: "ABCD2345-1", centavos: 600 });
    for (const clase of ["pagina", "previa"] as const) {
      expect(await m.gastar(clase, 20, "usr_ana"), clase).toBe(POR_PERSONA);
      expect(await m.gastar(clase, 1, "usr_beto"), clase).toBe(1);
    }
  });

  it("si el servicio pide silencio con un 429, no se le habla hasta que pase", async () => {
    const m = montar();
    await m.servicio.crear({ pedido: "ABCD2345-1", centavos: 600 });
    m.falso.fallaAlLeer = 429;
    expect(await m.servicio.leer("https://cobros.example.org/estado/chk-0001", "aviso")).toEqual({ ok: false, motivo: "ocupado" });
    m.falso.fallaAlLeer = null;
    const antes = m.falso.pedidos.length;
    expect(await m.gastar("aviso", 5)).toBe(0);
    expect(m.falso.pedidos).toHaveLength(antes);
    m.mover(61_000);
    expect(await m.gastar("aviso", 1)).toBe(1);
  });
});

describe("a quién se le habla", () => {
  it("la clave va solo al servidor configurado, y una redirección no se sigue", async () => {
    const vistos: Array<{ url: string; init: RequestInit | undefined }> = [];
    const servicio = new ServicioQr({
      url: URL_FALSA,
      clave: CLAVE_FALSA,
      reloj: () => 0,
      fetch: async (url, init) => {
        vistos.push({ url, init });
        return new Response(null, { status: 302, headers: { Location: "https://otro.example.org/" } });
      },
    });
    for (const ajena of ["https://otro.example.org/estado/1", "http://cobros.example.org/estado/1", "https://cobros.example.org.otro.example/1", "https://a:b@cobros.example.org/1", "nada"]) {
      expect(await servicio.leer(ajena, "aviso"), ajena).toEqual({ ok: false, motivo: "no-se-sabe" });
    }
    expect(vistos).toEqual([]);
    expect(await servicio.leer("https://cobros.example.org/estado/1", "aviso")).toEqual({ ok: false, motivo: "no-se-sabe" });
    expect(await servicio.crear({ pedido: "A-1", centavos: 600 })).toMatchObject({ ok: false, motivo: "no-se-sabe" });
    expect(vistos.map((v) => v.init?.redirect)).toEqual(["manual", "manual"]);
  });
});
