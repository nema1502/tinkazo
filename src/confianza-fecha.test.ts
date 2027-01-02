import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIA_DEL_LUGAR, DIA_DEL_PRECIO_FIJO, DIA_DEL_TOPE_DE_REGALO, DIA_DE_LOS_SHOWS, DIA_DE_QUIEN_LLEGA_TARDE, DIA_DE_TU_MARCA, FECHA_DEL_GRATIS_MES, conGratisMes, fechaDeLosTerminos, textosConCobro, vigenciaDeLosTerminos } from "./alta-textos-con-cobro";
import { FECHA_DE_LA_PREGUNTA } from "./confianza-activacion";
import { FECHA_DEL_AVISO_DE_ERRORES } from "./errores/fecha";
import { DIA_DEL_EVENTO_COMO_UNO } from "./evento-desde";
import { DIA_DE_LOS_NOMBRES, DIA_DEL_VIDEO } from "./video-desde";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * El día en que se prende la pregunta de si confiaste en el resultado vive en `FECHA_DE_LA_PREGUNTA`. Los textos escritos a
 * mano (el diccionario, el HTML de los términos, el mapa del sitio y la documentación del servicio) no pueden salir de esa
 * constante: esta prueba obliga a que todos digan el mismo día, y el día de prenderla dice cuál falta.
 */

const dia = fechaDeLosTerminos(FECHA_DE_LA_PREGUNTA);
const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

describe("el día de la pregunta de confianza está igual en todos los textos", () => {
  it("la constante es un día que existe", () => {
    expect(dia).not.toBeNull();
  });

  const { es, en } = dia as { es: string; en: string };
  // Lo escrito a mano trae también qué ve quien abre tarde el enlace en vivo, los nombres completos de los premios, guardar un evento al preparar su pago, Tu marca y el video (`video-desde.ts`), que son lo más nuevo, el evento que cuenta como uno (`evento-desde.ts`) y el aviso de que algo
  // falló (`errores/fecha.ts`), cada uno con su día.
  const sumado = [
    { sumado: "precio", fecha: DIA_DEL_PRECIO_FIJO },
    { sumado: "regalo", fecha: DIA_DEL_TOPE_DE_REGALO },
    { sumado: "shows", fecha: DIA_DE_LOS_SHOWS },
    { sumado: "tarde", fecha: DIA_DE_QUIEN_LLEGA_TARDE },
    { sumado: "nombres", fecha: DIA_DE_LOS_NOMBRES },
    { sumado: "lugar", fecha: DIA_DEL_LUGAR },
    { sumado: "marca", fecha: DIA_DE_TU_MARCA },
    { sumado: "video", fecha: DIA_DEL_VIDEO },
    { sumado: "evento", fecha: DIA_DEL_EVENTO_COMO_UNO },
    { sumado: "pregunta", fecha: FECHA_DE_LA_PREGUNTA },
    { sumado: "errores", fecha: FECHA_DEL_AVISO_DE_ERRORES },
  ] as const;
  const cabeza = { es: vigenciaDeLosTerminos("es", sumado), en: vigenciaDeLosTerminos("en", sumado) };

  it("la vigencia del modo Oficial, en español y en inglés, dice ese día", () => {
    expect(TEXTOS_MODO_OFICIAL.es.tmMore4?.startsWith(cabeza.es)).toBe(true);
    expect(TEXTOS_MODO_OFICIAL.en.tmMore4?.startsWith(cabeza.en)).toBe(true);
  });

  it("el diccionario de i18n.ts, en los dos idiomas, dice ese día en los términos de la pregunta y en su vigencia", () => {
    const fuente = leer("src/i18n.ts");
    expect(fuente).toContain(`tmTrust: "Desde el ${es}, después de comprobar un resultado`);
    expect(fuente).toContain(`tmTrust: "Since ${en}, after you check a result`);
    expect(fuente).toMatch(new RegExp(`tmMore4: \`Vigentes desde el [^\`]* El ${es} habíamos sumado la pregunta de si confiaste en el resultado, después de comprobarlo\\.`));
    expect(fuente).toMatch(new RegExp(`tmMore4: \`In effect since [^\`]* On ${en} we had added the question about whether you trusted the result, after checking it\\.`));
  });

  it("terminos.html dice ese día en los términos de la pregunta y en su vigencia", () => {
    const html = leer("terminos.html");
    expect(html).toContain(`<li data-i="tmTrust">Desde el ${es}, después de comprobar un resultado`);
    expect(html).toContain(`<li data-i="tmMore4">${cabeza.es}`);
  });

  it("el mapa del sitio no dice que los términos cambiaron antes de ese día", () => {
    // La fecha del mapa sigue al texto (`scripts/lib/fechas-del-mapa.test.mjs`): puede ser posterior, nunca anterior.
    const enElMapa = /terminos\.html<\/loc><lastmod>([^<]+)</.exec(leer("public/sitemap.xml"))?.[1] ?? "";
    expect(enElMapa >= FECHA_DE_LA_PREGUNTA, `${enElMapa} contra ${FECHA_DE_LA_PREGUNTA}`).toBe(true);
  });

  it("la vigencia con la compra nombra ese día, con lo mismo que el diccionario", () => {
    const conCompra = textosConCobro("2030-01-01");
    expect(conCompra.es.tmMore4).toContain(`El ${es} habíamos sumado la pregunta de si confiaste en el resultado, después de comprobarlo.`);
    expect(conCompra.en.tmMore4).toContain(`On ${en} we had added the question about whether you trusted the result, after checking it.`);
  });

  it("la documentación del servicio dice ese día donde cuenta desde cuándo se pregunta", () => {
    const doc = leer("workers/enlaces/README.md");
    expect(doc).toContain(`El sitio la manda desde el ${es}`);
    expect(doc).toContain(`### Respuestas de confianza: prendidas desde el ${es}`);
    expect(doc).toContain(`https://c.tinkazo.app/v1/contar\` desde el ${es}`);
    expect(doc).toContain(`que la pregunta se hizo desde el ${es} hasta ese día`);
  });

  it("con el gratis por mes prendido, los términos abren con el tope de los sorteos gratis y nombran debajo qué shows se vieron, qué ve quien llega tarde al en vivo, los nombres completos de los premios, guardar un evento al preparar su pago, Tu marca, el video, el evento que cuenta como uno, la pregunta, el aviso de que algo falló y el gratis por mes, una sola vez", () => {
    const evento = fechaDeLosTerminos(DIA_DEL_EVENTO_COMO_UNO) as { es: string; en: string };
    const video = fechaDeLosTerminos(DIA_DEL_VIDEO) as { es: string; en: string };
    const precio = fechaDeLosTerminos(DIA_DEL_PRECIO_FIJO) as { es: string; en: string };
    const shows = fechaDeLosTerminos(DIA_DE_LOS_SHOWS) as { es: string; en: string };
    const tope = fechaDeLosTerminos(DIA_DEL_TOPE_DE_REGALO) as { es: string; en: string };
    const tarde = fechaDeLosTerminos(DIA_DE_QUIEN_LLEGA_TARDE) as { es: string; en: string };
    const nombres = fechaDeLosTerminos(DIA_DE_LOS_NOMBRES) as { es: string; en: string };
    const marca = fechaDeLosTerminos(DIA_DE_TU_MARCA) as { es: string; en: string };
    const gratis = fechaDeLosTerminos(FECHA_DEL_GRATIS_MES) as { es: string; en: string };
    const aviso = fechaDeLosTerminos(FECHA_DEL_AVISO_DE_ERRORES) as { es: string; en: string };
    const lugar = fechaDeLosTerminos(DIA_DEL_LUGAR) as { es: string; en: string };
    const html = conGratisMes(leer("terminos.html"), "es", 5);
    expect(html).toContain(`<li data-i="tmMore4">Vigentes desde el ${precio.es}, cuando sumamos el precio fijo para organizar un sorteo con tu marca y lo que cuesta mandar un premio. El ${tope.es} habíamos sumado el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis. El ${shows.es} habíamos sumado que tu navegador recuerde qué shows viste. El ${tarde.es} habíamos sumado que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos. El ${nombres.es} habíamos sumado que tu navegador recuerde los nombres completos de los premios. El ${lugar.es} habíamos sumado guardar un evento desde que preparás su pago. El ${marca.es} habíamos sumado Tu marca. El ${video.es} habíamos sumado el video de cada sorteo y que tu navegador recuerde con qué juego se vio. El ${evento.es} habíamos sumado el evento entero que cuenta como uno solo. El ${es} habíamos sumado la pregunta de si confiaste en el resultado, después de comprobarlo. El ${aviso.es} habíamos sumado el aviso que la página nos manda sola cuando algo falla. El ${gratis.es} habíamos sumado los sorteos oficiales gratis de cada mes. El 11 de noviembre de 2026 habíamos sumado el modo Oficial`);
    expect(html.match(/Vigentes desde el/g)).toHaveLength(1);
    const ingles = conGratisMes(TEXTOS_MODO_OFICIAL.en.tmMore4 as string, "en", 5);
    expect(ingles).toMatch(new RegExp(`^In effect since ${precio.en}, when we added the fixed price to organize a draw with your brand and what sending a prize costs\\. On ${tope.en} we had added the limit of 8 draws in 24 hours if you have only had free draws\\. On ${shows.en} we had added having your browser remember which shows you watched\\. On ${tarde.en} we had added letting anyone who opens the live link late see who won the last two draws\\. On ${nombres.en} we had added having your browser remember the full names of the prizes\\. On ${lugar.en} we had added keeping an event from the moment you get ready to pay for it\\. On ${marca.en} we had added Your brand\\. On ${video.en} we had added the video of each draw and having your browser remember which game it was shown with\\. On ${evento.en} we had added whole events that count as one\\. On ${en} we had added the question about whether you trusted the result, after checking it\\. On ${aviso.en} we had added the report the page sends us by itself when something fails\\. On ${gratis.en} we had added free Live draws each month\\. On November 11, 2026`));
  });
});
