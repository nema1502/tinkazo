import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CAMBIOS_GRATIS_MES,
  ESTATICOS_CON_COBRO,
  FECHA_DEL_COBRO,
  FECHA_DEL_GRATIS_MES,
  FRASES_DEL_GRATIS_MES,
  FRASES_SIN_COBRO,
  TEXTOS_COBRO,
  TEXTOS_GRATIS_MES,
  VALORES_GRATIS_MES,
  VIGENCIA_GRATIS_MES,
  aplicarGratisMes,
  cobroEnElBuild,
  conGratisMes,
  fechaDeLosTerminos,
  gratisMesEnElBuild,
  mesDeBolivia,
  problemasDelGratisMes,
  textosConCobro,
} from "./alta-textos-con-cobro";
import { banderasDeAlta } from "./stellar/alta-config";

/**
 * Los textos de las páginas públicas con la compra de sorteos prendida: las reglas de escritura, que ningún texto trae
 * un precio, que dejan de decir que es gratis para todos y que el diccionario los toma solo con la compra en el build.
 */

const IDIOMAS = ["es", "en"] as const;
const raiz = new URL("../", import.meta.url);
const paginas = readdirSync(raiz).filter((f) => f.endsWith(".html"));
const leer = (f: string): string => readFileSync(new URL(f, raiz), "utf8");

const CON_FECHA = textosConCobro("2026-11-18");
const todos = (): string[] => [
  ...IDIOMAS.flatMap((l) => [...Object.values(CON_FECHA[l]), ...Object.values(TEXTOS_COBRO[l])]),
  ...Object.values(ESTATICOS_CON_COBRO).flat(),
];
/** El texto que lee la persona, sin las etiquetas de un enlace. */
const visible = (t: string): string => t.replace(/<[^>]+>/g, "");

const PORTERO = "https://pm.tinkazo.app";
// Con la venta abierta para todos: sin ella, la compra está en piloto y el diccionario cambia solo con su marca.
const CON_COMPRA = { VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock("./stellar/config");
});

describe("las reglas de escritura", () => {
  it("las mismas claves en español y en inglés", () => {
    expect(Object.keys(CON_FECHA.en).sort()).toEqual(Object.keys(CON_FECHA.es).sort());
    expect(Object.keys(TEXTOS_COBRO.en).sort()).toEqual(Object.keys(TEXTOS_COBRO.es).sort());
  });

  it("sin comillas angulares, punto y coma, punto medio, rayas largas, flechas ni exclamaciones", () => {
    for (const t of todos()) expect(visible(t), t.slice(0, 60)).not.toMatch(/[«»;·—–←-⇿!¡]/);
  });

  it("sin palabras de apuesta ni tecnicismos", () => {
    for (const t of todos()) {
      expect(t, t.slice(0, 60)).not.toMatch(/\b(rifas?|loter[ií]as?|raffles?|tickets?|boletos?|apuestas?)\b/i);
      expect(visible(t), t.slice(0, 60)).not.toMatch(/\b(token|hash|transacci[oó]n|transaction|firma|signature|blockchain|XLM|drand)\b/i);
    }
  });

  it("ningún texto trae un precio: los montos salen del servidor", () => {
    for (const t of todos()) expect(t, t.slice(0, 60)).not.toMatch(/\d\s*(d[oó]lares?|dollars?|USDC|USD|Bs)\b|US\$\s*\d|\$\s*\d|Bs\.?\s*\d/i);
    // La fila de la lista lleva los números como datos, entre llaves.
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].prPaqPrecio, l).toMatch(/^\{sorteos\} \S+ \{precio\}$/);
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].prPaqDias, l).toContain("{dias}");
  });

  it("la línea de ayuda de la lista tiene 14 palabras o menos y el título 6 o menos", () => {
    for (const l of IDIOMAS) {
      expect(TEXTOS_COBRO[l].prPaqAyuda?.split(/\s+/).length, l).toBeLessThanOrEqual(14);
      expect(TEXTOS_COBRO[l].prPaqT?.split(/\s+/).length, l).toBeLessThanOrEqual(6);
      expect(TEXTOS_COBRO[l].tmCompraT?.split(/\s+/).length, l).toBeLessThanOrEqual(6);
    }
  });
});

describe("lo que cambia con la compra", () => {
  it("ya no dice que es gratis para todos, que los precios se publican pronto ni que no se venden paquetes", () => {
    for (const t of todos()) for (const f of FRASES_SIN_COBRO) expect(t, `${f.source}: ${t.slice(0, 60)}`).not.toMatch(f);
    // Y lo que hoy dicen las páginas sí cae en esas frases: si el texto de hoy cambia, la lista se revisa.
    expect(FRASES_SIN_COBRO.some((f) => f.test(leer("index.html")))).toBe(true);
    // Precios y la ruleta ya dicen lo que se cobra hoy (issue 339): ni que es gratis para todos ni que los precios se
    // publican pronto.
    expect(FRASES_SIN_COBRO.filter((f) => f.test(leer("precios.html"))).map((f) => f.source)).toEqual([]);
    expect(FRASES_SIN_COBRO.filter((f) => f.test(leer("ruleta-de-nombres.html"))).map((f) => f.source)).toEqual([]);
  });

  it("la nota del logo sobre los planes que todavía no existen no cae en esas frases", () => {
    for (const f of FRASES_SIN_COBRO) {
      expect("Todavía no existen, y te avisamos antes de cobrarlos.", f.source).not.toMatch(f);
      expect("None of that exists yet, and we'll tell you before charging for it.", f.source).not.toMatch(f);
    }
  });

  it("cada clave que cambia existe hoy en el diccionario y en alguna página, donde reemplaza su texto", async () => {
    const { T } = await import("./i18n");
    for (const k of Object.keys(CON_FECHA.es)) {
      for (const l of IDIOMAS) expect(typeof T[l][k], `${l} ${k}`).toBe("string");
      // `data-i-con-comision`: la clave que toma un elemento cuando hay comisión (la nota de arriba de precios).
      const atributos = ["data-i", "data-i-html", "data-desc-clave", "data-i-con-comision"];
      expect(paginas.some((p) => atributos.some((a) => leer(p).includes(`${a}="${k}"`))), k).toBe(true);
    }
  });

  it("participar y comprobar siguen gratis, siempre, en las que hablan de precios", () => {
    for (const k of ["prNote", "descPrecios", "faq3a", "rulF3B"]) {
      expect(CON_FECHA.es[k], k).toMatch(/gratis,? siempre/);
      expect(CON_FECHA.en[k], k).toMatch(/always free/);
    }
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraB, l).toMatch(l === "es" ? /gratis, siempre/ : /always free/);
  });

  it("con un paquete también cubre la comisión Tinkazo, y con la billetera propia la paga quien entra", () => {
    for (const k of ["faq3a", "nextBody", "cfCostoB", "tmPatrocinio"]) {
      expect(CON_FECHA.es[k], k).toContain("el cupón de tu evento o un paquete de sorteos oficiales");
      expect(CON_FECHA.es[k], k).toContain("propia billetera");
      expect(CON_FECHA.en[k], k).toContain("a coupon from your event or a pack of Live draws");
      expect(CON_FECHA.en[k], k).toContain("own wallet");
    }
  });

  it("los términos dicen qué se compra, que no es saldo, cómo se pide una devolución y a dónde se escribe", () => {
    const es = TEXTOS_COBRO.es;
    const en = TEXTOS_COBRO.en;
    expect(es.tmCompraB).toContain("cuántos trae y por cuántos días valen");
    expect(es.tmCompraB).toContain("No son saldo");
    expect(en.tmCompraB).toContain("They aren't a balance");
    expect(es.tmCompraDevolver).toContain("te lo devolvemos");
    expect(en.tmCompraDevolver).toContain("we send it back");
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraEscribir, l).toContain('<a href="mailto:hola@tinkazo.app">hola@tinkazo.app</a>');
    // Lo que se guarda de una compra, en los términos.
    expect(es.tmCompraDatos).toContain("la cuenta desde la que se mandó");
    expect(en.tmCompraDatos).toContain("the account it came from");
    // La compra con QR: en bolivianos, con lo que se suma y cuándo queda hecha, a quién van los datos de la verificación,
    // y el número de compra para escribir, sin prometer un plazo.
    expect(es.tmCompraPago).toContain("con el QR de tu banco, en bolivianos");
    expect(en.tmCompraPago).toContain("with your bank's QR, in bolivianos");
    expect(es.tmCompraPago).toContain("95 % del precio del paquete");
    expect(en.tmCompraPago).toContain("95% of the pack price");
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraDatos, l).toMatch(/Pollar[\s\S]*Didit[\s\S]*Stereum/);
    expect(es.tmCompraEscribir).toContain("con la nota o el número de tu compra");
    expect(en.tmCompraEscribir).toContain("with the memo or the number of your purchase");
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraEscribir, l).not.toMatch(/en el día|same day/);
  });
});

describe("la fecha de los términos", () => {
  it("sin fecha, los términos siguen con la de hoy", () => {
    expect(FECHA_DEL_COBRO).toBeNull();
    expect(textosConCobro(null).es.tmMore4).toBeUndefined();
    expect(textosConCobro().en.tmMore4).toBeUndefined();
  });

  it("con la fecha del día en que se prende, dicen desde cuándo valen y lo de antes queda como antes", () => {
    expect(CON_FECHA.es.tmMore4).toMatch(/^Vigentes desde el 18 de noviembre de 2026, cuando sumamos la compra de sorteos oficiales\. El 11 de noviembre de 2026/);
    expect(CON_FECHA.en.tmMore4).toMatch(/^In effect since November 18, 2026, when we added buying Live draws\. On November 11, 2026/);
    for (const l of IDIOMAS) expect(CON_FECHA[l].tmMore4, l).not.toContain("{fecha}");
  });

  it("solo una fecha que existe, como AAAA-MM-DD", () => {
    expect(fechaDeLosTerminos("2026-12-01")).toEqual({ es: "1 de diciembre de 2026", en: "December 1, 2026" });
    for (const mal of ["2026-02-30", "18-11-2026", "2026-11-18T00:00", "", null]) expect(fechaDeLosTerminos(mal), String(mal)).toBeNull();
  });
});

describe("la compra en el build", () => {
  it("es lo mismo que la bandera de la compra de la red principal, para cualquier combinación", () => {
    const valores = [undefined, "", "0", "1", " 1", "true"];
    const porteros = [undefined, "", "  ", "https://pm.tinkazo.app", "https://pm.tinkazo.app/"];
    let casos = 0;
    for (const VITE_ALTA of valores)
      for (const VITE_ALTA_PAGO of valores)
        for (const VITE_PATROCINIO_URL_MAINNET of porteros) {
          const env = { VITE_ALTA, VITE_ALTA_PAGO, VITE_PATROCINIO_URL_MAINNET };
          expect(cobroEnElBuild(env), JSON.stringify(env)).toBe(banderasDeAlta(env, "mainnet").pago);
          casos++;
        }
    expect(casos).toBe(180);
    expect(cobroEnElBuild(CON_COMPRA)).toBe(true);
  });
});

describe("cuál llega al diccionario", () => {
  async function diccionario(env: Record<string, string>, red: "mainnet" | "testnet" = "mainnet") {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const k of ["VITE_ALTA", "VITE_ALTA_PAGO", "VITE_VENTA_ABIERTA", "VITE_PATROCINIO_URL_MAINNET"]) vi.stubEnv(k, env[k] ?? "");
    vi.doMock("./stellar/config", async (orig) => {
      const real = await orig<typeof import("./stellar/config")>();
      return { ...real, network: { ...real.network, name: red } };
    });
    return (await import("./i18n")).T;
  }

  it("las claves nuevas están siempre, con la compra o sin ella", async () => {
    for (const env of [{}, CON_COMPRA] as Record<string, string>[]) {
      const T = await diccionario(env);
      for (const l of IDIOMAS) for (const [k, v] of Object.entries(TEXTOS_COBRO[l])) expect(T[l][k], `${l} ${k}`).toBe(v);
    }
  });

  it("sin la compra en el build (el de hoy, solo con cupones, o la compra sin el acceso), las páginas dicen lo de hoy", async () => {
    const entornos: Record<string, string>[] = [{}, { VITE_ALTA: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO }, { VITE_ALTA_PAGO: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO }];
    for (const env of entornos) {
      const T = await diccionario(env);
      for (const l of IDIOMAS) for (const [k, v] of Object.entries(CON_FECHA[l])) expect(T[l][k], `${JSON.stringify(env)} ${l} ${k}`).not.toBe(v);
    }
  });

  it("con la compra en el build, las páginas dicen que se compran, también con la pestaña en Prueba", async () => {
    for (const red of ["mainnet", "testnet"] as const) {
      const T = await diccionario(CON_COMPRA, red);
      const conCobro = textosConCobro();
      for (const l of IDIOMAS) for (const [k, v] of Object.entries(conCobro[l])) expect(T[l][k], `${red} ${l} ${k}`).toBe(v);
    }
  });
});

describe("el gratis por mes y su compuerta (VITE_GRATIS_MES)", () => {
  /** El diccionario armado de nuevo con la compuerta en `valor`: se arma al importarlo. */
  async function diccionario(valor: string) {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("VITE_GRATIS_MES", valor);
    return (await import("./i18n")).T;
  }
  const nuevos = (): string[] =>
    IDIOMAS.flatMap((l) => [
      ...Object.values(TEXTOS_GRATIS_MES[l]),
      ...CAMBIOS_GRATIS_MES[l].map(([, d]) => d),
      ...Object.values(VALORES_GRATIS_MES[l]).map(([, d]) => d),
      VIGENCIA_GRATIS_MES[l][1],
    ]);
  const PRNOTE_HOY = "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.";

  it("solo un 1 la prende", () => {
    expect(gratisMesEnElBuild({ VITE_GRATIS_MES: "1" })).toBe(true);
    for (const v of [undefined, "", "0", " 1", "true"]) expect(gratisMesEnElBuild({ VITE_GRATIS_MES: v }), String(v)).toBe(false);
  });

  it("en un diccionario con textos que se arman al leerlos: los que no cambian siguen vivos, y los que dicen una frase de hoy la cambian", () => {
    let equipos = false;
    const es: Record<string, unknown> = {
      prNote: PRNOTE_HOY,
      get lista() {
        return equipos ? "Sellá tu lista de equipos." : "Sellá tu lista de personas.";
      },
      get nota() {
        return equipos ? "Equipos. Organizá tus primeros 3 sorteos oficiales gratis." : "Organizá tus primeros 3 sorteos oficiales gratis.";
      },
      lista2: ["a", "b"],
    };
    const T = { es, en: {} as Record<string, unknown> };
    expect(() => aplicarGratisMes(T)).not.toThrow();
    expect(es.prNote).toBe("Organizá 5 sorteos oficiales gratis cada mes. Para más, usá un cupón. Participar y comprobar es gratis, siempre.");
    expect(es.lista).toBe("Sellá tu lista de personas.");
    expect(es.nota).toBe("Organizá 5 sorteos oficiales gratis cada mes.");
    equipos = true;
    expect(es.lista).toBe("Sellá tu lista de equipos.");
    expect(es.nota).toBe("Equipos. Organizá 5 sorteos oficiales gratis cada mes.");
    expect(es.lista2).toEqual(["a", "b"]);
    expect(es.altaBienvenida).toBe(TEXTOS_GRATIS_MES.es.altaBienvenida);
    expect(T.en.altaBienvenida).toBe(TEXTOS_GRATIS_MES.en.altaBienvenida);
    // Aplicarlo dos veces no cambia nada.
    aplicarGratisMes(T);
    expect(es.nota).toBe("Equipos. Organizá 5 sorteos oficiales gratis cada mes.");
  });

  it("los textos nuevos: las mismas claves y variables en los dos idiomas, sin signos prohibidos ni palabras que no van", () => {
    expect(Object.keys(TEXTOS_GRATIS_MES.en).sort()).toEqual(Object.keys(TEXTOS_GRATIS_MES.es).sort());
    const variables = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();
    for (const k of Object.keys(TEXTOS_GRATIS_MES.es)) expect(variables(TEXTOS_GRATIS_MES.en[k] as string), k).toEqual(variables(TEXTOS_GRATIS_MES.es[k] as string));
    expect(CAMBIOS_GRATIS_MES.en.length).toBe(CAMBIOS_GRATIS_MES.es.length);
    expect(Object.keys(VALORES_GRATIS_MES.en).sort()).toEqual(Object.keys(VALORES_GRATIS_MES.es).sort());
    for (const t of nuevos()) {
      // Comillas angulares, punto y coma, punto medio, rayas y exclamaciones, escritos por su código.
      expect(t, t).not.toMatch(/[\u00ab\u00bb;\u00b7\u2014\u2013!\u00a1]/);
      expect(t, t).not.toMatch(/\b(rifas?|loter[ií]as?|raffles?|tickets?|boletos?|apuestas?|bonos?|regalos?|bienvenidas?|gifts?|welcome)\b/i);
      expect(t, t).not.toMatch(/\b(token|hash|transacci[oó]n|transaction|firma|signature|blockchain|XLM|drand)\b/i);
      expect(t, t).not.toMatch(/se renuevan solos|renew on their own/i);
    }
  });

  it("apagada o en 0, el sitio dice lo de hoy: los primeros 3 sorteos y los 60 días", async () => {
    for (const v of ["", "0"]) {
      const T = await diccionario(v);
      expect(T.es.prNote, v).toBe(PRNOTE_HOY);
      expect(T.es.tmPatrocinio, v).toContain("Los 3 sorteos oficiales gratis se dan una sola vez por persona y valen 60 días desde que los recibís.");
      expect(T.es.altaBienvenida, v).toBe("Organizá {n} sorteos oficiales gratis.");
      expect(T.en.cupoOfRegaloListo, v).toBe("Your {n} free Live draws are ready.");
      for (const l of IDIOMAS) for (const [k, nuevo] of Object.entries(TEXTOS_GRATIS_MES[l])) expect(T[l][k], `${v} ${l} ${k}`).not.toBe(nuevo);
    }
  });

  it("prendida, dice 5 por mes en el paso, el cupo, la hoja del modo, las páginas y los términos", async () => {
    const T = await diccionario("1");
    for (const l of IDIOMAS) for (const [k, v] of Object.entries(TEXTOS_GRATIS_MES[l])) expect(T[l][k], `${l} ${k}`).toBe(v);
    expect(T.es.prNote).toBe("Organizá 5 sorteos oficiales gratis cada mes. Para más, usá un cupón. Participar y comprobar es gratis, siempre.");
    expect(T.en.prNote).toBe("Run 5 Live draws for free every month. For more, use a coupon. Taking part and checking are always free.");
    for (const k of ["nextBody", "cfCostoB", "rulF3B", "prNoteComision"]) {
      expect(T.es[k], k).toContain("Organizá 5 sorteos oficiales gratis cada mes.");
      expect(T.en[k], k).toContain("Run 5 Live draws for free every month.");
    }
    expect(T.es.tmPatrocinio).toContain(
      "La primera vez, tus 5 sorteos oficiales gratis valen 60 días. Después, cada mes podés recibir 5 más, que valen hasta fin de mes, a la hora de Bolivia.",
    );
    expect(T.en.tmPatrocinio).toContain(
      "Your first 5 free Live draws last 60 days. After that, each month you can get 5 more, which last until the end of the month, Bolivia time.",
    );
    // La tarjeta Organizar de precios dice 5 por mes, como prNote, sin repetir su frase.
    expect(T.es.prCardOrganizeFree).toBe("5 gratis por mes");
    expect(T.en.prCardOrganizeFree).toBe("5 free a month");
    expect(T.es.prCardOrganizeLine).toBe("Sorteos oficiales que pedís cada mes, y para más, un cupón.");
    expect(T.en.prCardOrganizeLine).toBe("Live draws you ask for each month, and for more, a coupon.");
    // Lo que se ve al tener sorteos dice su fecha de vencimiento al lado: no promete que vencen este mes.
    expect(T.es.cupoOfRegalo).toBe("Tenés {n} sorteos oficiales gratis.");
    // Sin FECHA_DEL_GRATIS_MES, la fecha de los términos queda la de hoy (y la publicación de producción no sale).
    expect(FECHA_DEL_GRATIS_MES).toBeNull();
    expect(T.es.tmMore4).toMatch(/^Vigentes desde el 11 de noviembre de 2026, cuando sumamos el modo Oficial/);
    // Ningún texto del diccionario dice 3 sorteos gratis, los primeros, ni que se dan una sola vez.
    for (const l of IDIOMAS) {
      for (const [k, v] of Object.entries(T[l])) {
        if (typeof v !== "string") continue;
        expect(v, `${l} ${k}`).not.toMatch(/3 sorteos oficiales gratis|primeros 3|first 3 Live draws|3 free Live draws|una sola vez por persona y valen|only once per person and last/);
      }
    }
    expect(T.es.tmMore1).toContain("Para darte tus 5 sorteos oficiales gratis de cada mes, ese servicio confirma tu sesión con Pollar");
    expect(T.en.tmMore1).toContain("To give you your 5 free Live draws each month, that service checks your session with Pollar");
    // Ninguna frase de hoy queda en ningún texto del diccionario.
    for (const l of IDIOMAS) {
      for (const [antes] of CAMBIOS_GRATIS_MES[l]) {
        for (const [k, v] of Object.entries(T[l])) if (typeof v === "string") expect(v, `${l} ${k}`).not.toContain(antes);
      }
    }
  });

  it("las páginas traen hoy las frases que se cambian, y al construir con la compuerta dicen lo mismo que el diccionario", () => {
    for (const p of ["precios.html", "como-funciona.html", "ruleta-de-nombres.html", "terminos.html", "index.html"]) {
      const html = leer(p);
      expect(html, p).toContain("Organizá tus primeros 3 sorteos oficiales gratis.");
      const con = conGratisMes(html, "es");
      expect(con, p).not.toMatch(/primeros 3 sorteos oficiales gratis/);
      expect(FRASES_DEL_GRATIS_MES.some((f) => f.test(con)), p).toBe(true);
      // Aplicarlo dos veces no cambia nada.
      expect(conGratisMes(con, "es"), p).toBe(con);
    }
    expect(conGratisMes(leer("precios.html"), "es")).toContain('data-i="prNote">Organizá 5 sorteos oficiales gratis cada mes. Para más, usá un cupón. Participar y comprobar es gratis, siempre.<');
    const precios = conGratisMes(leer("precios.html"), "es");
    expect(precios).toContain('data-i="prCardOrganizeFree">5 gratis por mes<');
    expect(precios).toContain('data-i="prCardOrganizeLine">Sorteos oficiales que pedís cada mes, y para más, un cupón.<');
    expect(precios).not.toMatch(/primeros|3 gratis/);
    const terminos = conGratisMes(leer("terminos.html"), "es");
    expect(terminos).toContain(
      "La primera vez, tus 5 sorteos oficiales gratis valen 60 días. Después, cada mes podés recibir 5 más, que valen hasta fin de mes, a la hora de Bolivia.",
    );
    expect(terminos).not.toContain("una sola vez por persona");
    expect(terminos).not.toContain("una sola vez, ese servicio");
  });

  it("con la fecha del gratis por mes, los términos la nombran, en el diccionario y en la página", () => {
    const terminos = conGratisMes(leer("terminos.html"), "es", "2026-12-01");
    expect(terminos).toContain(
      'data-i="tmMore4">Vigentes desde el 1 de diciembre de 2026, cuando sumamos los sorteos oficiales gratis de cada mes. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y,',
    );
    expect(conGratisMes(terminos, "es", "2026-12-01")).toBe(terminos);
    // Sin fecha, o mal escrita, la de hoy.
    expect(conGratisMes(leer("terminos.html"), "es", null)).toContain('data-i="tmMore4">Vigentes desde el 11 de noviembre de 2026, cuando sumamos el modo Oficial');
    expect(conGratisMes(leer("terminos.html"), "es", "2026-13-01")).not.toContain("cuando sumamos los sorteos oficiales gratis de cada mes");
    const T = {
      es: { tmMore4: `${VIGENCIA_GRATIS_MES.es[0]} la llave.` } as Record<string, unknown>,
      en: { tmMore4: `${VIGENCIA_GRATIS_MES.en[0]} the key.` } as Record<string, unknown>,
    };
    aplicarGratisMes(T, "2026-12-01");
    expect(T.es.tmMore4).toMatch(/^Vigentes desde el 1 de diciembre de 2026, cuando sumamos los sorteos oficiales gratis de cada mes\. El 11 de noviembre/);
    expect(T.en.tmMore4).toMatch(/^In effect since December 1, 2026, when we added free Live draws each month\. On November 11, 2026/);
  });

  it("la tarjeta Organizar cambia solo si dice lo de hoy: con la compra dice otra cosa y no se toca", () => {
    const T = {
      es: { prCardOrganizeFree: "Gratis en Prueba", prCardOrganizeLine: "En el modo Oficial, con un cupón o comprando sorteos oficiales." } as Record<string, unknown>,
      en: { prCardOrganizeFree: "3 free" } as Record<string, unknown>,
    };
    aplicarGratisMes(T);
    expect(T.es.prCardOrganizeFree).toBe("Gratis en Prueba");
    expect(T.es.prCardOrganizeLine).toBe("En el modo Oficial, con un cupón o comprando sorteos oficiales.");
    expect(T.en.prCardOrganizeFree).toBe("5 free a month");
  });

  it("el mes de Bolivia cambia el 1 a las 00:00 de La Paz, que son las 04:00 UTC", () => {
    expect(mesDeBolivia(Date.parse("2026-12-01T03:59:59.999Z"))).toBe("2026-11");
    expect(mesDeBolivia(Date.parse("2026-12-01T04:00:00.000Z"))).toBe("2026-12");
    expect(mesDeBolivia(Date.parse("2027-01-01T03:59:59.999Z"))).toBe("2026-12");
  });

  it("la publicación de producción: con la compuerta pide el paso del regalo, y sin ella no sale una frase del gratis por mes", () => {
    const PRODUCCION = { VERCEL_ENV: "production" };
    const hoy = { "precios.html": leer("precios.html") };
    const conFrase = { "precios.html": conGratisMes(leer("precios.html"), "es") };
    expect(problemasDelGratisMes(PRODUCCION, hoy)).toEqual([]);
    expect(problemasDelGratisMes(PRODUCCION, conFrase)).toHaveLength(1);
    expect(problemasDelGratisMes({ ...PRODUCCION, VITE_GRATIS_MES: "1", VITE_REGALO: "1" }, conFrase, "2026-12-01")).toEqual([]);
    expect(problemasDelGratisMes({ ...PRODUCCION, VITE_GRATIS_MES: "1" }, hoy, "2026-12-01")).toEqual([expect.stringContaining("VITE_REGALO=1")]);
    // Sin la fecha del gratis por mes (o mal escrita), con la compuerta no sale: los términos cambian y dicen desde cuándo.
    for (const fecha of [null, "2026-12", "2026-02-30"]) {
      expect(problemasDelGratisMes({ ...PRODUCCION, VITE_GRATIS_MES: "1", VITE_REGALO: "1" }, conFrase, fecha), String(fecha)).toEqual([
        expect.stringContaining("FECHA_DEL_GRATIS_MES"),
      ]);
    }
    expect(problemasDelGratisMes({ ...PRODUCCION, VITE_GRATIS_MES: "1", VITE_REGALO: "1" }, conFrase)).toEqual([expect.stringContaining("FECHA_DEL_GRATIS_MES")]);
    // Fuera de producción nunca frena: las vistas previas sirven para probarlo.
    expect(problemasDelGratisMes({ VERCEL_ENV: "preview" }, conFrase)).toEqual([]);
  });
});
