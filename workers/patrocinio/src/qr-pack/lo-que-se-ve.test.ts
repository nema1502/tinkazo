// @vitest-environment jsdom
/**
 * El número que se ve es el que se cobra. La ventana de verdad contra el servicio de verdad, con el proveedor y la red de mentira: en cada pack se
 * lee el precio del botón, el del resumen, el de la pantalla de pagar, el que se le pidió al proveedor y el que quedó anotado. Los cinco iguales,
 * pase lo que pase con el precio en el medio.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queSeVe } from "../../../../src/precios/primera-forma";
import { type DepsDeLaVentana, abrirVentanaDePacks } from "../../../../src/packs/ventana";
import { leerOfertaDePacks } from "../../../../src/packs/contrato";
import { servicioDePacks } from "../../../../src/packs/servicio";
import type { CompraViva } from "../../../../src/packs/vista";
import { PorIp } from "../por-ip";
import { atenderAlta } from "../rutas-altas";
import { CUENTA_COBRO, IP, MIN, type Montaje, montarPacks, sesionDe } from "./montaje-prueba";

vi.mock("../../../../src/ui/qr", () => ({ pintarQr: async () => true }));
void CUENTA_COBRO;

const nada = async () => ({ estado: 500, cuerpo: {} });
const PRECIOS = (diez: string) => `eventos4:22:1.75,eventos10:${diez}:4.00,eventos25:93:7.10`;
const quieta = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
};

/** La página de Ana: su ventana, con lo que le contesta el servicio. */
async function pagina(m: Montaje, o: { idioma?: "es" | "en"; compra?: CompraViva } = {}) {
  const pedir = (async (u: string, i: RequestInit = {}) => {
    const req = new Request(u, { ...i, headers: { ...(i.headers as Record<string, string>), Origin: "https://tinkazo.app", "CF-Connecting-IP": IP }, signal: null });
    const r = new URL(u).pathname === "/v1/alta/precios" ? await atenderAlta(req, m.cfgLlave, nada, new PorIp(), nada, nada, undefined, undefined, (t, ip) => m.esta.venta.oferta(t, ip)) : await m.ruta(req);
    return r ?? new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  const s = servicioDePacks("https://pm.tinkazo.app", pedir);
  const leer = async () => {
    const r = await s.oferta(sesionDe("ana"));
    if (!r.ok) throw new Error(r.motivo);
    const segun = (usada: string | null) => queSeVe(r.datos.formas, { usada, idiomas: ["es-BO"], zona: null, desde: "BO" });
    return { packs: r.datos.packs, formas: r.datos.formas, ve: segun(null), segun };
  };
  const deps: DepsDeLaVentana = {
    idioma: () => o.idioma ?? "es",
    celular: false,
    servicio: s,
    token: async () => sesionDe("ana"),
    olvidar: async () => undefined,
    persona: "tk:ana",
    correo: "ana@example.org",
    aparato: async () => ({ enApp: false, puedeSellar: true, tipo: "celular" }),
    huellas: async () => ({ rpId: "tinkazo.app", mias: m.misHuellas("ana") }),
    credenciales: m.credenciales("ana"),
    releer: leer,
    empezoAPagar: () => undefined,
    alSaber: () => undefined,
    ahora: m.hora,
  };
  void abrirVentanaDePacks({ ...(await leer()), cupon: false, compra: o.compra ?? null }, deps);
  await quieta();
  const hoja = [...document.querySelectorAll<HTMLElement>('[data-hoja="packs"]')].at(-1) as HTMLElement;
  const numero = (x: string | null | undefined): string | null => /Bs\s?([\d,.]+)/.exec((x ?? "").replace(/\u00a0/g, " "))?.[1]?.replace(",", ".") ?? null;
  return {
    hoja,
    fase: () => hoja.dataset.fase,
    dice: () => hoja.textContent?.replace(/\u00a0/g, " ") ?? "",
    tocar: async (que: string) => {
      hoja.querySelector<HTMLButtonElement>(que.startsWith("eventos") ? `[data-pack="${que}"]` : `[data-accion="${que}"]`)?.click();
      await quieta();
    },
    boton: (pack: string) => numero(hoja.querySelector(`[data-pack="${pack}"] .packs-cuanto b`)?.textContent),
    resumen: () => numero(hoja.querySelector(".packs-precio")?.textContent),
    paraPagar: () => numero(hoja.querySelector(".packs-dice strong")?.textContent),
  };
}
type Pagina = Awaited<ReturnType<typeof pagina>>;

/** Lo que se le pidió al proveedor, y lo que quedó anotado de la compra que se está pagando. */
const pedido = (m: Montaje) => String(m.proveedor.ultima().tramo.amountInPlanned);
const anotado = (m: Montaje) => String(Number(m.sql.exec("SELECT c.centavos AS n FROM qr_compras c JOIN qr_ordenes o ON o.compra = c.orden WHERE o.remota = ?", m.proveedor.ultima().id).toArray()[0]?.n) / 100);
/** Toca el pack, confirma y junta los cinco números. */
async function losCinco(m: Montaje, p: Pagina, pack: string): Promise<Array<string | null>> {
  const boton = p.boton(pack);
  await p.tocar(pack);
  const resumen = p.fase() === "qr" ? boton : p.resumen();
  if (p.fase() === "confirmar") await p.tocar("ver-qr");
  return [boton, resumen, p.paraPagar(), pedido(m), anotado(m)];
}
const iguales = (x: string) => [x, x, x, x, x];

let m: Montaje;
beforeEach(() => {
  localStorage.clear();
  m = montarPacks({ PACKS_QR_PRECIOS: PRECIOS("50") });
  m.persona("ana");
});
afterEach(() => {
  for (const x of document.querySelectorAll<HTMLButtonElement>(".acct-x")) x.click();
  document.body.innerHTML = "";
});

describe("los cinco números son el mismo", () => {
  it.each([["eventos4", "22"], ["eventos10", "50"], ["eventos25", "93"]])("en %s", async (pack, bs) => {
    expect(await losCinco(m, await pagina(m), pack)).toEqual(iguales(bs));
  });

  it("en los dos idiomas", async () => {
    const p = await pagina(m, { idioma: "en" });
    expect(await losCinco(m, p, "eventos10")).toEqual(iguales("50"));
    expect(p.dice()).toContain("Pay Bs 50");
  });

  it("el precio cambió con la página abierta: no hay QR, se ve el nuevo, y con ese se cobra", async () => {
    const p = await pagina(m);
    m.reiniciar({ PACKS_QR_PRECIOS: PRECIOS("60") });
    await p.tocar("eventos10");
    expect([p.fase(), p.boton("eventos10"), m.proveedor.cuantos("crear")]).toEqual(["packs", "60", 0]);
    expect(p.dice()).toContain("El precio cambió recién.");
    expect(await losCinco(m, p, "eventos10")).toEqual(iguales("60"));
  });

  it("cambió mientras confirmaba: se cobra el que vio", async () => {
    const p = await pagina(m);
    await p.tocar("eventos10");
    m.reiniciar({ PACKS_QR_PRECIOS: PRECIOS("60") });
    await p.tocar("ver-qr");
    expect([p.fase(), p.paraPagar(), pedido(m), anotado(m)]).toEqual(["qr", "50", "50", "50"]);
  });

  it("se movió el dólar: los bolivianos no cambian", async () => {
    const p = await pagina(m);
    await p.tocar("eventos10");
    m.proveedor.porBoliviano *= 0.98;
    m.mover(3 * MIN);
    await p.tocar("ver-qr");
    expect(p.dice()).toContain("El dólar se movió un poco. Tocá otra vez.");
    expect(p.resumen()).toBe("50");
    await p.tocar("ver-qr");
    expect([p.paraPagar(), pedido(m), anotado(m)]).toEqual(["50", "50", "50"]);
  });

  it("recarga con su QR a la vista, aunque el precio haya cambiado: sigue el suyo", async () => {
    await losCinco(m, await pagina(m), "eventos10");
    m.reiniciar({ PACKS_QR_PRECIOS: PRECIOS("60") });
    const compra = (await m.ver("ana")).cuerpo as unknown as CompraViva;
    const p = await pagina(m, { compra });
    expect([p.fase(), p.paraPagar(), pedido(m), anotado(m)]).toEqual(["qr", "50", "50", "50"]);
  });

  it("con esa compra viva y el precio nuevo, tocar el pack hace otra al precio que toca", async () => {
    await losCinco(m, await pagina(m), "eventos10");
    m.reiniciar({ PACKS_QR_PRECIOS: PRECIOS("60") });
    expect(await losCinco(m, await pagina(m), "eventos10")).toEqual(iguales("60"));
  });

  it("con otra compra viva de otro pack, cada número es el del pack que toca, y el título dice cuál", async () => {
    await losCinco(m, await pagina(m), "eventos25");
    const p = await pagina(m);
    expect(await losCinco(m, p, "eventos4")).toEqual(iguales("22"));
    expect(p.hoja.querySelector(".dlg-h")?.textContent).toBe("Pack de 4 eventos");
  });

  it("dos pestañas con precios distintos: cada una muestra y cobra lo que se tocó en ella", async () => {
    const vieja = await pagina(m);
    m.reiniciar({ PACKS_QR_PRECIOS: PRECIOS("60") });
    const nueva = await pagina(m);
    expect(await losCinco(m, nueva, "eventos10")).toEqual(iguales("60"));
    await vieja.tocar("eventos10");
    expect([vieja.fase(), vieja.boton("eventos10")]).toEqual(["packs", "60"]);
    expect(await losCinco(m, vieja, "eventos10")).toEqual(iguales("60"));
  });
});
