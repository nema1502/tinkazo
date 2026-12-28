import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import servicio, { Contador } from "./index";
import { espacioDe } from "./servicio-falso";

const dia = "2026-12-24";
const ahora = Date.parse(`${dia}T23:59:59Z`);
const visita = { e: "visita", p: { pagina: "portada", navegador: "nuevo" } };
const sello = { e: "seal_confirmed", p: { network: "mainnet" } };

function mundo() {
  const contador = espacioDe(Contador as never, () => ({}));
  const llamar = (ruta: string, opciones?: RequestInit) => servicio.fetch(new Request(`https://c.tinkazo.app/v1/${ruta}`, opciones), { CONTADOR: contador } as never);
  const contar = (evento: unknown) => {
    const body = JSON.stringify(evento);
    const headers = { Origin: "https://tinkazo.app", "Content-Length": String(new TextEncoder().encode(body).length), "CF-Connecting-IP": "192.0.2.1" };
    return llamar("contar", { method: "POST", headers, body });
  };
  return { contador, contar, leer: (rango = "") => llamar(`conteos${rango}`) };
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(ahora);
});
afterEach(() => vi.restoreAllMocks());

describe("visitas en el contador público", () => {
  it("acepta los cinco períodos y agrupa por día y propiedades, junto a los eventos de siempre", async () => {
    const { contar, leer, contador } = mundo();
    const periodos = ["dia", "mes", "nuevo", "otra", "semana"];
    for (const navegador of periodos) {
      expect((await contar({ e: "visita", p: { navegador, pagina: "portada" } })).status).toBe(204);
    }
    expect((await contar(visita)).status).toBe(204);
    expect((await contar(sello)).status).toBe(204);
    expect(contador.volcado()).not.toContain("192.0.2.1");
    contador.dormir();
    expect(await (await leer()).json()).toEqual([
      { dia, ...sello, n: 1 },
      ...periodos.map((navegador) => ({ dia, e: "visita", p: { pagina: "portada", navegador }, n: navegador === "nuevo" ? 2 : 1 })),
    ]);
  });

  it("rechaza el cuerpo entero si falta o sobra algo o si la página o el período no están en la lista", async () => {
    const { contar, contador } = mundo();
    for (const p of [{ pagina: "evento" }, { navegador: "mes" }, { ...visita.p, navegador: "ayer" }, { ...visita.p, fecha: dia },
      ...["desconocida", "evento/fiesta", "c/123", "precios?x=1", "verificar#algo"].map((pagina) => ({ ...visita.p, pagina }))]) {
      expect((await contar({ e: "visita", p })).status).toBe(400);
    }
    expect((await contar({ ...visita, ref: null })).status).toBe(400);
    expect(contador.bases().size).toBe(0);
  });

  it("al despertar conserva el cupo lleno de visitas, suma sellos y abre otro día UTC", async () => {
    const { contar, leer, contador } = mundo();
    expect((await contar(visita)).status).toBe(204);
    contador.bases().get("visitas")!.exec("UPDATE conteos SET n = 20000");
    contador.dormir();
    const llena = await contar(visita);
    expect(llena.status).toBe(429);
    expect(await llena.json()).toEqual({ error: "cupo-dia" });
    expect((await contar(sello)).status).toBe(204);
    vi.mocked(Date.now).mockReturnValue(ahora + 1000);
    expect((await contar(visita)).status).toBe(204);
    expect(await (await leer()).json()).toEqual([{ dia, ...sello, n: 1 }, { dia, ...visita, n: 20000 }, { dia: "2026-12-25", ...visita, n: 1 }]);
    expect(await (await leer(`?desde=${dia}&hasta=${dia}`)).json()).toEqual([{ dia, ...sello, n: 1 }, { dia, ...visita, n: 20000 }]);
  });

  it("si las visitas no contestan, los conteos salen igual y esa respuesta no se guarda", async () => {
    const { contar, leer, contador } = mundo();
    expect((await contar(sello)).status).toBe(204);
    expect((await contar(visita)).status).toBe(204);
    expect((await leer()).headers.get("Cache-Control")).toBe("public, max-age=300");
    contador.dormir();
    contador.bases().get("visitas")!.exec("DROP TABLE conteos");
    const r = await leer();
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual([{ dia, ...sello, n: 1 }]);
  });

  it("el límite de filas se aplica a la respuesta completa", async () => {
    const { contar, leer, contador } = mundo();
    expect((await contar(sello)).status).toBe(204);
    expect((await contar(visita)).status).toBe(204);
    // Simula un rango ya lleno, sin generar miles de pedidos.
    contador.bases().get("conteos")!.exec(`WITH RECURSIVE ids(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM ids WHERE i<4999)
      INSERT INTO conteos SELECT date('${dia}', '-' || (1+i/2000) || ' days'), 'proof_open', '{"via":"qr"}', 'mainnet:contrato:' || i, 1 FROM ids`);
    const r = await leer();
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: "muchas" });
  });
});
