import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { EN, ES } from "./marca-de-empresa/textos-camino";

/**
 * Los textos del logo de la comunidad: en los dos idiomas, sin el separador
 * punto medio, sin las palabras que no van, y que lo que dicen sea lo que se
 * puede afirmar.
 */

const CLAVES = [
  "logoHecho", "logoHechoCon", "logoAlt", "logoPoner", "logoPuesto", "logoDeshacer", "logoDespues", "logoDespuesAviso", "logoPerdido", "logoReintentar", "logoNoAbrio", "logoComprobar", "tmLogoT", "tmLogoB", "prLogoNota",
] as const;

describe("textos del logo", () => {
  it("cada clave es una cadena en español y en inglés", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es ${k}`).toBe("string");
      expect(typeof T.en[k], `en ${k}`).toBe("string");
      expect(String(T.es[k]).length).toBeGreaterThan(3);
    }
  });

  it("ninguno usa el punto medio, ni rifa, apuesta o raffle", () => {
    for (const k of CLAVES) {
      for (const l of ["es", "en"] as const) {
        const v = String(T[l][k]);
        expect(v, `${l} ${k}`).not.toContain("·");
        expect(v, `${l} ${k}`).not.toMatch(/\brifa|apuesta|raffle/i);
      }
    }
  });

  it("el español usa voseo, no tuteo", () => {
    for (const k of ["logoPerdido", "logoNoAbrio", "logoComprobar", "tmLogoB"] as const) {
      expect(String(T.es[k]), k).not.toMatch(/\b(?:puedes|tienes|sube|usa|prueba|escríbenos|escribenos)\b/i);
    }
  });

  it("el logo es para los sorteos de empresa: lo dicen Precios y los Términos, en los dos idiomas", () => {
    for (const k of ["prLogoNota", "tmLogoB"] as const) {
      expect(String(T.es[k]), k).toContain("Tu marca");
      expect(String(T.en[k]), k).toContain("Your brand");
      expect(String(T.es[k]), k).not.toMatch(/para todos|de tu comunidad/);
      expect(String(T.en[k]), k).not.toMatch(/for everyone|community/);
    }
    // Todos los lugares donde sale, y qué no se puede borrar.
    expect(T.es.tmLogoB).toMatch(/en la foto, en el video y, cifrado, en el enlace corto.*Una foto o un video ya compartidos/);
    expect(T.en.tmLogoB).toMatch(/in the image, in the video and, encrypted, in the short link.*an image or a video that has already/);
    expect(T.es.tmLogoB).toMatch(/Va en los sorteos de empresa/);
    expect(T.en.tmLogoB).toMatch(/goes on company draws/);
    // Lo que se guarda con la marca, dónde queda, cómo se saca, y dónde está el logo de quien ya tenía uno.
    expect(T.es.tmLogoB).toMatch(/guarda acá también su nombre, color, redes y bases\./);
    expect(T.es.tmLogoB).toMatch(/Todo se saca ahí\./);
    expect(T.en.tmLogoB).toMatch(/You remove it all there\./);
  });

  it("«Hecho con Tinkazo» sale igual en lo gratis y en precios", () => {
    expect(T.es.logoHecho).toBe("Hecho con Tinkazo");
    expect(T.en.logoHecho).toBe("Made with Tinkazo");
    expect(String(T.es.prLogoNota)).toContain("Hecho con Tinkazo");
    expect(String(T.en.prLogoNota)).toContain("Made with Tinkazo");
  });

  it("precios dice dónde se ve el logo de una empresa, y nada que ese sorteo no muestre (#854)", () => {
    // Una campaña se sella con el logo de su empresa (`ui/logo-del-sello.ts`), igual que Sortear con mi marca, con la leyenda al lado.
    expect(String(T.es.prLogoNota)).toContain("En una campaña se ve en la página para anotarse, en la espera, en el juego, cuando sale quien gana y en la foto del resultado. Si sorteás con tu marca, también en el juego y en la foto. En el juego va con Hecho con Tinkazo al lado.");
    expect(String(T.en.prLogoNota)).toContain("In a campaign, people see it on the sign-up page, during the wait, in the game, when the winner comes out and in the result photo. If you draw with your brand, it's also in the game and in the photo. In the game it goes with Made with Tinkazo beside it.");
  });

  it("lo de una empresa no se ofrece gratis: ni su logo ni armar su campaña, en los dos idiomas", () => {
    expect(T.es.prLogoNota).toMatch(/^El logo va en los sorteos de empresa\./);
    expect(T.en.prLogoNota).toMatch(/^The logo goes on company draws\./);
    const suyos = [...(["prLogoNota", "tmLogoB"] as const).flatMap((k) => [T.es[k], T.en[k]]), ...[ES, EN].flatMap((d) => [d.sinPagar, d.cuesta, d.cuestaMano, d.cuestaConEnvio, d.cuestaTotal, d.pagas, d.pruebaB])];
    for (const v of suyos) expect(String(v)).not.toMatch(/gratis|\bfree\b/i);
  });

  it("la franja de comprobar dice lo que se sabe: quién lo agregó, que Tinkazo no lo revisó y que no se comprueba", () => {
    for (const l of ["es", "en"] as const) {
      const v = String(T[l].logoComprobar);
      expect(v).toMatch(l === "es" ? /quien armó este enlace\. Tinkazo no lo revisó/ : /whoever made this link/);
      expect(v).toMatch(l === "es" ? /Tinkazo no lo revisó/ : /Tinkazo did not review it/);
      expect(v).toMatch(l === "es" ? /no es parte de lo que se comprueba/ : /not part of what gets checked/);
      expect(v).toContain("hola@tinkazo.app");
    }
  });

  it("que el logo de un sponsor no va lo dicen los términos, no una línea en la ventana", () => {
    expect(String(T.es.tmLogoB)).toMatch(/El de un sponsor o el de otra persona no va/);
    expect(String(T.en.tmLogoB)).toMatch(/A sponsor's or someone else's doesn't belong here/);
  });

  it("Hecho con Tinkazo se parte en dos renglones sin cambiar lo que dice", () => {
    for (const l of ["es", "en"] as const) expect(`${String(T[l].logoHechoCon)} Tinkazo`).toBe(T[l].logoHecho);
  });

  it("los términos dicen cuánto queda un logo borrado que usa un sorteo, y qué sale cuando hay ocho", () => {
    expect(String(T.es.tmLogoB)).toMatch(/sin mostrarlo/);
    expect(String(T.es.tmLogoB)).toMatch(/lo borra después de que borrás ese sorteo/);
    expect(String(T.es.tmLogoB)).toMatch(/El de un ensayo queda un día/);
    expect(String(T.es.tmLogoB)).toMatch(/primero uno que ningún sorteo use/);
    expect(String(T.es.tmLogoB)).not.toMatch(/mientras esté ese sorteo/);
    expect(String(T.en.tmLogoB)).toMatch(/without showing it/);
    expect(String(T.en.tmLogoB)).toMatch(/deletes it after you delete that draw/);
    expect(String(T.en.tmLogoB)).toMatch(/The one from a rehearsal stays for a day/);
    expect(String(T.en.tmLogoB)).toMatch(/first one that no draw uses/);
  });

  it("los términos dicen que los logos guardados sin mostrar también tienen tope, y qué pasa con su sorteo", () => {
    // `guardarLogo` deja ocho de esos: con más, al guardar otro se van los de uso más viejo aunque un sorteo los use.
    const es = String(T.es.tmLogoB), en = String(T.en.tmLogoB);
    expect(es).toContain("Al pasar de ocho se va el más viejo, primero uno que ningún sorteo use, y sin mostrar quedan ocho como mucho.");
    expect(es).toContain("Si se va el de un sorteo, ese sorteo se comparte sin logo.");
    expect(en).toContain("Past eight, the oldest one goes, first one that no draw uses, and at most eight are kept without showing.");
    expect(en).toContain("If the one from a draw goes, that draw is shared without a logo.");
  });

  it("los términos dicen que el logo queda solo en este navegador, no en una cuenta", () => {
    // La ventana Tu logo no lleva texto: lo dicen los términos, que la ficha enlaza al entrar.
    expect(String(T.es.tmLogoB)).toMatch(/lo guarda acá/);
    expect(String(T.es.tmLogoB)).toMatch(/No lo guardamos en una cuenta/);
    expect(String(T.en.tmLogoB)).toMatch(/keeps it here/);
    expect(String(T.en.tmLogoB)).toMatch(/We don't store it in an account/);
  });

  it("los términos dicen que el logo no es parte del sorteo, que Tinkazo no lo revisa y cómo se borra", () => {
    expect(String(T.es.tmLogoB)).toMatch(/No es parte del sorteo/);
    expect(String(T.es.tmLogoB)).toMatch(/Tinkazo no lo revisa/);
    expect(String(T.es.tmLogoB)).toMatch(/borramos ese enlace corto/);
    expect(String(T.en.tmLogoB)).toMatch(/not part of the draw/);
    expect(String(T.en.tmLogoB)).toMatch(/doesn't review it/);
    expect(String(T.en.tmQ4B)).toContain("your logo, if you uploaded one");
    expect(String(T.es.tmQ4B)).toContain("tu logo, si subiste uno");
    expect(String(T.es.tmCortoB)).toContain("y tu logo, si subiste uno");
    expect(String(T.en.tmCortoB)).toContain("and your logo, if you uploaded one");
  });

  it("los términos dicen lo que de verdad queda en el navegador: la imagen elegida, hasta ocho, y dónde se borra", () => {
    const es = String(T.es.tmLogoB), en = String(T.en.tmLogoB);
    expect(es).toContain("con la imagen que elegiste");
    expect(es).toContain("Guarda hasta ocho, los que confirmaste con Listo.");
    expect(es).toContain("Una imagen que solo probaste se va al cerrar la página.");
    expect(es).toContain("Quitar lo saca del próximo sorteo y lo deja en Tus logos: ahí se borra");
    expect(en).toContain("with the image you picked");
    expect(en).toContain("It keeps up to eight, the ones you confirmed with Done.");
    expect(en).toContain("An image you only tried goes away when you close the page.");
    expect(en).toContain("Remove takes it off the next draw and leaves it in Your logos: you delete it there");
    for (const v of [es, en]) expect(v).not.toMatch(/[;«»]/);
    expect(en).toMatch(/^[\x20-\x7e]+$/);
  });

  it("terminos.html y precios.html traen el mismo texto en español que el diccionario", () => {
    const terminos = readFileSync("terminos.html", "utf8");
    const precios = readFileSync("precios.html", "utf8");
    expect(terminos).toContain(`data-i="tmLogoB">${T.es.tmLogoB as string}</p>`);
    expect(terminos).toContain(`data-i="tmLogoT">${T.es.tmLogoT as string}</h3>`);
    expect(terminos).toContain(T.es.tmMore4 as string);
    expect(terminos).toContain(T.es.tmMore1 as string);
    expect(terminos).toContain("tu logo, si subiste uno,");
    expect(terminos).toContain("la campaña que estás armando,");
    expect(precios).toContain(`data-i="prLogoNota">${T.es.prLogoNota as string}</p>`);
  });

  it("verificar.html y evento.html tienen la franja y el logo no entra al comprobante", () => {
    for (const p of ["verificar.html", "evento.html"]) expect(readFileSync(p, "utf8")).toMatch(/<aside class="logo-franja" id="logo-franja"[^>]* hidden>/);
    // El protocolo y el comprobante no se tocaron: no saben del logo.
    for (const f of ["src/protocol/proof.ts", "src/protocol/evento.ts", "src/protocol/select.ts", "src/protocol/canonical.ts"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/logo/i);
    }
  });
});
