// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/" }
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EntroConHuella, type RespuestaDeLaLlave } from "../entrar-con-la-huella/pedir";
import { CLAVE_DEL_PASE, elPaseDe } from "../ui/premio-esperando-guardado";
import { anotarElNo, anotarLlaves, anotarQueFaltaGoogle, guardarLoFirmado, hayQueSaltar, queOfrecer, seDijoQueNo } from "../entrar-con-la-huella/recuerdo";

/**
 * Lo que hace la página con una sesión que abrió la huella (`entrada.ts`, #557), con la llave, el aparato y la ventana de mentira: qué se
 * guarda, qué se ofrece después y qué llave se recuerda para la próxima vez.
 */
const SUJETO = "a".repeat(64);
const TK = `tk:${SUJETO}`;
const LLAVE = "TExBVkU";

const h = vi.hoisted(() => ({
  ventanas: [] as Array<{ modo: string; cartel?: string; alEntrar: (e: unknown) => void; alSaltear?: () => void; detalle?: string }>,
  preparar: vi.fn(),
  abrirAparato: vi.fn(),
  /** La cuenta de sellar de este aparato, y en qué está para el servicio. */
  deAca: [] as Array<{ cuenta: string; credentialId: string }>,
  activas: [] as Array<{ cuenta: string; estado: string; credentialId: string }>,
  unidas: [] as unknown[][],
  adoptar: (async () => false) as (...x: unknown[]) => Promise<boolean>,
  adoptadas: [] as unknown[][],
  /** Cuándo termina de bajar lo de la llave, y lo que se le dijo a la ventana. */
  baja: null as Promise<void> | null,
  dichos: [] as string[],
  confirmados: [] as string[][],
}));

vi.mock("../llave/carga", () => ({
  cargarLlave: async () => (await h.baja, {
    contextoDelArmado: () => ({ cliente: {}, clienteDeGoogle: "cliente" }),
    estado: { cuentasDe: () => h.deAca, anotarUnida: (...x: unknown[]) => void h.unidas.push(x.slice(0, 3)) },
    estadoConSesion: async () => ({ tipo: "estado", estado: { llaves: h.activas, sorteos: { quedan: 3, venceProximo: null }, regalo: { estado: "no" } } }),
    guardarSesion: () => true,
    sesionGuardada: () => ({ sesion: "x" }),
    olvidarSesion: () => undefined,
    cierreDeAhora: () => 0,
    montarIngreso: () => undefined,
  }),
}));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => ({ enApp: false, puedeSellar: true, tipo: "compu" }) }));
vi.mock("../ui/modo-ui", () => ({ marcarPrimerOficial: () => undefined, practicarEnPrueba: () => true }));
vi.mock("../ui/history", () => ({ renderHistory: () => undefined }));
vi.mock("../ui/llave-sello", () => ({
  laLlave: () => ({ prepararConSesion: h.preparar, abrirAparato: h.abrirAparato, refrescarMisCuentas: () => undefined }),
  accionesSinLista: () => ({}),
}));
vi.mock("./adoptar-la-que-entro", () => ({
  adoptarLaQueEntro: (...x: unknown[]) => {
    h.adoptadas.push(x);
    return h.adoptar(...x);
  },
}));
vi.mock("./ventana", () => ({
  abrirVentanaDeEntrar: (o: (typeof h.ventanas)[number]) => {
    h.ventanas.push(o);
    const d = document.createElement("div");
    d.className = "in-ventana";
    document.body.append(d);
    return { cerrar: () => d.remove(), decir: (c: string) => void (d.isConnected && h.dichos.push(c)) };
  },
}));
vi.mock("../entrar-con-la-huella/confirmar", () => ({ confirmarConLaSesion: async (...x: string[]) => void h.confirmados.push(x) }));
vi.mock("../contar", async (orig) => ({ ...(await orig<typeof import("../contar")>()), contar: () => false, contarUnaVez: () => false }));

type Puente = import("./entrada").PuenteDelSitio;
let actual = 0;
function puente(extra: Partial<Puente> = {}): Puente & { sesion: null | import("./sesion-propia").SesionPropia; repintadas: number; anotarTerminos: ReturnType<typeof vi.fn> } {
  const id = ++actual;
  const p = {
    sesion: null as null | import("./sesion-propia").SesionPropia,
    repintadas: 0,
    red: () => "mainnet" as const,
    ponerSesion: (s: import("./sesion-propia").SesionPropia | null) => void (p.sesion = s),
    persona: (): string | null => (actual === id && p.sesion ? `tk:${p.sesion.sujeto}` : null),
    repintar: () => void p.repintadas++,
    entrarConElProveedor: vi.fn(),
    entrarConLaDeSiempre: () => undefined,
    formas: () => ({}),
    anotarTerminos: vi.fn(),
    enApp: () => false,
    ...extra,
  };
  return p as unknown as ReturnType<typeof puente>;
}
const RESPUESTA: RespuestaDeLaLlave = { credentialId: LLAVE, authenticatorData: "AA", clientDataJSON: "AA", firma: "AA", firmado: "AA" };
const ENTRO = (): EntroConHuella => ({ tipo: "entro", sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: SUJETO, nombre: "Ana Flores", respuesta: RESPUESTA });
const GOOGLE = () => ({ sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: SUJETO, perfil: { nombre: "Ana Flores", foto: "", correo: "ana@example.org" } });

const calma = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
};
let e: typeof import("./entrada");
let enganche: typeof import("../entrar-con-la-huella/enganche");
beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_HUELLA_ENTRA", "1");
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
  document.body.dataset.vista = "app";
  Object.assign(h, { ventanas: [], deAca: [], activas: [], unidas: [], adoptadas: [], adoptar: async () => false, baja: null, dichos: [], confirmados: [] });
  h.preparar.mockReset();
  h.abrirAparato.mockReset();
  e = await import("./entrada");
  enganche = await import("../entrar-con-la-huella/enganche");
});
afterEach(() => vi.unstubAllEnvs());

const conHuella = async (p: ReturnType<typeof puente>, x = ENTRO()): Promise<void> => {
  enganche.deLaEntrada.entrar?.(p, x);
  await calma();
};
async function conGoogle(p: ReturnType<typeof puente>): Promise<void> {
  e.abrirLaVentana(p);
  await calma();
  document.querySelector(".in-ventana")?.remove();
  h.ventanas.at(-1)?.alEntrar(GOOGLE());
  await calma();
}
/** Este aparato ya tiene la cuenta de Ana. */
async function yaPreparado(): Promise<void> {
  const { marcaPara } = await import("../llave/dueno");
  localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "C1", dueno: marcaPara(TK) }]));
  h.deAca = [{ cuenta: "C1", credentialId: LLAVE }];
  h.activas = [{ cuenta: "C1", estado: "activa", credentialId: LLAVE }];
}

describe("la sesión que abrió la huella", () => {
  it("queda guardada con su nombre, sin correo ni foto, y no sirve para preparar otro aparato sin Google", async () => {
    await yaPreparado();
    const p = puente();
    await conHuella(p);
    const { sesionPropia, hastaCuandoCreaConLaSesion, VENTANA_PARA_CREAR_MS } = await import("./sesion-propia");
    const s = sesionPropia("mainnet", Date.now());
    expect(s).toMatchObject({ nombre: "Ana Flores", foto: "", correo: "", sujeto: SUJETO });
    expect(Date.now() - (s?.google ?? 0)).toBeGreaterThan(VENTANA_PARA_CREAR_MS);
    expect(hastaCuandoCreaConLaSesion(s as never)).toBeLessThan(Date.now());
  });

  it("no da por aceptados los términos: no hubo ninguna línea a la vista. Confirmar después con Google tampoco, y entrar con Google sí", async () => {
    await yaPreparado();
    const p = puente();
    await conHuella(p);
    expect(p.anotarTerminos).not.toHaveBeenCalled();
    expect(p.sesion?.acepto).toBe(enganche.SIN_ACEPTAR);
    const { sesionPropia } = await import("./sesion-propia");
    expect(sesionPropia("mainnet", Date.now())?.acepto).toBe(enganche.SIN_ACEPTAR);
    const si = enganche.conSuCorreo({ address: TK }, "comprar");
    document.querySelector(".in-ventana")?.remove();
    h.ventanas.at(-1)?.alEntrar(GOOGLE());
    expect(await si).toBe(true);
    expect(p.anotarTerminos).not.toHaveBeenCalled();
    expect(p.sesion?.acepto).toBe(enganche.SIN_ACEPTAR);
    e.salir();
    const q = puente();
    await conGoogle(q);
    expect(q.anotarTerminos).toHaveBeenCalled();
    expect(q.sesion?.acepto).toBeGreaterThan(enganche.SIN_ACEPTAR);
  });

  it("el pase para ver sus premios queda guardado antes de que la página la tome, y solo donde se miran los premios", async () => {
    await yaPreparado();
    for (const [premios, guardado] of [["1", "h1.pase"], ["", null]] as const) {
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", premios);
      localStorage.removeItem(CLAVE_DEL_PASE);
      let alPoner: string | null = null;
      const p = puente();
      const poner = p.ponerSesion;
      p.ponerSesion = (s) => {
        alPoner = elPaseDe(TK);
        poner(s);
      };
      await conHuella(p, { ...ENTRO(), premio: "h1.pase" });
      expect([alPoner, elPaseDe(TK)]).toEqual([guardado, guardado]);
    }
    // Sin pase en la entrada, queda el que hubiera.
    vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
    localStorage.setItem(CLAVE_DEL_PASE, JSON.stringify({ de: TK, pase: "de la sala" }));
    await conHuella(puente());
    expect(elPaseDe(TK)).toBe("de la sala");
  });

  it("si su Google abre la cuenta de un correo, este aparato lo anota: al confirmar con él no le dicen que es de otra persona", async () => {
    await yaPreparado();
    await conHuella(puente(), { ...ENTRO(), deGoogle: "c".repeat(64) });
    expect(h.unidas).toEqual([["mainnet", "c".repeat(64), SUJETO]]);
    h.unidas = [];
    await conHuella(puente());
    expect(h.unidas).toEqual([]);
  });

  it("si mientras tanto entró alguien, no lo reemplaza", async () => {
    const p = puente();
    await conGoogle(p);
    const antes = p.sesion;
    await conHuella(p, { ...ENTRO(), sujeto: "b".repeat(64) });
    expect(p.sesion).toBe(antes);
  });

  it("cierra la ventana de entrar que había quedado abierta", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    await calma();
    expect(document.querySelector(".in-ventana")).not.toBeNull();
    await conHuella(p);
    expect(document.querySelector(".in-ventana")).toBeNull();
    expect(p.sesion).not.toBeNull();
  });
});

describe("qué se ofrece después", () => {
  it("en un aparato con su llave, nada: la tecla ya sella", async () => {
    await yaPreparado();
    await conHuella(puente());
    expect(h.adoptadas).toEqual([]);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
  });

  it("en uno nuevo queda listo solo, con la misma respuesta de la llave, y no se ofrece nada", async () => {
    h.adoptar = async () => {
      await yaPreparado();
      return true;
    };
    const p = puente();
    await conHuella(p);
    expect(h.adoptadas).toHaveLength(1);
    expect(h.adoptadas[0]?.slice(2)).toEqual([TK, RESPUESTA]);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
  });

  it("si no quedó listo, se ofrece prepararlo ahora, al entrar, y no recién al ir a sellar. Con esa sesión la pantalla pide Google", async () => {
    await conHuella(puente());
    expect(h.adoptadas).toHaveLength(1);
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect((h.preparar.mock.calls[0]?.[1] as { sirveHasta: number }).sirveHasta).toBeLessThan(Date.now());
    await conGoogle(puente());
    expect(h.adoptadas).toHaveLength(1);
    expect(h.preparar).toHaveBeenCalledTimes(2);
  });

  it("si con internet flojo todavía se está dejando listo, no se le abre Preparar encima, que le pediría Google: lo dice la tecla", async () => {
    let termina: (listo: boolean) => void = () => undefined;
    h.adoptar = () => new Promise((r) => (termina = r));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const p = puente();
    try {
      enganche.deLaEntrada.entrar?.(p, ENTRO());
      await vi.waitFor(() => expect(h.adoptadas).toHaveLength(1));
      await vi.advanceTimersByTimeAsync(e.TOPE_DE_LA_LECTURA_MS);
    } finally {
      vi.useRealTimers();
    }
    await calma();
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
    const antes = p.repintadas;
    termina(true);
    await calma();
    expect(p.repintadas).toBeGreaterThan(antes);
    expect(h.preparar).not.toHaveBeenCalled();
  });

  it("mientras se está dejando listo la tecla dice que retoma su cuenta, y no Preparar. Si no quedó, o si no termina nunca, lo ofrece", async () => {
    const { teclaDe } = await import("./tecla");
    const tecla = (): string | null => teclaDe({ red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 });
    for (const termina of [true, false]) {
      let falla: (listo: boolean) => void = () => undefined;
      h.adoptadas = [];
      h.adoptar = () => new Promise((r) => (falla = r));
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const p = puente();
      try {
        enganche.deLaEntrada.entrar?.(p, ENTRO());
        await vi.waitFor(() => expect(h.adoptadas).toHaveLength(1));
        await vi.advanceTimersByTimeAsync(e.TOPE_DE_LA_LECTURA_MS);
        // Su cuenta ya se leyó: sin esto la tecla diría Preparar. Esperar también mueve un poco el reloj de mentira.
        await vi.waitFor(async () => {
          const { sinLeerTodavia } = await import("./las-de-antes");
          expect(sinLeerTodavia(TK)).toBe(false);
        });
        expect(tecla()).toBe("retomando");
        const antes = p.repintadas;
        if (termina) {
          falla(false);
          await vi.waitFor(() => expect(tecla()).toBe("preparar"));
        } else {
          await vi.advanceTimersByTimeAsync(e.TOPE_DE_QUEDAR_LISTO_MS - e.TOPE_DE_LA_LECTURA_MS - 2_000);
          expect(tecla()).toBe("retomando");
          await vi.advanceTimersByTimeAsync(2_000);
          expect(tecla()).toBe("preparar");
        }
        expect(p.repintadas).toBeGreaterThan(antes);
      } finally {
        vi.useRealTimers();
      }
      await calma();
      expect(h.preparar).not.toHaveBeenCalled();
      e.salir();
      p.sesion = null;
    }
  });

  it("si se puso a armar la lista mientras se preparaba solo, nada se le abre encima", async () => {
    const lista = document.createElement("textarea");
    lista.id = "ta";
    document.body.append(lista);
    h.adoptar = async () => {
      lista.value = "Ana\nBeto";
      return false;
    };
    await conHuella(puente());
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
  });
});

describe("qué llave se recuerda", () => {
  it("lo que firmó la que pidió Google se manda con la sesión de ese Google, una sola vez, y nunca con una de la huella", async () => {
    guardarLoFirmado("mainnet", "lo firmado");
    await conHuella(puente());
    expect(h.confirmados).toEqual([]);
    await conGoogle(puente());
    await conGoogle(puente());
    expect(h.confirmados).toEqual([["lo firmado", GOOGLE().sesion]]);
  });

  it("la que pidió pasar por Google, en un aparato donde no hay ninguna cuenta guardada: con ese Google queda anotada, y la próxima entra directo", async () => {
    anotarQueFaltaGoogle("mainnet", LLAVE);
    h.activas = [{ cuenta: "C1", estado: "activa", credentialId: LLAVE }];
    await conGoogle(puente());
    expect(queOfrecer("mainnet", Date.now())).toEqual([LLAVE]);
    expect(seDijoQueNo()).toBe(false);
  });

  it("si entró con otra cuenta de Google, esa llave no se anota", async () => {
    anotarQueFaltaGoogle("mainnet", LLAVE);
    h.activas = [{ cuenta: "C9", estado: "activa", credentialId: "T1RSQQ" }];
    await conGoogle(puente());
    expect(queOfrecer("mainnet", Date.now())).toBe("callado");
  });

  it("canceló dos visitas seguidas y entra con Google, como siempre: leer su cuenta no vuelve a ofrecerle la huella", async () => {
    await yaPreparado();
    anotarLlaves("mainnet", [LLAVE]);
    for (let i = 0; i < 2; i++) {
      sessionStorage.clear();
      anotarElNo("mainnet", [LLAVE], Date.now());
      await conGoogle(puente());
      expect(seDijoQueNo()).toBe(true);
      e.salir();
    }
    expect(queOfrecer("mainnet", Date.now())).toBeNull();
  });

  it("quien pasó por Google con su llave activa en este aparato la tiene la próxima vez, sin tocar lo que se le dijo que no a otra", async () => {
    await yaPreparado();
    anotarLlaves("mainnet", ["QkVUTw"]);
    anotarElNo("mainnet", ["QkVUTw"], Date.now());
    anotarElNo("mainnet", ["QkVUTw"], Date.now());
    await conGoogle(puente());
    expect(queOfrecer("mainnet", Date.now())).toEqual([LLAVE]);
  });

  it("tocó Ahora no, y prepara al día siguiente: también se anota, en otra carga de la página", async () => {
    const p = puente();
    await conGoogle(p);
    expect(queOfrecer("mainnet", Date.now())).toBe("callado");
    await yaPreparado();
    vi.resetModules();
    const otra = await import("./entrada");
    const q = puente();
    otra.retomar(q);
    await calma();
    expect(queOfrecer("mainnet", Date.now())).toEqual([LLAVE]);
  });

  it("una sesión de antes de esto no anota nada, ni una llave que el servicio no tiene activa", async () => {
    await yaPreparado();
    const { guardarSesionPropia } = await import("./sesion-propia");
    guardarSesionPropia("mainnet", { ...GOOGLE(), google: Date.now(), acepto: Date.now(), nombre: "Ana", foto: "", correo: "ana@example.org" });
    e.retomar(puente());
    await calma();
    expect(queOfrecer("mainnet", Date.now())).toBe("callado");
    h.activas = [{ cuenta: "C1", estado: "alterada", credentialId: LLAVE }];
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    await conGoogle(puente());
    expect(queOfrecer("mainnet", Date.now())).toBe("callado");
  });

  it("Salir no la borra. Enseguida de entrar con la huella, el próximo Entrar va a los tres botones", async () => {
    await yaPreparado();
    anotarLlaves("mainnet", [LLAVE]);
    await conHuella(puente());
    e.salir();
    expect(queOfrecer("mainnet", Date.now())).toEqual([LLAVE]);
    expect(hayQueSaltar()).toBe(true);
    sessionStorage.clear();
    await conGoogle(puente());
    e.salir();
    expect(hayQueSaltar()).toBe(false);
  });
});

describe("la ventana y la tecla", () => {
  it("el cartel llega a la ventana, y la tecla le pide entrar a la página en lugar de abrir la ventana por su cuenta", async () => {
    const entrar = vi.fn();
    const p = puente({ entrar });
    e.abrirLaVentana(p, "entrar", undefined, { cartel: "huellaFaltaGoogle" });
    expect(h.ventanas[0]?.cartel).toBe("huellaFaltaGoogle");
    document.querySelector(".in-ventana")?.remove();
    await conGoogle(p);
    const { hacerDeLaTecla } = await import("./tecla");
    const antes = h.ventanas.length;
    hacerDeLaTecla("abrir-entrar");
    expect(entrar).toHaveBeenCalledWith({ motivo: "Entrá para sellar tu lista", volverA: document.getElementById("btn-freeze") });
    expect(h.ventanas).toHaveLength(antes);
  });

  it("la huella que no abrió con la ventana ya abierta se dice en esa ventana", async () => {
    enganche.deLaEntrada.decir?.("huellaSacada");
    e.abrirLaVentana(puente());
    enganche.deLaEntrada.decir?.("huellaFaltaGoogle");
    expect(h.dichos).toEqual(["huellaFaltaGoogle"]);
    document.querySelector(".in-ventana")?.remove();
    enganche.deLaEntrada.decir?.("huellaSacada");
    expect(h.dichos).toEqual(["huellaFaltaGoogle"]);
  });

  it("con el resultado ya cerrado y la lista sellada en la página, confirmar se abre en el acto, aunque lo de la llave todavía baje", async () => {
    await yaPreparado();
    const p = puente();
    await conHuella(p);
    const tecla = await import("./tecla");
    tecla.mirarLaListaCon(() => true);
    expect(tecla.enElMomento()).toBe(true);
    h.baja = new Promise(() => undefined);
    const va = enganche.conSuCorreo({ address: TK }, "dolares");
    expect(h.ventanas.at(-1)).toMatchObject({ modo: "renovar", detalle: "Así abrimos tus dólares." });
    // Con una ventana a la vista, otra no: y quien la pidió se entera.
    expect(await enganche.conSuCorreo({ address: TK }, "comprar")).toBe(false);
    document.querySelector(".in-ventana")?.remove();
    h.ventanas.at(-1)?.alEntrar(GOOGLE());
    expect(await va).toBe(true);
    // Lo que se ofrece solo sigue sin salir en el momento del sorteo.
    const cuantas = h.ventanas.length;
    e.abrirLaVentana(p, "renovar");
    await calma();
    expect(h.ventanas).toHaveLength(cuantas);
    tecla.mirarLaListaCon(() => false);
  });

  it("si ya salió, o adentro de una app, quien pidió confirmar no queda esperando", async () => {
    await yaPreparado();
    let app = false;
    const p = puente({ enApp: () => app });
    await conHuella(p);
    app = true;
    expect(await enganche.conSuCorreo({ address: TK }, "comprar")).toBe(false);
    app = false;
    document.querySelector(".in-ventana")?.remove();
    e.salir();
    p.sesion = null;
    expect(await enganche.conSuCorreo({ address: TK }, "comprar")).toBe(false);
  });

  it("para los dólares o comprar, quien entró con la huella confirma con Google, y la ventana dice para qué", async () => {
    const { conSuCorreo } = enganche;
    await yaPreparado();
    const p = puente();
    await conHuella(p);
    expect(await conSuCorreo({ address: TK, mail: "ana@example.org" }, "dolares")).toBe(true);
    expect(await conSuCorreo({ address: "G1" }, "dolares")).toBe(true);
    const no = conSuCorreo({ address: TK }, "dolares");
    await calma();
    expect(h.ventanas.at(-1)).toMatchObject({ modo: "renovar", detalle: "Así abrimos tus dólares." });
    document.querySelector(".in-ventana")?.remove();
    h.ventanas.at(-1)?.alSaltear?.();
    expect(await no).toBe(false);
    const si = conSuCorreo({ address: TK }, "comprar");
    await calma();
    expect(h.ventanas.at(-1)?.detalle).toBe("Así seguimos con tu compra.");
    document.querySelector(".in-ventana")?.remove();
    h.ventanas.at(-1)?.alEntrar(GOOGLE());
    expect(await si).toBe(true);
    expect(p.sesion?.correo).toBe("ana@example.org");
  });
});
