// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { desafioPara, resumenDelPago, resumenDeLaConstancia } from "../cuenta-para-pagar/autorizacion";
import type { PorFirmar } from "../cuenta-para-pagar/contrato";
import { deHex } from "../cuenta-para-pagar/abi";
import { DOLAR } from "../cuenta-para-pagar/red";
import { deBase64url } from "../llave/contrato-portero";
import { comprobarAsercion } from "../llave/firma";
import { CLAVE_DE_LA_CUENTA, type LoQueSabeLaPagina, TARDA_MS, TARDA_TAPADA_MS, esperaDeLaHuella, loRaro, pedirLaHuella, recordarLaCuenta } from "./huella";
import { aparatoDePrueba, porFirmarDePrueba } from "./huella-de-prueba";

/** La página no le cree al servicio: firma solo lo que ella misma arma, y solo si todo cierra. */

const celu = aparatoDePrueba("celu"), compu = aparatoDePrueba("compu", "localhost", "http://localhost", "compu");
const sabe = (mas: Partial<LoQueSabeLaPagina> = {}): LoQueSabeLaPagina => ({ persona: "tk:ana", rpId: "localhost", mias: [celu.credencial], usdc: "4.49", ahora: Date.now(), credenciales: celu, ...mas });

/** La página no tiene ninguna ventana del aparato encima. */
let adelante = true;

beforeEach(() => {
  localStorage.clear();
  celu.pedidas.length = compu.pedidas.length = 0;
  celu.cancela = celu.muda = false;
  adelante = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => adelante);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("lo que no cierra no se firma", () => {
  const otra = `0x${"12".repeat(20)}`;
  it.each([
    ["otro destino", { destino: otra }],
    ["más que el precio y un cuarto", { monto: 5_700_000 }],
    ["una cuenta que no sale de esos dueños", { cuenta: otra }],
    ["una constancia con otro texto", { que: "constancia", monto: 0, texto: "Le paso mi cuenta a otro" }],
    ["una salida que la persona no pidió", { que: "salida", destino: otra }],
  ] as Array<[string, Partial<PorFirmar>]>)("%s", async (_que, mal) => {
    const p = porFirmarDePrueba([celu], mal);
    expect(loRaro(p, sabe())).not.toBeNull();
    expect(await pedirLaHuella(p, sabe())).toEqual({ ok: false, porque: "raro" });
    expect(celu.pedidas).toHaveLength(0);
  });

  it("cuánto dura se mide contra la hora del servicio: un aparato atrasado unos días firma igual, y uno muy atrasado lo dice", async () => {
    const dias = (n: number) => n * 86_400_000;
    const p = porFirmarDePrueba([celu]);
    for (const atraso of [dias(2), dias(40)]) expect(loRaro(p, sabe({ ahora: Date.now() - atraso }))).toBeNull();
    const larga = porFirmarDePrueba([celu], { hasta: Math.floor(Date.now() / 1_000) + 20 * 86_400 });
    // Nueve días contra el servicio, y un margen amplio contra este aparato, diga lo que diga el servicio.
    for (const [que, s] of [[larga, sabe()], [p, sabe({ ahora: Date.now() - dias(70) })], [{ ...larga, ahora: null }, sabe()]] as const) {
      expect(loRaro(que, s)).toBe("fecha");
      expect(await pedirLaHuella(que, s)).toEqual({ ok: false, porque: "fecha" });
    }
    expect(celu.pedidas).toHaveLength(0);
  });

  it("otra cuenta que la última que esa persona usó acá: no se pide hasta que ella diga que cambió", async () => {
    const primera = porFirmarDePrueba([celu]);
    expect((await pedirLaHuella(primera, sabe())).ok).toBe(true);
    const cambiada = porFirmarDePrueba([celu, compu]);
    // Poner la huella no alcanza: se recuerda recién cuando el servicio la aceptó.
    expect(loRaro(cambiada, sabe())).toBeNull();
    recordarLaCuenta(sabe(), primera.cuenta);
    celu.pedidas.length = 0;
    expect(await pedirLaHuella(cambiada, sabe())).toEqual({ ok: false, porque: "otra-cuenta" });
    expect(celu.pedidas).toHaveLength(0);
    // Con algo más que no cierra, no es ella quien decide.
    expect(loRaro({ ...cambiada, destino: otra }, sabe())).toBe("destino");
    recordarLaCuenta(sabe(), cambiada.cuenta);
    expect(loRaro(cambiada, sabe())).toBeNull();
    recordarLaCuenta(sabe(), primera.cuenta);
    // La de otra persona en el mismo navegador es otra cosa.
    expect(loRaro(cambiada, sabe({ persona: "tk:nora" }))).toBeNull();
    localStorage.setItem(CLAVE_DE_LA_CUENTA, "{roto");
    expect(loRaro(cambiada, sabe())).toBeNull();
  });

  it("un pack que ya no está a la venta se compara con los bolivianos que costó", () => {
    expect(loRaro(porFirmarDePrueba([celu]), sabe({ usdc: null }))).toBeNull();
    expect(loRaro(porFirmarDePrueba([celu], { monto: 9_000_000 }), sabe({ usdc: null }))).toBe("monto");
  });

  it("nunca más que un techo fijo, aunque el servicio diga que costaba más", () => {
    for (const estado of ["toque", "firmar"] as const) {
      const p = porFirmarDePrueba([celu], { estado, bs: "900000", monto: 126_000_000 });
      expect(loRaro(p, sabe({ usdc: null }))).toBe("monto");
      expect(loRaro({ ...p, monto: 120_000_000 }, sabe({ usdc: null }))).toBeNull();
    }
  });

  it("mandando lo que le quedó no firma un pago, aunque vaya a la caja", async () => {
    for (const que of ["pago", "constancia"] as const) expect(loRaro(porFirmarDePrueba([celu], { que }), sabe({ destino: DOLAR }))).toBe("destino");
    expect(await pedirLaHuella(porFirmarDePrueba([celu]), sabe({ destino: DOLAR }))).toEqual({ ok: false, porque: "raro" });
    expect(celu.pedidas).toHaveLength(0);
  });

  it("una salida va solo a donde la persona pidió", () => {
    expect(loRaro(porFirmarDePrueba([celu], { que: "salida", destino: DOLAR, monto: 90_000_000 }), sabe({ destino: DOLAR }))).toBeNull();
  });
});

it("lo que ya pagó se firma por lo que costaba ese día, aunque el pack haya bajado. Antes de pagar, no", () => {
  const p = porFirmarDePrueba([celu], { estado: "toque", bs: "50", monto: 5_000_000 });
  expect(loRaro(p, sabe({ usdc: "3.99" }))).toBeNull();
  expect(loRaro({ ...p, estado: "firmar" }, sabe({ usdc: "3.99" }))).toBe("monto");
  expect(loRaro({ ...p, monto: 9_000_000 }, sabe({ usdc: "3.99" }))).toBe("monto");
});

describe("la huella", () => {
  it.each([["pago"], ["constancia"]] as const)("se pide en el mismo turno, y lo firmado vale para %s", async (que) => {
    const p = porFirmarDePrueba([celu, compu], { que });
    const r = pedirLaHuella(p, sabe());
    expect(celu.pedidas).toHaveLength(1);
    const f = await r;
    if (!f.ok) throw new Error(f.porque);
    expect(f.firmado).toMatchObject({ orden: p.orden, monto: p.monto, credencial: celu.credencial });
    const [authenticatorData, clientDataJSON, firma] = [f.firmado.authenticatorData, f.firmado.clientDataJSON, f.firmado.firma].map((x) => deBase64url(x) as Uint8Array);
    const desafio = desafioPara(p.cuenta, p.texto === null ? resumenDelPago(p) : resumenDeLaConstancia(p.texto));
    expect(await comprobarAsercion({ authenticatorData, clientDataJSON, firma } as never, { desafio, rpId: "localhost", origenes: ["http://localhost"], llave: Uint8Array.from([4, ...deHex(celu.dueno.pub)]) })).toEqual({ ok: true });
  });

  it("con las de este aparato, o con todas si acá no hay ninguna anotada", async () => {
    const pedidas: number[] = [];
    const credenciales = { get: async (o?: CredentialRequestOptions) => (pedidas.push(o?.publicKey?.allowCredentials?.length ?? 0), celu.get(o)) };
    await pedirLaHuella(porFirmarDePrueba([celu, compu]), sabe({ credenciales }));
    await pedirLaHuella(porFirmarDePrueba([celu, compu]), sabe({ credenciales, mias: [] }));
    expect(pedidas).toEqual([1, 2]);
  });

  it("si la de acá no es de las que abren la cuenta, no se pide: está en otro aparato", async () => {
    expect(await pedirLaHuella(porFirmarDePrueba([celu]), sabe({ mias: [compu.credencial], credenciales: compu }))).toEqual({ ok: false, porque: "otro-aparato" });
    expect(compu.pedidas).toHaveLength(0);
  });

  it("si la cierra, no pasa nada más", async () => {
    celu.cancela = true;
    expect(await pedirLaHuella(porFirmarDePrueba([celu]), sabe())).toEqual({ ok: false, porque: "no-salio" });
  });
});

describe("un aparato que no contesta", () => {
  it("a los pocos segundos ofrece pedirla otra vez, y el segundo pedido corta el primero", async () => {
    vi.useFakeTimers();
    const e = esperaDeLaHuella();
    const senales: (AbortSignal | undefined)[] = [];
    const credenciales = { get: (o?: CredentialRequestOptions) => (senales.push(o?.signal), celu.get(o)) };
    const p = porFirmarDePrueba([celu]), tardaron: number[] = [];
    celu.muda = true;
    const primera = e.pedir(p, sabe({ credenciales }), () => tardaron.push(1));
    await vi.advanceTimersByTimeAsync(TARDA_MS - 1);
    expect([e.tardo(), tardaron]).toEqual([false, []]);
    await vi.advanceTimersByTimeAsync(1);
    expect([e.tardo(), tardaron]).toEqual([true, [1]]);
    celu.muda = false;
    const segunda = e.pedir(p, sabe({ credenciales }), () => tardaron.push(2));
    expect([senales[0]?.aborted, senales[1]?.aborted]).toEqual([true, false]);
    expect([await primera, (await segunda)?.ok, e.tardo()]).toEqual([null, true, false]);
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    expect(tardaron).toEqual([1]);
    vi.useRealTimers();
  });

  it("con la ventana del aparato encima no apura: recién a los treinta segundos, o si la página vuelve a quedar adelante", async () => {
    vi.useFakeTimers();
    celu.muda = true;
    const e = esperaDeLaHuella();
    for (const vuelve of [false, true]) {
      adelante = false;
      void e.pedir(porFirmarDePrueba([celu]), sabe(), () => undefined);
      await vi.advanceTimersByTimeAsync(TARDA_TAPADA_MS - 1);
      expect(e.tardo()).toBe(false);
      if (vuelve) {
        void e.pedir(porFirmarDePrueba([celu]), sabe(), () => undefined);
        await vi.advanceTimersByTimeAsync(TARDA_MS + 2_000);
        expect(e.tardo()).toBe(false);
        adelante = true;
        await vi.advanceTimersByTimeAsync(1_000);
      } else await vi.advanceTimersByTimeAsync(1);
      expect(e.tardo()).toBe(true);
    }
    e.cortar();
    vi.useRealTimers();
  });

  it("al cerrar la ventana no queda ningún pedido", async () => {
    const e = esperaDeLaHuella();
    celu.muda = true;
    const r = e.pedir(porFirmarDePrueba([celu]), sabe(), () => undefined);
    e.cortar();
    expect([await r, e.tardo()]).toEqual([null, false]);
  });
});
