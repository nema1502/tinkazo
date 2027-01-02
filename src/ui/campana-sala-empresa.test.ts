// @vitest-environment jsdom
/**
 * El panel de una empresa que organiza con su cuenta de Tinkazo (#557): con premio en mano entra con lo nuestro, abre sin pagar, sigue en otro
 * aparato con el código y nunca ve la cuenta del proveedor. Con premios en dólares, o sin `propia`, todo es lo de siempre. Sin red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { type SeguirAca, direccionParaSeguir } from "../campana/con-su-cuenta";
import { CLAVE_DEL_BORRADOR } from "../campana/borrador";
import { CLAVE_SORTEOS, leerSorteosDeCampana } from "../campana/en-curso";
import { generarClave } from "../sala/cifra";
import { type CampanaDeCuenta, type MotivoDeRecuperar, type ResultadoDeActivar, guardarOrg, leerOrg } from "../sala/campana-org";
import type { LoQueDiceElCierre } from "./campana-cuenta-lista";
import type { ComoQuedoEnLaMesa } from "./campana-sellada-aca";
import type { Aparato } from "../llave/dispositivo";
import { crearControlDelAparato } from "./campana-aparato";
import { $, AHORA, CLAVE, SALA, TOKEN, type Mundo, type Panel, alta, boton, botones, campanaDeArchivo, cerrarTodos, elegirArchivo, filasDe, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";

const ANA = `tk:${"a".repeat(64)}`;
const SESION = "tk1.sesion-de-ana";
const COMPU: Aparato = { enApp: false, puedeSellar: true, tipo: "compu" } as Aparato;
const CELULAR: Aparato = { enApp: false, puedeSellar: true, tipo: "celular" } as Aparato;

const enMano = (cambios: Record<string, unknown> = {}): string =>
  JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: ["0", "0"], premio_en_mano: { es: "Bs 100", en: "Bs 100" }, aforo: 300, anotadas: 0, organizadora: null, ...cambios }));
/** El botón del pie, con una campaña suya que se puede seguir en otro aparato. */
const PIE = "Seguir en otro aparato o dejarla";
const conDolares = (): string => JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: ["1200000000"], aforo: 300, anotadas: 0 }));

interface Mundillo {
  m: Mundo;
  adentro: boolean;
  aparato: Aparato;
  preparado: boolean;
  activaciones: { texto: string; sesion: string; correo?: string; pagos?: readonly string[] }[];
  respuestas: ResultadoDeActivar[];
  entradasNuestras: number;
  entradasDelProveedor: number;
  preparar: number;
  afuera: number;
  mirados: number;
  seguir: SeguirAca | null;
  recuperadas: [string, string][];
  cobros: number;
  /** Lo que contesta la sala al usar una acá, antes de la respuesta de siempre. */
  fallas: MotivoDeRecuperar[];
  /** Las campañas de cada sesión: la de Tinkazo, o la cuenta del proveedor. */
  listas: Map<string, CampanaDeCuenta[]>;
  listadas: string[];
  espera: boolean;
  cierre: LoQueDiceElCierre;
  miradas: number;
}

function armar(cambios: Partial<Pick<Mundillo, "adentro" | "aparato" | "preparado" | "seguir">> = {}): Mundillo {
  const m = mundo();
  m.red = "mainnet";
  m.cuenta = null;
  const x: Mundillo = {
    m, adentro: true, aparato: COMPU, preparado: true, activaciones: [], respuestas: [], entradasNuestras: 0, entradasDelProveedor: 0, preparar: 0, afuera: 0, mirados: 0, seguir: null, recuperadas: [], cobros: 0, fallas: [], listas: new Map(), listadas: [], espera: false, cierre: "si", miradas: 0,
    ...cambios,
  };
  m.deps.cambiarDeCuenta = () => undefined;
  m.deps.entrar = () => void x.entradasDelProveedor++;
  m.deps.sesion = async () => (m.cuenta === null ? null : `del-proveedor ${m.cuenta}`);
  m.deps.salaLista = async () => true;
  m.deps.cuentaParaSellar = () => import("./campana-cuenta-lista");
  m.deps.estadoParaCobrar = async () => ({ listas: true, evento: { precio: 5_000_000n, personas: 300 } });
  m.deps.comision = {
    comision: () => ({ precio: 5_000_000n, personas: 300, cuenta: cuentaDePrueba(2), costo: 5_000_000n, cobros: cuentaDePrueba(1) }),
    billetera: async () => "google",
    mirarRed: async () => {
      x.cobros++;
      return { tipo: "no-pagada", suma: 0n };
    },
    saldo: async () => 0n,
    portero: async () => "atiende",
    pagar: async () => ({ tipo: "listo", hash: "a".repeat(64) }),
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_nombre, f) => f(),
    evento: () => ({ precio: 5_000_000n, personas: 300 }),
  };
  m.deps.activar = async (p) => {
    x.activaciones.push(p);
    return x.respuestas.shift() ?? { ok: true, archivo: { texto: p.texto, firma: "F".repeat(86) }, evento: "evento-uno", organizadora: null };
  };
  const crear = m.deps.crear;
  m.deps.crear = async (archivo, de) => {
    const r = await crear(archivo, de);
    return r.ok && de.sesion !== undefined ? { ...r, propia: true } : r;
  };
  m.deps.tus = {
    alAbrir: () => false,
    disponible: async () => true,
    listar: async (sesion) => {
      x.listadas.push(sesion);
      return { ok: true, campanas: x.listas.get(sesion) ?? [] };
    },
    recuperar: async (sesion, evento) => {
      x.recuperadas.push([sesion, evento]);
      const falla = x.fallas.shift();
      if (falla) return { ok: false, motivo: falla };
      if (sesion === SESION) Object.assign(m.sala, { fase: "abierta", viva: true });
      return sesion === SESION ? { ok: true, estado: "viva", sala: { id: "AbCd1234", token: TOKEN, vence: AHORA + 86_400_000, servicio: "https://s.tinkazo.app" }, fase: "abierta" } : { ok: false, motivo: "no-existe" };
    },
    armarSorteo: async () => true,
    ayuda: () => "mailto:ayuda@example.org",
  };
  m.deps.propia = {
    vencio: () => void (x.adentro = false),
    esperaAlProveedor: () => x.espera,
    puedeCerrar: async () => (x.miradas++, x.cierre),
    quien: () => (x.adentro ? { persona: ANA, sesion: SESION, correo: "ana@example.org" } : null),
    entrar: () => void x.entradasNuestras++,
    seguir: () => x.seguir,
    soltarSeguir: () => void (x.seguir = null),
    direccion: (s) => direccionParaSeguir("https://tinkazo.app", s),
    aparato: async (d) =>
      crearControlDelAparato({
        ...d,
        aparato: {
          porPreparar: () => !x.preparado,
          mirado: () => x.aparato,
          mirar: async () => x.aparato,
          mirarDeNuevo: async () => {
            x.mirados++;
            return x.aparato;
          },
          preparar: () => void x.preparar++,
          abrirAfuera: () => void x.afuera++,
        },
      }),
  };
  return x;
}

async function elegir(x: Mundillo, contenido: string): Promise<Panel> {
  const p = nuevoPanel(x.m);
  await elegirArchivo(x.m, p, contenido);
  await suelta(10);
  return p;
}
const abierta = async (x: Mundillo): Promise<Panel> => {
  const p = await elegir(x, enMano());
  await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  await suelta(4);
  return p;
};
const entro = async (): Promise<void> => {
  document.dispatchEvent(new Event("tinkazo:sesion"));
  await suelta(10);
};
const dicen = (p: Panel): string[] => botones(p).filter((b) => b.closest("[hidden]") === null).map((b) => (b.textContent ?? "").trim());

beforeEach(() => localStorage.clear());
afterEach(() => {
  cerrarTodos();
  document.body.replaceChildren();
});

describe("abrir con su cuenta de Tinkazo", () => {
  it("abre sin pagar: manda el texto sin nadie, su sesión y su correo aparte", async () => {
    const x = armar();
    const p = await abierta(x);
    expect(x.activaciones).toHaveLength(1);
    const a = x.activaciones[0];
    expect(a?.sesion).toBe(SESION);
    expect(a?.correo).toBe("ana@example.org");
    expect(a?.pagos).toBeUndefined();
    expect(JSON.parse(a?.texto ?? "{}")).toMatchObject({ organizadora: null });
    expect(a?.texto).not.toContain("example.org");
    expect(a?.texto).not.toContain("tk:");
    expect(x.cobros).toBe(0);
    expect(x.entradasDelProveedor).toBe(0);
    expect(p.raiz.textContent).not.toMatch(/Ya pagaste|Tu pago|Servicio pagado/u);
    // Esta compu recuerda de quién es, y nada de eso le llega a la sala al crearla.
    expect(leerOrg(x.m.almacen, AHORA, "testnet", ANA)?.cuenta).toBe(ANA);
    expect(x.m.creadas[0]?.de).toMatchObject({ sesion: SESION });
    expect(JSON.stringify(x.m.creadas[0]?.archivo)).not.toContain("tk");
  });

  it("sin haber entrado ofrece una sola cosa, Entrar, y es la nuestra", async () => {
    const x = armar({ adentro: false });
    const p = await elegir(x, enMano());
    expect(x.activaciones).toHaveLength(0);
    boton(p, "Entrar").click();
    expect([x.entradasNuestras, x.entradasDelProveedor]).toEqual([1, 0]);
    x.adentro = true;
    await entro();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it.each(["sin-derecho", "empresa-apagada"] as const)("con %s sigue por el camino de siempre, sin ningún error", async (motivo) => {
    const x = armar();
    x.respuestas.push({ ok: false, motivo });
    const p = await elegir(x, enMano());
    expect(vistaDe(p)).toBe("previa");
    expect(x.m.creadas).toHaveLength(0);
    expect(texto(p, "#cpo-aviso")).toBe("");
    const entrar = botones(p).find((b) => b.classList.contains("primary"));
    entrar?.click();
    expect([x.entradasNuestras, x.entradasDelProveedor]).toEqual([0, 1]);
  });

  it("la sesión vencida pide entrar con la nuestra, sin hablar de ningún pago, y al entrar sigue sola", async () => {
    const x = armar();
    x.respuestas.push({ ok: false, motivo: "sesion" });
    const p = await elegir(x, enMano());
    expect(p.raiz.textContent).not.toContain("pago");
    boton(p, "Entrar").click();
    expect([x.entradasNuestras, x.entradasDelProveedor, x.activaciones.length]).toEqual([1, 0, 1]);
    x.adentro = true;
    await entro();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it("mientras vuelve la cuenta del proveedor con que siguió, no activa nada con la de Tinkazo", async () => {
    const x = armar();
    x.espera = true;
    const p = await elegir(x, enMano());
    await entro();
    expect([x.activaciones.length, x.m.creadas.length, vistaDe(p)]).toEqual([0, 0, "previa"]);
    // No volvió ninguna: la persona está con la de Tinkazo, y sigue.
    x.espera = false;
    await entro();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it("un evento con un pago hecho desde esta compu no se activa con la cuenta de Tinkazo", async () => {
    const x = armar();
    x.m.almacen.setItem("tinkazo.comision.evento-uno", JSON.stringify({ pagada: "a".repeat(64) }));
    const p = await elegir(x, enMano());
    expect(x.activaciones).toHaveLength(0);
    botones(p).find((b) => b.classList.contains("primary"))?.click();
    expect(x.entradasNuestras).toBe(0);
  });

  it("si el servicio dice que no, el borrador guardado no desaparece al entrar con la otra cuenta", async () => {
    const x = armar();
    x.m.almacen.setItem(CLAVE_DEL_BORRADOR, enMano());
    x.respuestas.push({ ok: false, motivo: "sin-derecho" });
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(x.activaciones).toHaveLength(1));
    await suelta(6);
    x.m.cuenta = cuentaDePrueba(4);
    await entro();
    expect(vistaDe(p)).toBe("previa");
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).not.toBeNull();
  });

  it("una campaña con premios en dólares no la toca: cobra y entra como siempre", async () => {
    const x = armar();
    const p = await elegir(x, conDolares());
    expect(x.activaciones).toHaveLength(0);
    botones(p).find((b) => b.classList.contains("primary"))?.click();
    expect([x.entradasNuestras, x.entradasDelProveedor]).toEqual([0, 1]);
  });
});

describe("este aparato, antes del evento", () => {
  it("preparado, no dice nada", async () => {
    const p = await abierta(armar());
    expect($(p, "#cpo-preparar")).toBeNull();
  });

  it("sin preparar ofrece prepararlo con su huella", async () => {
    const x = armar({ preparado: false });
    const p = await abierta(x);
    expect(texto(p, "#cpo-preparar")).toBe("Con tu huella, tu cara o tu PIN cerrás la lista el día del sorteo. Es una sola vez.");
    boton(p, "Prepará esta compu").click();
    expect(x.preparar).toBe(1);
    // En la compu de otra persona, seguir en el celular está al lado, en el mismo renglón.
    expect(boton(p, "Seguir en mi celular").closest(".cpo-dos")).toBe(boton(p, "Prepará esta compu").closest(".cpo-dos"));
    boton(p, "Seguir en mi celular").click();
    await suelta(3);
    expect(p.raiz.querySelector(".cpo-seguir")).not.toBeNull();
  });

  it("en un celular lo de prepararlo no suma un renglón de botones: va al lado del pie, y el código de la gente casi no baja", async () => {
    const x = armar({ preparado: false, aparato: CELULAR });
    const p = await abierta(x);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    const dos = boton(p, "Prepará este celular").closest(".cpo-dos");
    expect([...(dos?.children ?? [])].map((e) => e.textContent)).toEqual(["Prepará este celular", PIE]);
    expect(dicen(p).filter((t) => t === PIE)).toHaveLength(1);
    expect(dicen(p)).not.toContain("Seguir en otro celular");
  });

  it("con la lista cerrada la tecla grande ya lo prepara: el panel no lo repite", async () => {
    const x = armar({ preparado: false });
    Object.assign(x.m.sala, { fase: "cerrada", viva: true });
    guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta: ANA }, AHORA);
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    expect(vistaDe(p)).toBe("cerrada");
    expect([$(p, "#cpo-preparar"), dicen(p).includes("Prepará esta compu")]).toEqual([null, false]);
  });

  it("al mostrar el código y al tocar Ya la puse, el foco queda en lo que apareció, y la línea lo describe", async () => {
    const x = armar({ aparato: { ...CELULAR, puedeSellar: false } as Aparato, preparado: false });
    const p = await abierta(x);
    document.body.append(p.raiz);
    await vi.waitFor(() => expect(dicen(p)).toContain("Ya la puse"));
    boton(p, "Ya la puse").focus();
    boton(p, "Ya la puse").click();
    await suelta(4);
    expect(document.activeElement).toBe(boton(p, "Ya la puse"));
    expect(document.getElementById(document.activeElement?.getAttribute("aria-describedby") ?? "")?.textContent).toContain("Todavía no la vemos.");
    boton(p, "Seguir en otro celular").focus();
    boton(p, "Seguir en otro celular").click();
    await suelta(4);
    expect(document.activeElement?.className).toBe("cpo-seguir");
    expect(document.activeElement?.getAttribute("aria-label")).toContain("Escaneá este código");
  });

  it("una compu sin huella ni PIN manda al celular, con un código que se va solo", async () => {
    const x = armar({ aparato: { ...COMPU, puedeSellar: false } as Aparato });
    const p = await abierta(x);
    expect(texto(p, "#cpo-preparar")).toBe("Esta compu no puede cerrar la lista: le falta huella o PIN. Hacelo desde tu celular.");
    const antes = x.m.qrs.length;
    boton(p, "Seguir en mi celular").click();
    await suelta(3);
    const clave = leerOrg(x.m.almacen, AHORA, "testnet", ANA)?.sala.clave;
    expect(x.m.qrs.slice(antes).map((q) => q.texto)).toContain(`https://tinkazo.app/?campana&red=oficial#seguir=evento-uno.${clave}`);
    expect(p.raiz.textContent).toContain("Escaneá este código con el otro celular. No se lo muestres a nadie más.");
    await x.m.correr(121_000);
    expect(p.raiz.querySelector(".cpo-seguir")).toBeNull();
    expect(dicen(p)).toContain("Seguir en mi celular");
  });

  it("cuando el código se va solo, el foco vuelve al botón que lo muestra", async () => {
    const x = armar({ aparato: { ...COMPU, puedeSellar: false } as Aparato });
    const p = await abierta(x);
    document.body.append(p.raiz);
    boton(p, "Seguir en mi celular").focus();
    boton(p, "Seguir en mi celular").click();
    await suelta(3);
    expect(document.activeElement?.className).toBe("cpo-seguir");
    await x.m.correr(121_000);
    expect(document.activeElement).toBe(boton(p, "Seguir en mi celular"));
  });

  it.each([
    ["una compu sin huella", { aparato: { ...COMPU, puedeSellar: false } as Aparato }, "Seguir en mi celular"],
    ["una compu sin preparar", { preparado: false }, "Seguir en mi celular"],
    ["un celular sin clave", { aparato: { ...CELULAR, puedeSellar: false } as Aparato, preparado: false }, "Seguir en otro celular"],
  ] as const)("con %s hay un solo botón para seguir en otro: el del pie dice que la deja", async (_cual, cambios, seguir) => {
    const p = await abierta(armar(cambios));
    await vi.waitFor(() => expect(dicen(p)).toContain(seguir));
    expect(dicen(p)).toContain("Dejar esta campaña");
    expect(dicen(p).filter((t) => /^Seguir en/u.test(t))).toEqual([seguir]);
    boton(p, "Dejar esta campaña").click();
    await suelta(2);
    expect(vistaDe(p)).toBe("olvidar");
  });

  it("un celular sin clave dice cómo ponerla, y Ya la puse vuelve a mirar y sigue en el mismo panel", async () => {
    const x = armar({ aparato: { ...CELULAR, puedeSellar: false } as Aparato, preparado: false });
    const p = await abierta(x);
    expect(texto(p, "#cpo-preparar")).toBe("A tu celular le falta una claveponele una en Ajustes, en Seguridad. Después volvé acá y seguís donde estabas.".replace("clavep", "claveP"));
    expect(dicen(p)).toContain("Seguir en otro celular");
    expect(dicen(p).join(" ")).not.toMatch(/Google|otra forma/u);
    // Todavía no: se dice, y el botón sigue.
    boton(p, "Ya la puse").click();
    await suelta(4);
    expect(texto(p, "#cpo-preparar")).toContain("Todavía no la vemos.");
    x.aparato = CELULAR;
    boton(p, "Ya la puse").click();
    await suelta(4);
    expect(x.mirados).toBe(2);
    expect(vistaDe(p)).toBe("abierta");
    boton(p, "Prepará este celular").click();
    expect(x.preparar).toBe(1);
  });

  it("adentro de otra app ofrece el navegador", async () => {
    const x = armar({ aparato: { ...CELULAR, enApp: true } as Aparato });
    const p = await abierta(x);
    boton(p, "Abrir en el navegador").click();
    expect(x.afuera).toBe(1);
  });

  it("en pleno sorteo o con la lista trabada no aparece nada de esto", async () => {
    const x = armar({ preparado: false });
    let enPleno = false;
    x.m.deps.enPlenoSorteo = () => enPleno;
    const p = await abierta(x);
    expect($(p, "#cpo-preparar")).not.toBeNull();
    enPleno = true;
    document.dispatchEvent(new Event("tinkazo:momento"));
    await suelta(2);
    expect($(p, "#cpo-preparar")).toBeNull();
  });
});

describe("si ahora no se pagaría cerrar la lista", () => {
  beforeEach(async () => {
    vi.stubEnv("VITE_EMPRESA_PROPIA", "piloto");
    (await import("./campana-cuenta-lista")).olvidarLoVisto();
  });
  afterEach(() => vi.unstubAllEnvs());
  it.each([
    ["bolsa", "Hoy no entra otro sorteo."],
    ["caro", "Ahora no podemos grabar sorteos."],
    ["pausa", "Ahora no podemos grabar sorteos."],
    ["intentos", "Este sorteo no se puede cerrar solo."],
  ] as const)("con %s lo dice en el panel, antes de cerrar", async (cierre, dice) => {
    const x = armar();
    x.cierre = cierre;
    const p = await abierta(x);
    await vi.waitFor(() => expect(texto(p, "#cpo-preparar")).toContain(dice));
    expect(dicen(p)).toContain(cierre === "intentos" ? "Escribir a Tinkazo" : "Probar de nuevo");
  });

  it("si se puede, no dice nada", async () => {
    const x = armar();
    const p = await abierta(x);
    await vi.waitFor(() => expect(x.miradas).toBeGreaterThan(0));
    await suelta(6);
    expect($(p, "#cpo-preparar")).toBeNull();
  });

  it("si a este aparato le falta algo, eso va primero, y una sola línea", async () => {
    const x = armar({ preparado: false });
    x.cierre = "bolsa";
    const p = await abierta(x);
    await vi.waitFor(() => expect(x.miradas).toBeGreaterThan(0));
    await suelta(6);
    expect(p.raiz.querySelectorAll("#cpo-preparar")).toHaveLength(1);
    expect(dicen(p)).toContain("Prepará esta compu");
  });
});

describe("Tus campañas, con campañas de otra cuenta", () => {
  const SUYA = { evento: "evento-uno", empresa: "Café Nora", zona: "America/La_Paz", abreMs: AHORA - 60_000, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 3_900_000, estado: "viva", fase: "abierta", total: 2 } as const;
  const G = cuentaDePrueba(5);
  const ver = async (x: Mundillo): Promise<Panel> => {
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(dicen(p)).toContain("Ver tus campañas"));
    boton(p, "Ver tus campañas").click();
    await suelta(6);
    return p;
  };
  const conLaDeAntes = "Entrar con la cuenta de antes";

  it("con la lista vacía ofrece entrar con la de antes, y al volver se ve la de esa cuenta", async () => {
    const x = armar();
    x.listas.set(`del-proveedor ${G}`, [{ ...SUYA, evento: "evento-de-antes" }]);
    const p = await ver(x);
    expect([vistaDe(p), texto(p, "#cpo-aviso")]).toEqual(["tus", "Por ahora no hay campañas para mostrar."]);
    boton(p, conLaDeAntes).click();
    expect([x.entradasNuestras, x.entradasDelProveedor]).toEqual([0, 1]);
    x.m.cuenta = G;
    await entro();
    expect(x.listadas.at(-1)).toBe(`del-proveedor ${G}`);
    expect(p.raiz.querySelectorAll(".cpo-tus-fila")).toHaveLength(1);
  });

  it("no vuelve a pedir sola una lista vacía", async () => {
    const x = armar();
    await ver(x);
    const van = x.listadas.length;
    for (let i = 0; i < 3; i++) await entro();
    expect(x.listadas).toHaveLength(van);
  });

  it("la fila de una cuenta de antes lleva su botón, y al entrar con ella sigue en la lista", async () => {
    const x = armar();
    x.listas.set(SESION, [SUYA, { ...SUYA, evento: "evento-de-antes", deAntes: true }]);
    x.listas.set(`del-proveedor ${G}`, [{ ...SUYA, evento: "evento-de-antes" }]);
    const p = await ver(x);
    const fila = p.raiz.querySelector<HTMLElement>('[data-evento="evento-de-antes"]');
    expect(dicen(p).filter((t) => t === conLaDeAntes)).toHaveLength(1);
    [...(fila?.querySelectorAll("button") ?? [])].find((b) => b.textContent === conLaDeAntes)?.click();
    expect(x.entradasDelProveedor).toBe(1);
    // Mientras elige su cuenta la página no tiene ninguna puesta.
    x.espera = true;
    await entro();
    expect(vistaDe(p)).toBe("tus");
    x.m.cuenta = G;
    await entro();
    expect(x.listadas.at(-1)).toBe(`del-proveedor ${G}`);
  });

  it("sin haber entrado hay una sola manera de entrar, la nuestra", async () => {
    const x = armar({ adentro: false });
    const p = await ver(x);
    expect(dicen(p)).not.toContain(conLaDeAntes);
    boton(p, "Entrar").click();
    expect([x.entradasNuestras, x.entradasDelProveedor]).toEqual([1, 0]);
  });

  it("a quien ve la suya no se le ofrece la de antes: queda plegada, al pie", async () => {
    const x = armar();
    x.listas.set(SESION, [SUYA]);
    const p = await ver(x);
    const plegada = p.raiz.querySelector("details");
    expect([plegada?.open, plegada?.querySelector("summary")?.textContent]).toEqual([false, "¿No está la tuya?"]);
    expect(botones(p).filter((b) => b.textContent === conLaDeAntes).every((b) => b.closest("details") !== null)).toBe(true);
    plegada?.querySelector("button")?.click();
    expect(x.entradasDelProveedor).toBe(1);
  });

  it("al salir y volver a entrar con la misma cuenta, la lista se pide otra vez", async () => {
    const x = armar();
    const p = await ver(x);
    const van = x.listadas.length;
    x.adentro = false;
    await entro();
    expect(dicen(p)).toContain("Entrar");
    x.adentro = true;
    await entro();
    expect(x.listadas.length).toBeGreaterThan(van);
  });

  it("sin la bandera, lo de siempre", async () => {
    const x = armar();
    delete x.m.deps.propia;
    const p = await ver(x);
    expect(dicen(p)).toContain("Entrar con Google");
    expect(dicen(p)).not.toContain(conLaDeAntes);
  });
});

describe("el código de seguir no se queda con la pestaña", () => {
  const otraSala = (x: Mundillo): void => guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet", evento: "evento-dos", id: "ZyXw9876" }, fase: "abierta", cuenta: ANA }, AHORA);

  it("si esa campaña no es de quien entró, sigue la que ya tenía acá, y el código se suelta", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    otraSala(x);
    Object.assign(x.m.sala, { fase: "abierta", viva: true });
    x.fallas.push("no-existe");
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(leerOrg(x.m.almacen, AHORA, "mainnet", ANA)?.sala.evento).toBe("evento-dos");
    expect(x.seguir).toBeNull();
  });

  it("si la persona elige hacer otro sorteo, el código se suelta", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    x.fallas.push("red");
    const p = nuevoPanel(x.m);
    await suelta(12);
    expect(x.seguir).not.toBeNull();
    boton(p, "Hacer otro sorteo").click();
    expect(x.seguir).toBeNull();
  });

  it("con otra campaña en marcha y el código sin usar, si entra otra persona no la ve", async () => {
    const x = armar({ adentro: false, seguir: { evento: "evento-uno", clave: CLAVE } });
    const p = nuevoPanel(x.m);
    await suelta(6);
    // Sin entrar todavía, usa un archivo: esa campaña manda, y el código ya no pide la suya.
    x.adentro = true;
    await elegirArchivo(x.m, p, enMano());
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(x.seguir).toBeNull();
    const propia = x.m.deps.propia;
    if (propia) propia.quien = () => ({ persona: `tk:${"b".repeat(64)}`, sesion: "tk1.de-beto", correo: "beto@example.org" });
    await entro();
    expect(vistaDe(p)).not.toBe("abierta");
    expect(x.recuperadas).toHaveLength(0);
  });
});

describe("la lista ya está sellada y este aparato no la selló", () => {
  const SELLADA = { evento: "evento-uno", empresa: "Café Nora", zona: "America/La_Paz", abreMs: AHORA - 60_000, cierraMs: AHORA - 30_000, sorteoMs: AHORA + 3_900_000, estado: "viva", fase: "sellada", total: 2 } as const;
  const conLaMesa = (x: Mundillo, ...quedos: ComoQuedoEnLaMesa[]): { sorteo: string; duena: string; clave: string }[] => {
    const puestas: { sorteo: string; duena: string; clave: string }[] = [];
    x.m.deps.ponerLaSellada = async (a) => {
      puestas.push({ sorteo: a.sorteo, duena: a.duena, clave: a.sala.clave });
      return quedos.shift() ?? "puesta";
    };
    return puestas;
  };
  const enLaSala = (x: Mundillo, fase: "cerrada" | "sellada"): void => {
    Object.assign(x.m.sala, { fase, viva: true });
    x.m.deps.estado = async () => ({ fase: x.m.sala.fase, total: x.m.sala.enSala.size, cierraMs: x.m.sala.cierraMs, ...(x.m.sala.fase === "sellada" ? { sorteo: "42" } : {}) });
  };

  it("otro aparato suyo la toma desde Tus campañas y sigue con ese mismo sorteo", async () => {
    const x = armar();
    const puestas = conLaMesa(x);
    enLaSala(x, "sellada");
    x.listas.set(SESION, [SELLADA]);
    const tus = x.m.deps.tus;
    if (tus) tus.recuperar = async () => ({ ok: true, estado: "viva", sala: { id: "AbCd1234", token: TOKEN, vence: AHORA + 86_400_000, servicio: "https://s.tinkazo.app" }, fase: "sellada" });
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(dicen(p)).toContain("Ver tus campañas"));
    boton(p, "Ver tus campañas").click();
    await suelta(6);
    expect(p.raiz.textContent).toContain("Ya está sellada. Falta el sorteo.");
    expect(p.raiz.textContent).not.toContain("Se sortea en la compu donde se selló");
    botones(p).find((b) => b.classList.contains("primary"))?.click();
    await suelta(2);
    // Pregunta antes: el otro aparato deja de manejarla.
    expect(vistaDe(p)).toBe("seguir");
    botones(p).find((b) => b.classList.contains("primary"))?.click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sellada"));
    expect(puestas).toMatchObject([{ sorteo: "42", duena: ANA }]);
  });

  const guardadaAca = (x: Mundillo): void => guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta: ANA }, AHORA);

  it("se cerró la pestaña al sellar: aunque quede un sello por confirmar, la mesa vuelve con el sorteo", async () => {
    const x = armar();
    const puestas = conLaMesa(x);
    enLaSala(x, "sellada");
    x.m.deps.selloPorConfirmar = () => true;
    x.m.deps.listaPasada = () => false;
    guardadaAca(x);
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sellada"));
    expect(puestas).toEqual([{ sorteo: "42", duena: ANA, clave: CLAVE }]);
  });

  it("si la red no contesta lo dice y se prueba de nuevo, y con otro sorteo en la mesa no se lo tapa", async () => {
    const x = armar();
    const puestas = conLaMesa(x, "red", "ocupada", "puesta");
    enLaSala(x, "sellada");
    guardadaAca(x);
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    boton(p, "Probar de nuevo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-aviso")).toBe("Terminá el sorteo que está en la mesa y seguís con este."));
    boton(p, "Probar de nuevo").click();
    await vi.waitFor(() => expect([vistaDe(p), puestas.length]).toEqual(["sellada", 3]));
    expect(texto(p, "#cpo-aviso")).toBe("");
  });

  it("si el sello del otro aparato todavía iba en camino, lo espera y sigue solo", async () => {
    vi.stubEnv("VITE_EMPRESA_PROPIA", "piloto");
    (await import("./campana-cuenta-lista")).olvidarLoVisto();
    const x = armar();
    const puestas = conLaMesa(x);
    enLaSala(x, "cerrada");
    guardadaAca(x);
    x.cierre = "usado";
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(texto(p, "#cpo-aviso")).toBe("Tu lista ya se está sellando. En un momento seguís acá."));
    expect(vistaDe(p)).toBe("cerrada");
    await x.m.correr(3_500);
    expect(puestas).toHaveLength(0);
    x.m.sala.fase = "sellada";
    await x.m.correr(3_500);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sellada"));
    expect(puestas).toHaveLength(1);
    vi.unstubAllEnvs();
  });

  it("lo mismo si se enteró al tocar Sellar", async () => {
    const x = armar();
    conLaMesa(x);
    enLaSala(x, "cerrada");
    guardadaAca(x);
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
    x.m.sala.fase = "sellada";
    document.dispatchEvent(new CustomEvent("tinkazo:ya-sellada"));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sellada"));
  });
});

describe("mientras se sella", () => {
  it("volver a abrir la lista dice que se está sellando, y no que se cayó internet", async () => {
    const x = armar();
    Object.assign(x.m.sala, { fase: "cerrada", viva: true });
    guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta: ANA }, AHORA);
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
    x.m.respuestasAFase.push({ falla: "sellandose", llega: false });
    boton(p, "Volver a abrir la lista").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-aviso")).toBe("Tu lista se está sellando. Probá en un minuto."));
  });
});

describe("seguir en otro aparato", () => {
  it.each(["red", "limite", "ocupado"] as const)("si el primer intento no sale (%s), el segundo todavía trae los nombres", async (motivo) => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    x.fallas.push(motivo);
    x.listas.set(SESION, [{ evento: "evento-uno", empresa: "Café Nora", zona: "America/La_Paz", abreMs: AHORA - 60_000, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 3_900_000, estado: "viva", fase: "abierta", total: 2 }]);
    const p = nuevoPanel(x.m);
    await suelta(12);
    expect(x.seguir).not.toBeNull();
    // Nada se prueba solo otra vez con la misma sesión.
    await entro();
    expect(x.recuperadas).toHaveLength(1);
    botones(p).find((b) => b.classList.contains("primary"))?.click();
    await suelta(4);
    if (vistaDe(p) === "seguir") botones(p).find((b) => b.classList.contains("primary"))?.click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await alta(x.m, 1, "Beto");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Beto"]));
    expect(x.seguir).toBeNull();
  });

  it("si entró con otra cuenta, el código queda para cuando entre la suya", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    const propia = x.m.deps.propia;
    if (!propia) throw new Error("sin propia");
    const deAna = propia.quien;
    propia.quien = () => ({ persona: `tk:${"b".repeat(64)}`, sesion: "tk1.de-beto", correo: "beto@example.org" });
    const p = nuevoPanel(x.m);
    await suelta(12);
    expect(x.recuperadas).toHaveLength(1);
    propia.quien = deAna;
    await entro();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await alta(x.m, 1, "Beto");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Beto"]));
  });

  it("una que ya se selló en otro lado no se puede seguir: el código se suelta", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    x.fallas.push("sellada");
    nuevoPanel(x.m);
    await suelta(12);
    expect(x.seguir).toBeNull();
  });

  it("con el código entra derecho a la campaña, con los nombres de quienes ya estaban", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    const p = nuevoPanel(x.m);
    await suelta(10);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(x.recuperadas).toEqual([[SESION, "evento-uno"]]);
    await alta(x.m, 1, "Beto");
    await alta(x.m, 2, "Nora");
    await vi.waitFor(() => expect(filasDe(p).sort()).toEqual(["Beto", "Nora"]));
    expect(x.seguir).toBeNull();
  });

  it("sin el código los nombres no se ven, y dice que escaneen otra vez", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: generarClave() } });
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await alta(x.m, 1, "Beto");
    await vi.waitFor(() => expect(p.raiz.textContent).toContain("Pediles que escaneen otra vez para ver sus nombres."));
  });

  it("el código solo no abre nada: primero pide entrar", async () => {
    const x = armar({ adentro: false, seguir: { evento: "evento-uno", clave: CLAVE } });
    const p = nuevoPanel(x.m);
    await suelta(10);
    expect(x.recuperadas).toHaveLength(0);
    x.adentro = true;
    await entro();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it("con la sesión de otra persona la sala no la da, y no queda nada guardado", async () => {
    const x = armar({ seguir: { evento: "evento-uno", clave: CLAVE } });
    const deAna = x.m.deps.propia;
    if (deAna) deAna.quien = () => ({ persona: `tk:${"b".repeat(64)}`, sesion: "tk1.de-beto", correo: "beto@example.org" });
    const p = nuevoPanel(x.m);
    await suelta(12);
    expect(x.recuperadas).toEqual([["tk1.de-beto", "evento-uno"]]);
    expect(texto(p, "#cpo-aviso")).not.toBe("");
    expect(vistaDe(p)).not.toBe("abierta");
    expect(leerOrg(x.m.almacen, AHORA, "mainnet", null)).toBeNull();
  });

  it("se ofrece en la pregunta de dejar la campaña, sin sumar un botón al panel", async () => {
    const x = armar();
    const p = await abierta(x);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    expect(dicen(p)).not.toContain("Seguir en mi celular");
    // El botón del pie es el que ya estaba, y ahora dice las dos cosas que hace.
    expect(dicen(p)).not.toContain("Elegir otro archivo");
    boton(p, PIE).click();
    await suelta(2);
    expect(dicen(p)).toContain("Seguir en mi celular");
  });

  it("también antes de que entre gente, en la vista previa, y dejarla sigue siendo un toque más", async () => {
    const x = armar();
    const lejos = AHORA + 3 * 86_400_000;
    const p = await elegir(x, enMano({ abre_ms: lejos - 3 * 3_600_000, cierra_ms: lejos - 300_000, sorteo_ms: lejos }));
    expect(vistaDe(p)).toBe("previa");
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    boton(p, PIE).click();
    await suelta(2);
    expect(vistaDe(p)).toBe("olvidar");
    const van = x.m.qrs.length;
    boton(p, "Seguir en mi celular").click();
    await suelta(3);
    expect(x.m.qrs.slice(van).map((q) => q.texto)).toContain("https://tinkazo.app/?campana&red=oficial#seguir=evento-uno");
  });

  /** El aviso de la pantalla del sello. Devuelve si el panel lo atendió. */
  const pedirSeguir = (): boolean => !document.dispatchEvent(new CustomEvent("tinkazo:seguir-en-otro", { cancelable: true }));

  it.each(["compu", "app"] as const)("desde una pantalla del sello que no se arregla acá, el código aparece en el mismo panel, sin preguntar si la deja (%s)", async (cual) => {
    const x = armar(cual === "app" ? { aparato: { ...CELULAR, enApp: true } as Aparato } : {});
    Object.assign(x.m.sala, { fase: "cerrada", viva: true });
    guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta: ANA }, AHORA);
    const p = nuevoPanel(x.m);
    document.body.append(p.raiz);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    expect(pedirSeguir()).toBe(true);
    await suelta(3);
    expect(vistaDe(p)).toBe("cerrada");
    expect(p.raiz.querySelector(".cpo-seguir")).not.toBeNull();
    expect(document.activeElement?.className).toBe("cpo-seguir");
    expect(p.raiz.textContent).not.toContain("¿Dejar esta campaña?");
    expect(dicen(p)).not.toContain("Sí, dejarla");
    // Se va solo, y el foco queda en el botón que lo vuelve a ofrecer.
    await x.m.correr(121_000);
    expect(vistaDe(p)).toBe("cerrada");
    expect(p.raiz.querySelector(".cpo-seguir")).toBeNull();
    expect(document.activeElement).toBe(boton(p, PIE));
  });

  it("si el panel no lo puede mostrar, no dice que sí", async () => {
    const x = armar();
    let enPleno = false;
    x.m.deps.enPlenoSorteo = () => enPleno;
    const p = await abierta(x);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    enPleno = true;
    expect(pedirSeguir()).toBe(false);
    expect(p.raiz.querySelector(".cpo-seguir")).toBeNull();
  });

  it("con el sello por saberse no ofrece dejarla ni elegir otro archivo", async () => {
    const x = armar();
    Object.assign(x.m.sala, { fase: "cerrada", viva: true });
    guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta: ANA }, AHORA);
    let trabada = false;
    x.m.deps.listaBloqueada = () => trabada;
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(dicen(p)).toContain(PIE));
    trabada = true;
    document.dispatchEvent(new Event("tinkazo:momento"));
    await suelta(3);
    expect(dicen(p)).toContain("Mostrar en grande");
    for (const t of [PIE, "Elegir otro archivo", "Dejar esta campaña"]) expect(dicen(p)).not.toContain(t);
  });
});

describe("se recargó justo al sellar y el portero ya le llevó el sello a la sala", () => {
  const recargada = async (porConfirmar: boolean, cuenta = ANA): Promise<[Mundillo, Panel]> => {
    const x = armar();
    Object.assign(x.m.sala, { fase: "sellada", viva: true });
    x.m.deps.selloPorConfirmar = () => porConfirmar;
    // La pestaña recargada todavía tiene la lista en el cuadro.
    x.m.deps.listaPasada = () => true;
    guardarOrg(x.m.almacen, { sala: { ...SALA, red: "mainnet" }, fase: "cerrada", cuenta }, AHORA);
    const p = nuevoPanel(x.m);
    await suelta(12);
    return [x, p];
  };

  it("la lista sigue por sellarse para quien organiza: con la sala sellada la tecla no está y nadie vería el sorteo", async () => {
    const [x, p] = await recargada(true);
    expect(vistaDe(p)).toBe("cerrada");
    expect(leerOrg(x.m.almacen, AHORA, "mainnet", ANA)?.fase).toBe("cerrada");
  });

  it("sin nada por confirmar, o con una cuenta del proveedor, queda sellada como siempre", async () => {
    expect(vistaDe((await recargada(false))[1])).toBe("sellada");
    expect(vistaDe((await recargada(true, cuentaDePrueba(3)))[1])).toBe("sellada");
  });
});

it("lo recordado de la sala es de la misma forma que antes", () => {
  // La clave del sorteo en esta compu sigue siendo la de siempre: acá solo cambia quién figura como dueña.
  localStorage.setItem(CLAVE_SORTEOS, JSON.stringify([{ evento: SALA.evento, red: "testnet", contrato: "C", huella: "h", premios: 1, organizadora: ANA, pasadaEn: AHORA }]));
  expect(leerSorteosDeCampana(localStorage, null)).toHaveLength(1);
  expect(leerSorteosDeCampana(localStorage, `tk:${"b".repeat(64)}`)).toHaveLength(0);
});
