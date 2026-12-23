// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarGratisMes, conGratisMes, textosConCobro, valoresDelGratisMes } from "./alta-textos-con-cobro";
import { LO_QUE_ES_UN_EVENTO, decirEnEventos, enEventos, leerRegla, montar } from "./evento-en-las-paginas";
import { T } from "./i18n";
import { setLang, usarTextos } from "./idioma";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Precios y Términos dicen lo que hace el servicio: con la regla del evento la cuentan, y sin ella quedan como están escritas. */

const PORTERO = "https://pm.example.org";
const CON_REGLA = { red: "mainnet", pago: false, evento: { horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 } };
const servidor = (cuerpo: unknown, status = 200) => vi.fn(async () => ({ status, json: async () => cuerpo }) as unknown as Response) as unknown as typeof fetch;
const cuerpoDe = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(readFileSync(resolve(process.cwd(), f), "utf8"))?.[1] ?? "";
const CLAVES = ["prNote", "prNoteComision", "prCardOrganizeFree", "prCardOrganizeLine", "nextBody", "tmPatrocinio", "tmCompraB", "tmCompraT", "prPaqT", "tmQ1B"] as const;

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
    expect(texto("prNote")).toBe("Organizá 5 eventos gratis cada mes, con todos sus premios. Para más, usá un cupón. Participar y comprobar es gratis, siempre.");
    expect(texto("prCardOrganizeFree")).toBe("5 eventos gratis");
    expect(texto("prCardOrganizeLine")).toBe("Cada mes, con todos sus premios. Para más, un cupón.");
    expect(evento()).toContain("Un evento es todo lo que sorteás en las 12 horas desde tu primer sello.");
    // Lo mismo que Términos: por el otro camino entran menos.
    expect(evento()).toContain("Entran hasta 8 sorteos si sellás con un aparato preparado, y 2 si sellás de otra forma.");
    // Quien paga la inscripción de una campaña lee acá lo mismo que en Términos y en la herramienta.
    expect(evento()).toContain("También entran hasta 8 en el primer evento en que usás lo que trae la inscripción paga de una campaña, aunque no sea el de esa campaña.");
    expect(evento()).toContain("Entran hasta 50 premios, contando los suplentes.");
    setLang("en");
    expect(texto("prNote")).toContain("Run 5 events free every month, with all their prizes.");
    expect(evento()).toContain("An event is everything you draw within 12 hours");
    expect(evento()).toContain("Up to 8 also fit in the first event where you use what a campaign's paid sign-up brings, even if it is not that campaign's event.");
    expect(document.querySelectorAll("#un-evento")).toHaveLength(1);
  });

  it("Términos cuenta la regla entera, lo que se guarda y los topes", async () => {
    abrir("terminos.html");
    await montar({ fetch: servidor(CON_REGLA), url: PORTERO });
    expect(evento()).toContain("Entran hasta 8 sorteos si sellás con un aparato preparado o si es el primer evento en que usás lo que trae la inscripción paga de una campaña, aunque no sea el de esa campaña, y 2 si sellás de otra forma.");
    expect(evento()).toContain("guarda qué sellos son del mismo evento");
    expect(evento()).toContain("Se borra a los 35 días, y puede seguir en nuestras copias de respaldo.");
    expect(texto("tmPatrocinio")).toContain("mientras te queden eventos");
  });

  it("con la venta por unidad dice el precio que manda el servicio, y nunca otro", () => {
    const frase = "Organizá 5 sorteos oficiales gratis cada mes, mientras haya lugar. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre.";
    expect(enEventos(frase, "es", { usdc: "0.50" })).toBe("Organizá 5 eventos gratis cada mes, con todos sus premios. Después, 0,50 dólares cada evento. Participar y comprobar es gratis, siempre.");
    expect(enEventos(frase, "es", { usdc: null })).toContain("Para más, pagás cada evento.");
    expect(enEventos("Run 5 Live draws for free every month, while there's room. For more, you pay for each draw you run.", "en", { usdc: "0.50" })).toBe("Run 5 events free every month, with all their prizes. After that, 0.50 dollars per event.");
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
        if (typeof v !== "string") continue;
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
    expect(String(textos.es.tmEventoDia)).toContain("corresponde a lo que ya usaste. Lo que no usaste se quita.");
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
      expect(String(textos.es[k])).toContain(`La inscripción trae eventos para sortear. Cuántos sorteos entran en cada uno está en esta página, en ${LO_QUE_ES_UN_EVENTO.es.titulo}.`);
      expect(String(textos.en[k])).toContain(`The sign-up comes with events for your draws. How many draws fit in each one is on this page, under ${LO_QUE_ES_UN_EVENTO.en.titulo}.`);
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

it("los textos nuevos cumplen las reglas en los dos idiomas", () => {
  for (const l of ["es", "en"] as const) {
    const t = LO_QUE_ES_UN_EVENTO[l];
    for (const x of [t.titulo, ...t.precios, ...t.terminos]) {
      expect(x).not.toMatch(/[;«»·—–→]|\brifa|\braffle|\bticket/i);
      if (l === "en") expect(x).toMatch(/^[\x20-\x7e]+$/);
    }
  }
});
