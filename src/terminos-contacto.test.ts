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
  usuario: ["tmContactoA", "guardamos el identificador de tu cuenta", "we keep your account's identifier"],
  nombre: ["tmContactoA", "guardamos tu nombre,", "we keep your name,"],
  correo: ["tmContactoA", "tu correo,", "your email,"],
  idioma: ["tmContactoA", "tu idioma", "your language"],
  aparato: ["tmContactoA", "si fue un celular o una compu", "whether it was a phone or a computer"],
  creado: ["tmContactoA", "la primera y la última vez", "the first and the last time"],
  ultimo: ["tmContactoA", "la primera y la última vez", "the first and the last time"],
  renglon: ["tmContactoA", "guardamos qué te dijo", "we keep what it told you"],
  novedades: ["tmContactoB", "guardamos cuándo y qué frase leíste.", "we keep when and which sentence you read."],
  frase: ["tmContactoB", "guardamos cuándo y qué frase leíste.", "we keep when and which sentence you read."],
  apagado: ["tmContactoB", "Se apaga en Tu cuenta, entrando de la misma forma, y guardamos cuándo.", "You turn it off in Your account, signed in the same way, and we keep when."],
  borrado: ["tmContactoC", "Solo los volvemos a guardar si marcás Avisame de novedades, y para eso nos quedan la hora y los códigos de tu correo y de tu cuenta.", "We keep them again only if you check Send me news, and for that we keep the time and the codes for your email and your account."],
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
    expect(texto("es", "tmLlaveDatos")).toContain("Guarda tu nombre y tu correo, como cuenta el recuadro de arriba, y no tu foto ni tu identificador.");
    expect(texto("en", "tmLlaveDatos")).toContain("It keeps your name and email, as the box above explains, and not your photo or your identifier.");
    expect(texto("es", "tmContactoA")).toContain("cuando entrás con Google o con tu correo en el modo Oficial guardamos");
    expect(texto("en", "tmContactoA")).toContain("when you sign in with Google or with your email in Live mode we keep");
    expect(leer(CONTACTOS)).not.toMatch(/picture|foto_|\bip\b/u);
    expect(leer(CONTACTOS)).toContain('c.cfg.red === "mainnet"');
  });

  it("dice dónde no se avisa ni se guarda, y es verdad: las dos ventanas de entrar muestran el renglón en Oficial, salvo a quien viene por su premio", () => {
    expect(texto("es", "tmContactoA")).toContain("Donde no ves ese aviso no guardamos nada de esto.");
    expect(texto("en", "tmContactoA")).toContain("Where you don't see that notice, we keep none of this.");
    expect(leer("src/ui/wallet-ui.ts")).toContain('guarda: propioAca && !alPremio && network.name === "mainnet",');
    expect(leer("src/ingreso/ventana.ts")).toContain('guarda: network.name === "mainnet",');
  });

  it("dice lo que queda en el navegador, y es verdad: al salir se borran las dos claves", () => {
    expect(texto("es", "tmContactoB")).toContain("Hasta que cerrás sesión, este navegador recuerda tu dirección pública, lo que elegiste y que estás en la lista.");
    expect(texto("en", "tmContactoB")).toContain("Until you sign out, this browser remembers your public address, what you chose and that you are on the list.");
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
    expect(texto("es", "tmContactoC")).toContain("el equipo de Tinkazo, que recibe un correo con ellos cuando entrás por primera vez");
    expect(texto("en", "tmContactoC")).toContain("only the Tinkazo team sees them. It gets an email with them the first time you sign in.");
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
