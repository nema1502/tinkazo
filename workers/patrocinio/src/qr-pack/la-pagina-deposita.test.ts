// @vitest-environment jsdom
/**
 * Pagar un pack mandando dólares digitales, como lo ve quien compra: la ventana de verdad contra el servicio de verdad, con las redes de mentira y
 * una huella que firma de verdad. Nadie ve una dirección que no puede abrir, ni una que la página no calculó, y el número que tocó es el que manda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Firmado } from "../../../../src/cuenta-para-pagar/contrato";
import { queSeVe } from "../../../../src/precios/primera-forma";
import { leerOfertaDePacks } from "../../../../src/packs/contrato";
import { TARDA_EL_DEPOSITO_MS, enGrupos, puntas } from "../../../../src/packs/lugar";
import type { LaOrden } from "../../../../src/packs/por-stellar";
import { servicioDePacks } from "../../../../src/packs/servicio";
import { type ComoAbre, type DepsDeLaVentana, type FinDeLaVentana, abrirVentanaDePacks } from "../../../../src/packs/ventana";
import type { CompraViva } from "../../../../src/packs/vista";
import { PorIp } from "../por-ip";
import { atenderAlta } from "../rutas-altas";
import { Keypair } from "@stellar/stellar-sdk";
import type { OrdenDePago } from "../../../../src/stellar/alta-api";
import { ENV_DEPOSITO, FONDO, IP, MIN, type Montaje, montarPacks, personaDe, sesionDe } from "./montaje-prueba";
import { ordenPorStellar } from "./servicio-prueba";

vi.mock("../../../../src/ui/qr", () => ({ pintarQr: async (img: HTMLImageElement, que: string) => ((img.dataset.lleva = que), true) }));

const nada = async () => ({ estado: 500, cuerpo: {} });
const DIEZ = 4_490_000;
const quieta = async (): Promise<void> => {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
};
const h = { copiado: [] as string[], mandado: [] as string[], puedeCopiar: true };

interface Como {
  idioma?: "es" | "en";
  celular?: boolean;
  compra?: CompraViva;
  desde?: string;
  zona?: string;
  puedeSellar?: boolean;
  gratis?: number | null;
  /** Cambia lo que contesta el servicio antes de que llegue a la página. */
  cambia?: (ruta: string, cuerpo: Record<string, unknown>) => Record<string, unknown>;
  stellar?: LaOrden;
  dolares?: ComoAbre["dolares"];
  conDolares?: boolean;
  elegido?: string;
  cupon?: boolean;
  esperaba?: CompraViva;
}

/** La página de Ana: su ventana, con lo que le contesta el servicio. Vive en otro país si no se dice otra cosa. */
async function pagina(m: Montaje, o: Como = {}) {
  const pedir = (async (u: string, i: RequestInit = {}) => {
    const req = new Request(u, { ...i, headers: { ...(i.headers as Record<string, string>), Origin: "https://tinkazo.app", "CF-Connecting-IP": IP }, signal: null });
    const ruta = new URL(u).pathname;
    const r = (ruta === "/v1/alta/precios" ? await atenderAlta(req, m.cfgLlave, nada, new PorIp(), nada, nada, undefined, undefined, (t, ip) => m.esta.venta.oferta(t, ip)) : await m.ruta(req)) ?? new Response("{}", { status: 404 });
    return o.cambia ? new Response(JSON.stringify(o.cambia(ruta, (await r.json()) as Record<string, unknown>)), { status: r.status }) : r;
  }) as unknown as typeof fetch;
  const s = servicioDePacks("https://pm.tinkazo.app", pedir);
  const leer = async () => {
    const r = await s.oferta(sesionDe("ana"));
    if (!r.ok) throw new Error(r.motivo);
    const segun = (usada: string | null) => queSeVe(r.datos.formas, { usada, idiomas: [], zona: o.zona ?? "America/Lima", desde: o.desde ?? "PE" });
    return { packs: r.datos.packs, formas: r.datos.formas, ve: segun(null), segun, dolares: o.dolares ?? ("deposito" as const) };
  };
  const credenciales = m.credenciales("ana");
  const huella = { pone: true, pedidas: 0 };
  const supo: string[] = [];
  const dejadas: string[] = [];
  const firmadas: Firmado[] = [];
  const deps: DepsDeLaVentana = {
    idioma: () => o.idioma ?? "es",
    celular: o.celular ?? true,
    servicio: { ...s, firmar: (t, f) => (firmadas.push(f), s.firmar(t, f)) },
    token: async () => sesionDe("ana"),
    olvidar: async () => undefined,
    persona: "tk:ana",
    correo: "ana@example.org",
    aparato: async () => ({ enApp: false, puedeSellar: o.puedeSellar ?? true, tipo: "compu" }),
    huellas: async () => ({ rpId: "tinkazo.app", mias: m.misHuellas("ana") }),
    credenciales: {
      get: async (x) => {
        huella.pedidas++;
        if (!huella.pone) throw new DOMException("no", "NotAllowedError");
        return credenciales.get(x);
      },
    },
    releer: leer,
    empezoAPagar: () => undefined,
    alSaber: (c) => void supo.push(c.estado),
    dejar: (orden) => void dejadas.push(orden),
    ...(o.stellar ? { porStellar: async () => o.stellar as LaOrden } : {}),
    gratis: o.gratis === undefined ? 5 : o.gratis,
    ahora: m.hora,
  };
  let fin: FinDeLaVentana | null = null;
  void abrirVentanaDePacks({ ...(await leer()), cupon: o.cupon ?? false, compra: o.compra ?? null, esperaba: o.esperaba ?? null, conDolares: o.conDolares ?? false, elegido: o.elegido }, deps).then((r) => void (fin = r.fin));
  await quieta();
  const hoja = [...document.querySelectorAll<HTMLElement>('[data-hoja="packs"]')].at(-1) as HTMLElement;
  const numero = (x: string | null | undefined): string | null => /US\$\s?([\d,.]+\d)/.exec((x ?? "").replace(/\u00a0/g, " "))?.[1]?.replace(",", ".") ?? null;
  const p = {
    hoja,
    huella,
    supo,
    dejadas,
    firmadas,
    fin: () => fin,
    fase: () => hoja.dataset.fase,
    dice: () => hoja.textContent?.replace(/\u00a0/g, " ") ?? "",
    acciones: () => [...hoja.querySelectorAll<HTMLButtonElement>(".packs-mas button, .dlg-pie button")].filter((b) => !b.closest("[hidden]")).map((b) => b.dataset.accion),
    hay: (que: string) => hoja.querySelector(`[data-accion="${que}"]`) !== null,
    tocar: async (que: string) => {
      const b = hoja.querySelector<HTMLButtonElement>(que.startsWith("eventos") ? `[data-pack="${que}"]` : que === "base" || que === "polygon" ? `[data-red="${que}"]` : `[data-accion="${que}"]`);
      if (!b) throw new Error(`no está ${que}: ${hoja.textContent}`);
      b.click();
      await quieta();
    },
    /** Vuelve a la pestaña: la página pregunta en el acto. */
    mirar: async () => {
      m.mover(5_000);
      document.dispatchEvent(new Event("visibilitychange"));
      await quieta();
    },
    direccion: () => [...hoja.querySelectorAll(".dep-entera .dep-grupo")].map((g) => g.textContent).join("") || null,
    red: () => hoja.querySelector<HTMLElement>('.dep-redes [aria-checked="true"]')?.dataset.red ?? null,
    boton: (pack: string) => numero(hoja.querySelector(`[data-pack="${pack}"] .packs-cuanto b`)?.textContent),
    resumen: () => numero(hoja.querySelector(".packs-precio")?.textContent),
    paraPagar: () => numero(hoja.querySelector(".packs-dice strong")?.textContent),
  };
  return p;
}
type Pagina = Awaited<ReturnType<typeof pagina>>;
/** Del pack a la dirección, con la huella puesta. */
const hastaLaDireccion = async (p: Pagina, pack = "eventos10"): Promise<void> => {
  await p.tocar(pack);
  await p.tocar("ver-qr");
};
const estado = async (m: Montaje) => (await m.ver("ana")).cuerpo as unknown as CompraViva;

let m: Montaje;
beforeEach(() => {
  localStorage.clear();
  Object.assign(h, { copiado: [], mandado: [], puedeCopiar: true });
  m = montarPacks({ ...ENV_DEPOSITO });
  for (const r of [m.base, m.red]) r.entrar(FONDO, 5_000_000);
  m.persona("ana");
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  Element.prototype.scrollIntoView ??= () => undefined;
  const aparte = Object.assign(Object.create(navigator) as Navigator, {
    clipboard: { writeText: async (x: string) => (h.puedeCopiar ? void h.copiado.push(x) : Promise.reject(new Error("no"))) },
    share: async (x: ShareData) => void h.mandado.push(String(x.text)),
    canShare: () => true,
  });
  vi.stubGlobal("navigator", aparte);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  document.execCommand = () => false;
});
afterEach(async () => {
  for (const x of document.querySelectorAll<HTMLButtonElement>(".acct-x")) x.click();
  await quieta();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("del pack a la dirección", () => {
  it("el resumen dice de quién es la cuenta, y la dirección aparece recién con la huella", async () => {
    const p = await pagina(m);
    await p.tocar("eventos10");
    expect([p.fase(), p.resumen(), p.direccion()]).toEqual(["confirmar", "4.49", null]);
    expect(p.dice()).toContain("Entran a una cuenta tuya, que abrís solo vos");
    expect(p.dice()).toContain("Primero confirmás que sos vos. Pagás después, desde tu app.");
    expect(p.acciones()).toEqual(["otras-formas", "otra-forma", "ver-qr"]);
    await p.tocar("ver-qr");
    expect([p.fase(), p.red(), p.direccion()?.toLowerCase()]).toEqual(["deposito", "base", m.suDeposito("ana")]);
    expect(p.dice()).toContain("Mandá US$ 4,49 en USDC");
    expect(p.dice()).toContain("Solo USDC por Base. Tienen que llegar US$ 4,49: tu app puede descontar su comisión.");
    expect(p.acciones()).toEqual(["mostrar-qr", "no-puedo", "copiar-direccion", "copiar-monto"]);
    expect(p.hoja.querySelector(".dlg-h")?.textContent).toBe("Pack de 10 eventos");
  });

  it("los cinco números son el mismo, en cada pack y en los dos idiomas", async () => {
    for (const [pack, usd] of [["eventos4", "1.90"], ["eventos10", "4.49"], ["eventos25", "8.20"]] as const) {
      const p = await pagina(m, { idioma: pack === "eventos25" ? "en" : "es" });
      const boton = p.boton(pack);
      await p.tocar(pack);
      const resumen = p.resumen();
      await p.tocar("ver-qr");
      const firmado = (p.firmadas.at(-1)?.monto ?? 0) / 1e6;
      const anotado = Number(m.sql.exec("SELECT monto AS n FROM qr_compras WHERE forma = 'dolares' AND dejada = 0").toArray()[0]?.n) / 1e6;
      expect([boton, resumen, p.paraPagar(), firmado.toFixed(2), anotado.toFixed(2)], pack).toEqual([usd, usd, usd, usd, usd]);
      p.hoja.querySelector<HTMLButtonElement>(".acct-x")?.click();
    }
  });

  it("copia la dirección entera y el monto con punto, y dice en qué fijarse al pegar", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    const cuenta = p.direccion() as string;
    await p.tocar("copiar-direccion");
    expect(p.dice()).toContain(`Copiada. Al pegarla, fijate que empiece con ${cuenta.slice(0, 6)} y termine con ${cuenta.slice(-6)}.`);
    await p.tocar("copiar-monto");
    expect(p.dice()).toContain("Copiado: 4.49");
    expect(h.copiado).toEqual([cuenta, "4.49"]);
    h.puedeCopiar = false;
    await p.tocar("copiar-direccion");
    expect(p.dice()).toContain("No se pudo copiar. Mantené apretada la dirección.");
  });

  it("el QR lleva solo la dirección. En la compu está a la vista, y en el celular se pide", async () => {
    const compu = await pagina(m, { celular: false });
    await hastaLaDireccion(compu);
    expect(compu.hoja.querySelector<HTMLElement>(".dep-qr img")?.dataset.lleva).toBe(compu.direccion());
    expect(compu.hay("mostrar-qr")).toBe(false);
    const celu = await pagina(m, { compra: await estado(m) });
    expect(celu.hoja.querySelector(".dep-qr")).toBeNull();
    await celu.tocar("mostrar-qr");
    expect(celu.hoja.querySelector<HTMLElement>(".dep-qr img")?.dataset.lleva).toBe(celu.direccion());
  });

  it("para el lector de pantalla, cómo empieza y cómo termina", async () => {
    const p = await pagina(m, { idioma: "en" });
    await hastaLaDireccion(p);
    const { a, z } = puntas(p.direccion() as string);
    expect(p.hoja.querySelector(".dep-dicha")?.textContent).toBe(`Your address. It starts with ${a} and ends with ${z}.`);
    expect(p.hoja.querySelector(".dep-entera")?.getAttribute("aria-hidden")).toBe("true");
    expect([...p.hoja.querySelectorAll('[role="radio"]')].map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([["Base", "true"], ["Polygon", "false"]]);
  });

  it("la dirección se parte en grupos de cuatro sin perder ni una letra, con seis firmes de cada lado", () => {
    const c = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const g = enGrupos(c);
    expect(g.flat().map((x) => x.texto).join("")).toBe(c);
    expect(g.map((x) => x.map((y) => y.texto).join("").length)).toEqual([6, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
    const firme = g.flat().filter((x) => x.firme).map((x) => x.texto).join("");
    expect(firme).toBe(c.slice(0, 6) + c.slice(-6));
  });

  it("a los cinco minutos sin nada dice en qué fijarse, sin ningún contador", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    expect(p.dice()).toContain("Esta página se da cuenta sola. Podés cerrarla.");
    m.mover(TARDA_EL_DEPOSITO_MS + 1_000);
    await p.mirar();
    expect(p.dice()).toContain("Todavía no lo vemos. Fijate en tu app que la red haya sido Base. Si ya lo mandaste, no lo mandes de nuevo.");
    expect([...p.hoja.querySelectorAll<HTMLElement>(".packs-mas p")].filter((x) => !x.hidden).map((x) => x.textContent)).not.toContain("Esta página se da cuenta sola. Podés cerrarla.");
  });

  it("eso va junto a los botones, en un lugar que ya estaba y se anuncia solo, sin mover el foco ni volver a pintar lo que se copia", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    const [aviso, copiar, monto] = [p.hoja.querySelector(".dlg-pie .packs-tarda"), p.hoja.querySelector('[data-accion="copiar-direccion"]'), p.hoja.querySelector<HTMLElement>('[data-accion="copiar-monto"]')];
    expect([aviso?.getAttribute("role"), aviso?.textContent]).toEqual(["status", ""]);
    monto?.focus();
    m.mover(TARDA_EL_DEPOSITO_MS + 1_000);
    await p.mirar();
    expect(aviso?.isConnected && aviso.textContent).toContain("no lo mandes de nuevo");
    expect([p.hoja.querySelector('[data-accion="copiar-direccion"]') === copiar, document.activeElement === monto]).toEqual([true, true]);
    // Si igual vuelve a copiar, las dos cosas quedan a la vista.
    await p.tocar("copiar-direccion");
    expect([p.dice().includes("Copiada."), p.dice().includes("no lo mandes de nuevo")]).toEqual([true, true]);
    m.base.entrar(m.suDeposito("ana"), DIEZ);
    await m.pasan(MIN);
    await p.mirar();
    expect([p.fase(), aviso?.textContent]).toEqual(["listo", ""]);
  });

  it("el QR agrandado dice por qué red y cuánto, y cambia con la red", async () => {
    vi.stubGlobal("scrollTo", () => undefined);
    const p = await pagina(m, { celular: false });
    await hastaLaDireccion(p);
    const grande = async (): Promise<string> => {
      p.hoja.querySelector<HTMLElement>(".dep-qr img")?.click();
      for (let i = 0; i < 40 && !document.querySelector("dialog.qr-grande"); i++) await quieta();
      const d = document.querySelector<HTMLElement>("dialog.qr-grande");
      const dice = d?.querySelector("h2")?.textContent?.replace(/\u00a0/g, " ") ?? "";
      expect(d?.querySelector("[data-mandar]")).toBeNull();
      d?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
      await quieta();
      return dice;
    };
    expect(await grande()).toBe("USDC por Base. Que lleguen US$ 4,49");
    await p.tocar("polygon");
    expect(await grande()).toBe("USDC por Polygon. Que lleguen US$ 4,49");
  });
});

describe("la otra red", () => {
  it("tocarla pide la huella ahí mismo y cambia", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    await p.tocar("polygon");
    expect([p.huella.pedidas, p.red(), m.compra((await estado(m) as { orden: string }).orden)?.red]).toEqual([2, "polygon", "polygon"]);
    expect(p.dice()).toContain("Solo USDC por Polygon.");
  });

  it("si no la pone, sigue marcada la de antes, y Copiar despierta", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    p.huella.pone = false;
    await p.tocar("polygon");
    expect([p.red(), p.hoja.querySelector<HTMLButtonElement>('[data-accion="copiar-direccion"]')?.disabled]).toEqual(["base", false]);
    expect(p.dice()).toContain("No pudimos confirmar que sos vos. Probá de nuevo.");
    p.huella.pone = true;
    await p.tocar("polygon");
    expect(p.red()).toBe("polygon");
  });

  it("si llegó por la que no eligió, también sirve, con un toque", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    m.red.entrar(m.suDeposito("ana"), DIEZ);
    await m.pasan(30_000);
    await p.mirar();
    expect(p.dice()).toContain("Llegó por Polygon. También sirve. Confirmá que sos vos y tus 10 eventos son tuyos.");
    await p.tocar("confirmar");
    await m.pasan(MIN);
    await p.mirar();
    expect([p.fase(), m.tiene("ana")]).toEqual(["listo", 10]);
  });
});

describe("lo que llega", () => {
  const conLaDireccion = async (o: Como = {}) => {
    const p = await pagina(m, o);
    await hastaLaDireccion(p);
    return p;
  };
  it("justo: aparece solo", async () => {
    const p = await conLaDireccion();
    m.base.entrar(m.suDeposito("ana"), DIEZ);
    await m.pasan(MIN);
    await p.mirar();
    expect([p.fase(), p.acciones()]).toEqual(["listo", ["armar"]]);
    expect(p.dice()).toContain("Ya tenés 10 eventos");
    expect(p.dice()).not.toMatch(/descontó|quedaron/);
  });

  it("si mandar por esa red está caro, se le dice que espera por eso y que no haga nada", async () => {
    const p = await conLaDireccion();
    m.base.gas = 10n ** 9n;
    m.base.entrar(m.suDeposito("ana"), DIEZ);
    await m.pasan(5 * MIN);
    await p.mirar();
    expect(p.dice()).toContain("Mandar pagos por Base está caro ahora, y esperamos a que baje. Tu pack llega solo, no hagas nada.");
    m.base.gas = 5_000_000n;
    await m.pasan(5 * MIN);
    await p.mirar();
    expect(p.fase()).toBe("listo");
  });

  it("un poco menos: dice cuánto descontó su app y que lo pusimos nosotros", async () => {
    const p = await conLaDireccion();
    m.base.entrar(m.suDeposito("ana"), DIEZ - 200_000);
    await m.pasan(MIN);
    await p.mirar();
    expect(p.dice()).toContain("Tu app descontó US$ 0,20. Lo pusimos nosotros.");
  });

  it("de más: dice lo que le quedó y dónde está", async () => {
    const p = await conLaDireccion({ idioma: "en" });
    m.base.entrar(m.suDeposito("ana"), DIEZ + 1_000_000);
    await m.pasan(MIN);
    await p.mirar();
    expect(p.dice()).toContain("You have US$ 1 left. It is yours, and it is in Your account.");
  });

  it("la mitad: cuánto llegó, cuánto falta, y usarlo en el pack para el que alcanza", async () => {
    const p = await conLaDireccion();
    m.base.entrar(m.suDeposito("ana"), 2_200_000);
    await m.pasan(30_000);
    await p.mirar();
    expect(p.dice()).toContain("Llegaron US$ 2,20");
    expect(p.dice()).toContain("Faltan US$ 2,29 para este pack. Mandalos a la misma dirección.");
    expect(p.acciones()).toEqual(["usarlos-en", "mostrar-qr", "no-puedo", "copiar-direccion", "copiar-monto"]);
    await p.tocar("copiar-monto");
    expect(h.copiado).toEqual(["2.29"]);
    await p.tocar("usarlos-en");
    expect(p.dice()).toContain("Ya tenés US$ 2,20 en tu cuenta");
    await p.tocar("usarlos");
    await m.pasan(MIN);
    await p.mirar();
    expect([p.fase(), m.tiene("ana")]).toEqual(["listo", 4]);
  });

  it("otra moneda: dónde está, y no se perdió. Puede volver a ver la dirección", async () => {
    const p = await conLaDireccion();
    m.base.entrarOtra("0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", m.suDeposito("ana"), 4_490_000n);
    m.mover(MIN);
    await p.mirar();
    expect(p.fase()).toBe("ajena");
    expect(p.dice()).toContain("Llegó USDT");
    expect(p.dice()).toContain("no se perdió");
    expect(p.acciones()).toEqual(["ver-direccion", "escribir"]);
    await p.tocar("ver-direccion");
    await p.mirar();
    expect([p.fase(), p.direccion()?.toLowerCase()]).toEqual(["deposito", m.suDeposito("ana")]);
  });
});

describe("no puedo pagar así", () => {
  const STELLAR: LaOrden = { orden: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }), pago: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }) };
  it("las salidas, desde la dirección y desde el resumen, que no pide la huella", async () => {
    const p = await pagina(m, { stellar: STELLAR });
    await p.tocar("eventos10");
    await p.tocar("otras-formas");
    expect(p.acciones()).toEqual(["por-stellar", "sin-dolares", "otro-pack", "forma-qr-bo", "volver"]);
    expect(p.huella.pedidas).toBe(0);
    await p.tocar("volver");
    expect(p.fase()).toBe("confirmar");
    await p.tocar("ver-qr");
    await p.tocar("no-puedo");
    expect(p.fase()).toBe("otras-formas");
    await p.mirar();
    expect(p.fase()).toBe("otras-formas");
    await p.tocar("volver");
    expect(p.fase()).toBe("deposito");
  });

  it("pedírselo a alguien: el mensaje lleva el monto, la red que firmó y su dirección entera", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    await p.tocar("polygon");
    const cuenta = p.direccion();
    await p.tocar("no-puedo");
    await p.tocar("sin-dolares");
    expect(p.dice()).toContain("Apenas pague, tus 10 eventos llegan solos.");
    expect(p.dice()).toContain("Por ahora no se puede pagar con tarjeta.");
    await p.tocar("pedirselo");
    expect(h.mandado.map((x) => x.replace(/\u00a0/g, " "))).toEqual([`¿Me ayudás con mi pack de eventos en Tinkazo? Son US$ 4,49 en USDC, por la red Polygon, a esta dirección: ${cuenta}. Apenas lleguen tengo mis eventos. ¡Gracias!`]);
  });

  it("sin haber confirmado todavía, primero confirma, y queda en Pedírselo sin perderse", async () => {
    const p = await pagina(m);
    await p.tocar("eventos10");
    await p.tocar("otras-formas");
    await p.tocar("sin-dolares");
    expect(p.acciones().at(-1)).toBe("confirmar-antes");
    expect(p.dice()).toContain("Confirmá que sos vos y armamos el mensaje para quien te ayuda.");
    expect(p.dice()).not.toContain("0x");
    await p.tocar("confirmar-antes");
    expect([p.fase(), p.acciones().at(-1), p.huella.pedidas]).toEqual(["ayuda", "pedirselo", 1]);
    expect(p.dice()).toContain("Mandale el mensaje a quien use dólares digitales: lleva tu dirección y el monto.");
    await p.tocar("pedirselo");
    expect(h.mandado[0]).toContain("Base");
    expect(h.mandado[0]?.toLowerCase()).toContain(m.suDeposito("ana"));
  });

  it("si no se puede mandar ni copiar, queda el mensaje entero, con la red y el monto", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    const cuenta = p.direccion();
    await p.tocar("no-puedo");
    await p.tocar("sin-dolares");
    Object.defineProperty(navigator, "share", { value: undefined });
    vi.spyOn(window, "open").mockReturnValue(null);
    h.puedeCopiar = false;
    await p.tocar("pedirselo");
    expect(p.hoja.querySelector(".packs-aviso:not(.packs-tarda)")?.textContent?.replace(/\u00a0/g, " ")).toBe(`¿Me ayudás con mi pack de eventos en Tinkazo? Son US$ 4,49 en USDC, por la red Base, a esta dirección: ${cuenta}. Apenas lleguen tengo mis eventos. ¡Gracias!`);
  });

  it("el panel de Stellar dice cuánto es, y que se puede cerrar", async () => {
    const datos = ordenPorStellar(m, "eventos10", Keypair.random().publicKey()) as unknown as OrdenDePago;
    const p = await pagina(m, { stellar: { orden: async () => ({ ok: true, datos }), pago: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }) } });
    await p.tocar("eventos10");
    await p.tocar("otras-formas");
    await p.tocar("por-stellar");
    for (let i = 0; i < 40 && !p.hoja.querySelector(".packs-son"); i++) await quieta();
    expect(p.hoja.querySelector(".packs-son")?.textContent?.replace(/\u00a0/g, " ")).toBe("Son US$ 4,49 en USDC");
    expect(p.dice()).toContain("Esta página se da cuenta sola. Podés cerrarla.");
  });

  it("pagó por Stellar con la dirección abierta: ese depósito se suelta, y al volver no se le pide otra vez", async () => {
    let pagar = (): void => undefined;
    vi.doMock("../../../../src/packs/por-stellar", () => ({ ponerPorStellar: (_d: HTMLElement, _p: string, _c: string, _o: unknown, al: { pagar: () => void }) => ((pagar = al.pagar), { cerrar: () => undefined }) }));
    const p = await pagina(m, { stellar: STELLAR });
    await hastaLaDireccion(p);
    const { orden } = (await estado(m)) as { orden: string };
    await p.tocar("no-puedo");
    await p.tocar("por-stellar");
    const o = m.cobros.crearOrden({ usuario: personaDe("ana"), producto: m.cfg.packs.find((x) => x.id === "eventos10") as never }, m.hora());
    m.mover(MIN);
    if (o.ok) m.cobros.marcarPagadaAMano({ orden: o.orden.id, metodo: "a-mano", ref: "s-1", techoAltas: 9, techoSorteos: 999 }, m.hora());
    pagar();
    await quieta();
    expect([p.fase(), p.dejadas, (await estado(m)).estado]).toEqual(["listo", [orden], "ninguna"]);
    vi.doUnmock("../../../../src/packs/por-stellar");
  });

  it("el cupón también está desde la dirección, y un depósito de hace rato se puede seguir desde los packs", async () => {
    const p = await pagina(m, { cupon: true });
    await hastaLaDireccion(p);
    const compra = await estado(m);
    await p.tocar("no-puedo");
    expect(p.acciones()).toContain("cupon");
    await p.tocar("cupon");
    expect(p.fin()).toBe("cupon");
    const otra = await pagina(m, { cupon: true, esperaba: compra });
    expect([otra.fase(), otra.hay("cupon"), otra.dice().includes("Seguir con tu depósito de US$ 4,49")]).toEqual(["packs", true, true]);
    for (let i = 0; i < 2; i++) {
      await otra.tocar("seguir-deposito");
      expect([otra.fase(), otra.direccion()?.toLowerCase(), otra.huella.pedidas]).toEqual(["deposito", m.suDeposito("ana"), 0]);
      await otra.tocar("no-puedo");
      await otra.tocar("otro-pack");
    }
  });

  it("de Pedírselo a pagar por Stellar, y el depósito que sigue esperando no la devuelve", async () => {
    vi.doMock("../../../../src/packs/por-stellar", () => ({ ponerPorStellar: () => ({ cerrar: () => undefined }) }));
    const p = await pagina(m, { stellar: STELLAR });
    await p.tocar("eventos10");
    await p.tocar("otras-formas");
    await p.tocar("sin-dolares");
    await p.tocar("confirmar-antes");
    await p.tocar("volver");
    expect(p.fase()).toBe("otras-formas");
    await p.tocar("por-stellar");
    for (let i = 0; i < 2; i++) await p.mirar();
    expect(p.fase()).toBe("por-stellar");
    vi.doUnmock("../../../../src/packs/por-stellar");
  });

  it("los eventos gratis, y el botón de su país solo si no viene de ahí", async () => {
    const uyuni = await pagina(m, { desde: "BO", zona: "America/La_Paz" });
    expect(uyuni.boton("eventos10")).toBeNull();
    await uyuni.tocar("otra-forma");
    await uyuni.tocar("eventos10");
    await uyuni.tocar("otras-formas");
    await uyuni.tocar("sin-dolares");
    expect(uyuni.hay("forma-qr-bo")).toBe(false);
    expect(uyuni.dice()).toContain("Cuando se pueda pagar con un banco de tu país, lo vas a ver acá. Mientras tanto, cada mes tenés 5 eventos gratis.");
    const lima = await pagina(m, { gratis: null });
    await lima.tocar("eventos10");
    await lima.tocar("otras-formas");
    await lima.tocar("sin-dolares");
    expect(lima.hay("forma-qr-bo")).toBe(true);
    expect(lima.dice()).not.toContain("gratis");
  });

  it("pagar por Stellar: no pide la huella, y cuando llega los eventos son suyos", async () => {
    vi.doMock("../../../../src/packs/por-stellar", () => ({ ponerPorStellar: (donde: HTMLElement, producto: string, _c: string, _o: unknown, al: { pagar: () => void }) => ((donde.textContent = `panel de ${producto}`), setTimeout(al.pagar, 200), { cerrar: () => undefined }) }));
    const p = await pagina(m, { stellar: STELLAR });
    await p.tocar("eventos10");
    await p.tocar("otras-formas");
    await p.tocar("por-stellar");
    expect(p.fase()).toBe("por-stellar");
    expect(p.dice()).toContain("Pagá por Stellar");
    await new Promise((r) => setTimeout(r, 260));
    await quieta();
    expect([p.fase(), p.huella.pedidas, p.supo]).toEqual(["listo", 0, ["listo"]]);
    vi.doUnmock("../../../../src/packs/por-stellar");
  });

  it("quien entró con la cuenta de antes va derecho a Stellar, y vuelve a los packs", async () => {
    vi.doMock("../../../../src/packs/por-stellar", () => ({ ponerPorStellar: () => ({ cerrar: () => undefined }) }));
    const p = await pagina(m, { stellar: STELLAR, dolares: "stellar" });
    await p.tocar("eventos10");
    expect(p.fase()).toBe("por-stellar");
    await p.tocar("volver");
    expect(p.fase()).toBe("packs");
    vi.doUnmock("../../../../src/packs/por-stellar");
  });

  it("quien no puede confirmar en ese aparato nunca ve una dirección: ve cómo seguir en otro, y pagar por Stellar desde acá", async () => {
    const p = await pagina(m, { puedeSellar: false, stellar: STELLAR });
    await p.tocar("eventos10");
    expect([p.fase(), p.direccion()]).toEqual(["otro-aparato", null]);
    expect(p.acciones()).toContain("por-stellar");
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM qr_compras").toArray()[0]?.n).toBe(0);
  });

  it("pide otro pack con uno esperando: la dirección es la misma y el monto el nuevo", async () => {
    const p = await pagina(m);
    await hastaLaDireccion(p);
    const antes = p.direccion();
    await p.tocar("no-puedo");
    await p.tocar("otro-pack");
    await p.mirar();
    expect(p.fase()).toBe("packs");
    await hastaLaDireccion(p, "eventos4");
    expect([p.direccion(), p.paraPagar()]).toEqual([antes, "1.90"]);
  });
});

describe("el servicio no manda", () => {
  const cambiando = (como: (c: Record<string, unknown>) => void): Como => ({
    cambia: (ruta, c) => {
      if (ruta.startsWith("/v1/packs/qr/")) como(c);
      return c;
    },
  });
  const OTRA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
  it("otra dirección, otra red o más monto: ni pide la huella ni muestra nada", async () => {
    for (const como of [
      (c: Record<string, unknown>) => void (c.estado === "firmar" && (c.cuenta = OTRA)),
      (c: Record<string, unknown>) => void (c.estado === "firmar" && (c.monto = DIEZ + 1)),
      (c: Record<string, unknown>) => void (c.estado === "firmar" && (c.destino = OTRA)),
      (c: Record<string, unknown>) => void (c.estado === "firmar" && (c.cual = 0)),
      (c: Record<string, unknown>) => void (c.estado === "firmar" && (c.red = "bnb")),
    ]) {
      const p = await pagina(m, cambiando(como));
      await p.tocar("eventos10");
      if (p.hay("ver-qr")) await p.tocar("ver-qr");
      expect([p.huella.pedidas, p.direccion(), p.fase()], String(como)).toEqual([0, null, expect.stringMatching(/dep-sin-direccion|sin-red/)]);
      p.hoja.querySelector<HTMLButtonElement>(".acct-x")?.click();
    }
  });

  it("ya con la huella puesta, tampoco muestra una dirección que no calculó, ni otra red que la que firmó", async () => {
    for (const como of [(c: Record<string, unknown>) => void (c.estado === "deposito" && (c.cuenta = OTRA)), (c: Record<string, unknown>) => void (c.estado === "deposito" && (c.red = "polygon"))]) {
      const p = await pagina(m, cambiando(como));
      await hastaLaDireccion(p);
      expect([p.direccion(), p.fase()]).toEqual([null, "dep-sin-direccion"]);
      p.hoja.querySelector<HTMLButtonElement>(".acct-x")?.click();
      m.sql.exec("DELETE FROM qr_compras");
    }
  });

  it("si cerraron los depósitos a mitad de camino, lo dice sin nombrar el QR", async () => {
    const p = await pagina(m);
    m.cupos.fijarAjuste("packs_deposito_cerrado", "1", m.hora());
    await p.tocar("eventos10");
    expect(p.dice()).toContain("Ahora no se puede pagar con dólares digitales");
    expect(p.dice()).toContain("No se cobró nada.");
  });

  it("el precio cambió con la página abierta: se ve el nuevo, y con ese se paga", async () => {
    const p = await pagina(m, { cambia: (ruta, c) => (ruta === "/v1/alta/precios" && p0.viejo ? { ...c, packs: (c.packs as Array<Record<string, unknown>>).map((x) => (x.id === "eventos10" ? { ...x, usdc: "3.99" } : x)) } : c) });
    p0.viejo = false;
    await p.tocar("eventos10");
    expect([p.fase(), p.boton("eventos10"), p.huella.pedidas]).toEqual(["packs", "4.49", 0]);
    expect(p.dice()).toContain("El precio cambió recién.");
  });
  const p0 = { viejo: true };
});

describe("volver", () => {
  it("recarga con la dirección a la vista: la misma, sin otra huella", async () => {
    await hastaLaDireccion(await pagina(m));
    const p = await pagina(m, { compra: await estado(m) });
    expect([p.fase(), p.direccion()?.toLowerCase(), p.huella.pedidas]).toEqual(["deposito", m.suDeposito("ana"), 0]);
  });

  it("vuelve de preparar su aparato, o de Usarlos en Tu cuenta, y sigue pagando con dólares", async () => {
    const p = await pagina(m, { elegido: "eventos10", conDolares: true, desde: "BO", zona: "America/La_Paz" });
    expect([p.fase(), p.resumen()]).toEqual(["confirmar", "4.49"]);
  });
});
