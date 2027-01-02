import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DIA_DEL_LUGAR,
  DIA_DEL_PRECIO_FIJO,
  DIA_DEL_TOPE_DE_REGALO,
  DIA_DE_LOS_SHOWS,
  DIA_DE_QUIEN_LLEGA_TARDE,
  DIA_DE_TU_MARCA,
  CAMBIOS_ESTATICOS_CON_COBRO,
  ESTATICOS_CON_COBRO,
  FECHA_DEL_COBRO,
  FECHA_DEL_GRATIS_MES,
  FRASES_CUPON_DE_ENTRADA,
  FRASES_DEL_CUPON_PARA_MAS,
  FRASES_DEL_GRATIS_MES,
  FRASES_SIN_COBRO,
  MAX_SORTEOS_GRATIS_MES,
  PARA_MAS_CON_COBRO,
  TEXTOS_COBRO,
  TEXTOS_GRATIS_MES,
  VIGENCIA_SOLO_OFICIAL,
  aplicarGratisMes,
  cambiosDelGratisMes,
  cobroEnElBuild,
  conCobroEnLaPagina,
  conGratisMes,
  conGratisMesEnLaPagina,
  fechaDeLosTerminos,
  gratisMesEnElBuild,
  inicioDelMesQueVieneDeBolivia,
  mesDeBolivia,
  VARIABLES_DEL_PORTERO_DE_LA_VENTA,
  VARIABLES_DEL_PORTERO_DEL_GRATIS_MES,
  problemasDeLaVentaConElPortero,
  problemasDelGratisMes,
  problemasDelGratisMesConElPortero,
  problemasDelNumeroDelGratisMes,
  sorteosDelGratisMes,
  textosConCobro,
  valoresDelGratisMes,
  vigenciaDeLosTerminos,
} from "./alta-textos-con-cobro";
import { FECHA_DE_LA_PREGUNTA } from "./confianza-activacion";
import { FECHA_DEL_AVISO_DE_ERRORES } from "./errores/fecha";
import { DIA_DEL_EVENTO_COMO_UNO } from "./evento-desde";
import { DIA_DE_LOS_NOMBRES, DIA_DEL_VIDEO, LOS_NOMBRES_DESDE } from "./video-desde";
import { banderasDeAlta } from "./stellar/alta-config";
import { banderasDeVenta } from "./stellar/venta-piloto";
import { variablesDelPorteroEnElToml } from "./stellar/comision-config";

/**
 * Los textos de las páginas públicas con la compra de sorteos prendida: las reglas de escritura, que ningún texto trae
 * un precio, que dejan de decir que es gratis para todos y que el diccionario los toma solo con la compra en el build.
 */

const IDIOMAS = ["es", "en"] as const;
const raiz = new URL("../", import.meta.url);
const paginas = readdirSync(raiz).filter((f) => f.endsWith(".html"));
const leer = (f: string): string => readFileSync(new URL(f, raiz), "utf8");

const CON_FECHA = textosConCobro("2026-12-03", "2026-11-30", "2026-11-25", "2026-11-12", null, null, null);
const todos = (): string[] => [
  ...IDIOMAS.flatMap((l) => [...Object.values(CON_FECHA[l]), ...Object.values(TEXTOS_COBRO[l])]),
  ...Object.values(ESTATICOS_CON_COBRO).flat(),
];
/** El texto que lee la persona, sin las etiquetas de un enlace. */
const visible = (t: string): string =>
  t
    .split("<")
    .map((trozo, i) => (i ? trozo.slice(trozo.indexOf(">") + 1) : trozo))
    .join("");

/** Lo único del diccionario con la venta abierta que nombra el cupón de un evento: el rechazo de la compra con QR, cerrada con la venta por unidad. */
const SOLO_DE_LA_COMPRA_CON_QR = ["compraRechazoLinea"];
/** Las claves de `CON_COBRO` que no están en ninguna página: cambian solo en el diccionario. */
const SOLO_DEL_DICCIONARIO = ["errAnchor.porteroSinAlta"];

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
    // publican pronto. Dicen que para más se usa un cupón, que es lo de hoy y deja de ser cierto con la compra.
    const sinElCupon = FRASES_SIN_COBRO.filter((f) => !FRASES_DEL_CUPON_PARA_MAS.includes(f));
    expect(sinElCupon.filter((f) => f.test(leer("precios.html"))).map((f) => f.source)).toEqual([]);
    expect(sinElCupon.filter((f) => f.test(leer("ruleta-de-nombres.html"))).map((f) => f.source)).toEqual([]);
  });

  it("que para más se usa un cupón deja de ser cierto con la compra: lo dicen hoy las páginas y la lista lo frena", () => {
    expect(FRASES_DEL_CUPON_PARA_MAS.every((f) => FRASES_SIN_COBRO.includes(f))).toBe(true);
    for (const l of IDIOMAS) {
      const [antes] = PARA_MAS_CON_COBRO[l];
      expect(FRASES_DEL_CUPON_PARA_MAS.some((f) => f.test(antes)), l).toBe(true);
    }
    for (const pagina of ["precios.html", "ruleta-de-nombres.html", "index.html", "como-funciona.html", "terminos.html"]) {
      expect(FRASES_DEL_CUPON_PARA_MAS.some((f) => f.test(leer(pagina))), pagina).toBe(true);
    }
    // Y ningún texto de la compra la dice.
    for (const t of todos()) for (const f of FRASES_DEL_CUPON_PARA_MAS) expect(t, `${f.source}: ${t.slice(0, 60)}`).not.toMatch(f);
  });

  it("una clave con punto, paréntesis o signos cambia solo lo suyo, tal como está escrita", () => {
    const textos = { "a.b": "nuevo punto", "c(d)": "nuevo paréntesis", "e+f$": "nuevo signo" };
    const html = [
      '<span data-i="a.b">viejo</span><span data-i="aXb">queda</span>',
      '<p data-i-html="a.b">viejo <b>en negrita</b></p><p data-i-html="aXb">queda</p>',
      '<span data-i="c(d)">viejo</span><span data-i="cd">queda</span>',
      '<p data-i-html="c(d)">viejo</p><p data-i-html="cd">queda</p>',
      '<span data-i="e+f$">viejo</span><p data-i-html="e+f$">viejo</p>',
    ].join("\n");
    expect(conCobroEnLaPagina(html, { textos }).split("\n")).toEqual([
      '<span data-i="a.b">nuevo punto</span><span data-i="aXb">queda</span>',
      '<p data-i-html="a.b">nuevo punto</p><p data-i-html="aXb">queda</p>',
      '<span data-i="c(d)">nuevo paréntesis</span><span data-i="cd">queda</span>',
      '<p data-i-html="c(d)">nuevo paréntesis</p><p data-i-html="cd">queda</p>',
      '<span data-i="e+f$">nuevo signo</span><p data-i-html="e+f$">nuevo signo</p>',
    ]);
  });

  it("la respuesta de ¿Cuesta algo usarla? de la ruleta, en el FAQPage, cambia igual que la que se ve", async () => {
    const { TEXTOS_MODO_OFICIAL } = await import("./i18n-modo-oficial");
    const hoy = leer("ruleta-de-nombres.html");
    const respuestaHoy = TEXTOS_MODO_OFICIAL.es.rulF3B as string;
    // Hoy el FAQPage repite el párrafo de la página, y los dos son la respuesta del diccionario de hoy.
    expect(hoy).toContain(`"text":"${respuestaHoy}"`);
    expect(hoy).toContain(`data-i="rulF3B">${respuestaHoy}<`);
    expect(CAMBIOS_ESTATICOS_CON_COBRO).toContainEqual([respuestaHoy, CON_FECHA.es.rulF3B]);
    // Con la venta abierta, el HTML construido dice la nueva en los dos lugares, y ninguna frase de antes.
    const nuevo = conCobroEnLaPagina(hoy, { fecha: "2026-11-18" });
    expect(nuevo).toContain(`"text":"${CON_FECHA.es.rulF3B}"`);
    expect(nuevo).toContain(`data-i="rulF3B">${CON_FECHA.es.rulF3B}<`);
    expect(nuevo).not.toContain(respuestaHoy);
    for (const f of FRASES_SIN_COBRO) expect(nuevo, f.source).not.toMatch(f);
    // El FAQPage sigue siendo JSON válido, y su respuesta es la que se ve.
    const nodos = [...nuevo.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
      const b = JSON.parse(m[1] ?? "{}") as Record<string, unknown>;
      return Array.isArray(b["@graph"]) ? (b["@graph"] as Array<Record<string, unknown>>) : [b];
    });
    const faq = nodos.find((n) => n["@type"] === "FAQPage") as { mainEntity: Array<{ acceptedAnswer: { text: string } }> };
    expect(faq.mainEntity.map((q) => q.acceptedAnswer.text)).toContain(CON_FECHA.es.rulF3B);
    // Con el gratis por mes también: el FAQPage y el párrafo dicen lo mismo.
    const conMes = conGratisMesEnLaPagina(nuevo, 5, "2026-12-01");
    expect(conMes).toContain(`"text":"${conGratisMes(CON_FECHA.es.rulF3B as string, "es", 5, "2026-12-01")}"`);
    expect(conMes).toContain(`data-i="rulF3B">${conGratisMes(CON_FECHA.es.rulF3B as string, "es", 5, "2026-12-01")}<`);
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
      // Las que no están en ninguna página son solo del diccionario (la caja de la red y el error al sellar).
      if (SOLO_DEL_DICCIONARIO.includes(k)) continue;
      // `data-i-con-comision`: la clave que toma un elemento cuando hay comisión (la nota de arriba de precios).
      const atributos = ["data-i", "data-i-html", "data-desc-clave", "data-titulo-clave", "data-i-con-comision"];
      expect(paginas.some((p) => atributos.some((a) => leer(p).includes(`${a}="${k}"`))), k).toBe(true);
    }
    for (const k of SOLO_DEL_DICCIONARIO) {
      expect(k in CON_FECHA.es && k in CON_FECHA.en, k).toBe(true);
      expect(paginas.some((p) => leer(p).includes(k)), k).toBe(false);
    }
  });

  it("participar y comprobar siguen gratis, siempre, en las que hablan de precios", () => {
    for (const k of ["prNote", "descPrecios", "faq3a", "rulF3B"]) {
      expect(CON_FECHA.es[k], k).toMatch(/gratis,? siempre/);
      expect(CON_FECHA.en[k], k).toMatch(/always free/);
    }
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraB, l).toMatch(l === "es" ? /gratis, siempre/ : /always free/);
  });

  it("la respuesta de la ruleta dice que es un precio fijo, también con la compra", async () => {
    const { TEXTOS_MODO_OFICIAL } = await import("./i18n-modo-oficial");
    expect(CON_FECHA.es.rulF3B).toContain("pagás un precio fijo, como dice la página Precios.");
    expect(CON_FECHA.en.rulF3B).toContain("you pay one fixed price, as the Pricing page says.");
    for (const texto of [
      TEXTOS_MODO_OFICIAL.es.rulF3B,
      TEXTOS_MODO_OFICIAL.en.rulF3B,
      CON_FECHA.es.rulF3B,
      CON_FECHA.en.rulF3B,
    ]) {
      expect(texto).not.toMatch(/porcentaje|percentage/i);
    }
  });

  it("dicen que para más se paga cada sorteo que organizás, y con la billetera propia la comisión la paga quien entra", () => {
    for (const k of ["prNote", "prNoteComision", "faq3a", "rulF3B", "nextBody", "cfCostoB", "tmPatrocinio"]) {
      expect(CON_FECHA.es[k], k).toContain("Para más, pagás cada sorteo que organizás.");
      expect(CON_FECHA.en[k], k).toContain("For more, you pay for each draw you run.");
    }
    for (const k of ["faq3a", "nextBody", "cfCostoB", "tmPatrocinio"]) {
      expect(CON_FECHA.es[k], k).toContain("propia billetera");
      expect(CON_FECHA.en[k], k).toContain("own wallet");
    }
  });

  it("son los del modo Oficial de hoy con la frase de Para más cambiada: nada más cambia", async () => {
    const { TEXTOS_MODO_OFICIAL } = await import("./i18n-modo-oficial");
    for (const l of IDIOMAS) {
      const [antes, despues] = PARA_MAS_CON_COBRO[l];
      for (const k of ["prNote", "faq3a", "rulF3B", "nextBody", "cfCostoB", "tmPatrocinio"]) {
        const hoy = TEXTOS_MODO_OFICIAL[l][k] as string;
        expect(hoy, `${l} ${k}`).toContain(antes);
        expect(CON_FECHA[l][k], `${l} ${k}`).toBe(hoy.split(antes).join(despues));
      }
    }
  });

  it("ninguno pide el cupón de tu evento ni habla de paquetes: se compra por sorteo", () => {
    for (const t of todos()) {
      expect(t, t.slice(0, 60)).not.toMatch(/cup[oó]n de tu evento|coupon from your event/i);
      expect(t, t.slice(0, 60)).not.toMatch(/\bpaquetes?\b|\bpacks?\b/i);
    }
  });

  it("nombran lo gratis con las mismas frases que el gratis por mes cambia", () => {
    const frases = cambiosDelGratisMes(5);
    for (const l of IDIOMAS) {
      for (const k of ["prNote", "prNoteComision", "prCardOrganizeLine", "descPrecios", "faq3a", "rulF3B", "nextBody", "cfCostoB", "tmPatrocinio"]) {
        const v = CON_FECHA[l][k] as string;
        expect(frases[l].some(([antes]) => v.includes(antes)), `${l} ${k}`).toBe(true);
        expect(FRASES_DEL_GRATIS_MES.some((f) => f.test(conGratisMes(v, l, 5))) || /cada mes|each month|a month/.test(conGratisMes(v, l, 5)), `${l} ${k}`).toBe(true);
      }
    }
  });

  it("las descripciones caben donde las muestra el buscador, también con el gratis por mes", () => {
    const largo = (x: string): number => [...x].length;
    for (const l of IDIOMAS) {
      for (const k of ["descPrecios", "descMeetup"]) {
        // Con cada número que el build permite en el gratis por mes, de 1 a MAX_SORTEOS_GRATIS_MES.
        const n = Array.from({ length: MAX_SORTEOS_GRATIS_MES }, (_x, i) => i + 1);
        if (l === "en" && k === "descPrecios") {
          expect(conGratisMes(CON_FECHA.en.descPrecios as string, "en", 10)).toBe(
            "Taking part and checking a draw are always free. Organizers can run them for free 10 times a month, while there's room. For more, they pay each time.",
          );
        }
        for (const v of [CON_FECHA[l][k] as string, ...n.map((x) => conGratisMes(CON_FECHA[l][k] as string, l, x))]) {
          expect(largo(v), `${l} ${k}: ${v}`).toBeGreaterThanOrEqual(140);
          expect(largo(v), `${l} ${k}: ${v}`).toBeLessThanOrEqual(160);
        }
      }
    }
  });

  it("los términos dicen qué se compra, que no es saldo, cómo se pide una devolución y a dónde se escribe", () => {
    const es = TEXTOS_COBRO.es;
    const en = TEXTOS_COBRO.en;
    expect(es.tmCompraB).toContain("cuántos son, cuánto cuestan y por cuántos días valen");
    // Cuántos ganadores cubre cada sorteo, y que el tope puede bajar a 20 si la red se encarece.
    expect(es.tmCompraB).toContain("hasta 50 ganadores, y uno de más ganadores usa 2");
    expect(es.tmCompraB).toContain("puede bajar a 20 ganadores");
    expect(en.tmCompraB).toContain("up to 50 winners, and one with more winners uses 2");
    expect(en.tmCompraB).toContain("may drop to 20 winners");
    // La venta por unidad no vende el primer paquete: una cuenta sin activar no tiene dónde comprar, así que los términos no
    // prometen que la primera compra la activa.
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraB, l).not.toMatch(/activ/i);
    // Lo que cuenta es lo que llega: desde un exchange, el monto más su comisión, y lo que llega de menos da lo que paga.
    expect(es.tmCompraPago).toContain("si pagás desde un exchange, mandá el monto más su comisión");
    expect(en.tmCompraPago).toContain("if you pay from an exchange, send the amount plus its fee");
    expect(es.tmCompraPago).toContain("te damos los sorteos que alcanza a pagar");
    expect(es.tmCompraDevolver).toContain("se suma como sorteos, hasta 50 por pago");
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
    expect(es.tmCompraPagoQr).toContain("con el QR de tu banco, en bolivianos");
    expect(en.tmCompraPagoQr).toContain("with your bank's QR, in bolivianos");
    expect(es.tmCompraPago).toContain("95 % del total");
    expect(en.tmCompraPago).toContain("95% of the total");
    for (const l of IDIOMAS) expect(TEXTOS_COBRO[l].tmCompraDatosQr, l).toMatch(/Pollar[\s\S]*Didit[\s\S]*Stereum/);
    // Lo del QR va aparte, para que sin la compra con QR ningún texto lo prometa.
    for (const l of IDIOMAS) for (const k of ["tmCompraB", "tmCompraPago", "tmCompraDevolver", "tmCompraDatos"]) expect(TEXTOS_COBRO[l][k], `${l} ${k}`).not.toMatch(/\bQR\b|Didit|Stereum/);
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
    // La pregunta de si confiaste (30 de noviembre), el aviso de que algo falló (25 de noviembre) y el evento que cuenta como
    // uno (12 de noviembre, un día de mentira) siguen nombrados antes del modo Oficial (11 de noviembre).
    expect(CON_FECHA.es.tmMore4).toMatch(/^Vigentes desde el 3 de diciembre de 2026, cuando sumamos la compra de sorteos oficiales\. El 30 de noviembre de 2026 habíamos sumado la pregunta de si confiaste en el resultado, después de comprobarlo\. El 25 de noviembre de 2026 habíamos sumado el aviso que la página nos manda sola cuando algo falla\. El 12 de noviembre de 2026 habíamos sumado el evento entero que cuenta como uno solo\. El 11 de noviembre de 2026 habíamos sumado el modo Oficial/);
    expect(CON_FECHA.en.tmMore4).toMatch(/^In effect since December 3, 2026, when we added buying Live draws\. On November 30, 2026 we had added the question about whether you trusted the result, after checking it\. On November 25, 2026 we had added the report the page sends us by itself when something fails\. On November 12, 2026 we had added whole events that count as one\. On November 11, 2026 we had added Live mode/);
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

  it("con la venta abierta, ninguna frase del diccionario manda a buscar el cupón de un evento, y el no del portero a una cuenta sin activar dice cómo seguir", async () => {
    // Lo de hoy, sin la compra: la cuenta sin acceso se activa con el cupón de un evento.
    const hoy = await diccionario({});
    expect(hoy.es["errAnchor.porteroSinAlta"]).toBe("Tu cuenta todavía no tiene acceso al modo Oficial. Activala con el cupón de tu evento.");
    expect(hoy.en["errAnchor.porteroSinAlta"]).toBe("Your account doesn't have access to Live mode yet. Activate it with your event's coupon.");
    const T = await diccionario(CON_COMPRA);
    for (const l of IDIOMAS) expect(T[l]["errAnchor.porteroSinAlta"], l).toBe(CON_FECHA[l]["errAnchor.porteroSinAlta"]);
    expect(T.es["errAnchor.porteroSinAlta"]).toBe("Tu cuenta todavía no tiene acceso al modo Oficial. Dejala lista para organizar sorteos oficiales.");
    expect(T.en["errAnchor.porteroSinAlta"]).toBe("Your account doesn't have access to Live mode yet. Get it ready to run Live draws.");
    // Recorre el diccionario entero, en los dos idiomas: ni «cupón de tu evento» ni «your event's coupon» ni «coupon from your event».
    const CUPON_DE_UN_EVENTO = [...FRASES_CUPON_DE_ENTRADA, /event(?:'|’)s coupon/i];
    const hallados: string[] = [];
    for (const l of IDIOMAS) {
      for (const k of Object.keys(T[l])) {
        let v: unknown;
        try {
          v = T[l][k];
        } catch {
          continue; // un texto que se arma al leerlo y todavía no tiene de dónde
        }
        for (const x of Array.isArray(v) ? v : [v]) if (typeof x === "string" && CUPON_DE_UN_EVENTO.some((f) => f.test(x))) hallados.push(`${l} ${k}`);
      }
    }
    // El rechazo de la verificación de la compra con QR del banco, que con la venta por unidad está cerrada (no se ve).
    expect(hallados.sort()).toEqual(SOLO_DE_LA_COMPRA_CON_QR.flatMap((k) => IDIOMAS.map((l) => `${l} ${k}`)).sort());
    expect(banderasDeVenta(CON_COMPRA).qr).toBe(false);
    // Y el mismo recorrido sobre lo de hoy encuentra el no del portero: la prueba sirve.
    const deHoy = IDIOMAS.flatMap((l) => Object.keys(hoy[l]).filter((k) => typeof hoy[l][k] === "string" && CUPON_DE_UN_EVENTO.some((f) => f.test(hoy[l][k] as string))));
    expect(deHoy).toContain("errAnchor.porteroSinAlta");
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
  /** El diccionario armado de nuevo con la compuerta en `valor` y el número de las páginas en `sorteos`: se arma al importarlo. */
  async function diccionario(valor: string, sorteos = "5") {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("VITE_GRATIS_MES", valor);
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", sorteos);
    return (await import("./i18n")).T;
  }
  const nuevos = (): string[] =>
    IDIOMAS.flatMap((l) => [
      ...Object.values(TEXTOS_GRATIS_MES[l]),
      ...cambiosDelGratisMes(5)[l].map(([, d]) => d),
      ...Object.values(valoresDelGratisMes(5)[l]).map(([, d]) => d),
      vigenciaDeLosTerminos(l, [{ sumado: "gratis", fecha: "2030-01-01" }]),
      vigenciaDeLosTerminos(l, [
        { sumado: "gratis", fecha: "2030-01-01" },
        { sumado: "compra", fecha: "2029-01-01" },
        { sumado: "pregunta", fecha: "2028-01-01" },
        { sumado: "errores", fecha: "2027-01-01" },
      ]),
    ]);
  const PRNOTE_HOY = "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.";
  /** La frase de arriba con el gratis por mes de 5, que dice que es mientras haya lugar. */
  const CADA_MES_ES = "Organizá gratis 5 veces cada mes, mientras haya lugar.";
  const CADA_MES_EN = "Run your draws for free 5 times a month, while there's room.";
  const CON_NUMERO = { VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: "5" };

  it("solo un 1 la prende, y con su número de 1 a 10", () => {
    expect(gratisMesEnElBuild(CON_NUMERO)).toBe(true);
    for (const v of [undefined, "", "0", " 1", "true"]) expect(gratisMesEnElBuild({ ...CON_NUMERO, VITE_GRATIS_MES: v }), String(v)).toBe(false);
    // Sin el número, o mal escrito, queda apagada.
    for (const v of [undefined, "", "0", "11", "05", " 5", "5.0", "cinco", "-1"]) {
      expect(sorteosDelGratisMes({ VITE_GRATIS_MES_SORTEOS: v }), String(v)).toBeNull();
      expect(gratisMesEnElBuild({ VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: v }), String(v)).toBe(false);
    }
    for (const n of [1, 3, 5, 10]) expect(sorteosDelGratisMes({ VITE_GRATIS_MES_SORTEOS: String(n) })).toBe(n);
  });

  it("el build no sale con la compuerta y sin su número, en cualquier entorno", () => {
    for (const VERCEL_ENV of ["production", "preview", undefined]) {
      expect(problemasDelNumeroDelGratisMes({ VERCEL_ENV, VITE_GRATIS_MES: "1" }), String(VERCEL_ENV)).toEqual([expect.stringContaining("VITE_GRATIS_MES_SORTEOS")]);
      expect(problemasDelNumeroDelGratisMes({ VERCEL_ENV, VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: "11" })).toHaveLength(1);
      expect(problemasDelNumeroDelGratisMes({ VERCEL_ENV, ...CON_NUMERO })).toEqual([]);
      // Sin la compuerta, el número no importa.
      expect(problemasDelNumeroDelGratisMes({ VERCEL_ENV })).toEqual([]);
      expect(problemasDelNumeroDelGratisMes({ VERCEL_ENV, VITE_GRATIS_MES_SORTEOS: "cinco" })).toEqual([]);
    }
  });

  it("la publicación de producción con la compuerta no sale si el portero del toml no da lo mismo", () => {
    const prod = { VERCEL_ENV: "production", ...CON_NUMERO };
    expect(problemasDelGratisMesConElPortero(prod, { GRATIS_MES: "1", BIENVENIDA_SORTEOS: "5" })).toEqual([]);
    expect(problemasDelGratisMesConElPortero(prod, { GRATIS_MES: "0", BIENVENIDA_SORTEOS: "5" })).toEqual([expect.stringContaining('GRATIS_MES = "1"')]);
    expect(problemasDelGratisMesConElPortero(prod, { GRATIS_MES: "1", BIENVENIDA_SORTEOS: "3" })).toEqual([expect.stringContaining("BIENVENIDA_SORTEOS")]);
    expect(problemasDelGratisMesConElPortero(prod, { GRATIS_MES: "0", BIENVENIDA_SORTEOS: "3" })).toHaveLength(2);
    expect(problemasDelGratisMesConElPortero(prod, {})).toHaveLength(2);
    expect(problemasDelGratisMesConElPortero(prod, null)).toEqual([expect.stringContaining("wrangler.toml")]);
    // Sin la compuerta, o fuera de producción, nunca frena: así el sitio apagado sale como siempre.
    expect(problemasDelGratisMesConElPortero({ VERCEL_ENV: "production" }, { GRATIS_MES: "0", BIENVENIDA_SORTEOS: "3" })).toEqual([]);
    expect(problemasDelGratisMesConElPortero({ VERCEL_ENV: "production", VITE_GRATIS_MES: "0", VITE_GRATIS_MES_SORTEOS: "5" }, null)).toEqual([]);
    for (const VERCEL_ENV of ["preview", undefined]) expect(problemasDelGratisMesConElPortero({ VERCEL_ENV, ...CON_NUMERO }, { GRATIS_MES: "0" })).toEqual([]);
  });

  it("lee las variables del portero de [env.mainnet.vars], no las de testnet", () => {
    const toml = '[vars]\nGRATIS_MES = "1"\nBIENVENIDA_SORTEOS = "5"\n\n[env.mainnet.vars]\nGRATIS_MES = "0"\nBIENVENIDA_SORTEOS = "3"\n';
    const delPortero = variablesDelPorteroEnElToml(toml, VARIABLES_DEL_PORTERO_DEL_GRATIS_MES);
    expect(delPortero).toEqual({ GRATIS_MES: "0", BIENVENIDA_SORTEOS: "3" });
    expect(problemasDelGratisMesConElPortero({ VERCEL_ENV: "production", ...CON_NUMERO }, delPortero)).toHaveLength(2);
    // El archivo de hoy da 5 por mes en la red principal: con la compuerta y el 5, la publicación de producción sale, y con otro número no.
    const hoy = variablesDelPorteroEnElToml(leer("workers/patrocinio/wrangler.toml"), VARIABLES_DEL_PORTERO_DEL_GRATIS_MES);
    expect(hoy).toEqual({ GRATIS_MES: "1", BIENVENIDA_SORTEOS: "5" });
    expect(problemasDelGratisMesConElPortero({ VERCEL_ENV: "production", ...CON_NUMERO }, hoy)).toEqual([]);
    expect(problemasDelGratisMesConElPortero({ VERCEL_ENV: "production", ...CON_NUMERO, VITE_GRATIS_MES_SORTEOS: "3" }, hoy)).toHaveLength(1);
  });

  it("el número de las páginas es el de la variable", () => {
    const con3 = conGratisMes(leer("precios.html"), "es", 3);
    expect(con3).toContain('data-i="prNote">Organizá gratis 3 veces cada mes, mientras haya lugar.');
    expect(con3).toContain('data-i="prCardOrganizeFree">3 gratis por mes<');
    expect(conGratisMes("The 3 free Live draws are given only once per person and last 60 days from when you get them.", "en", 7)).toBe(
      "Your first 7 free Live draws last 60 days. After that, each month, while there's room, you can get 7 more, which last until the end of the month, Bolivia time. If you ask for them in the last 24 hours of a month, they are next month's.",
    );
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
    expect(() => aplicarGratisMes(T, 5)).not.toThrow();
    expect(es.prNote).toBe(`${CADA_MES_ES} Para más, usá un cupón. Participar y comprobar es gratis, siempre.`);
    expect(es.lista).toBe("Sellá tu lista de personas.");
    expect(es.nota).toBe(CADA_MES_ES);
    equipos = true;
    expect(es.lista).toBe("Sellá tu lista de equipos.");
    expect(es.nota).toBe(`Equipos. ${CADA_MES_ES}`);
    expect(es.lista2).toEqual(["a", "b"]);
    expect(es.altaBienvenida).toBe(TEXTOS_GRATIS_MES.es.altaBienvenida);
    expect(T.en.altaBienvenida).toBe(TEXTOS_GRATIS_MES.en.altaBienvenida);
    // Aplicarlo dos veces no cambia nada.
    aplicarGratisMes(T, 5);
    expect(es.nota).toBe(`Equipos. ${CADA_MES_ES}`);
  });

  it("los textos nuevos: las mismas claves y variables en los dos idiomas, sin signos prohibidos ni palabras que no van", () => {
    expect(Object.keys(TEXTOS_GRATIS_MES.en).sort()).toEqual(Object.keys(TEXTOS_GRATIS_MES.es).sort());
    const variables = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();
    for (const k of Object.keys(TEXTOS_GRATIS_MES.es)) expect(variables(TEXTOS_GRATIS_MES.en[k] as string), k).toEqual(variables(TEXTOS_GRATIS_MES.es[k] as string));
    expect(cambiosDelGratisMes(5).en.length).toBe(cambiosDelGratisMes(5).es.length);
    expect(Object.keys(valoresDelGratisMes(5).en).sort()).toEqual(Object.keys(valoresDelGratisMes(5).es).sort());
    for (const t of nuevos()) {
      // Comillas angulares, punto y coma, punto medio, rayas y exclamaciones, escritos por su código.
      expect(t, t).not.toMatch(/[\u00ab\u00bb;\u00b7\u2014\u2013!\u00a1]/);
      expect(t, t).not.toMatch(/\b(rifas?|loter[ií]as?|raffles?|tickets?|boletos?|apuestas?|bonos?|regalos?|bienvenidas?|gifts?|welcome)\b/i);
      expect(t, t).not.toMatch(/\b(token|hash|transacci[oó]n|transaction|firma|signature|blockchain|XLM|drand)\b/i);
      expect(t, t).not.toMatch(/se renuevan solos|renew on their own/i);
    }
  });

  it("apagada, en 0 o sin su número, el sitio dice lo de hoy: los primeros 3 sorteos y los 60 días", async () => {
    for (const [v, n] of [
      ["", "5"],
      ["0", "5"],
      ["1", ""],
      ["1", "11"],
    ] as const) {
      const T = await diccionario(v, n);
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
    expect(T.es.prNote).toBe(`${CADA_MES_ES} Para más, usá un cupón. Participar y comprobar es gratis, siempre.`);
    expect(T.en.prNote).toBe(`${CADA_MES_EN} For more, use a coupon. Taking part and checking are always free.`);
    for (const k of ["nextBody", "cfCostoB", "rulF3B", "prNoteComision", "faq3a"]) {
      expect(T.es[k], k).toContain(CADA_MES_ES);
      expect(T.en[k], k).toContain(CADA_MES_EN);
    }
    // Lo que dice Precios en la portada y en su descripción, también con el gratis por mes.
    expect(T.es.masPreciosB).toBe("Participar y comprobar un sorteo es gratis, siempre. Quien organiza puede hacerlo gratis 5 veces cada mes, mientras haya lugar.");
    expect(T.en.masPreciosB).toBe("Taking part in a draw and checking it are always free. Organizers can run them for free 5 times a month, while there's room.");
    // La descripción de Precios con el gratis por mes y sin la comisión configurada (como en las pruebas): la comisión
    // entra solo con su configuración (comision-en-textos.ts).
    expect(T.es.descPrecios).toBe(
      "Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis 5 veces cada mes, mientras haya lugar. Para más, usá un cupón.",
    );
    expect(T.en.descPrecios).toBe(
      "Taking part and checking a draw are always free. Organizers can run them for free 5 times a month, while there's room. For more, use a coupon.",
    );
    // Con el largo que pide el SEO. Con la comisión configurada, la prueba está en comision-en-textos.test.ts.
    for (const l of IDIOMAS) {
      expect([...String(T[l].descPrecios)].length, l).toBeGreaterThanOrEqual(140);
      expect([...String(T[l].descPrecios)].length, l).toBeLessThanOrEqual(160);
    }
    expect(T.es.tmPatrocinio).toContain(
      "La primera vez, tus 5 sorteos oficiales gratis valen 60 días. Después, cada mes, mientras haya lugar, podés recibir 5 más, que valen hasta fin de mes, a la hora de Bolivia. Si los pedís en las últimas 24 horas del mes, son los del mes siguiente.",
    );
    expect(T.en.tmPatrocinio).toContain(
      "Your first 5 free Live draws last 60 days. After that, each month, while there's room, you can get 5 more, which last until the end of the month, Bolivia time. If you ask for them in the last 24 hours of a month, they are next month's.",
    );
    // La tarjeta Organizar de precios dice 5 por mes, como prNote, sin repetir su frase.
    expect(T.es.prCardOrganizeFree).toBe("5 gratis por mes");
    expect(T.en.prCardOrganizeFree).toBe("5 free a month");
    expect(T.es.prCardOrganizeLine).toBe("Sorteos oficiales que pedís cada mes, mientras haya lugar.");
    expect(T.en.prCardOrganizeLine).toBe("Live draws you ask for each month, while there's room.");
    // Lo que se ve al tener sorteos dice su fecha de vencimiento al lado: no promete que vencen este mes.
    expect(T.es.cupoOfRegalo).toBe("Tenés {n} sorteos oficiales gratis.");
    // El gratis por mes se prendió en el sitio el 30 de noviembre de 2026, y la pregunta de si confiaste y el aviso de que
    // algo falló el 16 de diciembre, el evento que cuenta como uno, el video, Tu marca, guardar un evento al preparar su pago, los nombres completos de los premios y qué ve quien llega tarde al en vivo, después: los términos valen desde el día más nuevo y nombran
    // lo demás como lo que ya se había sumado.
    expect(FECHA_DEL_GRATIS_MES).toBe("2026-11-30");
    expect(T.es.tmMore4).toMatch(new RegExp(`^Vigentes desde el 2 de enero de 2027, cuando sumamos el precio fijo para organizar un sorteo con tu marca y lo que cuesta mandar un premio\\. El 2 de enero de 2027 habíamos sumado el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis\\. El 1 de enero de 2027 habíamos sumado que tu navegador recuerde qué shows viste\\. El 29 de diciembre de 2026 habíamos sumado que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos\\. El ${LOS_NOMBRES_DESDE.es} habíamos sumado que tu navegador recuerde los nombres completos de los premios\\. El 25 de diciembre de 2026 habíamos sumado guardar un evento desde que preparás su pago\\. El 24 de diciembre de 2026 habíamos sumado Tu marca\\. El 24 de diciembre de 2026 habíamos sumado el video de cada sorteo y que tu navegador recuerde con qué juego se vio\\. El 23 de diciembre de 2026 habíamos sumado el evento entero que cuenta como uno solo\\. El 16 de diciembre de 2026 habíamos sumado la pregunta de si confiaste en el resultado, después de comprobarlo\\. El 16 de diciembre de 2026 habíamos sumado el aviso que la página nos manda sola cuando algo falla\\. El 30 de noviembre de 2026 habíamos sumado los sorteos oficiales gratis de cada mes\\. El 11 de noviembre de 2026`));
    expect(T.en.tmMore4).toMatch(new RegExp(`^In effect since January 2, 2027, when we added the fixed price to organize a draw with your brand and what sending a prize costs\\. On January 2, 2027 we had added the limit of 8 draws in 24 hours if you have only had free draws\\. On January 1, 2027 we had added having your browser remember which shows you watched\\. On December 29, 2026 we had added letting anyone who opens the live link late see who won the last two draws\\. On ${LOS_NOMBRES_DESDE.en} we had added having your browser remember the full names of the prizes\\. On December 25, 2026 we had added keeping an event from the moment you get ready to pay for it\\. On December 24, 2026 we had added Your brand\\. On December 24, 2026 we had added the video of each draw and having your browser remember which game it was shown with\\. On December 23, 2026 we had added whole events that count as one\\. On December 16, 2026 we had added the question about whether you trusted the result, after checking it\\. On December 16, 2026 we had added the report the page sends us by itself when something fails\\. On November 30, 2026 we had added free Live draws each month\\. On November 11, 2026`));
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
      for (const [antes] of cambiosDelGratisMes(5)[l]) {
        for (const [k, v] of Object.entries(T[l])) if (typeof v === "string") expect(v, `${l} ${k}`).not.toContain(antes);
      }
    }
  });

  it("las páginas traen hoy las frases que se cambian, y al construir con la compuerta dicen lo mismo que el diccionario", () => {
    for (const p of ["precios.html", "como-funciona.html", "ruleta-de-nombres.html", "terminos.html", "index.html"]) {
      const html = leer(p);
      expect(html, p).toContain("Organizá tus primeros 3 sorteos oficiales gratis.");
      const con = conGratisMesEnLaPagina(html, 5);
      expect(con, p).not.toMatch(/primeros 3 sorteos oficiales gratis|first 3 Live draws|3 sorteos oficiales gratis/);
      expect(FRASES_DEL_GRATIS_MES.some((f) => f.test(con)), p).toBe(true);
      // Aplicarlo dos veces no cambia nada.
      expect(conGratisMesEnLaPagina(con, 5), p).toBe(con);
    }
    const precios = conGratisMesEnLaPagina(leer("precios.html"), 5);
    expect(precios).toContain(`data-i="prNote">${CADA_MES_ES} Para más, usá un cupón. Participar y comprobar es gratis, siempre.<`);
    expect(precios).toContain('data-i="prCardOrganizeFree">5 gratis por mes<');
    expect(precios).toContain('data-i="prCardOrganizeLine">Sorteos oficiales que pedís cada mes, mientras haya lugar.<');
    expect(precios).not.toMatch(/primeros|3 gratis|first 3/);
    // La descripción de precios.html y su vista previa al compartir dicen lo mismo que descPrecios.
    expect(precios).toContain('<meta name="description" content="Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis hasta 5 veces por mes, y una empresa paga un precio fijo por sorteo." />');
    expect(precios).toContain('<meta property="og:description" content="Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis hasta 5 veces por mes, y una empresa paga un precio fijo por sorteo." />');
    const terminos = conGratisMesEnLaPagina(leer("terminos.html"), 5);
    expect(terminos).toContain(
      "La primera vez, tus 5 sorteos oficiales gratis valen 60 días. Después, cada mes, mientras haya lugar, podés recibir 5 más, que valen hasta fin de mes, a la hora de Bolivia. Si los pedís en las últimas 24 horas del mes, son los del mes siguiente.",
    );
    expect(terminos).not.toContain("una sola vez por persona");
    expect(terminos).not.toContain("una sola vez, ese servicio");
  });

  // La fecha de los términos nombra cada cosa que se sumó, con su día, y la de arriba es la más nueva. La pregunta de si
  // confiaste en el resultado ya está en el texto de hoy, con el día de FECHA_DE_LA_PREGUNTA: las pruebas que leen el texto
  // de hoy usan días muy posteriores al suyo, y las que arman el orden a mano le ponen su propio día.
  const LA_PREGUNTA_ES = "la pregunta de si confiaste en el resultado, después de comprobarlo";
  const LA_PREGUNTA_EN = "the question about whether you trusted the result, after checking it";
  const DIA_DE_LA_PREGUNTA = fechaDeLosTerminos(FECHA_DE_LA_PREGUNTA) as { es: string; en: string };
  // El aviso de que algo falló también está en el texto de hoy, con su día.
  const EL_AVISO_ES = "el aviso que la página nos manda sola cuando algo falla";
  const EL_AVISO_EN = "the report the page sends us by itself when something fails";
  const DIA_DEL_AVISO = fechaDeLosTerminos(FECHA_DEL_AVISO_DE_ERRORES) as { es: string; en: string };
  // Y el evento entero que cuenta como uno, con el suyo.
  const EL_EVENTO_ES = "el evento entero que cuenta como uno solo";
  const EL_EVENTO_EN = "whole events that count as one";
  const DIA_DEL_EVENTO = fechaDeLosTerminos(DIA_DEL_EVENTO_COMO_UNO) as { es: string; en: string };
  // Y el video de cada sorteo, Tu marca, guardar un evento al preparar su pago, los nombres completos de los premios y qué ve quien llega tarde al en vivo, que es lo más nuevo.
  const EL_TOPE_ES = "el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis";
  const EL_DIA_DEL_TOPE = fechaDeLosTerminos(DIA_DEL_TOPE_DE_REGALO) as { es: string; en: string };
  const LOS_SHOWS_ES = "que tu navegador recuerde qué shows viste";
  const EL_DIA_DE_LOS_SHOWS = fechaDeLosTerminos(DIA_DE_LOS_SHOWS) as { es: string; en: string };
  const QUIEN_LLEGA_TARDE_ES = "que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos";
  const EL_PRECIO_ES = "el precio fijo para organizar un sorteo con tu marca y lo que cuesta mandar un premio";
  const EL_DIA_DEL_PRECIO = fechaDeLosTerminos(DIA_DEL_PRECIO_FIJO) as { es: string; en: string };
  const EL_DIA_DE_QUIEN_LLEGA_TARDE = fechaDeLosTerminos(DIA_DE_QUIEN_LLEGA_TARDE) as { es: string; en: string };
  const LOS_NOMBRES_ES = "que tu navegador recuerde los nombres completos de los premios";
  const EL_DIA_DE_LOS_NOMBRES = fechaDeLosTerminos(DIA_DE_LOS_NOMBRES) as { es: string; en: string };
  const EL_LUGAR_ES = "guardar un evento desde que preparás su pago";
  const EL_DIA_DEL_LUGAR = fechaDeLosTerminos(DIA_DEL_LUGAR) as { es: string; en: string };
  const TU_MARCA_ES = "Tu marca";
  const DIA_DE_LA_MARCA = fechaDeLosTerminos(DIA_DE_TU_MARCA) as { es: string; en: string };
  const EL_VIDEO_ES = "el video de cada sorteo y que tu navegador recuerde con qué juego se vio";
  const EL_VIDEO_EN = "the video of each draw and having your browser remember which game it was shown with";
  const EL_DIA_DEL_VIDEO = fechaDeLosTerminos(DIA_DEL_VIDEO) as { es: string; en: string };

  it("con la fecha del gratis por mes, los términos la nombran, en el diccionario y en la página", () => {
    const terminos = conGratisMes(leer("terminos.html"), "es", 5, "2030-01-15");
    expect(terminos).toContain(
      `data-i="tmMore4">Vigentes desde el 15 de enero de 2030, cuando sumamos los sorteos oficiales gratis de cada mes. El ${EL_DIA_DEL_PRECIO.es} habíamos sumado ${EL_PRECIO_ES}. El ${EL_DIA_DEL_TOPE.es} habíamos sumado ${EL_TOPE_ES}. El ${EL_DIA_DE_LOS_SHOWS.es} habíamos sumado ${LOS_SHOWS_ES}. El ${EL_DIA_DE_QUIEN_LLEGA_TARDE.es} habíamos sumado ${QUIEN_LLEGA_TARDE_ES}. El ${EL_DIA_DE_LOS_NOMBRES.es} habíamos sumado ${LOS_NOMBRES_ES}. El ${EL_DIA_DEL_LUGAR.es} habíamos sumado ${EL_LUGAR_ES}. El ${DIA_DE_LA_MARCA.es} habíamos sumado ${TU_MARCA_ES}. El ${EL_DIA_DEL_VIDEO.es} habíamos sumado ${EL_VIDEO_ES}. El ${DIA_DEL_EVENTO.es} habíamos sumado ${EL_EVENTO_ES}. El ${DIA_DE_LA_PREGUNTA.es} habíamos sumado ${LA_PREGUNTA_ES}. El ${DIA_DEL_AVISO.es} habíamos sumado ${EL_AVISO_ES}. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y,`,
    );
    expect(conGratisMes(terminos, "es", 5, "2030-01-15")).toBe(terminos);
    // Sin fecha, o mal escrita, la de hoy, que es la de los nombres.
    expect(conGratisMes(leer("terminos.html"), "es", 5, null)).toContain(`data-i="tmMore4">Vigentes desde el ${EL_DIA_DEL_PRECIO.es}, cuando sumamos ${EL_PRECIO_ES}. El ${EL_DIA_DEL_TOPE.es} habíamos sumado ${EL_TOPE_ES}. El ${EL_DIA_DE_LOS_SHOWS.es} habíamos sumado ${LOS_SHOWS_ES}. El ${EL_DIA_DE_QUIEN_LLEGA_TARDE.es} habíamos sumado ${QUIEN_LLEGA_TARDE_ES}. El ${EL_DIA_DE_LOS_NOMBRES.es} habíamos sumado ${LOS_NOMBRES_ES}. El ${EL_DIA_DEL_LUGAR.es} habíamos sumado ${EL_LUGAR_ES}. El ${DIA_DE_LA_MARCA.es} habíamos sumado ${TU_MARCA_ES}. El ${EL_DIA_DEL_VIDEO.es} habíamos sumado ${EL_VIDEO_ES}. El ${DIA_DEL_EVENTO.es} habíamos sumado ${EL_EVENTO_ES}. El ${DIA_DE_LA_PREGUNTA.es} habíamos sumado ${LA_PREGUNTA_ES}. El ${DIA_DEL_AVISO.es} habíamos sumado ${EL_AVISO_ES}. El 11 de noviembre de 2026 habíamos sumado el modo Oficial`);
    expect(conGratisMes(leer("terminos.html"), "es", 5, "2026-13-01")).not.toContain("cuando sumamos los sorteos oficiales gratis de cada mes");
    // La frase de antes de la pregunta, que no nombra nada sumado después del modo Oficial, también se cambia.
    const T = {
      es: { tmMore4: `${VIGENCIA_SOLO_OFICIAL.es} la llave.` } as Record<string, unknown>,
      en: { tmMore4: `${VIGENCIA_SOLO_OFICIAL.en} the key.` } as Record<string, unknown>,
    };
    aplicarGratisMes(T, 5, "2026-12-01");
    expect(T.es.tmMore4).toMatch(/^Vigentes desde el 1 de diciembre de 2026, cuando sumamos los sorteos oficiales gratis de cada mes\. El 11 de noviembre/);
    expect(T.en.tmMore4).toMatch(/^In effect since December 1, 2026, when we added free Live draws each month\. On November 11, 2026/);
  });

  it("con la compra prendida y su fecha, los términos nombran las cinco fechas, y aplicarlo dos veces no cambia nada", () => {
    const pregunta = "2026-11-30";
    const aviso = "2026-11-25";
    // Un día de mentira, el más viejo de los cinco: el gratis por mes queda arriba, y la pregunta, el aviso y la compra en medio.
    const evento = "2026-11-12";
    const conCompra = textosConCobro("2026-11-18", pregunta, aviso, evento, null, null, null);
    const es = conGratisMes(conCompra.es.tmMore4 as string, "es", 5, "2026-12-01");
    const en = conGratisMes(conCompra.en.tmMore4 as string, "en", 5, "2026-12-01");
    expect(es).toMatch(
      new RegExp(
        `^Vigentes desde el 1 de diciembre de 2026, cuando sumamos los sorteos oficiales gratis de cada mes\\. El 30 de noviembre de 2026 habíamos sumado ${LA_PREGUNTA_ES}\\. El 25 de noviembre de 2026 habíamos sumado ${EL_AVISO_ES}\\. El 18 de noviembre de 2026 habíamos sumado la compra de sorteos oficiales\\. El 12 de noviembre de 2026 habíamos sumado ${EL_EVENTO_ES}\\. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y, en ese modo,`,
      ),
    );
    expect(en).toMatch(
      new RegExp(
        `^In effect since December 1, 2026, when we added free Live draws each month\\. On November 30, 2026 we had added ${LA_PREGUNTA_EN}\\. On November 25, 2026 we had added ${EL_AVISO_EN}\\. On November 18, 2026 we had added buying Live draws\\. On November 12, 2026 we had added ${EL_EVENTO_EN}\\. On November 11, 2026 we had added Live mode and, in that mode,`,
      ),
    );
    // Aplicarlo dos veces no cambia nada, y sin la fecha del gratis por mes la de la compra queda como está.
    expect(conGratisMes(es, "es", 5, "2026-12-01")).toBe(es);
    expect(conGratisMes(en, "en", 5, "2026-12-01")).toBe(en);
    expect(conGratisMes(conCompra.es.tmMore4 as string, "es", 5, null)).toBe(conCompra.es.tmMore4);
    // En el diccionario, igual.
    const T = { es: { tmMore4: conCompra.es.tmMore4 } as Record<string, unknown>, en: { tmMore4: conCompra.en.tmMore4 } as Record<string, unknown> };
    aplicarGratisMes(T, 5, "2026-12-01");
    expect(T.es.tmMore4).toBe(es);
    expect(T.en.tmMore4).toBe(en);
  });

  it("si la compra se abre después del gratis por mes, la compra va primero y la fecha de arriba es la más nueva", () => {
    const pregunta = "2026-11-30";
    const aviso = "2026-11-25";
    const evento = "2026-11-12";
    // El gratis por mes y la pregunta de ese día quedan como lo que se había sumado antes, y el mismo día va antes el gratis por mes.
    const despues = textosConCobro("2026-12-03", pregunta, aviso, evento, null, null, null);
    const esDespues = conGratisMes(despues.es.tmMore4 as string, "es", 5, "2026-11-30");
    const enDespues = conGratisMes(despues.en.tmMore4 as string, "en", 5, "2026-11-30");
    expect(esDespues).toMatch(
      new RegExp(
        `^Vigentes desde el 3 de diciembre de 2026, cuando sumamos la compra de sorteos oficiales\\. El 30 de noviembre de 2026 habíamos sumado los sorteos oficiales gratis de cada mes\\. El 30 de noviembre de 2026 habíamos sumado ${LA_PREGUNTA_ES}\\. El 25 de noviembre de 2026 habíamos sumado ${EL_AVISO_ES}\\. El 12 de noviembre de 2026 habíamos sumado ${EL_EVENTO_ES}\\. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y, en ese modo,`,
      ),
    );
    expect(enDespues).toMatch(
      new RegExp(
        `^In effect since December 3, 2026, when we added buying Live draws\\. On November 30, 2026 we had added free Live draws each month\\. On November 30, 2026 we had added ${LA_PREGUNTA_EN}\\. On November 25, 2026 we had added ${EL_AVISO_EN}\\. On November 12, 2026 we had added ${EL_EVENTO_EN}\\. On November 11, 2026 we had added Live mode and, in that mode,`,
      ),
    );
    // Aplicarlo dos veces no cambia nada, también en el diccionario.
    expect(conGratisMes(esDespues, "es", 5, "2026-11-30")).toBe(esDespues);
    expect(conGratisMes(enDespues, "en", 5, "2026-11-30")).toBe(enDespues);
    const T2 = { es: { tmMore4: despues.es.tmMore4 } as Record<string, unknown>, en: { tmMore4: despues.en.tmMore4 } as Record<string, unknown> };
    aplicarGratisMes(T2, 5, "2026-11-30");
    expect(T2.es.tmMore4).toBe(esDespues);
    expect(T2.en.tmMore4).toBe(enDespues);
    // Con la fecha del gratis por mes de producción, la publicación sale.
    const env = { VERCEL_ENV: "production", ...CON_COMPRA, ...CON_NUMERO, VITE_REGALO: "1" };
    expect(problemasDelGratisMes(env, {}, "2026-11-30", "2026-12-03")).toEqual([]);
    // Y si la compra se abre antes que la pregunta, la pregunta es la de arriba.
    const antes = textosConCobro("2026-11-20", pregunta, aviso, evento, null, null, null);
    expect(antes.es.tmMore4).toMatch(
      new RegExp(`^Vigentes desde el 30 de noviembre de 2026, cuando sumamos ${LA_PREGUNTA_ES}\\. El 25 de noviembre de 2026 habíamos sumado ${EL_AVISO_ES}\\. El 20 de noviembre de 2026 habíamos sumado la compra de sorteos oficiales\\. El 12 de noviembre de 2026 habíamos sumado ${EL_EVENTO_ES}\\. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y,`),
    );
    // Con el día de verdad del evento que cuenta como uno, y la compra del mismo día, el evento va arriba.
    const mismoDia = textosConCobro(DIA_DEL_EVENTO_COMO_UNO, pregunta, aviso, undefined, null, null, null);
    expect(mismoDia.es.tmMore4).toContain(`Vigentes desde el ${DIA_DEL_EVENTO.es}, cuando sumamos ${EL_EVENTO_ES}. El ${DIA_DEL_EVENTO.es} habíamos sumado la compra de sorteos oficiales. El 30 de noviembre de 2026`);
    expect(mismoDia.en.tmMore4).toContain(`In effect since ${DIA_DEL_EVENTO.en}, when we added ${EL_EVENTO_EN}. On ${DIA_DEL_EVENTO.en} we had added buying Live draws. On November 30, 2026`);
    expect(vigenciaDeLosTerminos("es", [])).toBe(VIGENCIA_SOLO_OFICIAL.es);
    expect(vigenciaDeLosTerminos("en", [])).toBe(VIGENCIA_SOLO_OFICIAL.en);
  });

  it("la publicación con la compra y el gratis por mes pide las dos fechas, y sale con las dos", () => {
    const env = { VERCEL_ENV: "production", ...CON_COMPRA, ...CON_NUMERO, VITE_REGALO: "1" };
    const conFrase = { "precios.html": conGratisMes(leer("precios.html"), "es", 5) };
    expect(problemasDelGratisMes(env, conFrase, "2026-12-01", "2026-11-18")).toEqual([]);
    // Sin la fecha del gratis por mes, la pide aunque la compra tenga la suya.
    expect(problemasDelGratisMes(env, conFrase, null, "2026-11-18")).toEqual([expect.stringContaining("FECHA_DEL_GRATIS_MES")]);
    // Con la compra sin su fecha, los términos son los del modo Oficial y alcanza con la del gratis por mes.
    expect(problemasDelGratisMes(env, conFrase, "2026-12-01", null)).toEqual([]);
  });

  it("la tarjeta Organizar cambia solo si dice lo de hoy: con la compra dice otra cosa y no se toca", () => {
    const T = {
      es: { prCardOrganizeFree: "Gratis en Prueba", prCardOrganizeLine: "En el modo Oficial, con un cupón o comprando sorteos oficiales." } as Record<string, unknown>,
      en: { prCardOrganizeFree: "3 free" } as Record<string, unknown>,
    };
    aplicarGratisMes(T, 5);
    expect(T.es.prCardOrganizeFree).toBe("Gratis en Prueba");
    expect(T.es.prCardOrganizeLine).toBe("En el modo Oficial, con un cupón o comprando sorteos oficiales.");
    expect(T.en.prCardOrganizeFree).toBe("5 free a month");
  });

  it("el mes de Bolivia cambia el 1 a las 00:00 de La Paz, que son las 04:00 UTC", () => {
    expect(mesDeBolivia(Date.parse("2026-12-01T03:59:59.999Z"))).toBe("2026-11");
    expect(mesDeBolivia(Date.parse("2026-12-01T04:00:00.000Z"))).toBe("2026-12");
    expect(mesDeBolivia(Date.parse("2027-01-01T03:59:59.999Z"))).toBe("2026-12");
    // El mes que viene empieza el 1 a las 04:00 UTC, también al cambiar de año.
    expect(inicioDelMesQueVieneDeBolivia(Date.parse("2026-11-20T12:00:00.000Z"))).toBe(Date.parse("2026-12-01T04:00:00.000Z"));
    expect(inicioDelMesQueVieneDeBolivia(Date.parse("2026-12-01T03:59:59.999Z"))).toBe(Date.parse("2026-12-01T04:00:00.000Z"));
    expect(inicioDelMesQueVieneDeBolivia(Date.parse("2026-12-01T04:00:00.000Z"))).toBe(Date.parse("2027-01-01T04:00:00.000Z"));
  });

  it("la publicación de producción: con la compuerta pide el paso del regalo, y sin ella no sale una frase del gratis por mes", () => {
    const PRODUCCION = { VERCEL_ENV: "production" };
    const hoy = { "precios.html": leer("precios.html") };
    const conFrase = { "precios.html": conGratisMes(leer("precios.html"), "es", 5) };
    expect(problemasDelGratisMes(PRODUCCION, hoy)).toEqual([]);
    expect(problemasDelGratisMes(PRODUCCION, conFrase)).toHaveLength(1);
    expect(problemasDelGratisMes({ ...PRODUCCION, ...CON_NUMERO, VITE_REGALO: "1" }, conFrase, "2026-12-01")).toEqual([]);
    expect(problemasDelGratisMes({ ...PRODUCCION, ...CON_NUMERO }, hoy, "2026-12-01")).toEqual([expect.stringContaining("VITE_REGALO=1")]);
    // Sin la fecha del gratis por mes (o mal escrita), con la compuerta no sale: los términos cambian y dicen desde cuándo.
    for (const fecha of [null, "2026-12", "2026-02-30"]) {
      expect(problemasDelGratisMes({ ...PRODUCCION, ...CON_NUMERO, VITE_REGALO: "1" }, conFrase, fecha), String(fecha)).toEqual([
        expect.stringContaining("FECHA_DEL_GRATIS_MES"),
      ]);
    }
    // Con la fecha de hoy en el archivo (la del 30 de noviembre de 2026), la publicación sale.
    expect(problemasDelGratisMes({ ...PRODUCCION, ...CON_NUMERO, VITE_REGALO: "1" }, conFrase)).toEqual([]);
    // Fuera de producción nunca frena: las vistas previas sirven para probarlo.
    expect(problemasDelGratisMes({ VERCEL_ENV: "preview" }, conFrase)).toEqual([]);
  });
});

describe("la venta por unidad y el portero", () => {
  const PROD = { VERCEL_ENV: "production", ...CON_COMPRA };
  /** El precio de hoy, leído del archivo del portero: acá no se repite. */
  const MONTO = /^sorteo:([\d.]+):/.exec(variablesDelPorteroEnElToml(leer("workers/patrocinio/wrangler.toml"), ["PRECIOS"]).PRECIOS ?? "")?.[1] ?? "sin precio";
  const POR_UNIDAD = `sorteo:${MONTO}:1:365`;
  const TOML = (precios: string, pago: string): string =>
    `[vars]\nPRECIOS = "${POR_UNIDAD}"\nALTAS_PAGO = "1"\n\n[env.mainnet.vars]\nPRECIOS = "${precios}"\nALTAS_PAGO = "${pago}"\n`;
  const delToml = (toml: string): Record<string, string> => variablesDelPorteroEnElToml(toml, VARIABLES_DEL_PORTERO_DE_LA_VENTA);

  it("con el wrangler de antes de abrir la venta (con los paquetes y el pago apagado) y la venta abierta, la publicación de producción no sale", () => {
    // Un texto fijo y no el wrangler.toml del repositorio: el commit que abre la venta en el portero cambia ese archivo, y esta
    // prueba tiene que seguir diciendo lo mismo, que con los paquetes y el pago apagado la publicación no sale.
    const hoy = delToml(TOML("alta:4:3:90,p10:10:10:365", "0"));
    expect(hoy.PRECIOS).toContain("alta:");
    expect(hoy.ALTAS_PAGO).toBe("0");
    const p = problemasDeLaVentaConElPortero(PROD, hoy);
    expect(p).toHaveLength(2);
    expect(p.join("\n")).toMatch(/PRECIOS/);
    expect(p.join("\n")).toMatch(/ALTAS_PAGO/);
    // Ningún mensaje escribe el valor de una variable.
    expect(p.join("\n")).not.toContain("alta:4:3:90");
  });

  it("el wrangler.toml del repositorio trae PRECIOS y ALTAS_PAGO en [env.mainnet.vars], sea cual sea su valor", () => {
    const real = delToml(leer("workers/patrocinio/wrangler.toml"));
    expect(typeof real.PRECIOS).toBe("string");
    expect(typeof real.ALTAS_PAGO).toBe("string");
  });

  it("con el producto por unidad solo y el pago prendido, sale", () => {
    expect(problemasDeLaVentaConElPortero(PROD, delToml(TOML(POR_UNIDAD, "1")))).toEqual([]);
    // El monto sale del servidor: cualquiera bien escrito sirve.
    for (const precios of ["sorteo:1:1:365", "sorteo:0.5:1:30", "sorteo:0.0000001:1:3650"]) {
      expect(problemasDeLaVentaConElPortero(PROD, delToml(TOML(precios, "1"))), precios).toEqual([]);
    }
  });

  it("frena cada cosa por separado: los paquetes mezclados, otro producto, algo mal escrito y el pago apagado", () => {
    for (const precios of [
      "alta:4:3:90,p10:10:10:365",
      `${POR_UNIDAD},p10:10:10:365`,
      `${POR_UNIDAD},alta:4:3:90`,
      "alta:4:3:90",
      "p10:10:10:365",
      `sorteo:${MONTO}:3:365`,
      "sorteo:0:1:365",
      `sorteo:${MONTO}:1:0`,
      `sorteo:${MONTO}:1:3651`,
      `sorteo:${MONTO}:1`,
      "sorteo:uno:1:365",
      `${POR_UNIDAD},`,
      POR_UNIDAD.replace("sorteo", "SORTEO"),
      "",
    ]) {
      expect(problemasDeLaVentaConElPortero(PROD, delToml(TOML(precios, "1"))), precios).toEqual([expect.stringContaining("PRECIOS")]);
    }
    for (const pago of ["0", "", "true", "2"]) {
      expect(problemasDeLaVentaConElPortero(PROD, delToml(TOML(POR_UNIDAD, pago))), pago).toEqual([expect.stringContaining("ALTAS_PAGO")]);
    }
    // Sin las variables en el archivo: lo de hoy, sin vender por unidad.
    expect(problemasDeLaVentaConElPortero(PROD, {})).toHaveLength(2);
  });

  it("sin poder leer el wrangler, frena", () => {
    expect(problemasDeLaVentaConElPortero(PROD, null)).toEqual([expect.stringContaining("wrangler.toml")]);
  });

  it("lee las variables de [env.mainnet.vars], no las de testnet", () => {
    const toml = TOML("alta:4:3:90,p10:10:10:365", "0");
    expect(problemasDeLaVentaConElPortero(PROD, delToml(toml))).toHaveLength(2);
  });

  it("con la venta cerrada, en piloto, sin la compra o fuera de producción da [] siempre: el sitio de hoy sale igual", () => {
    const hoy = delToml(leer("workers/patrocinio/wrangler.toml"));
    for (const env of [
      {},
      { VERCEL_ENV: "production" },
      { ...PROD, VITE_VENTA_ABIERTA: undefined },
      { ...PROD, VITE_VENTA_ABIERTA: "" },
      { ...PROD, VITE_VENTA_ABIERTA: "0" },
      { ...PROD, VITE_ALTA_PAGO: undefined },
      { ...PROD, VITE_ALTA_PAGO: "0" },
      { ...PROD, VITE_ALTA: undefined },
      { ...PROD, VITE_ALTA: "0" },
      { ...PROD, VERCEL_ENV: "preview" },
      { ...PROD, VERCEL_ENV: undefined },
    ]) {
      expect(problemasDeLaVentaConElPortero(env, hoy), JSON.stringify(env)).toEqual([]);
      expect(problemasDeLaVentaConElPortero(env, null), JSON.stringify(env)).toEqual([]);
      expect(problemasDeLaVentaConElPortero(env, {}), JSON.stringify(env)).toEqual([]);
    }
  });

  it("vite.config.ts lo conecta en validarPaginasConCobro con el wrangler que ya lee, y el build no sale", () => {
    const config = leer("vite.config.ts");
    const plugin = config.slice(config.indexOf("function validarPaginasConCobro"), config.indexOf("function compraEnLasPaginas"));
    expect(plugin).toMatch(/const toml = wranglerDelPortero\(\);/);
    expect(plugin).toMatch(/variablesDelPorteroEnElToml\(toml, VARIABLES_DEL_PORTERO_DE_LA_VENTA\)/);
    expect(plugin).toMatch(/problemasDeLaVentaConElPortero\(envGratisMes, delPorteroVenta\)/);
    expect(plugin).toMatch(/if \(venta\.length\) throw new Error/);
    expect(plugin.match(/wranglerDelPortero\(\)/g)).toHaveLength(1);
  });

  it("el comentario de leerPrecios da el ejemplo del precio de hoy, no el de un dólar", () => {
    const config = leer("workers/patrocinio/src/config.ts");
    expect(config).toContain(`(\`${POR_UNIDAD}\`)`);
    expect(config).not.toContain("(`sorteo:1:1:365`)");
  });
});
