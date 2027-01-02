import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";

/**
 * Ninguna pantalla pide un texto que no existe. `t("clave")` contesta la clave misma cuando no la encuentra, y el tipo del diccionario no
 * lo avisa: un botón llegó a decir standSalaQuitar. Acá se leen todos los pedidos de textos del código y de las páginas, y cada clave
 * tiene que estar en español y en inglés.
 *
 * Una clave armada de a pedazos (`t(\`col${cual}\`)`, `t("col" + n)`) no se puede leer entera: se comprueba que exista al menos una que
 * empiece y termine así, y una sin comienzo ni final, que cumpliría cualquiera, no pasa. Lo que no se mira: lo que va a `avisarError`, que también
 * recibe códigos que no son un texto, la que se guarda antes en una variable (`t(clave)`), salvo que empiece como las de
 * `DE_PANTALLA`, y qué miembros de una familia armada hacen falta. Las páginas y las pantallas que se llenan con el diccionario de siempre
 * tienen que tenerla ahí (`seLlenaConT`). Una con su propio diccionario pasa si la clave está escrita dos veces en algún lado de `src`,
 * sin saber en cuál.
 */

const salteado = (s: string, i: number): number => {
  const c = s[i];
  let j = i + 1;
  while (j < s.length && s[j] !== c) {
    if (s[j] === "\\") j += 2;
    else if (c === "`" && s.startsWith("${", j)) {
      let abiertas = 1;
      j += 2;
      while (j < s.length && abiertas > 0) {
        if ("\"'`".includes(s[j] ?? "")) j = salteado(s, j);
        else {
          if (s[j] === "{") abiertas++;
          if (s[j] === "}") abiertas--;
          j++;
        }
      }
    } else j++;
  }
  return j + 1;
};

/** Lo que va desde `i` hasta la coma o el paréntesis que lo termina. */
function argumento(s: string, i: number): string {
  let abiertos = 0, j = i;
  while (j < s.length) {
    const c = s[j] ?? "";
    if ("\"'`".includes(c)) {
      j = salteado(s, j);
      continue;
    }
    if (abiertos === 0 && /[,;)\]}]/.test(c)) break;
    if ("([{".includes(c)) abiertos++;
    if (")]}".includes(c)) abiertos--;
    j++;
  }
  return s.slice(i, j);
}

/** Cómo empieza y cómo termina una clave que se arma con lo que haya en el medio. */
export type Familia = readonly [empieza: string, termina: string];

/** Las cadenas que puede valer una expresión: la que está sola y las dos salidas de una condición. No las que se comparan ni las que van a otra función. */
export function loQueVale(e: string, armadas: Familia[] = []): string[] {
  const salen: string[] = [], deOtra: boolean[] = [];
  let j = 0;
  while (j < e.length) {
    const c = e[j] ?? "", antes = e.slice(0, j).trimEnd();
    if ("\"'`".includes(c)) {
      const fin = salteado(e, j), dice = e.slice(j + 1, fin - 1);
      const despues = e.slice(fin).trimStart();
      if (!deOtra.includes(true) && /(?:^|[(?:]|\|\||&&|=>)$/.test(antes) && !/^(?:[=!]==?|\.|in\s)/.test(despues)) {
        const partes = c === "`" && dice.includes("${") ? ([dice.slice(0, dice.indexOf("${")), dice.slice(dice.lastIndexOf("}") + 1)] as const) : null;
        if (partes) armadas.push(partes);
        else if (despues.startsWith("+")) armadas.push([dice, ""]);
        else if (/^[a-z][\w.]*$/i.test(dice)) salen.push(dice);
      }
      j = fin;
      continue;
    }
    if (c === "(") deOtra.push(/[\w$)\]]$/.test(antes));
    if (c === "[") deOtra.push(true);
    if (c === ")" || c === "]") deOtra.pop();
    j++;
  }
  return salen;
}

interface Pedido {
  donde: string;
  clave: string;
  /** La clave se arma con lo que haya en el medio: alcanza con que exista una de esa familia. */
  armada?: Familia;
  /** Se pide al diccionario de la herramienta. Lo demás puede ser de una página con el suyo. */
  deLaHerramienta: boolean;
}

/**
 * Las claves que empiezan así son textos de estas pantallas, estén donde estén: guardadas en una variable, en una tabla o como dato de una
 * función que arma el botón. Ahí no se ve quién las pide, así que alcanza con que estén escritas.
 */
const DE_PANTALLA = /"((?:mom|eqp?|ji|stand|esp|sala|jv|vv)[A-Z]\w*)"/g;

/** Las de estas pantallas están siempre en el diccionario de siempre, las pida quien las pida (`sala`, no: Comprobar tiene unas suyas). */
const DE_T = /^(?:mom|eqp?|ji|stand|esp|jv|vv)[A-Z]/;
/** Las páginas con su propio diccionario. Una página nueva con el suyo se suma acá. */
const PAGINAS_CON_EL_SUYO: readonly string[] = ["costos.html"];
/** Se busca solo en `T`: que la palabra esté escrita en otro archivo no alcanza, porque ahí no la busca nadie. */
export function seLlenaConT({ donde, clave, deLaHerramienta }: Pedido): boolean {
  const archivo = donde.slice(0, donde.lastIndexOf(":"));
  return deLaHerramienta || DE_T.test(clave) || (archivo.endsWith(".html") && !PAGINAS_CON_EL_SUYO.includes(archivo));
}

const MARCAS = /\bdata-(?:i|de|i-aria|i-html|i-ph|i-title|i-alt)="([\w.]+)"/g;
/** Las de Equipos: su lista y su pantalla para el proyector se llenan con el diccionario de siempre. */
const MARCAS_DE_EQUIPOS = /\bdata-(?:eq|st)="([\w.]+)"/g;

/** Todo lo que un archivo pide por su clave: con una función, con un atributo de la página o con `dataset`. */
export function pedidosDe(archivo: string, s: string): Pedido[] {
  const salen: Pedido[] = [];
  const poner = (en: number, claves: readonly string[], deLaHerramienta = false): void => {
    for (const clave of claves) salen.push({ donde: `${archivo}:${s.slice(0, en).split("\n").length}`, clave, deLaHerramienta });
  };
  /** Lo que puede valer esa expresión: las claves escritas, y las que se arman de a pedazos. */
  const pedir = (en: number, expresion: string, deLaHerramienta = false): void => {
    const armadas: Familia[] = [];
    poner(en, loQueVale(expresion, armadas), deLaHerramienta);
    for (const armada of armadas) salen.push({ donde: `${archivo}:${s.slice(0, en).split("\n").length}`, clave: armada.join("*"), armada, deLaHerramienta });
  };
  for (const m of s.matchAll(MARCAS)) poner(m.index, [m[1] ?? ""]);
  for (const m of s.matchAll(MARCAS_DE_EQUIPOS)) poner(m.index, [m[1] ?? ""], true);
  if (!archivo.endsWith(".ts")) return salen;
  for (const m of s.matchAll(DE_PANTALLA)) poner(m.index, [m[1] ?? ""]);
  // Cómo se llaman acá, también si se importaron con otro nombre: `t as frase`, `tx as textoDeLaEntrada`, `decir as escribirEn`.
  const importadas = [...s.matchAll(/import \{([^}]*)\} from "([^"]*)"/g)].flatMap(([, van = "", de = ""]) => van.split(",").map((x) => ({ de, como: /^(?:type )?(\w+)(?: as (\w+))?$/.exec(x.trim()) })).map(({ como }) => ({ de, que: como?.[1] ?? "", como: como?.[2] ?? como?.[1] ?? "" })));
  const deLaHerramienta = new Set(importadas.filter((x) => x.que === "t" && x.de.endsWith("/i18n")).map((x) => x.como));
  const quePiden = [...new Set(["t", "tx", ...importadas.filter((x) => x.que === "t" || x.que === "tx").map((x) => x.como)])];
  const queEscriben = [...new Set(importadas.filter((x) => x.que === "decir" && x.de.endsWith("/piezas")).map((x) => x.como))];
  for (const m of s.matchAll(new RegExp(`(?<![\\w$])(?:deps\\.)?(${quePiden.join("|")})\\(`, "g"))) {
    const desde = m.index + m[0].length;
    if (!/function\s+$/.test(s.slice(0, m.index))) pedir(m.index, argumento(s, desde), deLaHerramienta.has(m[1] ?? ""));
  }
  // Las de los juegos, del evento y de la llama. `cad` y `texto` llevan primero el idioma, y si no, la clave.
  for (const m of s.matchAll(/(?<![\w$])(cad|texto|txt|frase)\(/g)) {
    if (/function\s+$/.test(s.slice(0, m.index)) || quePiden.includes(m[1] ?? "")) continue;
    const desde = m.index + m[0].length, primero = argumento(s, desde), habia = salen.length;
    // `texto` también arma etiquetas de un dibujo (cel-entrar-3): ninguna clave lleva guion.
    if (/^`[\w-]*-\$/.test(primero)) continue;
    pedir(m.index, primero);
    if (salen.length === habia && (m[1] === "cad" || m[1] === "texto")) pedir(m.index, argumento(s, desde + primero.length + 1).trim());
  }
  // `decir(elemento, "clave")` pone el texto y lo deja anotado para el cambio de idioma.
  if (queEscriben.length > 0) for (const m of s.matchAll(new RegExp(`(?<![\\w$.])(?:${queEscriben.join("|")})\\(`, "g"))) {
    const desde = m.index + m[0].length;
    pedir(m.index, argumento(s, desde + argumento(s, desde).length + 1).trim());
  }
  for (const m of s.matchAll(/\.dataset\.i(?:Aria|Html|Ph|Title|Alt)? = /g)) pedir(m.index, argumento(s, m.index + m[0].length));
  return salen;
}

const codigo = readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => `src/${f.replace(/\\/g, "/")}`).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
const paginas = [...readdirSync("."), ...readdirSync("blog").map((f) => `blog/${f}`)].filter((f) => f.endsWith(".html"));

/** Cuántas veces está escrita cada clave en un diccionario: una por idioma, o una con sus dos idiomas juntos (`["", ""]` o `di("", "")`). */
function escritas(): Map<string, number> {
  const van = new Map<string, number>();
  for (const f of codigo) {
    for (const m of readFileSync(f, "utf8").matchAll(/(?:^|[\s{,])"?([a-z][\w.]*)"?\s*:\s*(\[\s*["'`]|di\()?/gim)) van.set(m[1] ?? "", (van.get(m[1] ?? "") ?? 0) + (m[2] ? 2 : 1));
  }
  return van;
}

describe("cada texto que se pide existe", () => {
  it("se leen los pedidos sueltos, los de una condición y los de la página, y no lo que se compara ni lo que va a otra función", () => {
    const s = [
      `import { t } from "../i18n";`,
      `x.textContent = t("uno");`,
      `t(motivo === "red" ? "dos" : lleno ? "tres" : "cuatro")`,
      `t(claveDelSello("deOtra", si))`,
      "t(`armada${n}Fin`)",
      `t("sumada" + n)`,
      `t(hay && "once")`,
      `b.setAttribute("aria-label", \`\${deps.tx("cinco")}: \${e.nombre}\`);`,
      `h.innerHTML = '<p data-i="seis"></p>';`,
      `h.dataset.iAria = abierto ? "siete" : "ocho";`,
      `renglonDeMenu(nuevo, "momNueve", "momDiez")`,
    ].join("\n");
    expect(pedidosDe("src/x.ts", s).map((p) => p.clave).sort()).toEqual(["armada*Fin", "cinco", "cuatro", "dos", "momDiez", "momNueve", "ocho", "once", "seis", "siete", "sumada*", "tres", "uno"]);
  });

  it("también se leen los que se piden con otro nombre", () => {
    const s = [
      `import { getLang, t as frase } from "../../i18n";`,
      `import { tx as textoDeLaEntrada } from "./escena/textos";`,
      `import { boton, decir as escribirEn, nodo } from "./piezas";`,
      `frase("uno");`,
      `textoDeLaEntrada(si ? "dos" : "tres");`,
      `escribirEn(titulo, "cuatro", "aria");`,
    ].join("\n");
    expect(pedidosDe("src/x.ts", s).map((p) => [p.clave, p.deLaHerramienta]).sort()).toEqual([["cuatro", false], ["dos", false], ["tres", false], ["uno", true]]);
  });

  it("también los del evento, los juegos y la llama", () => {
    const s = `cad(lang, "uno"); ctx.txt(si ? "dos" : "tres", nom(i)); frase("cuatro", n); avisarError("cinco", "sala"); texto(o.lang, "seis"); texto("siete"); texto(\`ocho-\${n}\`); t(\`\${a}\${b}\`)`;
    expect(pedidosDe("src/x.ts", s).map((p) => p.clave).sort()).toEqual(["*", "cuatro", "dos", "seis", "siete", "tres", "uno"]);
  });

  it("una página o una pantalla que se llena con el diccionario de siempre no se conforma con que la palabra esté en otro archivo", () => {
    const deT = (archivo: string, s: string): boolean[] => pedidosDe(archivo, s).map(seLlenaConT);
    expect(deT("index.html", '<p data-i="uno"></p>')).toEqual([true]);
    expect(deT("costos.html", '<p data-i="uno"></p>')).toEqual([false]);
    // Quien organiza y el stand piden con `tx`, sin importar `t`.
    expect(deT("src/sala/organizador.ts", 'q.textContent = tx("jiSellar");')).toEqual([true, true]);
    expect(deT("src/x.ts", 'tx("cpoVolver")')).toEqual([false]);
    // Las de Equipos llevan su propia marca, y el aviso de un error suyo la clave sola.
    const equipos = pedidosDe("src/ui/x.ts", `h.innerHTML = '<b data-eq="masOpciones"></b><p data-st="dos"></p>'; avisarError("eqErrUno", "sala");`);
    expect(equipos.map((p) => [p.clave, seLlenaConT(p)]).sort()).toEqual([["dos", true], ["eqErrUno", true], ["masOpciones", true]]);
  });

  it("en español y en inglés, en todas las pantallas y en todas las páginas", () => {
    const van = escritas(), pedidos = [...codigo, ...paginas].flatMap((f) => pedidosDe(f, readFileSync(f, "utf8")));
    // Si un día la lectura deja de encontrar los pedidos, esta prueba no puede pasar en silencio.
    expect(pedidos.length).toBeGreaterThan(4000);
    const existe = ([empieza, termina]: Familia, k: string): boolean => empieza + termina !== "" && k.startsWith(empieza) && k.endsWith(termina) && k.length > empieza.length + termina.length;
    const faltan = pedidos.filter((p) => {
      const { clave, armada } = p, soloT = seLlenaConT(p);
      if (armada) return !(Object.keys(T.es).some((k) => existe(armada, k) && k in T.en) || (!soloT && [...van].some(([k, n]) => n >= 2 && existe(armada, k))));
      const es = clave in T.es, en = clave in T.en;
      return es || en || soloT ? !(es && en) : (van.get(clave) ?? 0) < 2;
    });
    expect(faltan.map((p) => `${p.donde} pide ${p.clave}`)).toEqual([]);
  });
});
