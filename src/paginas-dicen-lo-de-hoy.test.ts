import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { textosConCobro } from "./alta-textos-con-cobro";
import { T } from "./i18n";
import { claveDeLaSesionPropia, guardarSesionPropia, type AlmacenDelIngreso } from "./ingreso/sesion-propia";

/** Lo que las páginas cuentan del ingreso, de los stickers y del comprobante es lo que hay hoy (#854). */

const leer = (ruta: string): string => readFileSync(ruta, "utf8");
const IDIOMAS = ["es", "en"] as const;
const texto = (l: (typeof IDIOMAS)[number], k: string): string => String((T[l] as Record<string, unknown>)[k]);

describe("entrar con Google en el modo Oficial", () => {
  it("los datos van a nuestro servicio y no al proveedor, y la llave queda en el aparato", () => {
    const { es, en } = TEXTOS_MODO_OFICIAL;
    expect(es.tmQ4B).toContain("Si entrás con Google para sortear en el modo Oficial, tu nombre, tu correo y tu foto van a nuestro servicio, que no los guarda, y no a Pollar. Tu navegador los guarda hasta que cerrás sesión, y la llave queda en el aparato que prepares.");
    expect(en.tmQ4B).toContain("If you sign in with Google to run a draw in Live mode, your name, email and photo go to our service, which doesn't store them, and not to Pollar. Your browser keeps them until you sign out, and the key stays on the device you set up.");
    // La cuenta del proveedor sigue existiendo: en Prueba siempre, y en Oficial cuando la persona la usa o entra por una campaña, por el
    // registro de equipos o por un premio, que tienen su propio Entrar con Google (la prueba de abajo lo ata al código).
    expect(es.tmQ4B).toContain("En el modo Prueba, con una cuenta de Pollar, o si es para una campaña, un equipo o un premio, los recibe Pollar, que guarda la llave (en el modo Oficial, con Turnkey).");
    expect(en.tmQ4B).toContain("In Test mode, with a Pollar account, or if it's for a campaign, a team or a prize, they go to Pollar, which holds the key (in Live mode, through Turnkey).");
    for (const l of IDIOMAS) {
      expect(TEXTOS_MODO_OFICIAL[l].tmQ4B).not.toMatch(/Si entrás con Google, Pollar|If you sign in with Google, Pollar/);
      expect(TEXTOS_MODO_OFICIAL[l].cfG4b).not.toMatch(/^Con Google, Pollar|^With Google, Pollar/);
    }
    expect(es.cfG4b).toContain("Con Google en el modo Prueba, para una campaña, un equipo o un premio, o con una cuenta de Pollar, Pollar (en el modo Oficial, con Turnkey).");
    expect(en.cfG4b).toContain("With Google in Test mode, for a campaign, a team or a prize, or with a Pollar account, Pollar (in Live mode, through Turnkey).");
  });

  it("los otros Entrar con Google que nombra van de verdad por el proveedor, también en el modo Oficial", () => {
    // Si uno de estos caminos deja de ir por Pollar, hay que sacarlo de tmQ4B y de cfG4b en el mismo cambio.
    expect(leer("src/ui/campana-comision-real.ts")).toContain("await entrar({ soloGoogle: true });");
    expect(leer("src/campana/sesion.ts")).toContain("stellar/wallet-pollar");
    expect(leer("src/equipos-registro.ts")).toContain("() => pollarWallet.connect(),");
    expect(leer("src/ui/wallet-ui.ts")).toContain("!entrarPorElProveedor && opciones.soloGoogle !== true && !alPremioPorElProveedor()");
  });

  it("dice que el nombre, el correo y la foto quedan en el navegador, que es lo que guarda la sesión", () => {
    const datos = new Map<string, string>();
    const almacen: AlmacenDelIngreso = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
    const sesion = { sesion: "tk1.a.b", vence: 2, sujeto: "a".repeat(64), google: 1, acepto: 1, nombre: "Ana Flores", foto: "https://fotos.example.org/a.jpg", correo: "ana@example.org" };
    expect(guardarSesionPropia("mainnet", sesion, almacen)).toBe(true);
    expect(JSON.parse(datos.get(claveDeLaSesionPropia("mainnet")) ?? "{}")).toMatchObject({ nombre: sesion.nombre, foto: sesion.foto, correo: sesion.correo });

    expect(texto("es", "tmLlaveSesion")).toContain("La confirmación con Google, con tu nombre, tu correo y tu foto, vale 30 días en el aparato donde la hiciste. Se borra cuando cerrás sesión o, ya vencida, cuando volvés a la herramienta.");
    expect(texto("en", "tmLlaveSesion")).toContain("The confirmation with Google, with your name, email and photo, works for 30 days on the device where you did it. It's cleared when you sign out or, once expired, when you come back to the tool.");
    expect(texto("es", "tmLlaveSesion")).not.toContain("sin tu nombre ni tu correo");
    expect(texto("en", "tmLlaveSesion")).not.toContain("without your name or your email");
    expect(TEXTOS_MODO_OFICIAL.es.tmQ4B).toContain("Tu navegador los guarda hasta que cerrás sesión,");
    expect(TEXTOS_MODO_OFICIAL.en.tmQ4B).toContain("Your browser keeps them until you sign out,");
  });

  it("el HTML dice lo mismo, y los Términos anotan el día del cambio, también con la compra abierta", () => {
    const terminos = leer("terminos.html");
    for (const k of ["tmQ4B", "tmLlaveSesion", "tmMore4"]) expect(terminos, k).toContain(`data-i="${k}">${texto("es", k)}<`);
    expect(leer("como-funciona.html")).toContain(`data-i="cfG4b">${texto("es", "cfG4b")}<`);
    for (const t of [TEXTOS_MODO_OFICIAL, textosConCobro("2026-12-03")]) {
      expect(t.es.tmMore4).toContain("El 16 de diciembre de 2026 también sumamos preparar tu celular o tu compu para sellar, y el 24 corregimos a dónde van tus datos con Google. Si cambian,");
      expect(t.en.tmMore4).toContain("and on the 24th we corrected where your data goes with Google. If they change,");
    }
  });
});

describe("la colección de stickers, en Marca", () => {
  it("no dice cuántos juegos son: los de la colección no son los que hoy se eligen", () => {
    for (const k of ["maColB", "maColGJ"]) {
      expect(texto("es", k), k).not.toMatch(/diez juegos/i);
      expect(texto("en", k), k).not.toMatch(/ten games/i);
      expect(leer("marca.html"), k).toContain(`data-i="${k}">${texto("es", k)}<`);
    }
  });
});

describe("la frase del comprobante, en Cómo funciona", () => {
  it("se presenta antes: ahí no hay ningún comprobante a la vista", () => {
    const html = leer("como-funciona.html");
    const antes = html.slice(0, html.indexOf('data-i="cfDuraPromesa"'));
    expect(antes.trimEnd()).toMatch(new RegExp(`data-i="cfDuraAntes">${texto("es", "cfDuraAntes")}</p>\\s*<p class="sec-b promesa"$`));
    expect(texto("es", "cfDuraAntes")).toBe("Esto decimos de cada comprobante:");
    expect(texto("en", "cfDuraAntes")).toBe("This is what we say about every receipt:");
  });

  it("el enlace a las cifras dice qué son y no el nombre de un archivo", () => {
    for (const t of [T, TEXTOS_MODO_OFICIAL, textosConCobro()] as const) {
      expect(String((t.es as Record<string, unknown>).cfCostoB)).toMatch(/>la lista de costos<\/a>\.$/);
      expect(String((t.en as Record<string, unknown>).cfCostoB)).toMatch(/>the list of costs<\/a>\.$/);
    }
  });
});
