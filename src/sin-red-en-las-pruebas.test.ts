import { createServer, type Server } from "node:http";
import { get } from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

/** Lo que cuida `sin-red-en-las-pruebas.ts`, que corre antes de cada archivo. */
let servidor: Server | null = null;
afterEach(() => new Promise<void>((listo) => (servidor ? servidor.close(() => listo()) : listo())));

describe("las pruebas no salen a la red", () => {
  it("un pedido a otra máquina falla en el acto y dice a cuál", async () => {
    const falla = await fetch("https://sala.example.org/v1").then(() => null, (e: Error) => e.cause as Error & { code?: string });
    expect([falla?.code, falla?.message]).toEqual(["ENOTFOUND", "Las pruebas no salen a la red: sala.example.org"]);
  });

  it("tampoco por el camino de Node, sin fetch", async () => {
    const falla = await new Promise<Error>((listo) => void get("https://sala.example.org/v1").on("error", listo));
    expect(falla.message).toContain("sala.example.org");
  });

  it("un servidor de la propia prueba contesta, por su nombre y por su número", async () => {
    servidor = createServer((_, r) => void r.end("hola"));
    await new Promise<void>((listo) => servidor?.listen(0, "127.0.0.1", listo));
    const { port } = servidor.address() as AddressInfo;
    for (const donde of ["127.0.0.1", "localhost"]) expect(await (await fetch(`http://${donde}:${port}/`)).text(), donde).toBe("hola");
  });
});
