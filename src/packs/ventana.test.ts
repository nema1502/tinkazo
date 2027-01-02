// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import type { PorFirmar } from "../cuenta-para-pagar/contrato";
import { queSeVe } from "../precios/primera-forma";
import type { PackALaVenta } from "./contrato";
import { aparatoDePrueba, porFirmarDePrueba } from "./huella-de-prueba";
import { CLAVE_DE_LA_CUENTA, TARDA_MS } from "./huella";
import type { DelServicio } from "./servicio";
import { CADA_MS, type ComoAbre, type DepsDeLaVentana, LENTO_MS, type LoQueSeOfrece, RENOVAR_MS, abrirVentanaDePacks } from "./ventana";
import type { CompraViva } from "./vista";

/**
 * La ventana del pack con el servicio de mentira y una huella que firma de verdad: cada pantalla, cada cambio que llega solo y cada salida. En todas hay una sola acción
 * principal, y con un pago en camino ninguna que pague otra vez.
 */

/** El código para seguir en el celular se dibuja en un lienzo, que acá no hay. */
vi.mock("../ui/qr", () => ({ pintarQr: async (img: HTMLImageElement) => ((img.src = "data:image/png;base64,AAAA"), true) }));

const PACK: PackALaVenta = { id: "eventos10", eventos: 10, sorteos: 40, dias: 0, usdc: "4.49", bs: "50" };
const DE = { orden: "7KQ2M9XA", producto: "eventos10", bs: "50" };
const QR = `data:image/png;base64,${btoa("un dibujo")}`;
const T0 = Date.UTC(2027, 0, 5, 15);
const MIN = 60_000;
const preparando: CompraViva = { estado: "preparando", tarda: false, fila: false, reintentarEn: 2, ...DE };
const conQr = (ms = 14 * MIN, orden = DE.orden): CompraViva => ({ estado: "esperando", vence: Date.now() + ms, qr: QR, falta: false, ...DE, orden });
const listo: CompraViva = { estado: "listo", eventos: 10, sorteos: 40, hasta: null, ...DE };
const de = (estado: "visto" | "vencida" | "mirando"): CompraViva => ({ estado, ...DE });

const ANA = `tk:${"a".repeat(64)}`;
/** Su celular, que es este aparato si la prueba no dice otra cosa. */
const celu = aparatoDePrueba("celu"), compu = aparatoDePrueba("compu", "localhost", "http://localhost", "compu");
const firmar = (mas: Partial<PorFirmar> = {}): PorFirmar => porFirmarDePrueba([celu], mas);

const s = {
  estado: { ok: true, datos: preparando } as DelServicio<CompraViva>,
  /** Lo que contesta al preparar: sin nada, lo que hay que firmar. */
  alPreparar: [] as DelServicio<CompraViva>[],
  alFirmar: [] as DelServicio<CompraViva>[],
  preparadas: [] as Array<{ producto: string; con: unknown; visto: unknown }>,
  aca: undefined as unknown,
  firmadas: [] as string[],
  preguntas: [] as (string | null)[],
  tokens: [] as boolean[],
  token: "t" as string | null,
  olvidados: 0,
  supo: [] as string[],
  cerradas: [] as string[],
  aparato: { enApp: false, puedeSellar: true, tipo: "celular" as "celular" | "compu" },
  mias: [celu.credencial],
  nueva: null as LoQueSeOfrece | null,
  pagando: [] as string[],
};
const deps = (mas: Partial<DepsDeLaVentana> = {}): DepsDeLaVentana => ({
  idioma: () => "es",
  celular: false,
  servicio: {
    preparar: async (_t, producto, o = {}) => {
      s.preparadas.push({ producto, con: o.con, visto: o.visto });
      s.aca = o.aca;
      return s.alPreparar.shift() ?? { ok: true, datos: firmar({ producto, bs: String((o.visto as { monto?: string } | undefined)?.monto ?? "50") }) };
    },
    firmar: async (_t, f) => {
      s.firmadas.push(f.firma);
      return s.alFirmar.shift() ?? s.estado;
    },
    estado: async (_t, orden) => {
      s.preguntas.push(orden);
      return s.estado;
    },
  },
  token: async (pedir = false) => {
    s.tokens.push(pedir);
    return s.token;
  },
  olvidar: async () => void s.olvidados++,
  persona: ANA,
  correo: "ana@example.org",
  aparato: async () => s.aparato,
  huellas: async () => ({ rpId: "localhost", mias: s.mias }),
  credenciales: celu,
  releer: async () => s.nueva,
  empezoAPagar: (forma) => void s.pagando.push(forma),
  alSaber: (c) => void s.supo.push(c.estado),
  yaNoSigue: (orden) => void s.cerradas.push(orden),
  ...mas,
});
const formas = (...abiertas: string[]) =>
  ([["qr-bo", "BO", "BOB"], ["pix", "BR", "BRL"], ["dolares", null, "USD"]] as const).map(([id, pais, moneda]) => ({ id, pais, moneda, abierta: abiertas.includes(id) }));
/** Lo que se ofrece a alguien en ese país. */
const ofrece = (packs: readonly PackALaVenta[], abiertas: string[], desde = "BO"): LoQueSeOfrece & Pick<ComoAbre, "formas"> => {
  const f = formas(...abiertas);
  const segun = (usada: string | null) => queSeVe(f, { usada, idiomas: [], zona: null, desde });
  return { packs, formas: f, ve: segun(null), segun };
};
const abrir = (o: { packs?: readonly PackALaVenta[]; abiertas?: string[]; desde?: string } & Partial<Pick<ComoAbre, "cupon" | "compra" | "elegido" | "quedan" | "usar" | "sinVer" | "topes">> = {}, mas: Partial<DepsDeLaVentana> = {}) =>
  abrirVentanaDePacks({ ...ofrece(o.packs ?? [PACK], o.abiertas ?? ["qr-bo"], o.desde), cupon: o.cupon ?? false, compra: o.compra ?? null, elegido: o.elegido, quedan: o.quedan, usar: o.usar, sinVer: o.sinVer, topes: o.topes ?? null }, deps(mas));

const hoja = () => document.querySelector<HTMLElement>('[data-hoja="packs"]');
const fase = () => hoja()?.dataset.fase;
const dice = () => hoja()?.textContent?.replace(/\u00a0/g, " ") ?? "";
const boton = (que: string) => hoja()?.querySelector<HTMLButtonElement>(`[data-accion="${que}"]`) ?? null;
const principales = () => [...(hoja()?.querySelectorAll<HTMLElement>(".tecla") ?? [])].map((b) => b.dataset.accion);
const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const quieta = async () => {
  for (let i = 0; i < 12; i++) await pasar(0);
};
const tocar = async (que: string) => {
  const b = boton(que);
  if (!b) throw new Error(`no está ${que}`);
  b.click();
  await quieta();
};
/** Del pack a su QR: lo elige y pone la huella. */
const comprar = async () => {
  await tocar("pagar-qr");
  await tocar("ver-qr");
};
/** Lo próximo que va a contestar el servicio, y el rato justo para que la ventana pregunte. */
const llega = async (c: CompraViva | string) => {
  const antes = s.supo.at(-1) as CompraViva["estado"] | undefined;
  s.estado = typeof c === "string" ? { ok: false, motivo: c } : { ok: true, datos: c };
  await pasar(CADA_MS[antes ?? "preparando"] ?? 0);
};

let visible = true;
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  Object.assign(s, { estado: { ok: true, datos: preparando }, alPreparar: [], alFirmar: [], preparadas: [], firmadas: [], preguntas: [], tokens: [], token: "t", olvidados: 0, supo: [], cerradas: [], aca: undefined, aparato: { enApp: false, puedeSellar: true, tipo: "celular" }, mias: [celu.credencial], nueva: null, pagando: [] });
  localStorage.clear();
  celu.pedidas.length = 0;
  celu.cancela = celu.muda = false;
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  visible = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (visible ? "visible" : "hidden"));
});
afterEach(async () => {
  hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
  await pasar(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("elegir", () => {
  it("el pack en grande, en bolivianos, y una sola acción principal. Los dólares van más abajo y solo si se atienden", async () => {
    void abrir({ abiertas: ["qr-bo", "dolares"], cupon: true });
    expect(fase()).toBe("elegir");
    for (const t of ["10 eventos", "Bs 50", "Hasta 40 sorteos entre todos. No vencen.", "7 días"]) expect(dice()).toContain(t);
    expect(principales()).toEqual(["pagar-qr"]);
    expect(boton("otra-forma")?.textContent).toBe("Pagar con dólares digitales");
    expect(boton("cupon")).not.toBeNull();
    expect(s.preparadas.length + s.preguntas.length).toBe(0);
  });

  it("un pack con días los dice, antes y después de pagar", () => {
    void abrir({ packs: [{ ...PACK, dias: 90 }] });
    expect(dice()).toContain("para usar en 90 días");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ compra: { ...listo, hasta: T0 + 90 * 24 * 60 * MIN } as CompraViva });
    expect(dice()).toContain("para usar hasta el 5 de abril de 2027");
    expect(dice()).not.toContain("No vencen");
  });

  it("afuera de Bolivia, el precio en dólares y el botón del QR, ida y vuelta", async () => {
    void abrir({ abiertas: ["qr-bo", "dolares"], desde: "PE" });
    expect(principales()).toEqual(["pagar-dolares"]);
    expect(dice()).toContain("US$ 4,49");
    expect(boton("otra-forma")?.textContent).toBe("Pagar con QR de Bolivia");
    await tocar("otra-forma");
    expect([principales(), boton("otra-forma")?.textContent]).toEqual([["pagar-qr"], "Pagar con dólares digitales"]);
    expect(dice()).toContain("Bs 50");
    await tocar("otra-forma");
    expect(principales()).toEqual(["pagar-dolares"]);
    // Tocar no es pagar: nada quedó recordado ni pedido.
    expect([s.pagando, s.preparadas]).toEqual([[], []]);
  });

  it("con una sola forma no hay botón, y a quien nada ata a Bolivia se le dice de qué banco es el QR", async () => {
    void abrir({ desde: "PE" });
    expect([boton("otra-forma"), boton("pagar-qr")?.textContent]).toEqual([null, "Pagar con QR de Bolivia"]);
    expect(dice()).toContain("Por ahora se paga con un QR de un banco de Bolivia.");
    await tocar("pagar-qr");
    expect(dice()).toContain("Por ahora se paga con un QR de un banco de Bolivia.");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir();
    expect(dice()).not.toContain("banco de Bolivia");
  });

  it("los dólares y el cupón cierran y siguen por su camino, sin empezar nada", async () => {
    const una = abrir({ abiertas: ["dolares"] });
    await tocar("pagar-dolares");
    expect((await una).fin).toBe("dolares");
    const otra = abrir({ cupon: true });
    await tocar("cupon");
    expect((await otra).fin).toBe("cupon");
    expect(s.preparadas).toEqual([]);
  });
});

describe("varios packs para elegir", () => {
  const TRES: PackALaVenta[] = [
    { id: "eventos9", eventos: 9, sorteos: 30, dias: 0, usdc: "3.5", bs: "40" },
    { id: "eventos2", eventos: 2, sorteos: 8, dias: 0, usdc: "1.01", bs: "13" },
    { id: "eventos5", eventos: 5, sorteos: 20, dias: 0, usdc: "2", bs: "25" },
  ];
  const packs = () => [...(hoja()?.querySelectorAll<HTMLButtonElement>(".packs-pack") ?? [])];
  const dichos = () => packs().map((b) => b.getAttribute("aria-label")?.replace(/\u00a0/g, " "));

  it("del más chico al más grande, con el del medio recomendado, lo que sale cada uno y el ahorro calculado", () => {
    void abrir({ packs: TRES });
    expect(dichos()).toEqual([
      "2 eventos. Hasta 8 sorteos. Bs 13. Bs 6,50 cada uno",
      "5 eventos. Recomendado. Hasta 20 sorteos. Bs 25. Bs 5 cada uno. Ahorrás Bs 7",
      "9 eventos. Hasta 30 sorteos. Bs 40. Bs 4,44 cada uno. Ahorrás Bs 18",
    ]);
    for (const t of ["Elegí tu pack", "No vencen. Se paga una sola vez."]) expect(dice()).toContain(t);
    // Abajo, una sola línea: la que cuida lo que se paga.
    expect([...(hoja()?.querySelectorAll(".packs-mas p") ?? [])].map((p) => p.textContent)).toEqual(["Si no usás ninguno, te devolvemos el pago dentro de los 7 días."]);
    // Nada apurado ni marcado de antes: ningún botón principal aparte, y el foco queda en la ventana.
    expect([principales(), document.activeElement]).toEqual([[], hoja()]);
  });

  it("un toque en un pack lleva a su QR, y otro QR es del mismo pack", async () => {
    void abrir({ packs: TRES });
    packs()[2]?.click();
    await quieta();
    expect([s.preparadas, fase()]).toEqual([[{ producto: "eventos9", con: undefined, visto: { forma: "qr-bo", monto: "40" } }], "confirmar"]);
    expect(dice()).toContain("Pack de 9 eventos");
    s.estado = { ok: true, datos: { ...preparando, producto: "eventos9", bs: "40" } as CompraViva };
    await tocar("ver-qr");
    expect(fase()).toBe("preparando");
    await llega({ ...de("vencida"), producto: "eventos9", bs: "40" } as CompraViva);
    await tocar("otro-qr");
    expect(s.preparadas.map((p) => p.producto)).toEqual(["eventos9", "eventos9"]);
  });

  it("con el QR vencido puede elegir otro pack, y antes se mira si lo pagó", async () => {
    void abrir({ packs: TRES, compra: de("vencida") });
    expect(fase()).toBe("vencida");
    s.estado = { ok: true, datos: de("vencida") };
    await tocar("otro-pack");
    await pasar(CADA_MS.vencida ?? 0);
    expect(fase()).toBe("packs");
    packs()[0]?.click();
    await quieta();
    expect(s.preparadas.map((p) => p.producto)).toEqual(["eventos2"]);
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ packs: TRES, compra: de("vencida") });
    await tocar("otro-pack");
    s.estado = { ok: true, datos: de("visto") };
    packs()[0]?.click();
    await quieta();
    expect([s.preparadas.length, fase()]).toEqual([1, "visto"]);
  });

  it("con mis dólares, los mismos packs con su precio en dólares, y se paga el que tocó", async () => {
    const fin = abrir({ packs: TRES, abiertas: ["qr-bo", "dolares"] });
    await tocar("otra-forma");
    expect(dichos()[1]).toBe("5 eventos. Recomendado. Hasta 20 sorteos. US$ 2. US$ 0,40 cada uno. Ahorrás US$ 0,52");
    await tocar("otra-forma");
    expect(dichos()[1]).toContain("Bs 25");
    await tocar("otra-forma");
    packs()[1]?.click();
    expect(await fin).toMatchObject({ fin: "dolares", pack: { id: "eventos5" } });
    expect(s.preparadas).toEqual([]);
  });

  it("con dos, el recomendado es el grande. Sin ahorro de verdad, no se dice ninguno", () => {
    void abrir({ packs: [TRES[1], { ...TRES[2], bs: "33" }] as PackALaVenta[] });
    expect(dichos()).toEqual(["2 eventos. Hasta 8 sorteos. Bs 13. Bs 6,50 cada uno", "5 eventos. Recomendado. Hasta 20 sorteos. Bs 33. Bs 6,60 cada uno"]);
    expect(dice()).not.toMatch(/horr/);
  });

  it("si alguno tiene días, lo dice ese, y no se promete que no vencen", () => {
    void abrir({ packs: [TRES[1], { ...TRES[2], dias: 90 }] as PackALaVenta[] });
    expect(dichos()[1]).toContain("Hasta 20 sorteos en 90 días");
    expect(dice()).not.toContain("No vencen");
  });
});

describe("del toque a los eventos", () => {
  it("confirma, muestra el QR, ve el pago y da los eventos", async () => {
    const fin = abrir();
    await tocar("pagar-qr");
    expect([fase(), principales(), boton("ver-qr")?.disabled]).toEqual(["confirmar", ["ver-qr"], false]);
    for (const t of ["Bs 50", "Confirmá con tu huella, tu cara o tu PIN. Pagás después, con tu banco.", "Pack de 10 eventos"]) expect(dice()).toContain(t);
    // Cada cosa una vez: cuántos son lo dice el título, y lo demás está en los Términos.
    expect([dice().match(/10 eventos/g)?.length, dice().includes("Tu pago entra en dólares")]).toEqual([1, false]);
    expect(celu.pedidas).toHaveLength(0);
    await tocar("ver-qr");
    expect([fase(), s.firmadas.length, principales(), s.pagando]).toEqual(["preparando", 1, [], ["qr-bo"]]);
    await llega({ ...preparando, tarda: true } as CompraViva);
    expect(dice()).toContain("no hace falta que toques nada");
    await llega({ ...preparando, fila: true } as CompraViva);
    expect(dice()).toContain("Hay muchos pagos juntos");
    await llega(conQr());
    expect(fase()).toBe("qr");
    expect(hoja()?.querySelector("img")?.src).toBe(QR);
    for (const t of ["Pack de 10 eventos", "Pagá Bs 50", "Escanealo con la app de tu banco", "Koywe o Administradora de Tarjetas de Crédito", "Te quedan 13 minutos", "esta página se da cuenta sola"]) expect(dice()).toContain(t);
    await llega(de("visto"));
    expect(dice()).toContain("Tu pago llegó");
    expect([hoja()?.querySelector("img"), principales()]).toEqual([null, []]);
    await llega(listo);
    for (const t of ["Ya tenés 10 eventos", "No vencen"]) expect(dice()).toContain(t);
    expect(principales()).toEqual(["armar"]);
    await tocar("armar");
    expect(await fin).toMatchObject({ fin: "armar", compra: listo, pack: PACK });
  });

  it("con la huella después: lo avisa antes de ir al banco, y al llegar la plata falta un toque", async () => {
    const primera = firmar({ que: "constancia" });
    void abrir();
    s.alPreparar = [{ ok: true, datos: primera }];
    s.estado = { ok: true, datos: { ...conQr(), falta: true } as CompraViva };
    await comprar();
    expect(dice()).toContain("Después de pagar volvé acá. Falta un toque.");
    expect(dice()).not.toContain("se da cuenta sola");
    await llega(firmar({ estado: "toque" }));
    expect([fase(), principales()]).toEqual(["toque", ["confirmar"]]);
    for (const t of ["Tu pago de Bs 50 llegó", "Confirmá que sos vos y tus 10 eventos son tuyos."]) expect(dice()).toContain(t);
    s.alFirmar = [{ ok: true, datos: de("visto") }];
    await tocar("confirmar");
    expect([fase(), s.firmadas.length]).toEqual(["visto", 2]);
  });

  it("si ya había confirmado antes, el QR sale con el primer toque", async () => {
    void abrir();
    s.alPreparar = [{ ok: true, datos: conQr() }];
    await tocar("pagar-qr");
    expect([fase(), celu.pedidas.length, s.pagando]).toEqual(["qr", 0, ["qr-bo"]]);
  });

  it("el botón duerme hasta que llega el precio, y la huella es lo primero que pasa al tocarlo", async () => {
    let llegaElPrecio = (_: DelServicio<CompraViva>) => {};
    const servicio = { ...deps().servicio, preparar: () => new Promise<DelServicio<CompraViva>>((r) => (llegaElPrecio = r)) };
    void abrir({}, { servicio });
    await tocar("pagar-qr");
    expect([boton("ver-qr")?.disabled, boton("ver-qr")?.getAttribute("aria-busy")]).toEqual([true, ""]);
    llegaElPrecio({ ok: true, datos: firmar() });
    await quieta();
    expect(boton("ver-qr")?.disabled).toBe(false);
    boton("ver-qr")?.click();
    // Sin ninguna espera en el medio.
    expect(celu.pedidas).toHaveLength(1);
    await quieta();
  });

  it("el precio se renueva solo cada minuto y medio, y al volver a la pestaña", async () => {
    void abrir();
    await tocar("pagar-qr");
    await pasar(RENOVAR_MS);
    expect([s.preparadas.length, fase(), boton("ver-qr")?.disabled]).toEqual([2, "confirmar", false]);
    visible = false;
    await pasar(3 * RENOVAR_MS);
    expect(s.preparadas).toHaveLength(2);
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await quieta();
    expect(s.preparadas).toHaveLength(3);
  });

  it("si el precio se movió mientras confirmaba, lo dice y espera otro toque", async () => {
    void abrir();
    s.alFirmar = [{ ok: false, motivo: "otra-vez" }, { ok: true, datos: conQr() }];
    await comprar();
    expect([fase(), s.preparadas.length]).toEqual(["confirmar", 2]);
    expect(dice()).toContain("El dólar se movió un poco. Tocá otra vez.");
    await tocar("ver-qr");
    expect(fase()).toBe("qr");
  });

  it("si se corta al mandar la huella, Probar de nuevo manda lo mismo sin pedir otra", async () => {
    void abrir();
    s.alFirmar = [{ ok: false, motivo: "sin-red" }, { ok: false, motivo: "red" }, { ok: true, datos: conQr() }];
    await comprar();
    expect(fase()).toBe("sin-red");
    await tocar("probar");
    await tocar("probar");
    expect([fase(), celu.pedidas.length, new Set(s.firmadas).size]).toEqual(["qr", 1, 1]);
  });

  it("si el aparato no abre nada, a los pocos segundos se puede tocar otra vez, y sale una sola compra", async () => {
    void abrir();
    await tocar("pagar-qr");
    celu.muda = true;
    await tocar("ver-qr");
    expect([boton("ver-qr")?.disabled, celu.pedidas.length]).toEqual([true, 1]);
    await pasar(TARDA_MS);
    expect([boton("ver-qr")?.disabled, dice().includes("¿No apareció nada? Tocá otra vez."), celu.pedidas.length]).toEqual([false, true, 1]);
    celu.muda = false;
    s.estado = { ok: true, datos: conQr() };
    await tocar("ver-qr");
    expect([fase(), celu.pedidas.length, s.firmadas.length]).toEqual(["qr", 2, 1]);
    expect(dice()).not.toContain("¿No apareció nada?");
  });

  it("si el pago se ve pero los eventos tardan, dice que puede cerrar", async () => {
    void abrir({ compra: de("visto") });
    expect(dice()).not.toContain("Podés cerrar");
    s.estado = { ok: true, datos: de("visto") };
    await pasar(LENTO_MS + 5_000);
    expect(dice()).toContain("Podés cerrar");
  });

  it("en el celular, un solo botón para guardarlo. En la compu, escanear y ninguno. Compartir no va", async () => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { canShare: () => true, share: vi.fn(async () => undefined) }));
    void abrir({ compra: conQr() }, { celular: true });
    expect(principales()).toEqual(["guardar"]);
    expect(hoja()?.textContent).not.toContain("Compartir");
    expect(dice()).not.toContain("Escanealo");
    vi.unstubAllGlobals();
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ compra: conQr() });
    expect(principales()).toEqual([]);
  });

  it("los minutos bajan solos y no se repiten a cada rato: van afuera de lo que se lee solo", async () => {
    void abrir({ compra: conQr(3 * MIN) });
    s.estado = { ok: true, datos: conQr(3 * MIN) };
    expect(dice()).toContain("Te quedan 3 minutos");
    await pasar(2 * MIN);
    expect(dice()).toContain("Te queda 1 minuto");
    expect(hoja()?.querySelector(".packs-tiempo")?.closest("[role=status]")).toBeNull();
  });

  it("no le mueve el foco ni repinta mientras nada cambia", async () => {
    void abrir({ compra: conQr() });
    const img = hoja()?.querySelector("img");
    s.estado = { ok: true, datos: conQr() };
    await pasar(30_000);
    expect(hoja()?.querySelector("img")).toBe(img);
  });
});

describe("el QR que vence", () => {
  it("pasada su hora se saca solo, aunque el servicio no conteste o todavía lo mande", async () => {
    const c = conQr(3 * MIN);
    void abrir({ compra: c });
    s.estado = { ok: false, motivo: "sin-red" };
    await pasar(3 * MIN + 5_000);
    expect([fase(), hoja()?.querySelector("img")]).toEqual(["viendo", null]);
    s.estado = { ok: true, datos: c };
    await pasar(20_000);
    expect([fase(), hoja()?.querySelector("img"), principales()]).toEqual(["viendo", null, []]);
  });

  it("otro QR con un toque, y antes mira si el que venció se pagó", async () => {
    void abrir({ compra: de("vencida") });
    expect(principales()).toEqual(["otro-qr"]);
    s.estado = { ok: true, datos: de("vencida") };
    s.alPreparar = [{ ok: true, datos: conQr(14 * MIN, "ABCD2345") }];
    await tocar("otro-qr");
    expect([s.preguntas[0], s.preparadas.length, fase()]).toEqual([DE.orden, 1, "qr"]);
  });

  it("si resulta que se había pagado, no pide otro", async () => {
    void abrir({ compra: de("vencida") });
    s.estado = { ok: true, datos: de("visto") };
    await tocar("otro-qr");
    expect([s.preparadas.length, fase()]).toEqual([0, "visto"]);
  });

  it("si no se pudo mirar, tampoco: lo dice, y la página se da cuenta sola cuando vuelve la red", async () => {
    void abrir({ compra: de("vencida") });
    s.estado = { ok: false, motivo: "sin-red" };
    await tocar("otro-qr");
    expect([s.preparadas.length, fase(), principales()]).toEqual([0, "sin-red", ["probar"]]);
    expect(dice()).toContain("tu pago está seguro");
    s.estado = { ok: true, datos: listo };
    await pasar(CADA_MS.vencida ?? 0);
    expect(fase()).toBe("listo");
  });

  it("el pago que llega tarde, con el QR ya vencido a la vista, aparece solo", async () => {
    void abrir({ compra: de("vencida") });
    await llega(listo);
    expect(fase()).toBe("listo");
  });

  it("un QR con menos de dos minutos que la persona no estaba viendo no se le da", () => {
    void abrir({ compra: conQr(MIN) });
    expect([fase(), hoja()?.querySelector("img")]).toEqual(["viendo", null]);
  });

  it("dos toques seguidos piden uno solo", async () => {
    void abrir();
    const b = boton("pagar-qr");
    b?.click();
    b?.click();
    await quieta();
    expect(s.preparadas).toHaveLength(1);
    const ver = boton("ver-qr");
    ver?.click();
    ver?.click();
    await quieta();
    expect([celu.pedidas.length, s.firmadas.length]).toEqual([1, 1]);
  });
});

describe("lo que no sale", () => {
  it.each([
    ["tope-semanal", "cerrado", "cerrar"],
    ["guardado", "cerrado", "cerrar"],
    ["cambio", "sin-qr", "probar"],
    ["proveedor", "sin-qr", "probar"],
    ["intentos", "intentos", "cerrar"],
    ["semana", "semana", "cerrar"],
    ["mandado", "mandado", "cerrar"],
    ["interno", "sin-red", "probar"],
    ["sin-red", "sin-red", "probar"],
    ["sesion", "sesion", "probar"],
  ])("al pedir el precio, %s: dice qué pasa y deja una sola cosa para hacer", async (motivo, cual, accion) => {
    void abrir();
    s.alPreparar = [{ ok: false, motivo, ...(motivo === "intentos" ? { reintentarEn: T0 + 20 * MIN } : { desde: Date.UTC(2027, 0, 8, 15) }) }];
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual([cual, [accion]]);
    expect(s.olvidados).toBe(motivo === "sesion" ? 1 : 0);
    if (motivo === "intentos") expect(dice()).toContain("20 minutos");
    if (motivo === "semana") expect(dice()).toContain("Desde el 9 de enero podés comprar más.");
    if (motivo === "mandado") expect(dice()).toContain("Desde el 9 de enero podés pedir otro QR.");
  });

  it("si al confirmar el proveedor no quiere, dice que no se cobró nada", async () => {
    void abrir();
    s.alFirmar = [{ ok: false, motivo: "proveedor" }];
    await comprar();
    expect(fase()).toBe("sin-qr");
    expect(dice()).toContain("No pudimos hacer tu QR");
  });

  it("el servicio se cierra a mitad de camino: lo que ya se está pagando sigue igual", async () => {
    void abrir();
    await comprar();
    await llega(conQr());
    await llega("apagado");
    expect([fase(), hoja()?.querySelector("img")?.src]).toEqual(["qr", QR]);
    await llega(listo);
    expect(fase()).toBe("listo");
  });

  it("sin sesión tres veces, pide entrar de nuevo, y al entrar sigue con la misma compra", async () => {
    void abrir({ compra: conQr() });
    s.token = null;
    await pasar(15_000);
    expect([fase(), principales()]).toEqual(["sesion", ["probar"]]);
    expect(s.tokens).not.toContain(true);
    s.token = "otra";
    s.estado = { ok: true, datos: de("visto") };
    await tocar("probar");
    expect([fase(), s.preparadas.length, s.tokens.at(-1)]).toEqual(["visto", 0, true]);
  });

  it("para mirar a mano: que está seguro, que no pague de nuevo, y el mensaje ya escrito con el número", async () => {
    const idas: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      idas.push(this.href);
    });
    void abrir({ compra: de("mirando") }, { celular: true });
    expect(dice()).toContain("Tu pago está seguro");
    expect(principales()).toEqual(["escribir"]);
    await tocar("escribir");
    const u = new URL(idas[0] ?? "");
    expect([u.protocol, u.pathname]).toEqual(["mailto:", "hola@tinkazo.app"]);
    expect(u.searchParams.get("body")).toContain(DE.orden);
    expect(dice()).toContain("hola@tinkazo.app");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ compra: de("mirando") });
    await tocar("escribir");
    const web = new URL(idas[1] ?? "");
    expect([web.origin, web.searchParams.get("to")]).toEqual(["https://mail.google.com", "hola@tinkazo.app"]);
    expect(web.searchParams.get("body")).toContain(DE.orden);
  });
});

describe("nadie queda sin qué hacer", () => {
  it("si nunca hubo QR ni pago, no dice que su pago está seguro, y el mensaje tampoco dice que pagó", async () => {
    const tocados: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      tocados.push(new URL(this.href).searchParams.get("body") ?? "");
    });
    void abrir({ compra: { estado: "mirando", sinPago: true, ...DE } });
    for (const t of ["No pudimos hacer tu QR", "No se cobró nada.", DE.orden]) expect(dice()).toContain(t);
    for (const t of ["seguro", "No pagues de nuevo"]) expect(dice()).not.toContain(t);
    expect(principales()).toEqual(["escribir"]);
    await tocar("escribir");
    expect(tocados[0]).toContain("No pude ver el QR");
    expect(tocados[0]).not.toContain("Pagué");
  });

  it("si mientras tanto mandó la plata desde otra pestaña, dice que está yendo, y no que terminó", async () => {
    void abrir({ compra: firmar({ estado: "toque" }) });
    await llega("mandando");
    expect(fase()).toBe("mandando");
    expect(s.cerradas).toEqual([]);
  });

  it("en el piloto, el enlace para seguir en otro aparato lleva la marca", async () => {
    const copiados: string[] = [];
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText: async (t: string) => void copiados.push(t) }, share: undefined }));
    for (const [valor, marca] of [["1", null], ["piloto", "packs"]] as const) {
      vi.stubEnv("VITE_PACKS_QR", valor);
      s.alPreparar = [{ ok: false, motivo: "otro-aparato", aparato: "compu" }];
      void abrir();
      await tocar("pagar-qr");
      await tocar("mandar-enlace");
      const u = new URL(copiados.at(-1) ?? "");
      expect([u.searchParams.get("sumar"), u.searchParams.get("piloto"), u.hash]).toEqual(["1", marca, "#sortear"]);
      hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("con la huella después, el pago visto no promete que llega solo", async () => {
    void abrir({ compra: { ...de("visto"), falta: true } as CompraViva });
    expect(dice()).toContain("En un momento te pedimos un toque.");
    s.estado = { ok: true, datos: { ...de("visto"), falta: true } as CompraViva };
    await pasar(LENTO_MS + 5_000);
    expect(dice()).toContain("Podés cerrar y volver más tarde. Falta un toque.");
    expect(dice()).not.toContain("aparecer solos");
  });

  it("si nunca hubo un QR lo dice, y deja pedir otro del mismo pack", async () => {
    void abrir({ compra: preparando });
    await llega({ ...de("vencida"), sinQr: true } as CompraViva);
    for (const t of ["No pudimos hacer tu QR", "No se cobró nada."]) expect(dice()).toContain(t);
    expect(principales()).toEqual(["otro-qr"]);
    await tocar("otro-qr");
    expect([fase(), s.preparadas.map((p) => p.producto)]).toEqual(["confirmar", ["eventos10"]]);
  });

  it("con la huella puesta y la sesión vencida, Entrar pide entrar en ese toque y manda lo mismo", async () => {
    void abrir({ compra: firmar({ estado: "toque" }) });
    s.alFirmar = [{ ok: false, motivo: "sesion" }, { ok: true, datos: de("visto") }];
    await tocar("confirmar");
    expect([fase(), principales(), s.olvidados]).toEqual(["sesion", ["probar"], 1]);
    // Cerró la ventana de entrar: sigue pudiendo.
    s.token = null;
    s.tokens = [];
    await tocar("probar");
    expect([fase(), s.tokens]).toEqual(["sesion", [true]]);
    s.token = "otra";
    await tocar("probar");
    expect([fase(), celu.pedidas.length, s.firmadas.length, new Set(s.firmadas).size]).toEqual(["visto", 1, 2, 1]);
  });

  it("el cupón está a un toque si se encuentra con una compra en marcha y en todo lo que no salió", async () => {
    const compras: CompraViva[] = [preparando, conQr(), de("visto"), de("vencida"), de("mirando"), firmar({ estado: "toque" }), { estado: "menos", usd: "2", ...DE }];
    for (const compra of compras) {
      const fin = abrir({ compra, cupon: true });
      expect([compra.estado, boton("cupon") !== null]).toEqual([compra.estado, true]);
      await tocar("cupon");
      expect((await fin).fin).toBe("cupon");
    }
    for (const motivo of ["guardado", "sin-red", "semana", "mandado", "intentos"]) {
      void abrir({ cupon: true });
      s.alPreparar = [{ ok: false, motivo }];
      await tocar("pagar-qr");
      expect([motivo, boton("cupon") !== null]).toEqual([motivo, true]);
      hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    }
    // La que se abrió sola no lo ofrece, y mientras paga lo que recién eligió tampoco hace falta.
    void abrir({ compra: conQr() });
    expect(boton("cupon")).toBeNull();
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ cupon: true });
    expect(boton("cupon")).not.toBeNull();
    s.estado = { ok: true, datos: conQr() };
    await comprar();
    expect([fase(), boton("cupon")]).toEqual(["qr", null]);
  });

  it("pedir otro QR desde la que se abrió sola, con otro precio: muestra el de ahora", async () => {
    const nada = queSeVe([], { usada: null, idiomas: [], zona: null, desde: null });
    void abrirVentanaDePacks({ packs: [], formas: [], ve: nada, segun: () => nada, cupon: false, compra: de("vencida") }, deps());
    s.estado = { ok: true, datos: de("vencida") };
    s.alPreparar = [{ ok: false, motivo: "precio" }];
    s.nueva = ofrece([{ ...PACK, bs: "60" }], ["qr-bo", "dolares"], "PE");
    await tocar("otro-qr");
    expect([fase(), principales()]).toEqual(["elegir", ["pagar-qr"]]);
    for (const t of ["Bs 60", "El precio cambió recién."]) expect(dice()).toContain(t);
  });

  it("lo que iba a usar ya no alcanza: le vuelve a preguntar cómo paga", async () => {
    void abrir();
    s.alPreparar = [{ ok: true, datos: firmar({ conSaldo: true, tiene: 4_490_000, monto: 4_490_000, vale: T0 + RENOVAR_MS }) }, { ok: false, motivo: "saldo" }, { ok: true, datos: firmar() }];
    await tocar("pagar-qr");
    await pasar(RENOVAR_MS);
    await quieta();
    expect([fase(), s.preparadas.slice(0, 3).map((p) => p.con)]).toEqual(["confirmar", [undefined, "saldo", undefined]]);
  });

  it("si un aparato perdido abre su cuenta y quedó plata, primero la manda", async () => {
    const fin = abrir();
    s.alPreparar = [{ ok: false, motivo: "aparato-perdido", manda: true }];
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual(["perdido", ["mandar"]]);
    expect(dice()).toContain("Un aparato que perdiste también abre tu cuenta para pagar.");
    await tocar("mandar");
    expect((await fin).fin).toBe("mandar");
  });

  it("ya pagado, con el pack más barato que ese día, igual se confirma", async () => {
    void abrir({ packs: [{ ...PACK, usdc: "3.99" }], compra: firmar({ estado: "toque", monto: 5_000_000 }) });
    s.alFirmar = [{ ok: true, datos: de("visto") }];
    await tocar("confirmar");
    expect([fase(), celu.pedidas.length]).toEqual(["visto", 1]);
  });
});

describe("el aparato de quien compra", () => {
  const enlace = `${location.origin}/?sumar=1#sortear`;

  it("sin ninguna huella preparada, sale a prepararlo con el pack que eligió", async () => {
    const fin = abrir();
    s.alPreparar = [{ ok: false, motivo: "sin-huella" }];
    await tocar("pagar-qr");
    expect(await fin).toMatchObject({ fin: "aparato", producto: "eventos10" });
    void abrir({ elegido: "eventos10" });
    await quieta();
    expect([fase(), s.preparadas.at(-1)?.producto]).toEqual(["confirmar", "eventos10"]);
  });

  it("un celular sin clave: le dice qué ponerle, y cuando la puso sigue en el mismo pack", async () => {
    s.aparato = { enApp: false, puedeSellar: false, tipo: "celular" };
    const mirados: boolean[] = [];
    void abrir({}, { celular: true, aparato: async (otraVez = false) => (mirados.push(otraVez), s.aparato) });
    await tocar("pagar-qr");
    expect([fase(), principales(), s.preparadas.length]).toEqual(["sin-clave", ["ya-la-puse"], 0]);
    expect(dice()).toContain("Ponele una en Ajustes, en Seguridad.");
    await tocar("ya-la-puse");
    expect([fase(), principales()]).toEqual(["sin-clave-no", ["mandar-enlace"]]);
    expect(dice()).toContain("Este celular no puede. Seguí en otro.");
    s.aparato = { enApp: false, puedeSellar: true, tipo: "celular" };
    await tocar("ya-la-puse");
    expect([fase(), mirados]).toEqual(["confirmar", [false, true, true]]);
  });

  it("adentro de otra app, sale al navegador como siempre", async () => {
    s.aparato = { enApp: true, puedeSellar: false, tipo: "celular" };
    const fin = abrir();
    await tocar("pagar-qr");
    expect((await fin).fin).toBe("app");
  });

  it("una compu que no puede muestra el código para seguir en su celular", async () => {
    s.aparato = { enApp: false, puedeSellar: false, tipo: "compu" };
    void abrir();
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual(["otro-aparato", ["seguir-celular"]]);
    expect(dice()).toContain("Tu cuenta para pagar se abre con tu celular");
    await tocar("seguir-celular");
    expect(dice()).toContain("Escaneá este código con la cámara de tu celular.");
    expect(hoja()?.querySelector(".packs-qr img")?.getAttribute("alt")).toBe("El código para seguir en tu celular");
  });

  it("si la huella de acá no abre su cuenta, la manda al otro. En un celular, con el enlace", async () => {
    s.mias = [compu.credencial];
    const mandados: string[] = [];
    vi.spyOn(window, "open").mockImplementation((u) => (mandados.push(String(u)), window));
    void abrir({}, { celular: true });
    await comprar();
    expect([fase(), principales(), celu.pedidas.length]).toEqual(["otro-aparato", ["mandar-enlace"], 0]);
    await tocar("mandar-enlace");
    expect(new URL(mandados[0] ?? "").searchParams.get("text")).toBe(enlace);
  });

  it("dice siempre qué huellas hay acá, también ninguna. Si una que no estaba anotada anduvo, ya cuenta", async () => {
    s.mias = [];
    void abrir();
    await tocar("pagar-qr");
    expect(s.aca).toEqual([]);
    s.estado = { ok: true, datos: de("vencida") };
    await tocar("ver-qr");
    await tocar("otro-qr");
    expect(s.aca).toEqual([celu.credencial]);
  });

  it("sin huellas anotadas acá prueba con todas, y a la segunda que no sale, el otro aparato", async () => {
    s.mias = [];
    celu.cancela = true;
    void abrir();
    await comprar();
    expect([fase(), dice().includes("No pudimos confirmar que sos vos. Probá de nuevo.")]).toEqual(["confirmar", true]);
    await tocar("ver-qr");
    expect([fase(), celu.pedidas.length]).toEqual(["otro-aparato", 2]);
  });

  it("en su propio aparato puede probar las veces que quiera", async () => {
    celu.cancela = true;
    void abrir();
    await comprar();
    for (let i = 0; i < 3; i++) await tocar("ver-qr");
    expect([fase(), celu.pedidas.length]).toEqual(["confirmar", 4]);
    celu.cancela = false;
    await tocar("ver-qr");
    expect(s.firmadas).toHaveLength(1);
  });

  it("si no tiene nada que mandar, escribe para que se la cambien. Con un QR reciente sin pagar, dice desde cuándo", async () => {
    void abrir();
    s.alPreparar = [{ ok: false, motivo: "aparato-perdido" }];
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual(["perdido-escribi", ["escribir-cambio"]]);
    expect(dice()).toContain("Escribinos y la cambiamos.");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir();
    s.alPreparar = [{ ok: false, motivo: "aparato-perdido", desde: Date.UTC(2027, 0, 12, 15) }];
    await tocar("pagar-qr");
    expect(dice()).toContain("Escribinos desde el 13 de enero");
  });

  it("quien pagó y perdió el aparato antes de confirmar lee primero que su pago está guardado, y la carta lleva el número y el monto", async () => {
    const idas: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      idas.push(this.href);
    });
    s.mias = [compu.credencial];
    for (const quedan of [0, 7]) {
      void abrir({ compra: firmar({ estado: "toque" }), quedan });
      await quieta();
      await tocar("confirmar");
      await tocar("sin-aparato");
      expect([principales(), boton("armar") !== null]).toEqual([["escribir-cambio"], quedan > 0]);
      for (const t of ["Tu pago de Bs 50 está guardado", `Tu compra es la ${DE.orden}.`]) expect(dice()).toContain(t);
      await tocar("escribir-cambio");
      const u = new URL(idas.at(-1) ?? "");
      expect([u.searchParams.get("su"), u.searchParams.get("body")?.replace(/\u00a0/g, " ")]).toEqual([`Mi compra ${DE.orden}`, expect.stringMatching(/Pagué Bs 50 .*7KQ2M9XA/)]);
      hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    }
  });

  it("con la fecha del aparato muy atrasada lo dice. Si ya pagó, nunca que no se cobró nada", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const lejos = { hasta: Math.floor(Date.now() / 1_000) + 90 * 86_400, ahora: Date.now() + 82 * 86_400_000 };
    void abrir();
    s.alPreparar = [{ ok: true, datos: firmar(lejos) }];
    await comprar();
    expect([fase(), principales()]).toEqual(["fecha", ["probar"]]);
    for (const t of ["No se cobró nada.", "Revisá la fecha y la hora de tu aparato"]) expect(dice()).toContain(t);
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();

    void abrir({ compra: firmar({ estado: "toque", ...lejos }) });
    await quieta();
    await tocar("confirmar");
    expect([fase(), principales(), boton("escribir") !== null]).toEqual(["fecha-pagada", ["probar"], true]);
    for (const t of ["Tu pago está seguro", "Revisá la fecha y la hora de tu aparato", DE.orden]) expect(dice()).toContain(t);
    expect(dice()).not.toContain("No se cobró nada");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();

    void abrir({ compra: firmar({ estado: "toque", destino: `0x${"12".repeat(20)}` }) });
    await quieta();
    await tocar("confirmar");
    expect([fase(), principales()]).toEqual(["no-confirma", ["escribir"]]);
    expect(dice()).not.toContain("No se cobró nada");
    expect(celu.pedidas).toHaveLength(0);
  });

  it("si no se pudo ver su compra no le ofrece pagar otra: lo dice, y probar de nuevo vuelve a mirar", async () => {
    const fin = abrir({ sinVer: true });
    expect([fase(), principales(), boton("pagar-qr")]).toEqual(["sin-ver", ["probar"], null]);
    expect(dice()).toContain("No pudimos ver tu compra");
    await tocar("probar");
    expect((await fin).fin).toBe("otra-vez");
  });

  it("si su pago volvió al banco lo dice, sin nada que esperar: otro QR, o escribirnos", async () => {
    void abrir({ compra: { estado: "vencida", devuelta: true, ...DE } });
    expect([fase(), principales(), boton("escribir") !== null]).toEqual(["devuelta", ["otro-qr"], true]);
    for (const t of ["Tu pago se devolvió", "Volvió a tu banco. No hay nada que esperar."]) expect(dice()).toContain(t);
    expect(dice()).not.toMatch(/va a aparecer solo|falta un toque/);
  });

  it("quien perdió su aparato lee primero que sus eventos siguen siendo suyos", async () => {
    s.mias = [compu.credencial];
    const fin = abrir({ quedan: 7 });
    await comprar();
    await tocar("sin-aparato");
    expect(principales()).toEqual(["armar"]);
    for (const t of ["Tus 7 eventos siguen siendo tuyos y los abrís desde acá.", "Para volver a comprar, escribinos y lo cambiamos."]) expect(dice()).toContain(t);
    await tocar("armar");
    expect((await fin).fin).toBe("armar");
    void abrir({ quedan: 0 });
    await comprar();
    await tocar("sin-aparato");
    expect(principales()).toEqual(["escribir-cambio"]);
  });

  it("si lo que pide el servicio no cierra, no se pide la huella", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    void abrir();
    s.alPreparar = [{ ok: true, datos: firmar({ destino: `0x${"12".repeat(20)}` }) }];
    await comprar();
    expect([fase(), celu.pedidas.length, s.firmadas.length]).toEqual(["sin-qr", 0, 0]);
  });
});

describe("lo que cambió en otro lado", () => {
  it("la venta se cerró mientras confirmaba: lo dice, y no queda ningún QR", async () => {
    void abrir();
    s.alFirmar = [{ ok: false, motivo: "apagado" }];
    await comprar();
    expect([fase(), s.preparadas.length]).toEqual(["cerrado", 1]);
  });

  it("volvió a la pantalla días después y el precio es otro: le muestra el de ahora", async () => {
    void abrir();
    s.nueva = ofrece([{ ...PACK, bs: "60" }], ["qr-bo"]);
    s.alFirmar = [{ ok: false, motivo: "precio" }];
    await comprar();
    expect(fase()).toBe("elegir");
    for (const t of ["Bs 60", "El precio cambió recién."]) expect(dice()).toContain(t);
  });

  it("usó su plata en otra pestaña: le vuelve a preguntar al servicio cómo paga", async () => {
    void abrir();
    s.alPreparar = [{ ok: true, datos: firmar({ conSaldo: true, tiene: 4_490_000, monto: 4_490_000 }) }];
    s.alFirmar = [{ ok: false, motivo: "saldo" }];
    await tocar("pagar-qr");
    await tocar("usarlos");
    expect([fase(), s.preparadas.length]).toEqual(["confirmar", 2]);
  });

  it("la plata de su compra está yendo a otra cuenta: lo dice, y puede probar en un rato", async () => {
    void abrir();
    s.alPreparar = [{ ok: false, motivo: "mandando" }];
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual(["mandando", ["probar"]]);
    expect(dice()).not.toContain("No se cobró nada");
  });

  it("confirma una compra que ya se cerró: nunca le dice que no se cobró nada, y la deja de seguir", async () => {
    void abrir({ compra: firmar({ estado: "toque" }) });
    s.alFirmar = [{ ok: false, motivo: "orden" }];
    s.estado = { ok: true, datos: { estado: "ninguna" } as never };
    await tocar("confirmar");
    expect([fase(), principales(), s.cerradas]).toEqual(["terminada", ["cerrar"], [DE.orden]]);
    expect(dice()).not.toContain("No se cobró nada");
    s.preguntas.length = 0;
    await pasar(60_000);
    expect(s.preguntas).toEqual([]);
  });

  it("y si alguien la resolvió, muestra cómo quedó", async () => {
    void abrir({ compra: firmar({ estado: "toque" }) });
    s.alFirmar = [{ ok: false, motivo: "orden" }];
    s.estado = { ok: true, datos: listo };
    await tocar("confirmar");
    expect(fase()).toBe("listo");
  });

  it("la que miraba se cerró en otro aparato: no sigue preguntando", async () => {
    void abrir({ compra: firmar({ estado: "toque" }) });
    s.estado = { ok: true, datos: { estado: "ninguna" } as never };
    await pasar((CADA_MS.toque ?? 0) + 10);
    expect([fase(), s.cerradas]).toEqual(["terminada", [DE.orden]]);
  });

  it("el QR que venció dice si después de pagarlo falta un toque", () => {
    void abrir({ compra: { ...de("vencida"), falta: true } as CompraViva });
    expect(dice()).toContain("Volvé en unos minutos, falta un toque.");
    expect(dice()).not.toContain("aparecer solo");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ compra: de("vencida") });
    expect(dice()).toContain("aparecer solo");
  });
});

describe("su cuenta para pagar cambió", () => {
  const otra = `0x${"34".repeat(20)}`;
  beforeEach(() => localStorage.setItem(CLAVE_DE_LA_CUENTA, JSON.stringify({ [ANA]: otra })));

  it("se lo dice antes de pedirle la huella, y con su sí sigue en el mismo pack", async () => {
    void abrir();
    await comprar();
    expect([fase(), principales(), celu.pedidas.length]).toEqual(["otra-cuenta", ["seguir-cuenta"], 0]);
    expect(dice()).toContain("Si no cambiaste ninguno, no sigas y escribinos.");
    await tocar("seguir-cuenta");
    // La huella sale de su propio toque.
    expect([fase(), principales(), celu.pedidas.length]).toEqual(["confirmar", ["ver-qr"], 0]);
    s.estado = { ok: true, datos: conQr() };
    await tocar("ver-qr");
    expect([fase(), celu.pedidas.length]).toEqual(["qr", 1]);
  });

  it("si no fue ella, escribe con el mensaje ya hecho", async () => {
    const idas: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      idas.push(this.href);
    });
    void abrir({}, { celular: true });
    await comprar();
    await tocar("escribir-cuenta");
    expect(new URL(idas[0] ?? "").searchParams.get("body")).toContain("yo no cambié de aparato");
    expect(celu.pedidas).toHaveLength(0);
  });

  it("la que se recuerda es la que el servicio aceptó", async () => {
    localStorage.clear();
    void abrir();
    s.alFirmar = [{ ok: false, motivo: "huella" }, { ok: true, datos: conQr() }];
    await comprar();
    expect(localStorage.getItem(CLAVE_DE_LA_CUENTA)).toBeNull();
    await tocar("ver-qr");
    expect(Object.keys(JSON.parse(localStorage.getItem(CLAVE_DE_LA_CUENTA) ?? "{}") as object)).toEqual([ANA]);
  });

  it("manda qué huellas hay acá, y si ninguna abre su cuenta lo dice antes de que pague", async () => {
    void abrir();
    s.alPreparar = [{ ok: false, motivo: "otro-aparato", aparato: "compu" }];
    await tocar("pagar-qr");
    expect([fase(), s.aca]).toEqual(["otro-aparato", [celu.credencial]]);
    expect(dice()).toContain("se abre con tu compu");
  });
});

describe("lo que ya tiene en su cuenta", () => {
  it("si le alcanza, ofrece usarlo sin ningún QR. Si puede, también pagar con uno", async () => {
    void abrir();
    s.alPreparar = [{ ok: true, datos: firmar({ conSaldo: true, tiene: 6_204_999, puedeQr: true, monto: 4_490_000 }) }];
    await tocar("pagar-qr");
    expect([fase(), principales()]).toEqual(["tiene", ["usarlos"]]);
    // Lo que se firma está a la vista, y lo que le queda.
    for (const t of ["Usás US$ 4,49 de tus US$ 6,20", "Alcanza para este pack. Te quedan US$ 1,71."]) expect(dice()).toContain(t);
    s.alPreparar = [{ ok: true, datos: firmar() }];
    await tocar("con-qr");
    expect([fase(), s.preparadas.at(-1)?.con]).toEqual(["confirmar", "qr"]);
    s.alPreparar = [{ ok: true, datos: firmar({ conSaldo: true, tiene: 4_490_000, monto: 4_490_000 }) }];
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir();
    await tocar("pagar-qr");
    expect(boton("con-qr")).toBeNull();
    expect(dice()).toContain("Usás los US$ 4,49 de tu cuenta");
    s.alFirmar = [{ ok: true, datos: de("visto") }];
    s.pagando = [];
    await tocar("usarlos");
    expect([fase(), s.pagando]).toEqual(["visto", []]);
  });

  it("llegó menos: dice cuánto, que es suyo, y deja elegir otro pack o mandarlo", async () => {
    const fin = abrir({ compra: { estado: "menos", usd: "2", ...DE } });
    expect([fase(), principales()]).toEqual(["menos", ["otro-pack"]]);
    for (const t of ["Llegaron US$ 2", "No alcanzan para este pack. Siguen en tu cuenta, son tuyos."]) expect(dice()).toContain(t);
    await tocar("mandar");
    expect((await fin).fin).toBe("mandar");
  });

  it("Usarlos paga con lo que tiene aunque no haya ninguna forma abierta ni ningún pack a la venta", async () => {
    s.alPreparar = [{ ok: true, datos: firmar({ conSaldo: true, tiene: 6_000_000, monto: 4_490_000 }) }];
    s.alFirmar = [{ ok: true, datos: de("visto") }];
    void abrir({ packs: [], abiertas: [], usar: { producto: "eventos10", tiene: 6_000_000 } });
    // Mientras llega el precio se ve lo que tiene, con el botón dormido, y nunca un QR.
    expect([fase(), boton("usarlos")?.disabled, dice().includes("QR")]).toEqual(["tiene", true, false]);
    await quieta();
    expect([s.preparadas, boton("usarlos")?.disabled]).toEqual([[{ producto: "eventos10", con: "saldo", visto: undefined }], false]);
    await tocar("usarlos");
    expect([fase(), s.firmadas.length]).toEqual(["visto", 1]);
  });

  it("llegó menos con la venta cerrada: lo deja para después, o lo manda. Nunca una pantalla que diga que no se cobró nada", async () => {
    for (const packs of [[], [{ id: PACK.id, eventos: 10, sorteos: 40, dias: 0, usdc: "4.49" }]]) {
      const fin = abrir({ packs, abiertas: [], compra: { estado: "menos", usd: "2", ...DE } });
      expect([fase(), principales(), boton("mandar") !== null, boton("otro-pack")]).toEqual(["menos", ["cerrar"], true, null]);
      expect(dice()).toContain("Dejarlo para después");
      await tocar("cerrar");
      expect((await fin).fin).toBe("cerrada");
    }
  });

  it("llegó menos y la oferta no había contestado: se lee otra vez, y aparece elegir otro pack", async () => {
    s.nueva = ofrece([PACK], ["qr-bo"]);
    void abrir({ packs: [], abiertas: [], compra: { estado: "menos", usd: "2", ...DE } });
    expect(principales()).toEqual(["cerrar"]);
    await pasar(2_000);
    await quieta();
    expect(principales()).toEqual(["otro-pack"]);
    await tocar("otro-pack");
    expect([fase(), boton("pagar-qr") !== null]).toEqual(["elegir", true]);
  });

  it("con la plata adentro y sin confirmar, también puede mandarla", async () => {
    const fin = abrir({ compra: firmar({ estado: "toque" }) });
    expect(principales()).toEqual(["confirmar"]);
    await tocar("mandar");
    expect((await fin).fin).toBe("mandar");
  });
});

describe("sorteos sueltos: tantos eventos como sorteos", () => {
  const sueltos = (n: number): PackALaVenta => ({ id: `eventos${n}`, eventos: n, sorteos: n, dias: 0, usdc: "4", bs: String(n) });
  const SUYO = { orden: DE.orden, producto: "eventos40", bs: "40", sueltos: true };

  it("dice sorteos en todos lados, antes y después de pagar, y nunca eventos", async () => {
    void abrir({ packs: [sueltos(12), sueltos(40)], topes: { dia: 12, mes: 60 } });
    for (const t of ["12 sorteos", "40 sorteos", "No vencen. Se paga una sola vez.", "Entran hasta 12 sorteos por día y 60 por mes."]) expect(dice()).toContain(t);
    const vistas = [dice()];
    hoja()?.querySelector<HTMLButtonElement>('[data-pack="eventos40"]')?.click();
    await quieta();
    expect([fase(), dice().includes("Pack de 40 sorteos"), dice().includes("12 sorteos por día y 60 por mes")]).toEqual(["confirmar", true, true]);
    vistas.push(dice());
    for (const compra of [firmar({ estado: "toque", producto: "eventos40", bs: "40", sueltos: true }), { estado: "visto", ...SUYO }, { estado: "listo", eventos: 40, sorteos: 40, hasta: null, ...SUYO }] as CompraViva[]) {
      hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
      void abrir({ packs: [], abiertas: [], compra });
      await quieta();
      vistas.push(dice());
    }
    expect(vistas.at(-1)).toContain("Ya tenés 40 sorteosNo vencen.");
    for (const v of vistas) expect(v).not.toMatch(/evento/i);
  });

  it("cuántos entran por día y por mes se dice antes de pagar, solo si el pack trae más que lo de un día", () => {
    void abrir({ topes: { dia: 12, mes: 60 } });
    expect(dice()).toContain("Entran hasta 12 sorteos por día y 60 por mes.");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void abrir({ packs: [sueltos(12)], topes: { dia: 12, mes: 60 } });
    expect(dice()).not.toContain("por día");
  });
});

describe("el número que toca es el que se cobra", () => {
  const CARO = { ...PACK, bs: "60" };

  it("si el precio cambió, no hay QR: muestra el de ahora y una línea que lo dice", async () => {
    void abrir({ abiertas: ["qr-bo", "dolares"] });
    s.alPreparar = [{ ok: false, motivo: "precio" }];
    s.nueva = ofrece([CARO], ["qr-bo", "dolares"]);
    await tocar("pagar-qr");
    expect(fase()).toBe("elegir");
    for (const t of ["Bs 60", "El precio cambió recién. Mirá el de ahora y tocá otra vez."]) expect(dice()).toContain(t);
    await tocar("pagar-qr");
    expect(s.preparadas.at(-1)?.visto).toEqual({ forma: "qr-bo", monto: "60" });
  });

  it("nunca firma ni muestra un QR por otro monto, aunque el servicio lo mande", async () => {
    void abrir();
    s.nueva = ofrece([PACK], ["qr-bo"]);
    s.alPreparar = [{ ok: true, datos: firmar({ bs: "55" }) }];
    await tocar("pagar-qr");
    expect([fase(), boton("ver-qr")]).toEqual(["elegir", null]);
    s.estado = { ok: true, datos: { ...conQr(), bs: "55" } as CompraViva };
    await comprar();
    expect([fase(), hoja()?.querySelector("img")]).toEqual(["elegir", null]);
  });

  it("la compra que ya estaba en marcha conserva el suyo", () => {
    void abrir({ packs: [CARO], compra: conQr() });
    expect(fase()).toBe("qr");
    expect(dice()).toContain("Pagá Bs 50");
  });

  it("los precios se leen de nuevo solos, cambian los números y nunca la moneda", async () => {
    void abrir({ abiertas: ["qr-bo", "dolares"] });
    s.nueva = ofrece([CARO], ["qr-bo", "dolares"], "PE");
    await pasar(RENOVAR_MS);
    expect(dice()).toContain("Bs 60");
    expect(dice()).not.toContain("US$");
  });

  it("si el QR se frena con la ventana abierta nada cambia solo, y al tocar un pack se le dice, con los dólares al lado", async () => {
    void abrir({ abiertas: ["qr-bo", "dolares"] });
    const { bs: _bs, ...sinBs } = PACK;
    s.nueva = ofrece([sinBs], ["dolares"]);
    await pasar(RENOVAR_MS);
    expect(dice()).toContain("Bs 50");
    expect(dice()).not.toContain("US$");
    await tocar("pagar-qr");
    expect([fase(), s.preparadas.length]).toEqual(["cerrado", 0]);
    expect(dice()).toContain("Ahora no se puede pagar con QR");
    expect(boton("pagar-dolares")?.textContent?.replace(/\u00a0/g, " ")).toBe("Pagar US$ 4,49 con dólares digitales");
  });

  it("con el QR ya frenado al abrir: dólares, y a quien le tocaba el QR se le dice", () => {
    const frenada = (desde: string) => {
      const f = formas("dolares").map((x) => (x.id === "qr-bo" ? { ...x, vuelve: true } : x));
      const segun = (usada: string | null) => queSeVe(f, { usada, idiomas: [], zona: null, desde });
      void abrirVentanaDePacks({ packs: [PACK, { ...PACK, id: "eventos3", eventos: 3, bs: "20", usdc: "1.5" }], formas: f, ve: segun(null), segun, cupon: false, compra: null }, deps());
      const t = dice();
      hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
      return t;
    };
    expect(frenada("BO")).toContain("Ahora no se puede pagar con QR. Probá más tarde, o pagá con dólares digitales.");
    expect(frenada("PE")).toContain("Se paga con dólares digitales. No vencen.");
  });
});

describe("cerrar y el momento del sorteo", () => {
  it("cerrarla deja lo último que se supo y no pregunta más", async () => {
    const fin = abrir({ compra: conQr() });
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    const r = await fin;
    expect([r.fin, r.compra?.estado]).toEqual(["cerrada", "esperando"]);
    await pasar(60_000);
    expect(s.preguntas).toEqual([]);
  });

  it("si arranca un sorteo, se corre sola en el acto", async () => {
    const fin = abrir({ compra: conQr() });
    document.dispatchEvent(new Event(AVISO_MOMENTO));
    expect((await fin).fin).toBe("momento");
    expect(hoja()).toBeNull();
  });

  it("con la página escondida no pregunta, y al volver de su banco, en el acto", async () => {
    void abrir({ compra: conQr() });
    visible = false;
    s.estado = { ok: true, datos: de("visto") };
    await pasar(60_000);
    expect(s.preguntas).toEqual([]);
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await quieta();
    await pasar(1);
    expect(fase()).toBe("visto");
  });
});
