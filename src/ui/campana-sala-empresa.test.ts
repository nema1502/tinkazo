// @vitest-environment jsdom
/**
 * El panel de una empresa que organiza con su cuenta de Tinkazo (#557): con premio en mano entra con lo nuestro, abre sin pagar, sigue en otro
 * aparato con el código y nunca ve la cuenta del proveedor. Con premios en dólares, o sin `propia`, todo es lo de siempre. Sin red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { type SeguirAca, direccionParaSeguir } from "../campana/con-su-cuenta";
import { CLAVE_SORTEOS, leerSorteosDeCampana } from "../campana/en-curso";
import { generarClave } from "../sala/cifra";
import { type ResultadoDeActivar, leerOrg } from "../sala/campana-org";
import type { Aparato } from "../llave/dispositivo";
import { crearControlDelAparato } from "./campana-aparato";
import { $, AHORA, CLAVE, SALA, TOKEN, type Mundo, type Panel, alta, boton, botones, campanaDeArchivo, cerrarTodos, elegirArchivo, filasDe, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";

const ANA = `tk:${"a".repeat(64)}`;
const SESION = "tk1.sesion-de-ana";
const COMPU: Aparato = { enApp: false, puedeSellar: true, tipo: "compu" } as Aparato;
const CELULAR: Aparato = { enApp: false, puedeSellar: true, tipo: "celular" } as Aparato;

const enMano = (cambios: Record<string, unknown> = {}): string =>
  JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: ["0", "0"], premio_en_mano: { es: "Bs 100", en: "Bs 100" }, aforo: 300, anotadas: 0, organizadora: null, ...cambios }));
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
}

function armar(cambios: Partial<Pick<Mundillo, "adentro" | "aparato" | "preparado" | "seguir">> = {}): Mundillo {
  const m = mundo();
  m.red = "mainnet";
  m.cuenta = null;
  const x: Mundillo = {
    m, adentro: true, aparato: COMPU, preparado: true, activaciones: [], respuestas: [], entradasNuestras: 0, entradasDelProveedor: 0, preparar: 0, afuera: 0, mirados: 0, seguir: null, recuperadas: [], cobros: 0,
    ...cambios,
  };
  m.deps.cambiarDeCuenta = () => undefined;
  m.deps.entrar = () => void x.entradasDelProveedor++;
  m.deps.sesion = async () => null;
  m.deps.salaLista = async () => true;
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
    listar: async () => ({ ok: true, campanas: [] }),
    recuperar: async (sesion, evento) => {
      x.recuperadas.push([sesion, evento]);
      if (sesion === SESION) Object.assign(m.sala, { fase: "abierta", viva: true });
      return sesion === SESION ? { ok: true, estado: "viva", sala: { id: "AbCd1234", token: TOKEN, vence: AHORA + 86_400_000, servicio: "https://s.tinkazo.app" }, fase: "abierta" } : { ok: false, motivo: "no-existe" };
    },
    armarSorteo: async () => true,
    ayuda: () => "mailto:ayuda@example.org",
  };
  m.deps.propia = {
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

  it("la sesión vencida pide entrar, sin hablar de ningún pago", async () => {
    const x = armar();
    x.respuestas.push({ ok: false, motivo: "sesion" });
    const p = await elegir(x, enMano());
    expect(p.raiz.textContent).toContain("Tu sesión venció.");
    expect(p.raiz.textContent).not.toContain("pago");
    expect(dicen(p)).toContain("Entrar");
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
    expect(texto(p, "#cpo-preparar")).toBe("Con tu huella, tu cara o tu clave cerrás la lista el día del sorteo. Es una sola vez.");
    boton(p, "Prepará esta compu").click();
    expect(x.preparar).toBe(1);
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

  it("un celular sin clave dice cómo ponerla, y Ya la puse vuelve a mirar y sigue en el mismo panel", async () => {
    const x = armar({ aparato: { ...CELULAR, puedeSellar: false } as Aparato, preparado: false });
    const p = await abierta(x);
    expect(texto(p, "#cpo-preparar")).toBe("A tu celular le falta una claveponele una en Ajustes, en Seguridad. Después volvé acá y seguís donde estabas.".replace("clavep", "claveP"));
    expect(dicen(p)).toContain("Seguir en otro celular");
    expect(dicen(p).join(" ")).not.toMatch(/Google|otra forma/u);
    x.aparato = CELULAR;
    boton(p, "Ya la puse").click();
    await suelta(4);
    expect(x.mirados).toBe(1);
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
    const p = await abierta(x);
    expect($(p, "#cpo-preparar")).not.toBeNull();
    x.m.deps.enPlenoSorteo = () => true;
    document.dispatchEvent(new Event("tinkazo:momento"));
    await suelta(2);
    expect($(p, "#cpo-preparar")).toBeNull();
  });
});

describe("seguir en otro aparato", () => {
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
    expect(vistaDe(p)).not.toBe("abierta");
    expect(leerOrg(x.m.almacen, AHORA, "mainnet", null)).toBeNull();
  });

  it("se ofrece en la pregunta de dejar la campaña, sin sumar un botón al panel", async () => {
    const x = armar();
    const p = await abierta(x);
    expect(dicen(p)).not.toContain("Seguir en mi celular");
    boton(p, "Elegir otro archivo").click();
    await suelta(2);
    expect(dicen(p)).toContain("Seguir en mi celular");
  });
});

it("lo recordado de la sala es de la misma forma que antes", () => {
  // La clave del sorteo en esta compu sigue siendo la de siempre: acá solo cambia quién figura como dueña.
  localStorage.setItem(CLAVE_SORTEOS, JSON.stringify([{ evento: SALA.evento, red: "testnet", contrato: "C", huella: "h", premios: 1, organizadora: ANA, pasadaEn: AHORA }]));
  expect(leerSorteosDeCampana(localStorage, null)).toHaveLength(1);
  expect(leerSorteosDeCampana(localStorage, `tk:${"b".repeat(64)}`)).toHaveLength(0);
});
