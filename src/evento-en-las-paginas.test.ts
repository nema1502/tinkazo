// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIA_DEL_TOPE_DE_REGALO, aplicarGratisMes, conGratisMes, fechaDeLosTerminos, textosConCobro, valoresDelGratisMes } from "./alta-textos-con-cobro";
import { LO_QUE_ES_UN_EVENTO, conNumeros, decirEnEventos, enEventos } from "./evento-dicho-en-las-paginas";
import { leerRegla, montar } from "./evento-en-las-paginas";
import { T } from "./i18n";
import { setLang, textos, usarTextos } from "./idioma";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Precios y Términos dicen lo que hace el servicio: con la regla del evento la cuentan, y sin ella quedan como están escritas. */

const PORTERO = "https://pm.example.org";
const CON_REGLA = { red: "mainnet", pago: false, evento: { horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 } };
const servidor = (cuerpo: unknown, status = 200) => vi.fn(async () => ({ status, json: async () => cuerpo }) as unknown as Response) as unknown as typeof fetch;
const cuerpoDe = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(readFileSync(resolve(process.cwd(), f), "utf8"))?.[1] ?? "";
const CLAVES = ["prNote", "prNoteComision", "prCardOrganizeFree", "prCardOrganizeLine", "nextBody", "tmPatrocinio", "tmCompraB", "tmCompraT", "prPaqT", "tmQ1B", "tmUnoT", "tmUnoA", "tmUnoB", "tmUnoC"] as const;

/** Los textos de la página como salen publicados: con los sorteos gratis de cada mes. */
const publicados = (l: "es" | "en"): Record<string, string> =>
  Object.fromEntries(CLAVES.map((k) => [k, valoresDelGratisMes(5)[l][k]?.[1] ?? conGratisMes(String((T[l] as Record<string, unknown>)[k]), l, 5)]));

/** La página con la cara nueva, como sale del armado con `VITE_SITIO_NUEVO=1`. */
const conLaCaraNueva = (pagina: string): string =>
  paginaNueva(pagina, readFileSync(resolve(process.cwd(), pagina), "utf8"), { VITE_SITIO_NUEVO: "1" }, { ...T.es, ...TEXTOS_SITIO.es }) ?? "";

const abrir = (pagina: string, html: string = cuerpoDe(pagina)): void => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const s of doc.querySelectorAll("script")) s.remove();
  document.body.replaceChildren(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  usarTextos({ es: publicados("es"), en: publicados("en") });
  setLang("es");
};
const texto = (clave: string): string => document.querySelector(`[data-i="${clave}"]`)?.textContent ?? "";
const evento = (): string => document.getElementById("un-evento")?.textContent ?? "";

beforeEach(() => void history.replaceState(null, "", "/"));
afterEach(() => {
  document.body.replaceChildren();
  usarTextos(T);
  setLang("es");
});

describe("con el servicio contando por evento", () => {
  it("Precios lo dice en la primera línea y en la tarjeta, y explica qué es un evento", async () => {
    abrir("precios.html");
    expect(await montar({ fetch: servidor(CON_REGLA), url: PORTERO })).toBe(true);
    expect(texto("prNote")).toBe("Organizá 5 eventos gratis cada mes, con todos sus premios, mientras haya lugar. Para más, usá un cupón. Participar y comprobar es gratis, siempre.");
    expect(texto("prCardOrganizeFree")).toBe("5 eventos gratis");
    expect(texto("prCardOrganizeLine")).toBe("Cada mes, con todos sus premios, mientras haya lugar.");
    expect(evento()).toContain("Un evento dura 12 horas y empieza con tu primer sorteo en el modo Oficial. Todo lo que sorteás en ese tiempo cuenta como uno solo.");
    // Lo mismo que Términos: por el otro camino entran menos.
    expect(evento()).toContain("Entran hasta 8 sorteos si los hacés con la huella, la cara o el PIN que activaste en Tinkazo. Si los hacés de otra forma, entran 2.");
    // Quien paga la inscripción de una campaña lee acá lo mismo que en Términos y en la herramienta.
    expect(evento()).toContain("¿Pagaste para que la gente se anote sola en tu evento? En el primer evento que uses de ese pago entran hasta 8, los hagas como los hagas.");
    expect(evento()).toContain("Entran hasta 50 premios, contando los suplentes. Con más premios, cuenta como 2 eventos.");
    expect(evento()).toContain("Si un sorteo no entra, cuenta como otro evento, y te lo decimos antes.");
    setLang("en");
    expect(texto("prNote")).toContain("Run 5 events free every month, with all their prizes, while there's room.");
    expect(evento()).toContain("An event lasts 12 hours and starts with your first draw in Live mode.");
    expect(evento()).toContain("It fits up to 8 draws if you run them with the fingerprint, face or PIN you turned on in Tinkazo. If you run them another way, it fits 2.");
    expect(evento()).toContain("Did you pay so people can sign up on their own at your event? The first event you use from that payment fits up to 8, however you run them.");
    expect(document.querySelectorAll("#un-evento")).toHaveLength(1);
  });

  it("Términos cuenta la regla entera, desde qué día, lo que se guarda y los topes", async () => {
    // Sin preguntarle a nadie ya está escrita en la página, con la línea que la hace cierta mientras el servicio cuente sorteos.
    const escrita = new DOMParser().parseFromString(cuerpoDe("terminos.html"), "text/html").getElementById("un-evento")?.textContent ?? "";
    expect(escrita).toContain("Desde el 23 de diciembre de 2026, un evento es todo lo que sorteás en el modo Oficial en las 12 horas desde tu primer sello");
    expect(escrita).toContain("Si la herramienta todavía te dice cuántos sorteos te quedan, y no cuántos eventos, cada sorteo usa uno de ellos.");
    abrir("terminos.html");
    await montar({ fetch: servidor({ ...CON_REGLA, evento: { ...CON_REGLA.evento, tandas: 9 } }), url: PORTERO });
    // Con el servicio contando por evento manda el número del servicio, esa línea sobra y no queda nada repetido.
    expect(evento()).toContain("Desde el 23 de diciembre de 2026, un evento es todo lo que sorteás en el modo Oficial en las 12 horas desde tu primer sello");
    expect(evento()).toContain("Entran hasta 9 sorteos si sellás con un aparato preparado");
    expect(evento()).not.toContain("Si la herramienta todavía");
    expect(document.querySelectorAll("#un-evento h3")).toHaveLength(1);
    setLang("en");
    expect(evento()).toContain("Since December 23, 2026, an event is everything you draw in Live mode within 12 hours of your first seal");
    expect(document.querySelectorAll("#un-evento")).toHaveLength(1);
    document.body.replaceChildren();

    abrir("terminos.html");
    await montar({ fetch: servidor(CON_REGLA), url: PORTERO });
    expect(evento()).toContain("Entran hasta 8 sorteos si sellás con un aparato preparado o si es el primer evento en que usás lo que trae la inscripción paga de una campaña, aunque no sea el de esa campaña, y 2 si sellás de otra forma.");
    expect(evento()).toContain("guarda qué sellos son del mismo evento");
    expect(evento()).toContain("Se borra a los 35 días, y puede seguir en nuestras copias de respaldo.");
    expect(texto("tmPatrocinio")).toContain("mientras te queden eventos");
  });

  it("la historia de los Términos no se convierte: cada día se sumaron sorteos, no eventos", async () => {
    abrir("terminos.html");
    const historia = { es: "El 30 de noviembre de 2026 habíamos sumado los sorteos oficiales gratis de cada mes.", en: "On November 30, 2026 we had added free Live draws each month." };
    usarTextos({ es: { ...publicados("es"), tmMore4: historia.es }, en: { ...publicados("en"), tmMore4: historia.en } });
    setLang("es");
    await montar({ fetch: servidor(CON_REGLA), url: PORTERO });
    expect(textos("es")["tmMore4"]).toBe(historia.es);
    expect(textos("en")["tmMore4"]).toBe(historia.en);
    expect(texto("tmPatrocinio")).toContain("eventos");
  });

  it("con la venta por unidad dice el precio que manda el servicio, y nunca otro", () => {
    const frase = "Organizá gratis 5 veces cada mes, mientras haya lugar. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre.";
    expect(enEventos(frase, "es", { usdc: "0.50" })).toBe("Organizá 5 eventos gratis cada mes, con todos sus premios, mientras haya lugar. Después, 0,50 dólares cada evento. Participar y comprobar es gratis, siempre.");
    expect(enEventos(frase, "es", { usdc: null })).toContain("Para más, pagás cada evento.");
    expect(enEventos("Run your draws for free 5 times a month, while there's room. For more, you pay for each draw you run.", "en", { usdc: "0.50" })).toBe("Run 5 events free every month, with all their prizes, while there's room. After that, 0.50 dollars per event.");
    // Sin la condición en la frase de origen, no se inventa.
    expect(enEventos("Organizá gratis 5 veces cada mes.", "es", { usdc: null })).toBe("Organizá 5 eventos gratis cada mes, con todos sus premios.");
    expect(leerRegla({ ...CON_REGLA, pago: true, unidad: { usdc: "0.50" } })?.usdc).toBe("0.50");
    expect(leerRegla({ ...CON_REGLA, unidad: { usdc: "0.50" } })?.usdc).toBeNull();
  });
});

describe("ningún renglón queda contando sorteos oficiales", () => {
  /** Todas las claves que se ven en las dos páginas, con la cara de hoy y con la nueva. */
  const claves = [...new Set(["precios.html", "terminos.html"].flatMap((p) => [readFileSync(resolve(process.cwd(), p), "utf8"), conLaCaraNueva(p)]).flatMap((h) => [...h.matchAll(/data-i(?:-[a-z-]+)?="([^"]+)"/g)].map((m) => m[1] as string)))];
  const diccionario = (o: { venta: boolean; porMes: boolean }) => {
    const base = { es: { ...T.es, ...TEXTOS_SITIO.es, ...(o.venta ? textosConCobro().es : {}) }, en: { ...T.en, ...TEXTOS_SITIO.en, ...(o.venta ? textosConCobro().en : {}) } } as Record<"es" | "en", Record<string, unknown>>;
    if (o.porMes) aplicarGratisMes(base, 5);
    return { es: Object.fromEntries(claves.map((k) => [k, base.es[k]])), en: Object.fromEntries(claves.map((k) => [k, base.en[k]])) } as Record<"es" | "en", Record<string, unknown>>;
  };

  it.each([
    { venta: false, porMes: false },
    { venta: false, porMes: true },
    { venta: true, porMes: false },
    { venta: true, porMes: true },
  ])("con %o", (o) => {
    const textos = diccionario(o);
    const antes = JSON.stringify(textos);
    // Antes sí los cuentan, y en más de diez renglones: si no, esta prueba no miraría nada.
    expect(antes.match(/sorteos oficiales/g)?.length ?? 0).toBeGreaterThan(10);
    usarTextos(textos as never);
    decirEnEventos({ horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50, usdc: o.venta ? "0.50" : null });
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(textos[l])) {
        // La historia de los Términos queda como pasó (se mira aparte).
        if (typeof v !== "string" || k === "tmMore4") continue;
        expect(v, `${l} ${k}`).not.toMatch(/[Ss]orteos? oficial|sorteos gratis|Live draw|free draws|\ban events\b|\ba event\b|eventos de ese evento/);
      }
    }
    // Lo que se compra, se devuelve o se junta se llama igual que arriba. Los demás sorteos de estas páginas son los de verdad.
    const LO_QUE_SE_TIENE = ["tmCompraB", "tmCompraPago", "tmCompraDevolver", "tmCompraDatos", "tmLlaveOtro", "tmEventoDia"];
    for (const k of LO_QUE_SE_TIENE) {
      if (!(k in textos.es) || typeof textos.es[k] !== "string") continue;
      const [es, en] = [textos.es[k], textos.en[k]].map((x) => String(x).replace("Participar en un sorteo", "").replace("Joining a draw", "")) as [string, string];
      expect(es, `es ${k}`).not.toMatch(/sorteo/i);
      expect(en, `en ${k}`).not.toMatch(/\bdraws?\b/i);
    }
    if (o.venta) expect(String(textos.es.tmCompraDatos)).toContain("(cuántos eventos, el monto, la nota y cuándo vence)");
    expect(String(textos.es.tmEventoDia)).toContain("Una prueba no cuenta. Ese evento se quita.");
    expect(String(textos.es.tmPatrocinio)).toContain(o.porMes ? "La primera vez, tus 5 eventos gratis valen 60 días." : "Los 3 eventos gratis se dan una sola vez por persona");
    expect(String(textos.es.tmLlaveOtro)).toContain("los eventos que te quedan siguen con tu cuenta de Google");
    expect(String(textos.en.tmLlaveGuarda)).toContain("how many events you have left");
    // El renglón largo de los datos, que habla de sorteos de verdad y también de lo que se recibe y se compra.
    expect(String(textos.es.tmMore1)).toContain("Para no darte dos veces lo que trae un cupón del mismo evento si entrás por otro camino, guarda también un código hecho con tu correo junto al evento.");
    expect(String(textos.es.tmMore1)).toContain("Si canjeás un cupón o comprás eventos en un aparato que sella con tu huella");
    expect(String(textos.en.tmMore1)).toContain("To avoid giving you twice what a coupon for the same event brings if you come in another way, it also stores a code made from your email next to the event.");
    expect(String(textos.en.tmMore1)).toContain("If you redeem a coupon or buy events on a device");
    expect(`${String(textos.es.tmMore1)} ${String(textos.en.tmMore1)}`).not.toMatch(/comprás sorteos|los sorteos de un mismo evento|buy draws|the draws of the same event/);
    // La inscripción no promete todos los sorteos de su evento: lleva a lo que entra en cada uno, con el nombre que tiene en la página.
    for (const k of ["tmEventoB", "tmEventoBDolares"]) {
      expect(String(textos.es[k])).toContain(`La inscripción trae un evento para sortear. Cuántos sorteos entran está en esta página, en ${LO_QUE_ES_UN_EVENTO.es.titulo}.`);
      expect(String(textos.en[k])).toContain(`The sign-up comes with one event for your draws. How many draws fit is on this page, under ${LO_QUE_ES_UN_EVENTO.en.titulo}.`);
      expect(`${String(textos.es[k])} ${String(textos.en[k])}`).not.toMatch(/todos los sorteos|all the draws/);
    }
  });
});

describe("con la cara nueva del sitio", () => {
  it.each(["precios.html", "terminos.html"])("%s también trae el código que lo dice", (pagina) => {
    const doc = new DOMParser().parseFromString(conLaCaraNueva(pagina), "text/html");
    expect([...doc.querySelectorAll("script[type=module]")].map((x) => x.getAttribute("src"))).toContain("/src/evento-en-las-paginas.ts");
  });

  it("Precios lo explica en su propio panel, debajo de la entrada y nunca adentro", async () => {
    abrir("precios.html", conLaCaraNueva("precios.html"));
    expect(await montar({ fetch: servidor(CON_REGLA), url: PORTERO })).toBe(true);
    expect(texto("prCardOrganizeFree")).toBe("5 eventos gratis");
    const caja = document.getElementById("un-evento");
    expect(caja?.previousElementSibling?.classList.contains("s-esc")).toBe(true);
    expect(caja?.className).toBe("s-seccion s-paneles");
    expect(caja?.querySelector(":scope > .s-panel.precios-seccion > h2")?.textContent).toBe("Un evento cuenta como uno");
    setLang("en");
    expect(document.querySelectorAll("#un-evento h2")).toHaveLength(1);
  });

  it("Términos lo pone después de lo primero que dice", async () => {
    abrir("terminos.html", conLaCaraNueva("terminos.html"));
    await montar({ fetch: servidor(CON_REGLA), url: PORTERO });
    expect(document.querySelector('[data-i="tmQ1T"]')?.closest("article")?.nextElementSibling?.id).toBe("un-evento");
  });
});

describe("con un servicio que no cuenta por evento, o sin respuesta", () => {
  it("la página queda igual, letra por letra", async () => {
    const cae = vi.fn(async () => {
      throw new TypeError("sin red");
    }) as unknown as typeof fetch;
    for (const f of [servidor({ red: "mainnet", pago: false }), servidor({ ...CON_REGLA, evento: { horas: 12 } }), servidor({ ...CON_REGLA, red: "testnet" }), servidor(CON_REGLA, 503), cae]) {
      abrir("precios.html");
      const antes = document.body.textContent;
      expect(await montar({ fetch: f, url: PORTERO })).toBe(false);
      expect(document.body.textContent).toBe(antes);
    }
    expect(await montar({ fetch: servidor(CON_REGLA), url: null })).toBe(false);
  });

  it("lo que se dice baja aparte, recién con la respuesta: si no baja, la página queda igual y no se rompe nada", async () => {
    const bajar = vi.fn(() => Promise.reject(new TypeError("sin red")));
    abrir("precios.html");
    const antes = document.body.textContent;
    // Sin la regla no se pide.
    expect(await montar({ fetch: servidor({ red: "mainnet", pago: false }), url: PORTERO, bajar })).toBe(false);
    expect(bajar).not.toHaveBeenCalled();
    expect(await montar({ fetch: servidor(CON_REGLA), url: PORTERO, bajar })).toBe(false);
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toBe(antes);
    // Y la entrada no lo lleva adentro: con un import de los de arriba, cada visita bajaría los textos.
    const entrada = readFileSync(resolve(process.cwd(), "src/evento-en-las-paginas.ts"), "utf8");
    expect(entrada).toContain('import("./evento-dicho-en-las-paginas")');
    expect(entrada).not.toMatch(/from "\.\/evento-dicho-en-las-paginas"/);
  });

  it("no espera para siempre: el pedido lleva un plazo, y si se corta la página queda igual", async () => {
    vi.useFakeTimers();
    try {
      const mudo = vi.fn((_u: unknown, i?: RequestInit) => new Promise<Response>((_, falla) => i?.signal?.addEventListener("abort", () => falla(i.signal?.reason)))) as unknown as typeof fetch;
      const r = montar({ fetch: mudo, url: PORTERO });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await r).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("lo que está escrito en Términos es lo mismo que manda el servicio, con los números de su código", () => {
  const codigo = readFileSync(resolve(process.cwd(), "workers/patrocinio/src/eventos.ts"), "utf8");
  const numero = (nombre: string): number => Number(new RegExp(`export const ${nombre} = (\\d+)`).exec(codigo)?.[1]);
  const regla = { horas: numero("EVENTO_MS"), tandas: numero("TANDAS_CON_LLAVE"), tandasSinLlave: numero("TANDAS_SIN_LLAVE"), premios: 50 };
  expect(regla).toEqual({ horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 });
  // El evento de una campaña recibe esos mismos 8 con `APARTAR_PAGADO` apagada, y los de `CIERRES_POR_EVENTO` prendida: el día que se prende,
  // estos textos cambian con ella (docs/operacion.md, Lo apartado para quien pagó).
  const prendida = /^APARTAR_PAGADO = "1"$/m.test(readFileSync(resolve(process.cwd(), "workers/patrocinio/wrangler.toml"), "utf8"));
  expect(LO_QUE_ES_UN_EVENTO.es.terminos[0]?.includes("con un aparato preparado o si es el primer evento en que usás lo que trae la inscripción paga")).toBe(!prendida);
  expect(LO_QUE_ES_UN_EVENTO.es.precios[2]?.includes("{tandas}")).toBe(!prendida);
  const html = readFileSync(resolve(process.cwd(), "terminos.html"), "utf8");
  for (const l of ["es", "en"] as const) {
    const [a, c] = LO_QUE_ES_UN_EVENTO[l].terminos.map((x) => conNumeros(x, regla, l));
    expect([T[l].tmUnoT, T[l].tmUnoA, T[l].tmUnoC], l).toEqual([LO_QUE_ES_UN_EVENTO[l].titulo, a, c]);
    expect(String(T[l].tmUnoC), l).toContain(l === "es" ? `hasta ${numero("SELLOS_POR_DIA")} sorteos en 24 horas y ${numero("SELLOS_POR_MES")} por mes` : `up to ${numero("SELLOS_POR_DIA")} draws in 24 hours and ${numero("SELLOS_POR_MES")} per month`);
    // Con solo sorteos de regalo son los de un evento entero (`SELLOS_DE_REGALO`).
    expect(codigo).toContain("export const SELLOS_DE_REGALO = TANDAS_CON_LLAVE;");
    expect(String(T[l].tmUnoC), l).toContain(l === "es" ? `si solo tuviste sorteos gratis son ${regla.tandas} en 24 horas, y hasta ${numero("SELLOS_POR_DIA")} si` : `if you have only had free draws it is ${regla.tandas} in 24 hours, and up to ${numero("SELLOS_POR_DIA")} if`);
    // El día de esa regla es el mismo que dice la vigencia: si la salida se corre, cambian los dos.
    expect(String(T[l].tmUnoC), l).toContain(`${l === "es" ? "Desde el" : "Since"} ${fechaDeLosTerminos(DIA_DEL_TOPE_DE_REGALO)?.[l]}, `);
  }
  for (const k of ["tmUnoT", "tmUnoA", "tmUnoB", "tmUnoC"] as const) expect(html, k).toContain(`data-i="${k}">${String(T.es[k])}<`);
});

describe("las frases que no le preguntan nada al servicio", () => {
  /** La portada, Cómo funciona, La ruleta y la descripción de Precios van fijas: tienen que ser ciertas con la regla y sin ella. */
  const FIJAS = ["faq3a", "cfCostoB", "rulF3B", "descPrecios"] as const;

  it.each([
    ["con cupón", false],
    ["con la compra abierta", true],
  ] as const)("%s, los gratis se cuentan en veces: ni sorteos ni eventos", (_n, venta) => {
    const base = { es: { ...T.es, ...(venta ? textosConCobro().es : {}) }, en: { ...T.en, ...(venta ? textosConCobro().en : {}) } } as Record<"es" | "en", Record<string, unknown>>;
    aplicarGratisMes(base, 5);
    for (const k of FIJAS) {
      const [es, en] = [String(base.es[k]), String(base.en[k])];
      expect(es, `es ${k}`).toMatch(/gratis (?:hasta )?5 veces (?:cada|por) mes/);
      expect(en, `en ${k}`).toMatch(/for free (?:up to )?5 times a month/);
      expect(es, `es ${k}`).not.toMatch(/\d+ (?:sorteos|eventos)[^.]*gratis|gratis[^.]*\d+ (?:sorteos|eventos)/);
      expect(en, `en ${k}`).not.toMatch(/\d+ (?:free )?(?:Live draws|draws|events)/);
    }
  });

  it("en el HTML que sale publicado, también en lo que leen los buscadores", () => {
    for (const p of ["index.html", "como-funciona.html", "ruleta-de-nombres.html", "precios.html"]) {
      const html = conGratisMes(readFileSync(resolve(process.cwd(), p), "utf8"), "es", 5);
      expect(html, p).toMatch(/gratis (?:hasta )?5 veces (?:cada|por) mes/);
      expect(html.replace(/data-i="prCardOrganizeLine">[^<]*/g, ""), p).not.toMatch(/\d+ sorteos oficiales gratis/);
    }
  });

  it("y con la regla, en Precios la descripción también dice eventos", () => {
    for (const v of [
      "Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis 5 veces cada mes, mientras haya lugar. Para más, usá un cupón.",
      "Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis hasta 5 veces por mes, y las campañas con premios pagan una comisión.",
    ]) expect(enEventos(v, "es", { usdc: null })).toMatch(/Quien organiza (?:tiene|recibe hasta) 5 eventos gratis/);
    expect(enEventos("Organizers can run them for free 5 times a month, while there's room. For more, use a coupon.", "en", { usdc: null })).toBe("Organizers run 5 events free every month, with all their prizes, while there's room. For more, use a coupon.");
    expect(enEventos("Organizers can run them for free up to 5 times a month, and campaigns with prizes pay a fee.", "en", { usdc: null })).toBe("Organizers get up to 5 free events a month, and campaigns with prizes pay a fee.");
  });
});

it("Precios lo dice con palabras de todos los días: sin sellos, sin aparatos preparados y sin nombrar algo que no se explicó (#854)", () => {
  for (const x of LO_QUE_ES_UN_EVENTO.es.precios) expect(x).not.toMatch(/sell[oaá]|aparato|preparad|inscripción|campaña/i);
  for (const x of LO_QUE_ES_UN_EVENTO.en.precios) expect(x).not.toMatch(/\bseal|device|set up|sign-up|campaign/i);
});

it("los textos nuevos cumplen las reglas en los dos idiomas", () => {
  for (const l of ["es", "en"] as const) {
    const t = LO_QUE_ES_UN_EVENTO[l];
    for (const x of [t.titulo, ...t.precios, ...t.terminos, String(T[l].tmUnoB)]) {
      expect(x).not.toMatch(/[;«»·—–→]|\brifa|\braffle|\bticket/i);
      if (l === "en") expect(x).toMatch(/^[\x20-\x7e]+$/);
    }
  }
});
