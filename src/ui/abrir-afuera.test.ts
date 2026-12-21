// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import {
  abrirAfuera,
  enlaceParaChrome,
  enlaceParaSafari,
  montarAbrirAfuera,
  ponerIconoDeAbrir,
  viaParaAbrir,
  type EntornoDeAbrir,
} from "./abrir-afuera";
import { TEXTOS_DE_ABRIR, textoDeAbrir, type ClaveDeAbrir } from "./abrir-afuera-textos";

const ANDROID_INSTAGRAM =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";
const ANDROID_FACEBOOK =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.0;]";
const IPHONE_17_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0 (iPhone14,5; iOS 17_5; es_BO)";
const IPHONE_18_FACEBOOK =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0;FBBV/1;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;]";
const IPHONE_16_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0 (iPhone12,1; iOS 16_6; es_BO)";
const IPHONE_17_TIKTOK =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/es Region/BO BytedanceWebview/d8a21c6";
const IPHONE_17_LINKEDIN =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.29.6000";
const IPAD_17_INSTAGRAM =
  "Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0.0 (iPad13,1; iPadOS 17_2; es_BO)";
const ESCRITORIO = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const CAMPANA = "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234&p=pase_123-abc#clave_de_22_letras_ab";

/** Un entorno de mentira: anota a dónde fue y contesta lo que la prueba le pide, sin esperar nada de verdad. */
function entorno(o: Partial<EntornoDeAbrir> & { ua: string; salio?: boolean; copia?: boolean } = { ua: ANDROID_INSTAGRAM }): EntornoDeAbrir & {
  idas: string[];
  copias: string[];
  esperas: number[];
} {
  const idas: string[] = [];
  const copias: string[] = [];
  const esperas: number[] = [];
  return {
    idas,
    copias,
    esperas,
    ua: o.ua,
    ir: o.ir ?? ((enlace) => void idas.push(enlace)),
    copiar:
      o.copiar ??
      ((texto) => {
        copias.push(texto);
        return Promise.resolve(o.copia !== false);
      }),
    seFue:
      o.seFue ??
      ((ms) => {
        esperas.push(ms);
        return Promise.resolve(o.salio !== false);
      }),
    ...(o.compartir ? { compartir: o.compartir } : {}),
  };
}

/** Lo que tarda en asentarse una cadena de promesas que ya están resueltas. */
async function asentar(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

afterEach(() => {
  document.body.replaceChildren();
  setLang("es");
});

describe("el enlace para abrir en Chrome desde una app de Android", () => {
  it("arma el intent con la dirección entera y el respaldo codificado", () => {
    const enlace = enlaceParaChrome(CAMPANA);
    expect(enlace).toBe(
      "intent://tinkazo.app/participar.html?c=feria-23&s=AbCd1234&p=pase_123-abc#clave_de_22_letras_ab" +
        "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" +
        encodeURIComponent(CAMPANA) +
        ";end",
    );
  });

  it("el respaldo no trae nada que corte el intent: ni numeral, ni punto y coma, ni signo igual sin codificar", () => {
    const enlace = enlaceParaChrome("https://tinkazo.app/?a=1;b=2#cupon=ABC-123") ?? "";
    const respaldo = enlace.slice(enlace.indexOf("S.browser_fallback_url=") + "S.browser_fallback_url=".length, enlace.lastIndexOf(";end"));
    expect(respaldo).not.toMatch(/[#;=&?]/u);
    expect(decodeURIComponent(respaldo)).toBe("https://tinkazo.app/?a=1;b=2#cupon=ABC-123");
    // El intent se lee desde el último numeral: el de la dirección queda adentro de la dirección.
    expect(enlace.slice(enlace.lastIndexOf("#")).split(";").slice(0, 3)).toEqual(["#Intent", "scheme=https", "package=com.android.chrome"]);
  });

  it("conserva el puerto y no arma nada con una dirección que no es https", () => {
    expect(enlaceParaChrome("https://localhost:4173/participar.html")).toBe(
      `intent://localhost:4173/participar.html#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://localhost:4173/participar.html")};end`,
    );
    expect(enlaceParaChrome("http://tinkazo.app/")).toBeNull();
    expect(enlaceParaChrome("javascript:alert(1)")).toBeNull();
    expect(enlaceParaChrome("no es una dirección")).toBeNull();
  });
});

describe("el enlace para abrir en Safari", () => {
  it("antepone x-safari- a la dirección https entera", () => {
    expect(enlaceParaSafari(CAMPANA)).toBe(`x-safari-${CAMPANA}`);
    expect(enlaceParaSafari("http://tinkazo.app/")).toBeNull();
    expect(enlaceParaSafari("data:text/html,hola")).toBeNull();
  });
});

describe("qué camino toma cada aparato", () => {
  it.each([
    ["Instagram en Android", ANDROID_INSTAGRAM, true, "chrome"],
    ["Facebook en Android, sin compartir", ANDROID_FACEBOOK, false, "chrome"],
    ["Instagram en iPhone con iOS 17", IPHONE_17_INSTAGRAM, true, "safari"],
    ["Facebook en iPhone con iOS 18", IPHONE_18_FACEBOOK, false, "safari"],
    ["Instagram en iPad con iOS 17", IPAD_17_INSTAGRAM, true, "safari"],
    ["Instagram en iPhone con iOS 16", IPHONE_16_INSTAGRAM, true, "compartir"],
    ["TikTok en iPhone", IPHONE_17_TIKTOK, true, "compartir"],
    ["LinkedIn en iPhone", IPHONE_17_LINKEDIN, true, "compartir"],
    ["Instagram en iPhone con iOS 16, sin compartir", IPHONE_16_INSTAGRAM, false, "copiar"],
    ["una compu, sin compartir", ESCRITORIO, false, "copiar"],
  ] as const)("%s: %s", (_, ua, puedeCompartir, via) => {
    expect(viaParaAbrir(ua, puedeCompartir)).toBe(via);
  });
});

describe("abrir afuera", () => {
  it("en Android va al intent y, si la página se fue, no copia nada", async () => {
    const e = entorno({ ua: ANDROID_INSTAGRAM });
    expect(await abrirAfuera(CAMPANA, e)).toBe("salio");
    expect(e.idas).toEqual([enlaceParaChrome(CAMPANA)]);
    expect(e.copias).toEqual([]);
    expect(e.esperas).toHaveLength(1);
  });

  it("en un iPhone con iOS 17 y una app que lo deja va a Safari", async () => {
    const e = entorno({ ua: IPHONE_17_INSTAGRAM });
    expect(await abrirAfuera(CAMPANA, e)).toBe("salio");
    expect(e.idas).toEqual([`x-safari-${CAMPANA}`]);
  });

  it("si la página no se fue, lo dice y no copia sin otro toque", async () => {
    const e = entorno({ ua: ANDROID_INSTAGRAM, salio: false });
    expect(await abrirAfuera(CAMPANA, e)).toBe("no-salio");
    expect(e.copias).toEqual([]);
  });

  it("en un iPhone donde no se sabe, el compartir del teléfono con la dirección, sin ir a ningún lado", async () => {
    const compartir = vi.fn(() => Promise.resolve());
    const e = entorno({ ua: IPHONE_17_TIKTOK, compartir });
    expect(await abrirAfuera(CAMPANA, e)).toBe("compartio");
    expect(compartir).toHaveBeenCalledWith(CAMPANA);
    expect(e.idas).toEqual([]);
    expect(e.copias).toEqual([]);
  });

  it("cerrar el compartir no copia nada", async () => {
    const compartir = vi.fn(() => Promise.reject(new DOMException("cerrado", "AbortError")));
    const e = entorno({ ua: IPHONE_17_TIKTOK, compartir });
    expect(await abrirAfuera(CAMPANA, e)).toBe("cancelo");
    expect(e.copias).toEqual([]);
  });

  it("si el compartir falla por otra cosa, copia como último respaldo", async () => {
    const compartir = vi.fn(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    const e = entorno({ ua: IPHONE_17_TIKTOK, compartir });
    expect(await abrirAfuera(CAMPANA, e)).toBe("copiado");
    expect(e.copias).toEqual([CAMPANA]);
  });

  it("sin intent, sin Safari y sin compartir, copia, y dice si no pudo", async () => {
    const e = entorno({ ua: IPHONE_16_INSTAGRAM });
    expect(await abrirAfuera(CAMPANA, e)).toBe("copiado");
    expect(e.idas).toEqual([]);
    const sinCopia = entorno({ ua: ESCRITORIO, copia: false });
    expect(await abrirAfuera(CAMPANA, sinCopia)).toBe("no-copio");
  });

  it("una dirección que no es https no va a ningún lado: se copia", async () => {
    const e = entorno({ ua: ANDROID_INSTAGRAM });
    expect(await abrirAfuera("http://localhost:5173/", e)).toBe("copiado");
    expect(e.idas).toEqual([]);
  });

  it("ir al otro navegador sale en el mismo toque, antes de esperar nada", () => {
    const e = entorno({ ua: ANDROID_INSTAGRAM, seFue: () => new Promise<boolean>(() => undefined) });
    void abrirAfuera(CAMPANA, e);
    expect(e.idas).toHaveLength(1);
    const compartir = vi.fn(() => new Promise<void>(() => undefined));
    void abrirAfuera(CAMPANA, entorno({ ua: IPHONE_17_TIKTOK, compartir }));
    expect(compartir).toHaveBeenCalledOnce();
  });
});

describe("el botón Abrir en el navegador", () => {
  function montar(e: EntornoDeAbrir, tx?: (c: ClaveDeAbrir) => string) {
    const lugar = document.createElement("div");
    const estado = document.createElement("p");
    const boton = document.createElement("button");
    lugar.append(estado, boton);
    document.body.append(lugar);
    montarAbrirAfuera({ boton, estado, lugar, enlace: () => CAMPANA, entorno: e, ...(tx ? { tx } : {}) });
    return { lugar, estado, boton };
  }

  it("lleva su icono, que el lector de pantalla no lee, y su texto", () => {
    const { boton } = montar(entorno());
    const icono = boton.querySelector("svg");
    expect(icono?.getAttribute("aria-hidden")).toBe("true");
    expect(icono?.getAttribute("focusable")).toBe("false");
    expect(boton.textContent).toBe("Abrir en el navegador");
    expect(boton.type).toBe("button");
  });

  it("si no se abrió, pasa a Copiar el enlace con su línea, y copiar lo dice", async () => {
    const e = entorno({ ua: ANDROID_INSTAGRAM, salio: false });
    const { boton, estado } = montar(e);
    boton.click();
    await asentar();
    expect(boton.textContent).toBe("Copiar el enlace");
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noSalio);
    boton.click();
    await asentar();
    expect(e.copias).toEqual([CAMPANA]);
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.copiado);
    // Un tercer toque copia otra vez: no vuelve a intentar abrir.
    boton.click();
    await asentar();
    expect(e.idas).toHaveLength(1);
    expect(e.copias).toHaveLength(2);
  });

  it("si no se abrió y hay compartir del teléfono, pasa a Compartir el enlace y el toque siguiente comparte sin copiar", async () => {
    const compartir = vi.fn(() => Promise.resolve());
    const e = entorno({ ua: ANDROID_INSTAGRAM, salio: false, compartir });
    const { boton, estado } = montar(e);
    boton.click();
    await asentar();
    expect(boton.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir);
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noSalioCompartir);
    boton.click();
    await asentar();
    expect(compartir).toHaveBeenCalledWith(CAMPANA);
    expect(e.idas).toHaveLength(1);
    expect(e.copias).toEqual([]);
  });

  it("si después de no abrirse el compartir también falla, copia y el botón queda en Copiar el enlace", async () => {
    const compartir = vi.fn(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    const e = entorno({ ua: IPHONE_17_INSTAGRAM, salio: false, compartir });
    const { boton, estado } = montar(e);
    boton.click();
    await asentar();
    expect(boton.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir);
    boton.click();
    await asentar();
    expect(e.copias).toEqual([CAMPANA]);
    expect(boton.textContent).toBe(TEXTOS_DE_ABRIR.es.copiar);
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.copiado);
  });

  it("si nada copia, deja el enlace a la vista en un solo campo de solo lectura, con su nombre", async () => {
    const e = entorno({ ua: ESCRITORIO, copia: false });
    const { boton, estado, lugar } = montar(e);
    boton.click();
    await asentar();
    boton.click();
    await asentar();
    expect(estado.textContent).toBe(TEXTOS_DE_ABRIR.es.noCopio);
    const campos = lugar.querySelectorAll<HTMLInputElement>("input");
    expect(campos).toHaveLength(1);
    expect(campos[0]?.readOnly).toBe(true);
    expect(campos[0]?.value).toBe(CAMPANA);
    expect(campos[0]?.getAttribute("aria-label")).toBe(TEXTOS_DE_ABRIR.es.enlace);
  });

  it("dos toques seguidos mientras espera no abren dos veces", async () => {
    let soltar: (v: boolean) => void = () => undefined;
    const e = entorno({ ua: ANDROID_INSTAGRAM, seFue: () => new Promise<boolean>((r) => (soltar = r)) });
    const { boton } = montar(e);
    boton.click();
    boton.click();
    expect(e.idas).toHaveLength(1);
    soltar(true);
    await asentar();
    expect(boton.textContent).toBe("Abrir en el navegador");
  });

  it("usa los textos de quien lo pone, si los trae", async () => {
    const tx = (c: ClaveDeAbrir): string => `[${c}]`;
    const { boton } = montar(entorno({ ua: ANDROID_INSTAGRAM, salio: false }), tx);
    expect(boton.textContent).toBe("[abrir]");
    boton.click();
    await asentar();
    expect(boton.textContent).toBe("[copiar]");
  });

  it("en inglés", () => {
    setLang("en");
    const { boton } = montar(entorno());
    expect(boton.textContent).toBe("Open in browser");
  });

  it("el icono se pone una sola vez", () => {
    const b = document.createElement("button");
    b.textContent = "Abrir";
    ponerIconoDeAbrir(b);
    ponerIconoDeAbrir(b);
    expect(b.querySelectorAll("svg")).toHaveLength(1);
    expect(b.textContent).toBe("Abrir");
  });
});

describe("los textos de Abrir en el navegador", () => {
  const CLAVES = Object.keys(TEXTOS_DE_ABRIR.es) as ClaveDeAbrir[];

  it("las mismas claves en los dos idiomas", () => {
    expect(Object.keys(TEXTOS_DE_ABRIR.en)).toEqual(CLAVES);
    for (const c of CLAVES) expect(textoDeAbrir(c, "en")).toBe(TEXTOS_DE_ABRIR.en[c]);
  });

  it("sin punto y coma, comillas, rayas, punto medio ni flechas, el inglés en ASCII y sin palabras técnicas", () => {
    for (const c of CLAVES) {
      for (const l of ["es", "en"] as const) {
        expect(TEXTOS_DE_ABRIR[l][c], `${l} ${c}`).not.toMatch(/[;«»"“”—–·→←↑↓⇒⇐]/u);
        expect(TEXTOS_DE_ABRIR[l][c], `${l} ${c}`).not.toMatch(/\b(intent|url|https?|token|app store)\b/iu);
      }
      expect(TEXTOS_DE_ABRIR.en[c], c).toMatch(/^[\x20-\x7e]+$/u);
    }
  });

  it("en voseo", () => {
    for (const c of CLAVES) expect(TEXTOS_DE_ABRIR.es[c], c).not.toMatch(/\b(copia|abre|pega|mantén|puedes)\b/iu);
  });
});
