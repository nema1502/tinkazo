/**
 * La lectura del cuerpo con tope: se corta apenas lo leído pasa de `tope` bytes, venga o no la cabecera `Content-Length`.
 */
import { describe, expect, it } from "vitest";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";

/** Un cuerpo que entrega pedazos hasta que lo cancelan: dice si lo cancelaron. */
function cuerpoSinFin(pedazo: string): { request: Request; cancelado: () => boolean } {
  let cancelado = false;
  let n = 0;
  const bytes = new TextEncoder().encode(pedazo);
  const stream = new ReadableStream<Uint8Array>({
    pull(control) {
      n++;
      if (n > 100_000) control.close();
      else control.enqueue(bytes);
    },
    cancel() {
      cancelado = true;
    },
  });
  const request = new Request("https://pm.tinkazo.app/v1/patrocinio/pago", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  return { request, cancelado: () => cancelado };
}

describe("leerCuerpoConTope", () => {
  it("lee un cuerpo chico sin Content-Length y devuelve su texto", async () => {
    const req = new Request("https://pm.tinkazo.app/x", { method: "POST", body: '{"a":1}' });
    expect(req.headers.get("Content-Length")).toBeNull();
    expect(await leerCuerpoConTope(req, 1024)).toBe('{"a":1}');
  });

  it("un cuerpo sin Content-Length que pasa el tope da null y se cancela la lectura, sin esperar a que termine", async () => {
    const { request, cancelado } = cuerpoSinFin("x".repeat(1024));
    expect(request.headers.get("Content-Length")).toBeNull();
    expect(await leerCuerpoConTope(request, 4 * 1024)).toBeNull();
    expect(cancelado()).toBe(true);
  });

  it("un cuerpo justo en el tope pasa", async () => {
    const req = new Request("https://pm.tinkazo.app/x", { method: "POST", body: "abcd" });
    expect(await leerCuerpoConTope(req, 4)).toBe("abcd");
  });

  it("un cuerpo multibyte justo en el tope cuenta por bytes", async () => {
    // 'ñ' ocupa dos bytes en UTF-8: cuatro letras son ocho bytes y cuatro caracteres.
    const req = new Request("https://pm.tinkazo.app/x", { method: "POST", body: "ññññ" });
    expect(await leerCuerpoConTope(req, 8)).toBe("ññññ");
    const req2 = new Request("https://pm.tinkazo.app/x", { method: "POST", body: "ññññ" });
    expect(await leerCuerpoConTope(req2, 7)).toBeNull();
  });

  it("un cuerpo chico en Latin-1 no se descarta: se devuelve con los bytes que no son UTF-8 reemplazados", async () => {
    const req = new Request("https://pm.tinkazo.app/x", { method: "POST", body: new Uint8Array([0x7b, 0xf1, 0x7d]) });
    expect(await leerCuerpoConTope(req, 1024)).toBe("{\uFFFD}");
  });

  it("un pedido sin cuerpo devuelve texto vacío", async () => {
    const req = new Request("https://pm.tinkazo.app/x", { method: "GET" });
    expect(await leerCuerpoConTope(req, 10)).toBe("");
  });
});

describe("largoDeclarado", () => {
  it("un número vale, y lo que falta o no es un número da null", () => {
    const con = (valor: string | null) => {
      const h = new Headers();
      if (valor !== null) h.set("Content-Length", valor);
      return largoDeclarado(new Request("https://pm.tinkazo.app/x", { method: "POST", headers: h }));
    };
    expect(con("120")).toBe(120);
    expect(con(null)).toBeNull();
    expect(con("mucho")).toBeNull();
    expect(con("-5")).toBeNull();
    expect(con("1e3")).toBeNull();
  });
});
