import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todoQuieto } from "./prueba-todo-quieto";

/** El ayudante con que las pruebas esperan lo que de verdad tarda. Si dejara de esperar, volverían a fallar de a ratos. */
const huella = (): Promise<ArrayBuffer> => webcrypto.subtle.digest("SHA-256", new Uint8Array(2_000_000));

afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock("./dom");
  vi.resetModules();
});

describe("todoQuieto", () => {
  it("espera una cuenta y las que empiezan al terminar esa", async () => {
    let hechas = 0;
    void (async () => {
      for (let i = 0; i < 6; i++) {
        await huella();
        hechas++;
      }
    })();
    await todoQuieto();
    expect(hechas).toBe(6);
  });

  it("también la que empieza una vuelta después, y con el reloj de mentira puesto", async () => {
    let lista = false;
    setTimeout(() => void huella().then(() => (lista = true)), 0);
    vi.useFakeTimers();
    await todoQuieto();
    expect(lista).toBe(true);
  });

  it("una cuenta que falla no lo frena", async () => {
    const falla = webcrypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(12) }, await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["decrypt"]), new Uint8Array(40)).catch(() => "falló");
    await todoQuieto();
    expect(await falla).toBe("falló");
  });

  it("espera una parte que se está bajando, con lo que se hace al llegar", async () => {
    let llego = false;
    void import("./protocol/canonical").then(() => (llego = true));
    await todoQuieto();
    expect(llego).toBe(true);
  });

  it("no espera una descarga que la prueba retiene", async () => {
    let soltar = (): void => undefined;
    const retenida = new Promise<void>((r) => (soltar = r));
    vi.doMock("./dom", async () => {
      await retenida;
      return { $: () => null };
    });
    let llego = false;
    const bajada = import("./dom").then(() => (llego = true));
    await todoQuieto();
    expect(llego).toBe(false);
    soltar();
    await bajada;
  });
});
