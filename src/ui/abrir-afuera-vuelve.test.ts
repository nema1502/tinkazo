// @vitest-environment jsdom
/**
 * Abrir en el navegador cuando el navegador de la app no abre el otro y vuelve a cargar esta página (la dirección de respaldo del
 * intent o su página de error): eso no cuenta como salir, el intento queda anotado en la pestaña y la página vuelve con Copiar el
 * enlace en vez de repetir el mismo intento para siempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  abrirAfuera,
  montarAbrirAfuera,
  recuerdoDeLaPestana,
  seFueLaPagina,
  VALE_LA_MARCA_MS,
  type EntornoDeAbrir,
  type RecuerdoDeAbrir,
} from "./abrir-afuera";
import { iniciarCuponDelEnlace } from "./cupon-enlace";
import { TEXTOS_DE_ABRIR } from "./abrir-afuera-textos";

const ANDROID_INSTAGRAM =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";
const CAMPANA = "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234#clave_de_22_letras_ab";

/** Un almacén de mentira, como el de la pestaña. */
function almacen(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

function entorno(intento: RecuerdoDeAbrir, salio: boolean): EntornoDeAbrir & { idas: string[]; copias: string[] } {
  const idas: string[] = [];
  const copias: string[] = [];
  return {
    idas,
    copias,
    ua: ANDROID_INSTAGRAM,
    ir: (enlace) => void idas.push(enlace),
    copiar: (texto) => {
      copias.push(texto);
      return Promise.resolve(true);
    },
    seFue: () => Promise.resolve(salio),
    intento,
  };
}

async function asentar(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

let visible: DocumentVisibilityState = "visible";
Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visible });

afterEach(() => {
  visible = "visible";
  document.body.replaceChildren();
});

describe("cuándo cuenta que la página se fue", () => {
  // El reloj es de mentira: ninguna prueba espera tiempo de verdad, y el reloj que se congela se puede imitar.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Lo que ya contestó la espera, sin esperarla: `undefined` si todavía está abierta. */
  async function contestado(espera: Promise<unknown>): Promise<unknown> {
    let valor: unknown;
    void espera.then((v) => {
      valor = v;
    });
    await vi.advanceTimersByTimeAsync(0);
    return valor;
  }
  const ocultar = (): void => {
    visible = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  };
  const mostrar = (): void => {
    visible = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("la página oculta que sigue viva: el otro navegador la tapó", async () => {
    const espera = seFueLaPagina(5_000);
    ocultar();
    expect(await contestado(espera)).toBe(true);
  });

  it("la página que se descarga no salió: el navegador de la app cargó otra cosa en su lugar", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("pagehide"));
    expect(await contestado(espera)).toBe(false);
  });

  it("oculta y descargada en el mismo paso, en cualquier orden, tampoco salió", async () => {
    const primero = seFueLaPagina(5_000);
    ocultar();
    window.dispatchEvent(new Event("pagehide"));
    expect(await contestado(primero)).toBe(false);
    visible = "visible";
    const despues = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("pagehide"));
    ocultar();
    expect(await contestado(despues)).toBe(false);
  });

  it("perder el foco y no volver hasta el tope no confirma nada: lo dice, y quien lo usa ofrece el respaldo", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(await contestado(espera)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await contestado(espera)).toBe("no-seguro");
  });

  it("perder el foco y volver antes del tope sin ocultarse no es salir: un diálogo o un selector que se cerró", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    await vi.advanceTimersByTimeAsync(2_000);
    window.dispatchEvent(new Event("focus"));
    expect(await contestado(espera)).toBe(false);
  });

  it("perder el foco y descargarse en el mismo paso no es salir", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("pagehide"));
    expect(await contestado(espera)).toBe(false);
  });

  it("perder el foco y quedar oculta antes del tope es salir", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    ocultar();
    expect(await contestado(espera)).toBe(true);
  });

  it("sin nada, al tope dice que no se fue", async () => {
    const espera = seFueLaPagina(5_000);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(await contestado(espera)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await contestado(espera)).toBe(false);
  });

  // La persona estuvo afuera más que el tope y volvió: decirle que no se abrió sería un falso fracaso.
  it("volver al foco después del tope, con el reloj congelado por el navegador, cuenta como que sí se fue", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    // El navegador de la app congeló sus relojes: pasó medio minuto de verdad y el del tope no sonó.
    vi.setSystemTime(Date.now() + 30_000);
    expect(await contestado(espera)).toBeUndefined();
    window.dispatchEvent(new Event("focus"));
    expect(await contestado(espera)).toBe(true);
  });

  it("volver a verse después del tope, con el reloj congelado y sin haber perdido el foco, es que no se abrió", async () => {
    const espera = seFueLaPagina(5_000);
    vi.setSystemTime(Date.now() + 30_000);
    expect(await contestado(espera)).toBeUndefined();
    mostrar();
    expect(await contestado(espera)).toBe(false);
  });

  // El navegador de la app congela los relojes mientras la página no se ve: el aviso de que se ocultó no llega a sonar antes de volver.
  it("ocultarse y volver a verse después del tope, con el reloj congelado, cuenta como que sí se fue", async () => {
    const espera = seFueLaPagina(5_000);
    ocultar();
    vi.setSystemTime(Date.now() + 30_000);
    mostrar();
    expect(await contestado(espera)).toBe(true);
  });

  it("volver al foco antes del tope, aunque el reloj se haya movido poco, sigue siendo no haber salido", async () => {
    const espera = seFueLaPagina(5_000);
    window.dispatchEvent(new Event("blur"));
    vi.setSystemTime(Date.now() + 4_000);
    window.dispatchEvent(new Event("focus"));
    expect(await contestado(espera)).toBe(false);
  });
});

describe("la marca del intento en la pestaña", () => {
  it("recuerda la misma dirección por un rato y se borra", () => {
    let ahora = 1_000;
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a, () => ahora);
    expect(r.volvio(CAMPANA)).toBe(false);
    r.anotar(CAMPANA);
    expect(r.volvio(CAMPANA)).toBe(true);
    expect(r.volvio("https://tinkazo.app/otra.html")).toBe(false);
    ahora += VALE_LA_MARCA_MS;
    expect(r.volvio(CAMPANA)).toBe(false);
    ahora -= 1;
    r.olvidar();
    expect(r.volvio(CAMPANA)).toBe(false);
  });

  it("una recarga medio minuto después del intento es de la persona: vuelve a intentar abrir", () => {
    let ahora = 1_000;
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a, () => ahora);
    r.anotar(CAMPANA);
    ahora += 29_000;
    expect(r.volvio(CAMPANA)).toBe(true);
    ahora += 1_000;
    expect(r.volvio(CAMPANA)).toBe(false);
  });

  it("sin almacén, o con algo roto adentro, no recuerda nada y no se rompe", () => {
    const sin = recuerdoDeLaPestana(() => {
      throw new Error("bloqueado");
    });
    expect(() => sin.anotar(CAMPANA)).not.toThrow();
    expect(sin.volvio(CAMPANA)).toBe(false);
    const a = almacen();
    a.setItem("tinkazo-abrir-afuera", "{roto");
    expect(recuerdoDeLaPestana(() => a).volvio(CAMPANA)).toBe(false);
  });
});

describe("cuando la página de respaldo tarda en cargar", () => {
  const tap = 1_800_000_000_000;

  afterEach(() => vi.unstubAllGlobals());

  function reload(url: string, timing: unknown, elapsed = 60_000) {
    const storage = almacen();
    recuerdoDeLaPestana(() => storage, () => tap).anotar(url);
    vi.stubGlobal("performance", timing);
    return entorno(recuerdoDeLaPestana(() => storage, () => tap + elapsed), true);
  }

  it("si la navegación empezó enseguida, ofrece copiar aunque montar el botón lleve un minuto", async () => {
    const e = reload(CAMPANA, { timeOrigin: tap + 500 });
    const estado = document.createElement("p");
    const boton = document.createElement("button");
    document.body.append(estado, boton);
    montarAbrirAfuera({ boton, estado, enlace: () => CAMPANA, entorno: e });
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noSalio);
    boton.click();
    await asentar();
    expect(e.idas).toEqual([]);
    expect(e.copias).toEqual([CAMPANA]);
  });

  it("la franja del cupón también copia sin volver a navegar", async () => {
    const fragmento = "#cupon=K7M29QXA4HTR";
    const origen = "https://tinkazo.app";
    const url = `${origen}/${fragmento}`;
    const e = reload(url, { timeOrigin: tap + 29_999 });
    const control = iniciarCuponDelEnlace({
      activo: true, enApp: true, almacen: almacen(), abrir: e,
      direccion: () => ({ origen, ruta: "/", busqueda: "", fragmento }),
      reemplazar: () => undefined,
      sesion: () => null,
      ocupada: () => false,
      entrar: () => undefined,
      claveDeEntrar: () => "ctaHero",
      copiar: e.copiar,
      insertar: (el) => document.body.prepend(el),
    });
    try {
      document.querySelector<HTMLButtonElement>("#cupon-franja button")?.click();
      await asentar();
      expect(e.idas).toEqual([]);
      expect(e.copias).toEqual([url]);
    } finally {
      control.detener();
    }
  });

  it.each([tap + 30_000, tap - 1, tap + 61_000, NaN, Infinity, String(tap + 1), undefined])(
    "no revive una marca vencida con inicio tardío, anterior o inválido (%s)", async (timeOrigin) => {
      const e = reload(CAMPANA, { timeOrigin });
      expect(await abrirAfuera(CAMPANA, e)).toBe("salio");
      expect(e.idas).toHaveLength(1);
    },
  );

  it("sin reloj de navegación sigue contando desde el toque", async () => {
    expect(await abrirAfuera(CAMPANA, reload(CAMPANA, undefined, 29_999))).toBe("copiado");
    expect(await abrirAfuera(CAMPANA, reload(CAMPANA, undefined, 30_000))).toBe("salio");
  });
});

describe("abrir afuera con la marca", () => {
  it("anota antes de ir y borra si de verdad salió", async () => {
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a);
    const e = entorno(r, true);
    expect(await abrirAfuera(CAMPANA, e)).toBe("salio");
    expect(e.idas).toHaveLength(1);
    expect(r.volvio(CAMPANA)).toBe(false);
  });

  it("si no salió, la marca queda", async () => {
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a);
    expect(await abrirAfuera(CAMPANA, entorno(r, false))).toBe("no-salio");
    expect(r.volvio(CAMPANA)).toBe(true);
  });

  it("si la página volvió a cargar después de intentar, no intenta otra vez: copia", async () => {
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a);
    r.anotar(CAMPANA);
    const e = entorno(r, true);
    expect(await abrirAfuera(CAMPANA, e)).toBe("copiado");
    expect(e.idas).toEqual([]);
    expect(e.copias).toEqual([CAMPANA]);
  });

  it("el botón vuelve como Copiar el enlace y dice que no se abrió", async () => {
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a);
    r.anotar(CAMPANA);
    const e = entorno(r, true);
    const estado = document.createElement("p");
    const boton = document.createElement("button");
    document.body.append(estado, boton);
    montarAbrirAfuera({ boton, estado, enlace: () => CAMPANA, entorno: e });
    expect(boton.textContent).toBe(TEXTOS_DE_ABRIR.es.copiar);
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noSalio);
    boton.click();
    await asentar();
    expect(e.idas).toEqual([]);
    expect(e.copias).toEqual([CAMPANA]);
  });

  it("con compartir del teléfono, el botón vuelve como Compartir el enlace, que va antes que copiar", async () => {
    const a = almacen();
    const r = recuerdoDeLaPestana(() => a);
    r.anotar(CAMPANA);
    const compartidos: string[] = [];
    const e: EntornoDeAbrir & { idas: string[]; copias: string[] } = {
      ...entorno(r, true),
      compartir: (url) => {
        compartidos.push(url);
        return Promise.resolve();
      },
    };
    const estado = document.createElement("p");
    const boton = document.createElement("button");
    document.body.append(estado, boton);
    montarAbrirAfuera({ boton, estado, enlace: () => CAMPANA, entorno: e });
    expect(boton.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir);
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noSalioCompartir);
    boton.click();
    await asentar();
    expect(compartidos).toEqual([CAMPANA]);
    expect(e.idas).toEqual([]);
    expect(e.copias).toEqual([]);
  });
});
