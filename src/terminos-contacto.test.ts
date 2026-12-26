import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LO_QUE_SE_LEE, RENGLON_DE_HOY } from "./contrato-contacto";
import { DIA_DEL_CONTACTO, fechaDeLosTerminos } from "./alta-textos-con-cobro";
import { T } from "./i18n";
import { CLAVE_DE_NOVEDADES } from "./ingreso/novedades";
import { CLAVE_POR_GUARDAR } from "./ingreso/por-guardar";

/**
 * Lo que los Términos dicen del nombre y el correo de quien organiza, contra lo que el servicio guarda de verdad. Si la tabla suma una
 * columna, esta prueba falla hasta que el recuadro la nombre.
 */

const IDIOMAS = ["es", "en"] as const;
type Idioma = (typeof IDIOMAS)[number];
const CLAVES = ["tmContactoT", "tmContactoA", "tmContactoB", "tmContactoC"] as const;
const texto = (l: Idioma, k: string): string => String(T[l][k] ?? "");
const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");
const CONTACTOS = "workers/patrocinio/src/llave/contactos.ts";

/** Cada columna de `contactos` y con qué frase la nombra el recuadro, en los dos idiomas. */
const DICHO: Record<string, readonly [clave: (typeof CLAVES)[number] | "tmLlaveDatos", es: string, en: string]> = {
  huella: ["tmLlaveDatos", "guarda dos códigos, uno de tu identificador y otro de tu correo", "keeps two codes, one for your identifier and one for your email"],
  persona: ["tmLlaveDatos", "guarda dos códigos, uno de tu identificador y otro de tu correo", "keeps two codes, one for your identifier and one for your email"],
  usuario: ["tmContactoA", "guardamos el identificador que le da a tu cuenta", "we keep the identifier it gives your account"],
  nombre: ["tmContactoA", "guardamos tu nombre,", "we keep your name,"],
  correo: ["tmContactoA", "tu correo,", "your email,"],
  idioma: ["tmContactoA", "el idioma en que usás Tinkazo", "the language you use Tinkazo in"],
  aparato: ["tmContactoA", "si entraste desde un celular o una compu", "whether you signed in from a phone or a computer"],
  creado: ["tmContactoA", "cuándo fue la primera y la última vez", "when the first and the last time were"],
  ultimo: ["tmContactoA", "cuándo fue la primera y la última vez", "when the first and the last time were"],
  renglon: ["tmContactoA", "guardamos qué te dijimos", "we keep what we told you"],
  novedades: ["tmContactoB", "Guardamos cuándo dijiste que sí y qué frase leíste.", "We keep when you said yes and which sentence you read."],
  frase: ["tmContactoB", "Guardamos cuándo dijiste que sí y qué frase leíste.", "We keep when you said yes and which sentence you read."],
  apagado: ["tmContactoB", "Si después las apagás, guardamos también cuándo.", "If you turn it off later, we also keep when."],
  borrado: ["tmContactoC", "No los volvemos a guardar aunque entres otra vez, salvo que marques Avisame de novedades.", "We won't keep them again even if you sign in again, unless you check Send me news."],
};

/** Las columnas de la tabla, leídas del texto: traer el archivo acá arrastra los tipos del Worker. `id` es el orden en que llegó cada fila. */
function columnas(fuente: string): string[] {
  const cuerpo = /CREATE TABLE IF NOT EXISTS contactos \(([^"]*)\)"/u.exec(fuente)?.[1] ?? "";
  return cuerpo.split(",").map((c) => c.trim().split(/\s+/u)[0] ?? "").filter((c) => c !== "" && c !== "id");
}

describe("los Términos: el nombre y el correo de quien organiza", () => {
  it("lo prometido y lo guardado son lo mismo: cada columna está dicha, y no hay ninguna de más", () => {
    expect(columnas(leer(CONTACTOS)).sort()).toEqual(Object.keys(DICHO).sort());
    for (const [columna, [clave, es, en]] of Object.entries(DICHO)) {
      expect(texto("es", clave), columna).toContain(es);
      expect(texto("en", clave), columna).toContain(en);
    }
    // Y la prueba frena de verdad: con una columna más, no es lo mismo.
    expect(columnas(leer(CONTACTOS).replace("borrado INTEGER)", "borrado INTEGER, foto TEXT)"))).toContain("foto");
  });

  it("dice lo que no se guarda, y es verdad: de Google el servicio toma el correo y el nombre, y nada más", () => {
    expect(texto("es", "tmContactoA")).toContain("No guardamos tu foto, el identificador de tu cuenta de Google, tu dirección de internet ni tus listas. En el modo Prueba no guardamos nada de esto, y si entrás sin Google ni correo tampoco.");
    expect(texto("en", "tmContactoA")).toContain("We don't keep your photo, your Google account identifier, your internet address or your lists. In Test mode we keep none of this, and if you sign in without Google or email we don't either.");
    expect(leer(CONTACTOS)).not.toMatch(/picture|foto_|\bip\b/u);
    expect(leer(CONTACTOS)).toContain('c.cfg.red === "mainnet"');
  });

  it("dice dónde no se avisa ni se guarda, y es verdad: las dos ventanas de entrar muestran el renglón en Oficial, salvo a quien viene por su premio", () => {
    expect(texto("es", "tmContactoA")).toContain("Donde no ves ese aviso, por ejemplo si entrás para tus dólares o para un premio, no guardamos nada de esto.");
    expect(texto("en", "tmContactoA")).toContain("Where you don't see that notice, for example if you sign in for your dollars or for a prize, we keep none of this.");
    expect(leer("src/ui/wallet-ui.ts")).toContain('guarda: propioAca && !alPremio && network.name === "mainnet",');
    expect(leer("src/ingreso/ventana.ts")).toContain('guarda: network.name === "mainnet",');
  });

  it("dice lo que queda en el navegador, y es verdad: al salir se borran las dos claves", () => {
    expect(texto("es", "tmContactoB")).toContain("este navegador recuerda la dirección pública de tu cuenta y lo que elegiste. Después recuerda solo que estás en la lista. Al cerrar sesión se borra.");
    expect(texto("en", "tmContactoB")).toContain("this browser remembers your account's public address and what you chose. After that it only remembers that you are on the list. It is cleared when you sign out.");
    expect([CLAVE_POR_GUARDAR, CLAVE_DE_NOVEDADES]).toEqual(["tinkazo.por-guardar", "tinkazo.novedades"]);
    expect(leer("src/ui/lo-escrito.ts")).toContain('for (const k of ["por-guardar", "novedades"]) localStorage.removeItem(`tinkazo.${k}`);');
  });

  it("de quien espera que se lea su correo no se guarda nada más que lo dicho", () => {
    const cuerpo = /CREATE TABLE IF NOT EXISTS contactos_pendientes \(([^"]*)\)"/u.exec(leer(CONTACTOS))?.[1] ?? "";
    // `leido` es la hora en que entró, y los dos últimos dicen cuándo volver a leer su correo.
    expect(cuerpo.split(",").map((c) => c.trim().split(/\s+/u)[0])).toEqual(["usuario", "renglon", "idioma", "aparato", "novedades", "frase", "apagado", "leido", "intentos", "proximo"]);
  });

  it("nombra la casilla y Tu cuenta como se leen, y dice el día de la constante", () => {
    for (const l of IDIOMAS) {
      expect(texto(l, "tmContactoB"), l).toContain(LO_QUE_SE_LEE[RENGLON_DE_HOY].novedades[l]);
      expect(texto(l, "tmContactoC"), l).toContain(LO_QUE_SE_LEE[RENGLON_DE_HOY].novedades[l]);
      expect(texto(l, "tmContactoA"), l).toContain((fechaDeLosTerminos(DIA_DEL_CONTACTO) as Record<Idioma, string>)[l]);
    }
    expect(texto("es", "tmContactoB")).toContain("en Tu cuenta");
  });

  it("dice cómo se pide que se borre, y la ruta existe con la clave de operar", () => {
    for (const l of IDIOMAS) expect(texto(l, "tmContactoC"), l).toContain("hola@tinkazo.app");
    expect(leer("workers/patrocinio/src/admin.ts")).toContain('"/v1/admin/contactos/borrar": { clave: "operar", metodos: { POST: "contactos-borrar" }, soloConLlave: true },');
    // Van al exporte como están en la base: por eso el texto dice que pueden seguir, cifrados, en las copias.
    expect(leer("workers/patrocinio/src/llave/tablas-llave.ts")).toContain('["contactos", "SELECT * FROM contactos ORDER BY id"]');
    expect(texto("es", "tmContactoC")).toContain("Pueden seguir, cifrados, en nuestras copias de respaldo.");
  });

  it("dice que al equipo le llega un correo, que es lo que hace el archivo del portero", () => {
    expect(leer("workers/patrocinio/wrangler.toml")).toMatch(/^AVISO_DE_ALTA = "1"$/mu);
    expect(texto("es", "tmContactoC")).toContain("al equipo le llega un correo con esos datos");
    expect(texto("en", "tmContactoC")).toContain("the team gets an email with them");
  });

  it("terminos.html trae el recuadro en español, sin palabras difíciles, y el inglés va en ASCII", () => {
    const html = leer("terminos.html");
    expect(html).toContain('<article class="nota" id="tu-nombre-y-tu-correo">');
    for (const k of CLAVES) {
      expect(html, k).toContain(`data-i="${k}">${texto("es", k)}</`);
      expect(texto("en", k), k).toMatch(/^[\x20-\x7e]+$/u);
      for (const l of IDIOMAS) expect(texto(l, k), `${l} ${k}`).not.toMatch(/[;«»“”"–—·→]|datos personales|consentimiento|encriptad|marketing|personal data|consent|token|hash/iu);
    }
  });

  it("ningún otro texto del sitio dice que el nombre o el correo de quien organiza no se guardan", () => {
    for (const l of IDIOMAS) {
      for (const [k, v] of Object.entries(T[l])) {
        if (typeof v !== "string") continue;
        expect(v, `${l} ${k}`).not.toMatch(/no guarda ninguno|No guardamos tu correo|que no los guarda|keeps none of them|We don't keep your email|which doesn't store them/u);
      }
    }
    for (const f of ["terminos.html", "src/i18n-modo-oficial.ts"]) expect(leer(f), f).not.toMatch(/no guarda ninguno|No guardamos tu correo\.|que no los guarda|keeps none of them|We don't keep your email\.|which doesn't store them/u);
  });
});
