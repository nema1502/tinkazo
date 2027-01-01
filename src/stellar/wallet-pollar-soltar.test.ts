import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PASSPHRASE_TESTNET, almacenEnMemoria, emitirSesion, reiniciar } from "./pollar-falso";

/**
 * Salir de la sesión propia cierra también la cuenta del proveedor de este navegador (#655), con el cliente simulado
 * (`pollar-falso.ts`). Lo guardado lo borra Salir en el acto (`pollar-guardado.ts`), sin copiarlo a otro lado. La billetera suelta en el
 * acto la cuenta que tiene abierta en memoria y le avisa al proveedor por detrás, con un cliente aparte que retoma la sesión de la
 * memoria y con tope en cada paso. Nada espera a ese cierre: entrar con Google, con el correo o retomar arman un cliente nuevo
 * enseguida. El cierre nunca borra lo que guardó quien entró después, y solo saca este navegador de la cuenta si se sumó en esta
 * pestaña.
 */

const h = await vi.hoisted(async () => (await import("./pollar-falso")).estadoPollarFalso());

vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: h.red }));
vi.mock("@pollar/core", async (orig) => {
  const real = await orig<typeof import("@pollar/core")>();
  const { clienteFalso } = await import("./pollar-falso");
  return { ...real, PollarClient: clienteFalso(h) };
});

// La billetera de la página se registra en `pollar-guardado.ts` al cargar, solo con el ingreso propio.
vi.stubEnv("VITE_INGRESO_PROPIO", "1");
const { pollarWallet, MARCA_DEL_PREMIO, MARCA_DEL_RETIRO, TOPE_SACAR_NAVEGADOR_MS, ESPERA_DEL_CODIGO_MS, ENTRADA_ESPERA_UN_SALIR, cerrarSesionesBorradas, soltarLaQueSeCerro } = await import("./wallet-pollar");
const guardado = await import("./pollar-guardado");
type Billetera = typeof pollarWallet;

const P = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";
const INTENCION = "tinkazo.pollar.intent.mainnet";
/** La fila donde el kit guarda su sesión (`pollar:<huella>:session`): la huella del cliente simulado es `huella`. */
const FILA_DEL_KIT = "pollar:huella:session";
const DE_ANA = JSON.stringify({ clientSessionId: "de-ana" });
const DE_BETO = JSON.stringify({ clientSessionId: "de-beto" });

let nuevas: Billetera[];
/** Una billetera recién cargada, como la de una página nueva: sin cliente armado. */
function billeteraNueva(): Billetera {
  const nueva = Reflect.construct(pollarWallet.constructor, []) as Billetera;
  nuevas.push(nueva);
  return nueva;
}

/** Los clientes que armó la página (sin almacén propio): los que arma el cierre para avisarle al proveedor no cuentan. */
const dePagina = (): number => h.armados.filter((c) => c.storage === undefined).length;

/**
 * Una billetera con la cuenta de Ana abierta en memoria, como la de una página que ya la retomó, con su sesión guardada. El kit de la
 * página tiene esa misma sesión, salvo que la prueba diga otra antes.
 */
async function billeteraConLaCuenta(b: Billetera = billeteraNueva()): Promise<Billetera> {
  h.idDeSesion ??= "de-ana";
  localStorage.setItem(INTENCION, "google");
  localStorage.setItem(FILA_DEL_KIT, DE_ANA);
  expect(await b.restore({ ventanaMs: 50 })).toBe(P);
  h.llamadas = [];
  return b;
}

/** Salir de la sesión propia en esta página: lo guardado se borra en el acto y la billetera suelta la cuenta que tiene abierta. */
function salir(b: Billetera, tope?: number): Promise<boolean> {
  const borradas = guardado.borrarLoDelProveedorGuardado();
  const soltada = b.soltarLaCuenta(
    borradas.map((x) => x.id),
    borradas,
    tope,
  );
  return soltada && "cierre" in soltada ? soltada.cierre : Promise.resolve(false);
}

/** Un aviso al proveedor que no contesta hasta que la prueba lo suelta. */
function logoutQueEspera(): () => void {
  let soltar: () => void = () => undefined;
  h.impl.logout = () => new Promise<void>((r) => (soltar = r));
  return () => soltar();
}

/** Lo que haga `p`, o `"colgada"` al segundo: para que una prueba de algo que se traba falle en vez de quedarse esperando. */
const oColgada = <T>(p: Promise<T>): Promise<T | "colgada"> => Promise.race([p, new Promise<"colgada">((r) => setTimeout(() => r("colgada"), 1_000))]);

type Prototipo = Record<string, ((...a: unknown[]) => unknown) | undefined>;
const prototipo = async (): Promise<Prototipo> => ((await import("@pollar/core")).PollarClient as unknown as { prototype: Prototipo }).prototype;

beforeEach(() => {
  reiniciar(h);
  nuevas = [];
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  vi.stubGlobal("sessionStorage", almacenEnMemoria());
  vi.stubGlobal("localStorage", almacenEnMemoria());
  h.billetera = { address: P, provisioning: "READY", existsOnStellar: true };
});

afterEach(async () => {
  vi.useRealTimers();
  delete h.impl.logout;
  for (const b of nuevas.splice(0)) await b.disconnect();
  const p = await prototipo();
  for (const nombre of ["login", "cancelLogin", "beginEmailLogin", "sendEmailCode", "verifyEmailCode"]) delete p[nombre];
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("soltar la cuenta del proveedor al salir", () => {
  it("sin cliente armado no arma nada ni avisa a nadie", () => {
    const b = billeteraNueva();
    expect(b.soltarLaCuenta([], [])).toBeNull();
    expect(h.construidos).toBe(0);
    expect(h.llamadas).not.toContain("logout");
  });

  it("con la cuenta abierta: la suelta en el acto y le avisa al proveedor por detrás, solo por la sesión de este navegador", async () => {
    const b = await billeteraConLaCuenta();
    const borradas = guardado.borrarLoDelProveedorGuardado();
    const soltada = b.soltarLaCuenta(["de-ana"], borradas);
    // En el acto, antes de cualquier espera: la página ya no tiene la cuenta.
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : "no soltó").toBe(P);
    expect(b.address).toBeNull();
    expect(h.llamadas).toContain("destroy");
    expect(await (soltada && "cierre" in soltada ? soltada.cierre : null)).toBe(false);
    expect(h.argumentos.logout).toEqual([[]]);
  });

  it("el aviso al proveedor no sale del cliente soltado: ese ya no renueva su sesión, y vencida el proveedor no lo atendería", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    expect(await salir(b)).toBe(false);
    expect(h.llamadas).toContain("logout");
    expect(h.llamadas).toContain("revokeDevice");
    expect(h.desdeSoltados).toEqual([]);
    // Lo hace un cliente aparte que retoma la sesión de Ana de la memoria, sin tocar lo guardado.
    expect(h.armados.at(-1)?.storage).toBeDefined();
  });

  it("un segundo pedido no encuentra nada que soltar", async () => {
    const b = await billeteraConLaCuenta();
    void b.soltarLaCuenta([], []);
    expect(b.soltarLaCuenta([], [])).toBeNull();
  });

  it("si el proveedor no contesta, el cierre termina al tope igual", async () => {
    const b = await billeteraConLaCuenta();
    h.impl.logout = () => new Promise<void>(() => undefined);
    expect(await oColgada(salir(b, 30))).toBe(false);
    expect(h.llamadas).toContain("destroy");
  });

  it("si este navegador se sumó a la cuenta en esta pestaña, lo saca antes de avisarle al proveedor", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    expect(await salir(b)).toBe(false);
    expect(h.argumentos.revokeDevice).toEqual([["este", { force: true }]]);
    expect(h.llamadas.indexOf("revokeDevice")).toBeLessThan(h.llamadas.indexOf("logout"));
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
  });

  it("si no pudo sacar este navegador de la cuenta, lo dice para el aviso, y avisa al proveedor igual", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.impl.devices = () => Promise.reject(new Error("sin red"));
    expect(await salir(b)).toBe(true);
    expect(h.llamadas).toContain("logout");
  });

  it("la marca de un pago en duda queda en el navegador", async () => {
    const b = await billeteraConLaCuenta();
    const hasta = String(Math.floor(Date.now() / 1000) + 600);
    localStorage.setItem(MARCA_DEL_RETIRO, hasta);
    localStorage.setItem(`${MARCA_DEL_PREMIO}orden-1`, hasta);
    localStorage.setItem("tinkazo.pago-saldo.orden-2", hasta);
    await salir(b);
    expect(h.llamadas).toContain("logout");
    expect(localStorage.getItem(MARCA_DEL_RETIRO)).toBe(hasta);
    expect(localStorage.getItem(`${MARCA_DEL_PREMIO}orden-1`)).toBe(hasta);
    expect(localStorage.getItem("tinkazo.pago-saldo.orden-2")).toBe(hasta);
  });
});

describe("cerrar desde la página del celular", () => {
  const OTRA = "tinkazo.pollar.ocupada.otra";
  beforeEach(() => void vi.stubEnv("VITE_INGRESO_PROPIO", "1"));

  it.each([["sorteando o pagando", ""], ["con una lista sellada", "reposo:"]])("con otra pestaña %s con la cuenta, no le borra la sesión: la suelta acá, y entrar dice que espere hasta que termine", async (_, tipo) => {
    const b = await billeteraConLaCuenta(pollarWallet);
    localStorage.setItem(OTRA, tipo + String(Date.now()));
    await b.cerrarSinCortar();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
    expect(h.llamadas).not.toContain("logout");
    expect(b.address).toBeNull();
    await expect(b.connect()).rejects.toThrow(ENTRADA_ESPERA_UN_SALIR);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
    // La otra terminó: lo guardado se borra y ya se puede entrar.
    localStorage.removeItem(OTRA);
    expect(guardado.esperaUnSalir()).toBe(false);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    await guardado.cumplirElSalirCuandoSePueda();
  });

  it("con el cliente ya soltado, como después de anotarse, también la suelta: entrar no devuelve la cuenta de antes", async () => {
    const b = await billeteraConLaCuenta(pollarWallet);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    expect(b.soltarElCliente()).toBe(true);
    expect(b.address).toBe(P);
    localStorage.setItem(OTRA, String(Date.now()));
    await b.cerrarSinCortar();
    expect(b.address).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
    // La marca de que este navegador se sumó queda para el cierre que viene después.
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-ana");
    await expect(b.connect()).rejects.toThrow(ENTRADA_ESPERA_UN_SALIR);
    localStorage.removeItem(OTRA);
    expect(guardado.esperaUnSalir()).toBe(false);
    await guardado.cumplirElSalirCuandoSePueda();
  });

  it("sin otra pestaña ocupada, la cierra en el acto como siempre", async () => {
    const b = await billeteraConLaCuenta(pollarWallet);
    await b.cerrarSinCortar();
    expect(h.llamadas).toContain("logout");
    expect(b.address).toBeNull();
    expect(guardado.salirPendiente()).toEqual([]);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
  });

  it("sin otra pestaña ocupada y con el cliente ya soltado, tampoco queda guardada: el Entrar siguiente no la retoma", async () => {
    const b = await billeteraConLaCuenta(pollarWallet);
    expect(b.soltarElCliente()).toBe(true);
    await b.cerrarSinCortar();
    expect(b.address).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(guardado.sesionesQueSeCerraron()).toEqual(["de-ana"]);
    // Al proveedor se le avisa igual, con un cliente aparte.
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
  });

  it("un Salir posterior de la misma persona manda sobre ese cambio de cuenta, y el de otra persona no", async () => {
    for (const [quien, sigue] of [["ana", []], ["beto", ["de-ana"]]] as const) {
      localStorage.clear();
      const b = await billeteraConLaCuenta(pollarWallet);
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana", userId: "ana" }));
      // Cerrar le pide al kit que salga, y el kit borra la fila que dice de quién era.
      h.impl.logout = async () => localStorage.removeItem(FILA_DEL_KIT);
      await b.cerrarSinCortar();
      const cambio = (): unknown => (JSON.parse(localStorage.getItem(guardado.SE_CERRO_EL_PROVEEDOR) ?? "{}") as { cambio?: unknown }).cambio ?? [];
      expect(cambio()).toEqual(["de-ana"]);
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "la-nueva", userId: quien }));
      guardado.cerrarElProveedorDeEsteNavegador();
      expect(cambio(), quien).toEqual(sigue);
    }
  });

  it("la sesión de quien entró en otra pestaña mientras esta cerraba queda", async () => {
    const b = await billeteraConLaCuenta(pollarWallet);
    const contesta = logoutQueEspera();
    const cierra = b.cerrarSinCortar();
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    contesta();
    await cierra;
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_BETO);
  });
});

describe("nada espera al cierre de antes", () => {
  it("tocar Elegir mi cuenta de Google justo después de Salir abre la ventana en el mismo toque", async () => {
    const b = await billeteraConLaCuenta();
    // El aviso al proveedor de la cuenta de Ana no contesta nunca.
    h.impl.logout = () => new Promise<void>(() => undefined);
    void salir(b);
    const abiertas: string[] = [];
    vi.stubGlobal("window", {
      open: (url: string) => {
        abiertas.push(url);
        return { closed: false, opener: null, location: { href: url }, close: () => undefined };
      },
      setTimeout,
      clearTimeout,
      setInterval: () => 0,
      clearInterval: () => undefined,
    });
    const p = await prototipo();
    // Como el kit: `login` llama enseguida al abridor de la ventana que se le dio.
    p.login = function (this: unknown) {
      void (h.config as { openAuthUrl: (c: unknown) => unknown }).openAuthUrl({ provider: "google", getUrl: async () => "https://pollar.example/auth", redirectUri: "https://tinkazo.app", signal: new AbortController().signal });
    };
    p.cancelLogin = () => undefined;
    // Beto toca Elegir mi cuenta de Google: la ventana se abre sin esperar a que el proveedor conteste el cierre de antes.
    expect(await oColgada(b.connect())).toBe(P);
    expect(abiertas).toEqual(["about:blank"]);
    // Con un cliente nuevo, no con el que se estaba cerrando.
    expect(dePagina()).toBe(2);
  });

  it("retomar no espera al cierre de antes", async () => {
    const b = await billeteraConLaCuenta();
    h.impl.logout = () => new Promise<void>(() => undefined);
    void salir(b);
    // Mientras tanto Beto entró con su correo en otra pestaña.
    localStorage.setItem(INTENCION, "email");
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    expect(await oColgada(b.restore({ ventanaMs: 50 }))).toBe(P);
    expect(dePagina()).toBe(2);
  });

  it("entrar con el correo no espera al cierre de antes", async () => {
    const b = await billeteraConLaCuenta();
    h.impl.logout = () => new Promise<void>(() => undefined);
    void salir(b);
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    p.verifyEmailCode = () => emitirSesion(h, { paso: "authenticated" });
    h.paso = "idle";
    expect(await oColgada(b.sendEmailCode("beto@example.org"))).toBeUndefined();
    expect(await oColgada(b.verifyEmailCode("123456"))).toBe(P);
    expect(b.address).toBe(P);
    expect(localStorage.getItem(INTENCION)).toBe("email");
    expect(dePagina()).toBe(2);
  });
});

describe("el cierre nunca borra lo de quien entró después", () => {
  it("un cierre lento en esta pestaña no borra la sesión que Beto guardó en otra", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = logoutQueEspera();
    const cierre = salir(b);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    // Beto entra con su correo en otra pestaña mientras el proveedor no contesta el cierre de la cuenta de Ana.
    localStorage.setItem(INTENCION, "email");
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    contestar();
    await cierre;
    expect(localStorage.getItem(INTENCION)).toBe("email");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_BETO);
  });

  it("una entrada nueva en esta misma pestaña mientras se cierra la de antes no se pierde cuando el cierre termina", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = logoutQueEspera();
    const cierre = salir(b);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    const p = await prototipo();
    p.verifyEmailCode = () => undefined;
    expect(await oColgada(b.verifyEmailCode("123456"))).toBe(P);
    contestar();
    await cierre;
    expect(b.address).toBe(P);
    expect(localStorage.getItem(INTENCION)).toBe("email");
  });

  it("el cliente que se cierra se suelta en el acto, antes de cualquier espera: ya no renueva ni vuelve a guardar la sesión cerrada", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = logoutQueEspera();
    const cierre = salir(b);
    // En el mismo toque, sin esperar al proveedor: el kit descarta lo que un cliente soltado quiera guardar.
    expect(h.llamadas).toContain("destroy");
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    expect(h.llamadas.indexOf("destroy")).toBeLessThan(h.llamadas.indexOf("logout"));
    contestar();
    await cierre;
  });
});

describe("un pago con la cuenta en curso al salir", () => {
  /** El candado entre pestañas, que la prueba suelta cuando quiere: mientras no lo suelta, el pago sigue en curso. */
  function candadoQueSeSuelta(): () => void {
    let soltar: () => void = () => undefined;
    const suelto = new Promise<void>((r) => (soltar = r));
    vi.stubGlobal("navigator", { locks: { request: (_: string, f: () => Promise<unknown>) => suelto.then(f) } });
    return soltar;
  }

  it("el aviso al proveedor espera a que el pago termine", async () => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    const soltarElCandado = candadoQueSeSuelta();
    const b = await billeteraConLaCuenta();
    let pagoTermino = false;
    let terminadoAlCerrar: boolean | null = null;
    h.impl.logout = () => {
      terminadoAlCerrar = pagoTermino;
    };
    const pago = b.retirar("lo-armado", { destino: P, sale: 1n, nota: { tipo: "ninguna" } });
    void pago.then(() => (pagoTermino = true));
    const cierre = salir(b, 5_000);
    soltarElCandado();
    await pago;
    await cierre;
    expect(terminadoAlCerrar).toBe(true);
  });

  it("si el pago no termina, el cierre sigue al tope", async () => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    candadoQueSeSuelta();
    const b = await billeteraConLaCuenta();
    void b.retirar("lo-armado", { destino: P, sale: 1n, nota: { tipo: "ninguna" } });
    expect(await oColgada(salir(b, 30))).toBe(false);
    expect(h.llamadas).toContain("logout");
  });
});

describe("Salir en otra pestaña", () => {
  it("la cuenta abierta en memoria se suelta sin red: ni avisa al proveedor ni toca lo guardado", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    // Lo guardado ya puede ser de quien entró después.
    localStorage.setItem(INTENCION, "email");
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
    expect(h.llamadas).toContain("destroy");
    expect(h.llamadas).not.toContain("logout");
    expect(h.llamadas).not.toContain("devices");
    expect(localStorage.getItem(INTENCION)).toBe("email");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_BETO);
    // La marca de que este navegador se sumó a esa sesión ya no sirve: quien lo saca es la pestaña de Salir, con la suya. Si quedara,
    // un cierre de sesión después sacaría este navegador de la cuenta de otra persona.
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
    expect(h.llamadas).not.toContain("revokeDevice");
  });

  it("la marca de que este navegador se sumó a otra sesión queda", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-beto");
    b.soltarLaCuenta(["de-ana"], null);
    expect(b.address).toBeNull();
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-beto");
  });

  it("si el kit perdió el número de la sesión pero la cuenta sigue, y esa sesión no se cerró, no se suelta", async () => {
    const b = await billeteraConLaCuenta();
    // La renovación venció por tiempo: el kit sigue con la cuenta, sin número en su estado.
    h.idDeSesion = null;
    expect(b.soltarLaCuenta(["de-otra-persona"], null)).toBeNull();
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
  });

  it("sin ninguna sesión cerrada no suelta nada", async () => {
    const b = await billeteraConLaCuenta();
    h.idDeSesion = null;
    expect(b.soltarLaCuenta([], null)).toBeNull();
    expect(b.address).toBe(P);
  });
});

describe("una sesión cerrada nunca se retoma", () => {
  it("si una página vuelve a escribir la sesión que Salir cerró, retomar la borra y no la usa", async () => {
    localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    // Una página que volvió con Atrás renovó la sesión de Ana y la volvió a guardar.
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    h.idDeSesion = "de-ana";
    const b = billeteraNueva();
    expect(await b.restore({ ventanaMs: 50 })).toBeNull();
    expect(b.address).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
  });

  it("y si el kit la retomó igual, al terminar de retomar se suelta y se borra", async () => {
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    h.idDeSesion = "de-ana";
    const b = billeteraNueva();
    let listo: () => void = () => undefined;
    h.impl.ready = () => new Promise<void>((r) => (listo = r));
    const retoma = b.restore({ ventanaMs: 5_000 });
    await vi.waitFor(() => expect(h.llamadas).toContain("ready"));
    // En otra pestaña se tocó Salir mientras tanto, y otra página volvió a escribir la fila.
    localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    listo();
    expect(await oColgada(retoma)).toBeNull();
    expect(b.address).toBeNull();
    expect(h.llamadas).toContain("destroy");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
  });

  it("la suelta de siempre del cliente en medio de una retoma no se toma como Salir: la cuenta vuelve", async () => {
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    h.idDeSesion = "de-ana";
    const b = billeteraNueva();
    let listo: () => void = () => undefined;
    h.impl.ready = () => new Promise<void>((r) => (listo = r));
    const retoma = b.restore({ ventanaMs: 5_000 });
    await vi.waitFor(() => expect(h.llamadas).toContain("ready"));
    b.soltarElCliente();
    listo();
    expect(await oColgada(retoma)).toBe(P);
  });
});

describe("las páginas sin la herramienta", () => {
  it("al volver sueltan la cuenta si su sesión es una de las que Salir cerró, y si no, la dejan", async () => {
    h.idDeSesion = "de-ana";
    await billeteraConLaCuenta(pollarWallet);
    soltarLaQueSeCerro();
    expect(pollarWallet.address).toBe(P);
    localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    soltarLaQueSeCerro();
    expect(pollarWallet.address).toBeNull();
    expect(h.llamadas).toContain("destroy");
    expect(h.llamadas).not.toContain("logout");
  });
});

describe("la marca de que este navegador se sumó es de una sesión", () => {
  it("Salir de otra cuenta en la pestaña no saca este navegador de esa cuenta por una marca de antes", async () => {
    // Ana se sumó en esta pestaña, y su Salir pasó sin la cuenta abierta en la página: la marca quedó.
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    // Después entró Beto en esta pestaña.
    h.idDeSesion = "de-beto";
    const b = await billeteraConLaCuenta();
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    await salir(b);
    expect(h.llamadas).not.toContain("revokeDevice");
    expect(h.llamadas).toContain("logout");
    // La marca es de la cuenta de Ana: esta pestaña no la sacó de ahí, así que no la borra.
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-ana");
  });

  it("Salir sin la cuenta abierta en la página saca este navegador de la cuenta en la que se sumó y borra la marca", async () => {
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    await cerrarSesionesBorradas(guardado.borrarLoDelProveedorGuardado());
    expect(h.argumentos.revokeDevice).toEqual([["este", { force: true }]]);
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
  });
});

describe("sumar este navegador en medio del cierre", () => {
  /** Una confirmación de este navegador que no termina hasta que la prueba la suelta, con lo que contesta el kit. */
  function confirmacionQueEspera(): (quedo: boolean) => void {
    let soltar: (quedo: boolean) => void = () => undefined;
    h.impl["recovery.recoverWithEmailCode"] = () =>
      new Promise((r) => (soltar = (quedo) => r({ required: true, configured: true, devices: quedo ? [{ publicKey: "02llave-de-este-navegador" }] : [] })));
    return (quedo) => soltar(quedo);
  }

  it("la marca de que este navegador se sumó se borra al soltar, en el acto, aunque haya una confirmación en curso", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const contestar = confirmacionQueEspera();
    void b.confirmarCodigoParaEsteAparato("123456").catch(() => undefined);
    await vi.waitFor(() => expect(h.llamadas).toContain("recovery.recoverWithEmailCode"));
    const cierre = salir(b, 5_000);
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
    contestar(false);
    expect(await cierre).toBe(false);
    // Se había sumado antes: lo saca igual.
    expect(h.llamadas).toContain("devices");
  });

  it("el cierre de antes no borra la marca que dejó quien entró después en esta pestaña", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = confirmacionQueEspera();
    void b.confirmarCodigoParaEsteAparato("123456").catch(() => undefined);
    await vi.waitFor(() => expect(h.llamadas).toContain("recovery.recoverWithEmailCode"));
    const cierre = salir(b, 5_000);
    // Beto entra en esta pestaña y suma este navegador a su cuenta mientras la confirmación de Ana sigue en el aire.
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-beto");
    contestar(false);
    await cierre;
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-beto");
  });

  it("si la confirmación en curso sumó este navegador a la cuenta que salió, el cierre lo saca", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = confirmacionQueEspera();
    void b.confirmarCodigoParaEsteAparato("123456").catch(() => undefined);
    await vi.waitFor(() => expect(h.llamadas).toContain("recovery.recoverWithEmailCode"));
    const cierre = salir(b, 5_000);
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    contestar(true);
    expect(await cierre).toBe(false);
    expect(h.argumentos.revokeDevice).toEqual([["este", { force: true }]]);
    // Y no queda la marca de esa cuenta en la pestaña, para quien entre después.
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
  });

  it("cerrar sesión justo después de soltar no arma otro cliente ni espera la confirmación de antes", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    confirmacionQueEspera();
    void b.confirmarCodigoParaEsteAparato("123456").catch(() => undefined);
    await vi.waitFor(() => expect(h.llamadas).toContain("recovery.recoverWithEmailCode"));
    void salir(b, 5_000);
    expect(await oColgada(b.disconnect())).toBeUndefined();
    expect(dePagina()).toBe(1);
    expect(b.ultimoCierreDejoNavegador).toBe(false);
  });
});

describe("Salir en otra pestaña, con algo en curso", () => {
  it("con un pago en curso no suelta nada: dice cuándo termina, y entonces la suelta", async () => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    let soltarElCandado: () => void = () => undefined;
    const suelto = new Promise<void>((r) => (soltarElCandado = r));
    vi.stubGlobal("navigator", { locks: { request: (_: string, f: () => Promise<unknown>) => suelto.then(f) } });
    const b = await billeteraConLaCuenta();
    const pago = b.retirar("lo-armado", { destino: P, sale: 1n, nota: { tipo: "ninguna" } });
    const ocupada = b.soltarLaCuenta(["de-ana"], null);
    expect(ocupada && "termina" in ocupada).toBe(true);
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
    soltarElCandado();
    await pago;
    if (ocupada && "termina" in ocupada) await ocupada.termina;
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
  });

  it("con una activación en curso tampoco: ni la abandona ni suelta la cuenta", async () => {
    // El candado entre pestañas no se suelta: la activación queda en curso.
    vi.stubGlobal("navigator", { locks: { request: () => new Promise(() => undefined) } });
    const b = await billeteraConLaCuenta();
    void b.activarCuenta().catch(() => undefined);
    const r = b.soltarLaCuenta(["de-ana"], null);
    expect(r && "termina" in r).toBe(true);
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
  });

  it("si la sesión que tiene no es una de las que se cerraron, es de quien entró después y no se suelta", async () => {
    h.idDeSesion = "de-beto";
    const b = await billeteraConLaCuenta();
    expect(b.soltarLaCuenta(["de-ana"], null)).toBeNull();
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
  });

  it("si la persona entró de nuevo con la misma cuenta y el kit de esta pestaña retomó esa sesión nueva, no se suelta", async () => {
    h.idDeSesion = "de-ana";
    const b = await billeteraConLaCuenta();
    // Salir en otra pestaña cerró la sesión de Ana. Mientras esta esperaba (en el sorteo, o congelada), Ana entró de nuevo allá y el
    // kit de esta pestaña retomó la sesión nueva por su cuenta, sin que la billetera se entere.
    h.idDeSesion = "de-ana-otra-vez";
    expect(b.soltarLaCuenta(["de-ana"], null)).toBeNull();
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
  });

  it("si el kit de esta pestaña retomó la sesión de otra cuenta, la de la página se suelta", async () => {
    const b = await billeteraConLaCuenta();
    h.idDeSesion = "de-beto";
    h.billetera = { address: "GBETOABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS", provisioning: "READY", existsOnStellar: true };
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
  });

  it("si el kit de esta pestaña ya soltó la sesión y la página sigue con la cuenta, se suelta", async () => {
    const b = await billeteraConLaCuenta();
    h.idDeSesion = null;
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
  });

  it("si el kit de esta pestaña volvió a guardar la sesión cerrada antes de soltarse, se borra, y la de quien entró después queda", async () => {
    h.idDeSesion = "de-ana";
    const b = await billeteraConLaCuenta();
    localStorage.setItem("pollar:otrared:session", DE_BETO);
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(localStorage.getItem("pollar:otrared:session")).toBe(DE_BETO);
    expect(h.llamadas).not.toContain("logout");
  });

  it("un cliente sin cuenta armado después de Salir tampoco se suelta", async () => {
    const b = billeteraNueva();
    // Lo arma, por ejemplo, el ingreso con el correo de quien viene después.
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    h.paso = "idle";
    expect(await oColgada(b.sendEmailCode("beto@example.org"))).toBeUndefined();
    expect(h.construidos).toBe(1);
    expect(b.soltarLaCuenta(["de-ana"], null)).toBeNull();
    expect(h.llamadas).not.toContain("destroy");
  });

  it("si tiene una de las sesiones que se cerraron, se suelta", async () => {
    h.idDeSesion = "de-ana";
    const b = await billeteraConLaCuenta();
    const soltada = b.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
  });
});

describe("lo que hace Salir en el almacén (`pollar-guardado.ts`)", () => {
  it("borra en el acto lo del proveedor en las dos redes y dice qué sesiones borró", () => {
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    localStorage.setItem("pollar:huella:walletType", "internal");
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem("tinkazo.pollar.intent", "1");
    localStorage.setItem("pollar:otrared:session", JSON.stringify({ clientSessionId: "de-ana-en-prueba" }));
    localStorage.setItem("pollar:otrared:walletType", "internal");
    localStorage.setItem(MARCA_DEL_RETIRO, "9999999999");
    // Dice qué sesiones borró y lo que decían, para el aviso al proveedor.
    expect(guardado.borrarLoDelProveedorGuardado().map((p) => [p.id, p.clave, p.fila])).toEqual(
      expect.arrayContaining([
        ["de-ana", FILA_DEL_KIT, DE_ANA],
        ["de-ana-en-prueba", "pollar:otrared:session", JSON.stringify({ clientSessionId: "de-ana-en-prueba" })],
      ]),
    );
    for (const clave of [INTENCION, FILA_DEL_KIT, "pollar:huella:walletType", "tinkazo.pollar.intent.testnet", "tinkazo.pollar.intent", "pollar:otrared:session", "pollar:otrared:walletType"]) {
      expect(localStorage.getItem(clave)).toBeNull();
    }
    expect(localStorage.getItem(MARCA_DEL_RETIRO)).toBe("9999999999");
  });

  it("no deja ninguna copia de la sesión borrada en el navegador, ni mientras el proveedor no contesta", async () => {
    const CON_TOKEN = JSON.stringify({ clientSessionId: "de-ana", token: { accessToken: "token-de-ana", refreshToken: "renueva-ana" } });
    const b = await billeteraConLaCuenta();
    localStorage.setItem(FILA_DEL_KIT, CON_TOKEN);
    localStorage.setItem("pollar:otrared:session", JSON.stringify({ clientSessionId: "de-ana-en-prueba", token: { accessToken: "token-de-prueba" } }));
    const contestar = logoutQueEspera();
    const cierre = salir(b);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    const todo = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i) ?? "") ?? "").join("\n");
    expect(todo).not.toContain("token-de-ana");
    expect(todo).not.toContain("renueva-ana");
    expect(todo).not.toContain("token-de-prueba");
    contestar();
    await cierre;
  });

  it("un segundo Salir suma sus sesiones a las del primero, para la pestaña que vuelve después de los dos", () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    guardado.cerrarElProveedorDeEsteNavegador();
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    guardado.cerrarElProveedorDeEsteNavegador();
    expect(guardado.sesionesQueSeCerraron().sort()).toEqual(["de-ana", "de-beto"]);
  });

  it("en una compu de un evento, después de cien Salir la primera sesión sigue cerrada", () => {
    for (let i = 0; i < 100; i++) {
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: `sesion-${i}` }));
      guardado.cerrarElProveedorDeEsteNavegador();
    }
    expect(guardado.sesionesQueSeCerraron()).toContain("sesion-0");
    expect(guardado.sesionesQueSeCerraron()).toContain("sesion-99");
  });

  it("la lista de sesiones cerradas no vence con el tiempo y guarda solo las últimas", () => {
    const viejas = Array.from({ length: guardado.SESIONES_QUE_SE_RECUERDAN }, (_, i) => `vieja-${i}`);
    localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: 0, sesiones: viejas }));
    expect(guardado.sesionesQueSeCerraron()).toHaveLength(guardado.SESIONES_QUE_SE_RECUERDAN);
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    guardado.cerrarElProveedorDeEsteNavegador();
    const ahora = guardado.sesionesQueSeCerraron();
    expect(ahora).toHaveLength(guardado.SESIONES_QUE_SE_RECUERDAN);
    expect(ahora.at(-1)).toBe("de-beto");
    expect(ahora).not.toContain("vieja-0");
  });

  it("Salir en esta página suelta la cuenta que tiene abierta la billetera de la página", async () => {
    await billeteraConLaCuenta(pollarWallet);
    expect(await guardado.cerrarElProveedorDeEsteNavegador()?.cierre).toBe(false);
    expect(pollarWallet.address).toBeNull();
    expect(h.llamadas).toContain("logout");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
  });

  it("con setItem que falla y getItem que anda, cierra igual la cuenta abierta en la página", async () => {
    await billeteraConLaCuenta(pollarWallet);
    const almacen = localStorage;
    vi.stubGlobal("localStorage", {
      ...almacen,
      get length() {
        return almacen.length;
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(await guardado.cerrarElProveedorDeEsteNavegador()?.cierre).toBe(false);
    expect(pollarWallet.address).toBeNull();
    expect(h.llamadas).toContain("logout");
    expect(almacen.getItem(FILA_DEL_KIT)).toBeNull();
  });

  it("avisa a las otras pestañas qué sesiones se cerraron, y queda para la que vuelve después", async () => {
    const vistos: Array<string | null> = [];
    const almacen = localStorage;
    vi.stubGlobal("localStorage", {
      ...almacen,
      get length() {
        return almacen.length;
      },
      setItem: (k: string, v: string) => {
        if (k === guardado.SE_CERRO_EL_PROVEEDOR) vistos.push(v);
        almacen.setItem(k, v);
      },
    });
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    guardado.cerrarElProveedorDeEsteNavegador();
    expect(vistos).toHaveLength(1);
    expect(guardado.sesionesQueSeCerraron()).toEqual(["de-ana"]);
    expect(almacen.getItem(guardado.SE_CERRO_EL_PROVEEDOR)).toBe(vistos[0]);
  });
});

describe("Salir no deja la dirección de la cuenta soltada", () => {
  it("una retoma en vuelo cuando se toca Salir no vuelve a poner la dirección", async () => {
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    let listo: () => void = () => undefined;
    h.impl.ready = () => new Promise<void>((r) => (listo = r));
    const b = billeteraNueva();
    const retoma = b.restore({ ventanaMs: 5_000 });
    await vi.waitFor(() => expect(h.llamadas).toContain("ready"));
    void salir(b);
    listo();
    expect(await oColgada(retoma)).toBeNull();
    expect(b.address).toBeNull();
  });

  it("un código de correo que se verifica cuando se toca Salir no vuelve a poner la dirección", async () => {
    const b = billeteraNueva();
    const p = await prototipo();
    let pedido = false;
    p.verifyEmailCode = () => void (pedido = true);
    // Todavía sin cuenta: llega cuando el kit termina de verificar el código.
    const cuenta = h.billetera;
    h.billetera = null;
    h.paso = "entering_code";
    const fallo = b.verifyEmailCode("123456").then(
      () => "entró",
      (e: unknown) => (e instanceof Error ? e.message : "falló"),
    );
    await vi.waitFor(() => expect(pedido).toBe(true));
    void b.soltarLaCuenta([], []);
    h.billetera = cuenta;
    emitirSesion(h, { paso: "authenticated" });
    expect(await oColgada(fallo)).toBe("account-wait-cancelled");
    expect(b.address).toBeNull();
  });
});

describe("sacar este navegador de la cuenta al salir", () => {
  it("si no se sumó en esta pestaña, no lo saca aunque esté entre los aparatos de la cuenta: puede ser el único de la persona", async () => {
    const b = await billeteraConLaCuenta();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    expect(await salir(b)).toBe(false);
    expect(h.llamadas).toContain("logout");
    expect(h.llamadas).not.toContain("devices");
    expect(h.llamadas).not.toContain("revokeDevice");
  });

  it("si se sumó en esta pestaña y la cuenta no tiene ningún navegador, no lee la llave de este", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    expect(await salir(b)).toBe(false);
    expect(h.llamadas).toContain("devices");
    expect(h.llamadas).not.toContain("publicKeyHex");
    expect(h.llamadas).not.toContain("revokeDevice");
  });

  it("si alguien entra mientras el cierre busca este navegador entre los de la cuenta, no lo saca", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.impl.devices = () => {
      // Ana entra de nuevo en otra pestaña mientras el proveedor contesta.
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana-otra-vez" }));
      return { devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] };
    };
    expect(await salir(b)).toBe(true);
    expect(h.llamadas).toContain("devices");
    expect(h.llamadas).not.toContain("revokeDevice");
    expect(h.llamadas).toContain("logout");
  });

  it("si alguien entró en este navegador antes de que el cierre llegue a sacarlo, no lo saca: la llave es la misma para quien entró", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    const cierre = salir(b);
    // Ana entra de nuevo en otra pestaña, enseguida.
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana-otra-vez" }));
    // Quedó en la cuenta: la página lo dice, salvo que alguien esté adentro en ella.
    expect(await cierre).toBe(true);
    expect(h.llamadas).not.toContain("revokeDevice");
    expect(h.llamadas).toContain("logout");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(JSON.stringify({ clientSessionId: "de-ana-otra-vez" }));
  });
});

describe("las otras sesiones que Salir borró", () => {
  it("las de la otra red se le avisan al proveedor por detrás, y de ellas nunca se saca este navegador", async () => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_testnet_prueba");
    h.huellas = { pub_testnet_prueba: "otrared" };
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    localStorage.setItem("pollar:otrared:session", JSON.stringify({ clientSessionId: "de-beto-en-prueba" }));
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    expect(await salir(b)).toBe(false);
    // Las dos sesiones cerradas, y este navegador sacado solo de la cuenta que la página tenía abierta.
    expect(h.argumentos.logout).toHaveLength(2);
    expect(h.argumentos.revokeDevice).toEqual([["este", { force: true }]]);
  });

  it("sin la cuenta abierta en la página, se avisan con un cliente aparte que no toca lo guardado ni saca ningún aparato", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const borradas = guardado.borrarLoDelProveedorGuardado();
    // Mientras tanto Beto entró en este navegador.
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    await oColgada(cerrarSesionesBorradas(borradas));
    expect((h.config as { storage?: unknown } | null)?.storage).toBeDefined();
    expect(h.llamadas).toContain("logout");
    expect(h.llamadas).toContain("destroy");
    expect(h.llamadas).not.toContain("revokeDevice");
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_BETO);
  });

  it("Salir sin la cuenta abierta en la página les avisa igual, por detrás", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    expect(guardado.cerrarElProveedorDeEsteNavegador()).toBeNull();
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    expect(h.llamadas).not.toContain("revokeDevice");
  });

  it("si el cliente aparte no retoma esa sesión (venció), no le avisa nada al proveedor", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.ready = () => Promise.reject(new Error("sesión vencida"));
    await oColgada(cerrarSesionesBorradas(borradas));
    expect(h.llamadas).not.toContain("logout");
    expect(h.llamadas).not.toContain("devices");
    expect(h.llamadas).toContain("destroy");
  });

  it("sin nada que avisar no arma ningún cliente", async () => {
    await cerrarSesionesBorradas([]);
    expect(h.construidos).toBe(0);
  });

  it("si mientras se cerraba quien entró sumó este navegador a su cuenta, esa marca queda", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.devices = () => ({ devices: [] });
    const contestar = logoutQueEspera();
    const cierre = cerrarSesionesBorradas(borradas);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    // Beto entró en esta pestaña y sumó este navegador a su cuenta antes de que el proveedor contestara.
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-beto");
    contestar();
    expect(await oColgada(cierre)).toBeUndefined();
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-beto");
  });

  it("borran también la llave con que este navegador firmaba los pedidos, si nadie entró después", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    await oColgada(cerrarSesionesBorradas(guardado.borrarLoDelProveedorGuardado()));
    expect(h.llamadas).toContain("logout");
    expect(h.llavesBorradas).toBe(1);
  });

  it("si alguien entró después, esa llave es la suya y queda", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const borradas = guardado.borrarLoDelProveedorGuardado();
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    await oColgada(cerrarSesionesBorradas(borradas));
    expect(h.llamadas).toContain("logout");
    expect(h.llavesBorradas).toBe(0);
  });

  it("si alguien está entrando en esta página, todavía sin nada guardado, ni borran la llave ni sacan este navegador", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    // Beto pidió su código en esta pestaña: el cliente ya está armado y el proveedor todavía no contestó.
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    h.paso = "idle";
    try {
      expect(await oColgada(pollarWallet.sendEmailCode("beto@example.org"))).toBeUndefined();
      expect(guardado.haySesionDelKitGuardada()).toBe(false);
      await oColgada(cerrarSesionesBorradas(borradas));
      expect(h.llavesBorradas).toBe(0);
      expect(h.llamadas).not.toContain("revokeDevice");
      // Este navegador quedó en la cuenta de Ana: su marca también, para el próximo cierre.
      expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-ana");
    } finally {
      await pollarWallet.disconnect();
    }
  });

  it.each([
    ["alguien está entrando en otra pestaña, todavía sin nada guardado", () => `entrando:${Date.now()}`],
    ["otra pestaña conserva la cuenta para terminar su sorteo", () => `aparte:${Date.now()}:de-ana`],
  ])("si %s, tampoco: firma sus pedidos con la misma llave", async (_que, marca) => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    localStorage.setItem("tinkazo.pollar.ocupada.otra", marca());
    try {
      await oColgada(cerrarSesionesBorradas(borradas));
      expect(h.llamadas).toContain("logout");
      expect(h.llavesBorradas).toBe(0);
      expect(h.llamadas).not.toContain("revokeDevice");
    } finally {
      localStorage.removeItem("tinkazo.pollar.ocupada.otra");
    }
  });

  it("pedir el código en una pestaña lo dice en su marca, y se va cuando ya no hay nadie entrando", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const marcas = (): string[] => marcasOcupadas().map((k) => localStorage.getItem(k) ?? "");
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    h.paso = "idle";
    h.idDeSesion = null;
    try {
      const entrando = pollarWallet.sendEmailCode("beto@example.org");
      expect(marcas()).toHaveLength(1);
      expect(marcas()[0]).toMatch(/^entrando:\d+$/);
      await oColgada(entrando);
      // Mientras escribe el código, sigue.
      expect(marcas()).toHaveLength(1);
    } finally {
      await pollarWallet.disconnect();
    }
    const { latirLaMarca } = await import("./pollar-ocupada");
    latirLaMarca();
    expect(marcas()).toHaveLength(0);
  });

  it("una pestaña olvidada esperando el código deja de decirlo a los 10 minutos, y lo vuelve a decir si escriben el código", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const marcas = (): string[] => marcasOcupadas().map((k) => localStorage.getItem(k) ?? "");
    const { latirLaMarca } = await import("./pollar-ocupada");
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    p.verifyEmailCode = () => undefined;
    h.paso = "idle";
    h.idDeSesion = null;
    const deVerdad = Date.now.bind(Date);
    let corrido = 0;
    const reloj = vi.spyOn(Date, "now").mockImplementation(() => deVerdad() + corrido);
    try {
      await oColgada(pollarWallet.sendEmailCode("beto@example.org"));
      corrido = ESPERA_DEL_CODIGO_MS - 60_000;
      latirLaMarca();
      expect(marcas()[0]).toMatch(/^entrando:/);
      corrido = ESPERA_DEL_CODIGO_MS + 60_000;
      latirLaMarca();
      expect(marcas()).toEqual([]);
      void pollarWallet.verifyEmailCode("123456").catch(() => undefined);
      expect(marcas()[0]).toMatch(/^entrando:/);
    } finally {
      reloj.mockRestore();
      await pollarWallet.disconnect();
      latirLaMarca();
    }
  });

  it("y si toca entrar mientras el proveedor contesta, tampoco, aunque su cliente no esté armado", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const borradas = guardado.borrarLoDelProveedorGuardado();
    const contestar = logoutQueEspera();
    const cierre = cerrarSesionesBorradas(borradas);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    // El proveedor contesta en el mismo momento en que Beto pide su código: el cliente de la página recién se está armando.
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    h.paso = "idle";
    try {
      const entrando = pollarWallet.sendEmailCode("beto@example.org");
      contestar();
      await oColgada(cierre);
      expect(h.llavesBorradas).toBe(0);
      expect(await oColgada(entrando)).toBeUndefined();
    } finally {
      delete h.impl.logout;
      await pollarWallet.disconnect();
    }
  });
});

describe("un cliente armado sin nadie adentro", () => {
  /** La página armó su cliente para mirar la cuenta, y nadie entró. */
  async function clienteArmado(): Promise<() => void> {
    h.paso = "idle";
    h.idDeSesion = null;
    h.billetera = null;
    const soltar = pollarWallet.alCambiarLaCuenta(() => undefined);
    await vi.waitFor(() => expect(h.oyentes.cofirma.size).toBe(1));
    return soltar;
  }

  it.each([
    ["sin haber tocado Entrar", "idle"],
    ["después de una entrada con Google que falló", "error"],
  ])("%s, el cierre borra la llave y saca este navegador igual", async (_que, paso) => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    const soltar = await clienteArmado();
    h.paso = paso;
    try {
      await oColgada(cerrarSesionesBorradas(borradas));
      expect(h.llamadas).toContain("revokeDevice");
      expect(h.llavesBorradas).toBe(1);
      expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
    } finally {
      soltar();
      await pollarWallet.disconnect();
    }
  });

  it("con un código equivocado, que se puede volver a escribir, alguien sigue entrando: la llave y el aparato quedan", async () => {
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const borradas = guardado.borrarLoDelProveedorGuardado();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    const soltar = await clienteArmado();
    h.paso = "error";
    // Como el kit: el error del código dice de qué entrada es.
    const p = await prototipo();
    const deSiempre = p.getAuthState;
    p.getAuthState = function (this: unknown) {
      return { ...(deSiempre?.call(this) as object), clientSessionId: "la-entrada-de-beto" };
    };
    try {
      await oColgada(cerrarSesionesBorradas(borradas));
      expect(h.llamadas).toContain("logout");
      expect(h.llavesBorradas).toBe(0);
      expect(h.llamadas).not.toContain("revokeDevice");
    } finally {
      p.getAuthState = deSiempre;
      soltar();
      await pollarWallet.disconnect();
    }
  });
});

describe("la cuenta que se conserva para terminar un sorteo sellado", () => {
  it("se aparta de lo guardado solo si es una de las sesiones de Salir, y nunca con una entrada en curso", async () => {
    const apartados: object[] = [];
    const espia = vi.spyOn(guardado, "apartarElCliente").mockImplementation((c) => void apartados.push(c));
    const b = await billeteraConLaCuenta();
    b.apartarDeLoGuardado(["de-beto"]);
    expect(apartados).toHaveLength(0);
    b.apartarDeLoGuardado(["de-ana"]);
    expect(apartados).toHaveLength(1);
    // La cuenta sigue abierta en la página: el sorteo se guarda con ella.
    expect(b.address).toBe(P);
    expect(b.tieneAbierta(["de-ana"])).toBe(true);
    // Alguien está entrando con ese mismo cliente: lo que entre tiene que quedar guardado.
    const p = await prototipo();
    p.beginEmailLogin = () => undefined;
    void b.sendEmailCode("beto@example.org").catch(() => undefined);
    b.apartarDeLoGuardado(["de-ana"]);
    expect(apartados).toHaveLength(1);
    espia.mockRestore();
  });

  const OTRA = "tinkazo.pollar.ocupada.otra";
  /** La fila de Ana con la que se renueva: cada renovación deja sin valor la anterior. */
  const deAnaCon = (renovacion: string): string => JSON.stringify({ clientSessionId: "de-ana", token: { refreshToken: renovacion } });
  /** Las sesiones que retomaron los clientes aparte que le avisan al proveedor. */
  let retomadas: string[] = [];

  /** La página conserva la cuenta de Ana aparte, su kit la renovó, y otra pestaña borró lo guardado y se cerró. */
  async function apartada(): Promise<void> {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    await billeteraConLaCuenta(pollarWallet);
    retomadas = [];
    vi.spyOn(h.armados, "push").mockImplementation((...armados) => {
      for (const { storage } of armados as Array<{ storage?: { get(k: string): Promise<string | null> } }>) {
        if (!storage) continue;
        const leer = storage.get;
        storage.get = async (k) => {
          const fila = await leer(k);
          if (fila !== null) retomadas.push(fila);
          return fila;
        };
      }
      return Array.prototype.push.apply(h.armados, armados);
    });
    let cliente: { _storage?: { set(k: string, v: string): Promise<void> } } | null = null;
    const apartar = guardado.apartarElCliente;
    const espia = vi.spyOn(guardado, "apartarElCliente").mockImplementation((c) => {
      cliente = c;
      apartar(c);
    });
    pollarWallet.apartarDeLoGuardado(["de-ana"]);
    espia.mockRestore();
    localStorage.removeItem(FILA_DEL_KIT);
    await (cliente as unknown as { _storage: { set(k: string, v: string): Promise<void> } })._storage.set(FILA_DEL_KIT, deAnaCon("r2"));
  }

  it("al soltarla, le avisa ella misma al proveedor con la sesión como quedó: la pestaña de Salir puede haberse cerrado", async () => {
    await apartada();
    const soltada = pollarWallet.soltarLaCuenta(["de-ana"], null);
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    await vi.waitFor(() => expect(h.llavesBorradas).toBe(1));
    expect(h.argumentos.logout).toHaveLength(1);
    expect(h.desdeSoltados).toEqual([]);
    expect(retomadas).toEqual([deAnaCon("r2")]);
    await vi.waitFor(() => expect(marcasOcupadas()).toEqual([]));
  });

  it.each([
    ["la suelta por su cuenta", null],
    ["cumple ella el Salir", [{ id: "de-ana", clave: FILA_DEL_KIT, fila: DE_ANA }]],
  ])("si %s, su marca sigue hasta que el proveedor contesta, aunque el latido la vuelva a escribir", async (_que, borradas) => {
    await apartada();
    const { latirLaMarca } = await import("./pollar-ocupada");
    const contestar = logoutQueEspera();
    try {
      pollarWallet.soltarLaCuenta(["de-ana"], borradas, undefined, { soloSiEsUna: true });
      await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
      latirLaMarca();
      expect(marcasOcupadas().map((k) => localStorage.getItem(k)?.replace(/\d+/, "N"))).toEqual(["aparte:N:de-ana"]);
      contestar();
      await vi.waitFor(() => expect(marcasOcupadas()).toEqual([]));
    } finally {
      contestar();
      delete h.impl.logout;
    }
  });

  it("si otra pestaña todavía la conserva, no la corta: el aviso espera a que esa la suelte, y su marca no la frena", async () => {
    await apartada();
    const { LATIDO_MS, latirLaMarca } = await import("./pollar-ocupada");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    localStorage.setItem(OTRA, `aparte:${Date.now()}:de-ana`);
    latirLaMarca();
    expect(marcasOcupadas()).toHaveLength(2);
    pollarWallet.soltarLaCuenta(["de-ana"], null);
    expect(marcasOcupadas()).toEqual([OTRA]);
    await vi.advanceTimersByTimeAsync(LATIDO_MS);
    expect(h.llamadas).not.toContain("logout");
    localStorage.removeItem(OTRA);
    await vi.advanceTimersByTimeAsync(LATIDO_MS);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
  });

  it("si el Salir lo cumple ella misma, avisa una sola vez y también con la sesión renovada", async () => {
    await apartada();
    const soltada = pollarWallet.soltarLaCuenta(["de-ana"], [{ id: "de-ana", clave: FILA_DEL_KIT, fila: DE_ANA }], undefined, { soloSiEsUna: true });
    expect(soltada && "cierre" in soltada ? await soltada.cierre : null).toBe(false);
    expect(h.argumentos.logout).toHaveLength(1);
    expect(retomadas).toEqual([deAnaCon("r2")]);
  });
});

describe("la llave con que este navegador firma los pedidos", () => {
  it("Salir la borra con el aviso al proveedor, como el cierre de siempre, si nadie entró después", async () => {
    const b = await billeteraConLaCuenta();
    await salir(b);
    expect(h.llamadas).toContain("logout");
    expect(h.llavesBorradas).toBe(1);
  });

  it("si alguien entró mientras se avisaba, la llave queda: es la misma para quien está adentro", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = logoutQueEspera();
    const cierre = salir(b);
    await vi.waitFor(() => expect(h.llamadas).toContain("logout"));
    localStorage.setItem(FILA_DEL_KIT, DE_BETO);
    contestar();
    await oColgada(cierre);
    expect(h.llavesBorradas).toBe(0);
  });
});

describe("Salir de la cuenta del proveedor, fuera de esto", () => {
  it("espera al aviso al proveedor como siempre, sin cortarlo al tope", async () => {
    const b = await billeteraConLaCuenta();
    const contestar = logoutQueEspera();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let termino = false;
    const fuera = b.disconnect().then(() => (termino = true));
    await vi.advanceTimersByTimeAsync(TOPE_SACAR_NAVEGADOR_MS + 1_000);
    expect(h.llamadas).toContain("logout");
    expect(termino).toBe(false);
    contestar();
    await fuera;
    expect(b.address).toBeNull();
  });
});

/** Las marcas de pestaña ocupada que hay en el almacén (`pollar-ocupada.ts`). */
function marcasOcupadas(): string[] {
  const claves: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const clave = localStorage.key(i);
    if (clave?.startsWith("tinkazo.pollar.ocupada.")) claves.push(clave);
  }
  return claves;
}

describe("lo que usa la cuenta deja la marca de pestaña ocupada", () => {
  /** El candado entre pestañas, que la prueba suelta cuando quiere. */
  function candadoQueSeSuelta(): () => void {
    let soltar: () => void = () => undefined;
    const suelto = new Promise<void>((r) => (soltar = r));
    vi.stubGlobal("navigator", { locks: { request: (_: string, f: () => Promise<unknown>) => suelto.then(f) } });
    return soltar;
  }

  it("un pago con la cuenta en curso deja la marca, y al terminar se va", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    const soltarElCandado = candadoQueSeSuelta();
    await billeteraConLaCuenta(pollarWallet);
    try {
      const pago = pollarWallet.retirar("lo-armado", { destino: P, sale: 1n, nota: { tipo: "ninguna" } });
      expect(marcasOcupadas()).toHaveLength(1);
      soltarElCandado();
      await pago;
      expect(marcasOcupadas()).toEqual([]);
    } finally {
      await pollarWallet.disconnect();
    }
  });

  it("una activación de la cuenta en curso también", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.stubGlobal("navigator", { locks: { request: () => new Promise(() => undefined) } });
    await billeteraConLaCuenta(pollarWallet);
    try {
      void pollarWallet.activarCuenta().catch(() => undefined);
      expect(marcasOcupadas()).toHaveLength(1);
    } finally {
      await pollarWallet.disconnect();
    }
  });

  it("y sumar este navegador a la cuenta, hasta que termina", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    let contestar: () => void = () => undefined;
    h.impl["recovery.recoverWithEmailCode"] = () => new Promise((r) => (contestar = () => r({ required: true, configured: true, devices: [] })));
    await billeteraConLaCuenta(pollarWallet);
    try {
      const confirmacion = pollarWallet.confirmarCodigoParaEsteAparato("123456").catch(() => undefined);
      await vi.waitFor(() => expect(h.llamadas).toContain("recovery.recoverWithEmailCode"));
      expect(marcasOcupadas()).toHaveLength(1);
      contestar();
      await confirmacion;
      expect(marcasOcupadas()).toEqual([]);
    } finally {
      await pollarWallet.disconnect();
    }
  });
});

describe("Salir en otra pestaña, con una firma en curso", () => {
  it("no suelta la cuenta en medio de la firma: dice cuándo termina, y la firma sale", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_testnet_prueba");
    h.red.name = "testnet";
    h.red.networkPassphrase = PASSPHRASE_TESTNET;
    h.redDelCliente = "testnet";
    h.idDeSesion = "de-ana";
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const b = billeteraNueva();
    expect(await b.restore({ ventanaMs: 50 })).toBe(P);
    let terminar: () => void = () => undefined;
    h.impl.signTx = () => new Promise((r) => (terminar = () => r({ status: "signed", signedXdr: "FIRMADA" })));
    const firma = b.signUnsponsored("XDR-DEL-SELLO");
    await vi.waitFor(() => expect(h.llamadas).toContain("signTx"));
    const r = b.soltarLaCuenta(["de-ana"], null);
    expect(r !== null && "termina" in r).toBe(true);
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
    terminar();
    await expect(firma).resolves.toBe("FIRMADA");
    await (r as { termina: Promise<void> }).termina;
  });
});

describe("las páginas sin la herramienta, con algo en curso", () => {
  it("si está pagando cuando se cerró su sesión, la suelta cuando el pago termina", async () => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    let soltarElCandado: () => void = () => undefined;
    const suelto = new Promise<void>((r) => (soltarElCandado = r));
    vi.stubGlobal("navigator", { locks: { request: (_: string, f: () => Promise<unknown>) => suelto.then(f) } });
    h.idDeSesion = "de-ana";
    await billeteraConLaCuenta(pollarWallet);
    try {
      const pago = pollarWallet.retirar("lo-armado", { destino: P, sale: 1n, nota: { tipo: "ninguna" } });
      localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
      soltarLaQueSeCerro();
      expect(pollarWallet.address).toBe(P);
      soltarElCandado();
      await pago;
      await vi.waitFor(() => expect(pollarWallet.address).toBeNull());
      expect(h.llamadas).toContain("destroy");
    } finally {
      await pollarWallet.disconnect();
    }
  });
});

describe("cerrar sesión con la marca de que este navegador se sumó en otra sesión", () => {
  it("no saca este navegador de la cuenta de adentro, y la marca se borra", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    // Ana se sumó en esta pestaña en su sesión. Después entró Beto (por ejemplo, con Entrar con otra cuenta).
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.idDeSesion = "de-beto";
    const b = await billeteraConLaCuenta();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    await b.disconnect();
    expect(h.llamadas).not.toContain("revokeDevice");
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBeNull();
    expect(b.ultimoCierreDejoNavegador).toBe(false);
  });

  it("con la marca de su misma sesión, sí lo saca", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    h.idDeSesion = "de-ana";
    const b = await billeteraConLaCuenta();
    h.impl.devices = () => ({ devices: [{ id: "este", publicKey: "02llave-de-este-navegador" }] });
    await b.disconnect();
    expect(h.argumentos.revokeDevice).toEqual([["este", { force: true }]]);
  });
});

describe("un Salir que espera a otra pestaña ocupada", () => {
  const OTRA_OCUPADA = "tinkazo.pollar.ocupada.otra";

  it("la pestaña de Salir suelta la cuenta sin tocar lo guardado ni la marca de que se sumó", async () => {
    const b = await billeteraConLaCuenta();
    sessionStorage.setItem("tinkazo.cl.inscrito", "de-ana");
    const soltada = b.soltarLaCuenta(["de-ana"], null, undefined, { sinBorrar: true });
    expect(soltada && "cuenta" in soltada ? soltada.cuenta : null).toBe(P);
    expect(b.address).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
    expect(sessionStorage.getItem("tinkazo.cl.inscrito")).toBe("de-ana");
    expect(h.llamadas).not.toContain("logout");
  });

  it("retomar no abre la sesión anotada para cerrar, y no la borra: la otra pestaña la sigue usando", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(guardado.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    localStorage.setItem(OTRA_OCUPADA, String(Date.now()));
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    h.idDeSesion = "de-ana";
    const b = billeteraNueva();
    expect(await b.restore({ ventanaMs: 50 })).toBeNull();
    expect(b.address).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
    // El cliente nuevo ni la ve: no la retoma, así que tampoco hay nada que soltar ni que cerrar.
    expect(h.llamadas).not.toContain("logout");
  });

  it("un cliente que se arma por otro camino tampoco ve la sesión anotada: quien viene después no entra con la cuenta de quien salió", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(guardado.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    localStorage.setItem(OTRA_OCUPADA, String(Date.now()));
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const b = billeteraNueva();
    await b.proteccion();
    const almacen = h.armados.at(-1)?.storage as { get(k: string): Promise<string | null> } | undefined;
    expect(almacen).toBeDefined();
    expect(await almacen?.get(FILA_DEL_KIT)).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
  });

  it("sin ningún Salir que espere, el cliente se arma con el almacén de siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const b = billeteraNueva();
    await b.proteccion();
    expect(h.armados.at(-1)).not.toHaveProperty("storage");
  });

  it("entrar con Google o con el correo no arranca mientras la otra pestaña sigue ocupada, y lo dice", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(OTRA_OCUPADA, String(Date.now()));
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    guardado.anotarSalirPendiente();
    const b = billeteraNueva();
    await expect(b.connect()).rejects.toThrow("salir-pendiente");
    await expect(b.sendEmailCode("beto@example.org")).rejects.toThrow("salir-pendiente");
    await expect(b.verifyEmailCode("123456")).rejects.toThrow("salir-pendiente");
    // Ningún cliente armado, ninguna ventana: la fila de la otra pestaña queda como estaba.
    expect(h.construidos).toBe(0);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBe(DE_ANA);
  });

  it("si la otra pestaña ya terminó, entrar lo cumple antes y sigue", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(guardado.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    const p = await prototipo();
    p.beginEmailLogin = () => emitirSesion(h, { paso: "entering_email" });
    p.sendEmailCode = () => emitirSesion(h, { paso: "entering_code" });
    h.paso = "idle";
    const b = billeteraNueva();
    expect(await oColgada(b.sendEmailCode("beto@example.org"))).toBeUndefined();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(guardado.salirPendiente()).toEqual([]);
  });

  it("un cliente que ya tenía una sesión que Salir cerró no entra con esa cuenta", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(guardado.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    h.idDeSesion = "de-ana";
    vi.stubGlobal("window", {
      open: (url: string) => ({ closed: false, opener: null, location: { href: url }, close: () => undefined }),
      setTimeout,
      clearTimeout,
      setInterval: () => 0,
      clearInterval: () => undefined,
    });
    const p = await prototipo();
    p.login = function (this: unknown) {
      void (h.config as { openAuthUrl: (c: unknown) => unknown }).openAuthUrl({ provider: "google", getUrl: async () => "https://pollar.example/auth", redirectUri: "https://tinkazo.app", signal: new AbortController().signal });
    };
    p.cancelLogin = () => undefined;
    const b = billeteraNueva();
    expect(await oColgada(b.connect().catch((e: Error) => e.message))).toBe("account-wait-cancelled");
    expect(b.address).toBeNull();
  });

  it("con todas las pestañas libres, armar el cliente lo cumple antes y no retoma esa sesión", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    localStorage.setItem(guardado.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, DE_ANA);
    // El kit simulado no lee la fila: retoma la sesión de Ana igual, y la billetera ve que ya es una de las cerradas.
    h.idDeSesion = "de-ana";
    const b = billeteraNueva();
    expect(await b.restore({ ventanaMs: 50 })).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(guardado.sesionesQueSeCerraron()).toContain("de-ana");
    expect(guardado.salirPendiente()).toEqual([]);
  });

  it("cumplirlo en una pestaña que tiene otra sesión no se la suelta", async () => {
    h.idDeSesion = "de-beto";
    const b = await billeteraConLaCuenta();
    expect(b.soltarLaCuenta(["de-ana"], [], undefined, { soloSiEsUna: true })).toBeNull();
    expect(b.address).toBe(P);
    expect(h.llamadas).not.toContain("destroy");
  });
});
