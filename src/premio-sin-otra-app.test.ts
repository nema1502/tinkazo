/**
 * Quien gana recibe su premio en su cuenta de Tinkazo, que se le abre siempre (issue 848). En ningún texto se le ofrece recibirlo en otra
 * app o billetera ni se le pide que pase una dirección: a quien recibe dólares digitales por primera vez, esa opción lo confunde. Esta
 * prueba recorre los textos del sitio, de los servicios y de la presentación del proyecto, en todos los idiomas, y falla si vuelve.
 *
 * Mover los dólares propios es otra cosa y sigue igual: cargar la cuenta desde otra app y pasarlos a otra cuenta, en Mis dólares.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEXTOS_GANASTE_DOLARES } from "./campana/textos-ganaste-dolares";
import { TEXTOS_PAGOS } from "./ui/pagos-textos";

const RAIZ = new URL("../", import.meta.url);

/** Cómo se dijo, o se podría volver a decir. */
const LA_OPCION: readonly RegExp[] = [
  // En español.
  /\bsi (?:es de|lo quer[eé]s en|los quer[eé]s en|lo quiere en|la ten[eé]s en|preferís) (?:otra|tu) (?:app|aplicaci[oó]n|billetera)/iu,
  /\b(?:recib|cobr)[a-záéí]*\b[^.]{0,40}\ben (?:otra|tu) (?:app|aplicaci[oó]n|billetera)/iu,
  /\ben la app de tu cuenta\b/iu,
  /\bno (?:tengo|ten[eé]s) d[oó]nde recib/iu,
  /\bdirecci[oó]n (?:donde|en la que) (?:los |lo )?recib/iu,
  /\bdirecci[oó]n (?:para recibir|que (?:te|le) (?:pas[eaó]|d[eé]|dio|da)\b|de otra\b)/iu,
  /\b(?:(?:pas|mand|dict)[aeáé]r?(?:le|les|me|sela)?|dale|decile|dile)\b(?: a quien organiza)? (?:la|tu|su|mi|esa|una) direcci[oó]n\b/iu,
  // En inglés.
  /\bif (?:it is|it's|you want (?:it|them)|they want (?:it|them)) (?:from|in|on) (?:another|your) (?:app|wallet)/iu,
  /\b(?:receive|get|collect)\b[^.]{0,40}\bin (?:another|your) (?:app|wallet)/iu,
  /\bin the app of your account\b/iu,
  /\bnowhere to receive\b/iu,
  /\baddress (?:where|to get (?:the|your|my) prize|(?:they|you|that app) gives?|of another)\b/iu,
  /\b(?:send|give|tell)\b(?: them| me| the organizer)? (?:my|your|their|that|the) address\b/iu,
  // En portugués.
  /\b(?:receb|resgat)[a-zêéáã]*\b[^.]{0,40}\bem (?:outr[oa]|sua|seu) (?:app|aplicativo|carteira)/iu,
  /\bendereço (?:onde|em que|para receber)\b/iu,
  /\b(?:pass|envi|mand)[a-zé]*\b(?: a quem organiza)? (?:o|seu|esse|meu) endereço\b/iu,
];

const laOpcionEn = (texto: string): string | null => LA_OPCION.map((r) => r.exec(texto)?.[0]).find((x) => x !== undefined) ?? null;

/**
 * Lo único que la nombra: las bases de las campañas armadas antes de diciembre de 2026. No se escriben más, y se reconocen para que nadie
 * las tome por escritas a mano (`crear/bases.ts`).
 */
const DE_LAS_CAMPANAS_VIEJAS: Record<string, readonly string[]> = {
  "src/campana/crear/bases.ts": ["la dirección donde recibe dólares digitales.", "the address where they receive digital dollars."],
};

/** Los archivos con textos que alguien lee: el sitio, los servicios, las páginas y la presentación del proyecto. */
function archivosConTextos(): string[] {
  const dentro = (carpeta: string): string[] =>
    readdirSync(new URL(carpeta, RAIZ), { withFileTypes: true }).flatMap((f) => {
      if (f.isDirectory()) return f.name === "node_modules" || f.name === "dist" ? [] : dentro(`${carpeta}${f.name}/`);
      return [`${carpeta}${f.name}`];
    });
  const sueltos = readdirSync(RAIZ).filter((f) => f.endsWith(".html") || /^README.*\.md$/u.test(f));
  return [...sueltos, ...["src/", "workers/", "blog/", "public/"].flatMap(dentro)]
    .filter((f) => /\.(?:ts|html|md)$/u.test(f) && !/\.(?:test|d)\.ts$/u.test(f));
}

/** Lo que dice un archivo, sin los renglones de comentario del código (en una página o un documento, un asterisco es una viñeta o negrita) y con las frases partidas en dos renglones otra vez enteras. */
function dichoEn(archivo: string, texto = readFileSync(new URL(archivo, RAIZ), "utf8")): string {
  const entero = texto
    .split("\n")
    .filter((r) => !archivo.endsWith(".ts") || !/^\s*(?:\*|\/\*|\/\/)/u.test(r))
    .join("\n")
    .replace(/["`]\s*\+\s*["`]/gu, "");
  return (DE_LAS_CAMPANAS_VIEJAS[archivo] ?? []).reduce((texto, frase) => texto.split(frase).join(""), entero);
}

describe("a quien gana no se le ofrece recibir en otra app", () => {
  it("ningún texto lo ofrece ni le pide una dirección, en ningún idioma", () => {
    const archivos = archivosConTextos();
    for (const uno of ["src/i18n.ts", "src/idiomas/pt.ts", "src/campana/textos.ts", "src/ui/pagos-textos.ts", "terminos.html", "README.es.md"]) expect(archivos).toContain(uno);
    const vuelve = archivos.flatMap((archivo) => {
      const que = laOpcionEn(dichoEn(archivo));
      return que === null ? [] : [`${archivo}: ${que}`];
    });
    expect(vuelve).toEqual([]);
  });

  it("reconoce cada frase que se sacó", () => {
    for (const frase of [
      "Y pasale la dirección donde recibís dólares digitales.",
      "No tengo dónde recibirlos",
      "En tu cuenta, tocá Copiar y pasale esa dirección a quien organiza.",
      "Si es de otra app, activá ahí USDC, el de Circle, en Stellar.",
      "En la app de tu cuenta, activá USDC, el de Circle, en Stellar.",
      "Mandar mi dirección",
      "Mi dirección para recibir el premio en dólares digitales: {cuenta}",
      "mandale su premio a la dirección que te pase.",
      "Pedile la dirección de otra.",
      "Si lo quiere en otra app, le pasa la dirección que esa app le da.",
      "And give them the address where you receive digital dollars.",
      "I have nowhere to receive them",
      "In your account, tap Copy and give that address to the organizer.",
      "If it is from another app, turn on USDC there, the one from Circle, on Stellar.",
      "In the app of your account, turn on USDC, the one from Circle, on Stellar.",
      "Send my address",
      "My address to get the prize in digital dollars: {cuenta}",
      "or send the organizer the address of this account: {cuenta}",
      "send their prize to the address they give you.",
      "Ask them for the address of another one.",
      "If they want it in another app, they give the organizer the address that app gives them.",
      "Receba seu prêmio em outro aplicativo.",
      "Passe seu endereço a quem organiza.",
    ]) expect(laOpcionEn(frase), frase).not.toBeNull();
  });

  it("en un documento también mira los párrafos en negrita y las viñetas con asterisco, y en el código no mira los comentarios", () => {
    const frase = "No tengo dónde recibirlos";
    for (const renglon of [`**Ojo.** ${frase}`, `* ${frase}`]) expect(laOpcionEn(dichoEn("README.es.md", renglon)), renglon).not.toBeNull();
    expect(laOpcionEn(dichoEn("terminos.html", `// ${frase}`))).not.toBeNull();
    expect(laOpcionEn(dichoEn("src/i18n.ts", `  // ${frase}`))).toBeNull();
  });

  it("no frena mover los dólares propios: cargar desde otra app y pasarlos a otra cuenta", () => {
    for (const frase of [
      "En la otra app, elegí USDC por Stellar, pegá tu dirección y dejá la nota o memo vacía.",
      "Pasarlo a otra cuenta de dólares digitales cuesta {costo} cada vez.",
      "Mientras tanto, podés mandarlos a otra cuenta tuya o a una app que los cambie a bolivianos.",
      "In the other app, choose USDC on Stellar, paste your address and leave the note or memo empty.",
      "Moving it to another digital dollar account costs {costo} each time.",
    ]) expect(laOpcionEn(frase), frase).toBeNull();
  });

  it("las claves de esa opción ya no existen", () => {
    const claves = (d: { es: object; en: object }): string[] => [...Object.keys(d.es), ...Object.keys(d.en)];
    const hay = [TEXTOS_GANASTE_DOLARES, TEXTOS_PAGOS].flatMap(claves);
    for (const clave of ["gdOtraApp", "gdDireccion", "gdSinDonde", "gdPaso1", "gdPaso2", "gdPaso3", "gdAbrir", "pgAvisoSoloApp"]) {
      expect(hay, clave).not.toContain(clave);
    }
  });
});
