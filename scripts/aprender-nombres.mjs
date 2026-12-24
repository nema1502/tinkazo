#!/usr/bin/env node
/**
 * Arma `src/personajes/nombres.ts`: qué dice el final de una palabra, sacado de registros públicos y no de memoria.
 *
 *   node scripts/aprender-nombres.mjs --datos <carpeta>            mide la tabla que está
 *   node scripts/aprender-nombres.mjs --datos <carpeta> --escribir  la arma de nuevo y la mide
 *
 * La primera vez baja los registros a esa carpeta (unos 25 MB). Son conteos de nombres, sin nadie adentro:
 *   - Chile, Registro Civil, 1920 a 2021, por el paquete guaguas. Es el que más se parece a los nombres de Bolivia.
 *   - España, INE, nombres y apellidos con más de veinte personas. Trae los de mucha gente de la región.
 *   - Brasil, IBGE, censo de 2022. Vale solo donde no contradice a los otros dos: allá Alison es de varón.
 * A eso se le suman las listas de `lib/nombres-de-aca.mjs`, con lo que en esos registros es raro o no está: nombres de Bolivia y apodos.
 *
 * Busca los finales que menos cuestan: equivocarse con alguien cuesta 1, dudar cuesta 0,05 o 0,08 y cada final cuesta lo que pesa. El
 * resultado cambia la figura de quien cambie de lectura, así que se corre solo con un motivo grande.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";
import { APELLIDOS, APODO_DE_MUJER, APODO_DE_VARON, DE_MUJER, DE_NADIE, DE_VARON } from "./lib/nombres-de-aca.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), ".."), SALIDA = join(RAIZ, "src/personajes/nombres.ts");
const opcion = (n) => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };

const FUENTES = {
  "chile.csv": "https://raw.githubusercontent.com/rivaquiroga/guaguas/HEAD/data-raw/1920-2021.csv",
  "hombres.csv": "https://raw.githubusercontent.com/marcboquet/spanish-names/HEAD/hombres.csv",
  "mujeres.csv": "https://raw.githubusercontent.com/marcboquet/spanish-names/HEAD/mujeres.csv",
  "apellidos.csv": "https://raw.githubusercontent.com/marcboquet/spanish-names/HEAD/apellidos.csv",
  "apellidos-20.csv": "https://raw.githubusercontent.com/marcboquet/spanish-names/HEAD/apellidos-20.csv",
  "brasil.csv": "https://raw.githubusercontent.com/ggustavowerlangg/ibge-nomes-2022/HEAD/nomes_ibge.csv",
};

// ---------- Los registros ----------

const norma = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const sirve = (t) => /^[a-z]{2,}$/.test(t);

async function registros(carpeta) {
  mkdirSync(carpeta, { recursive: true });
  const lee = async (archivo) => {
    const ruta = join(carpeta, archivo);
    if (!existsSync(ruta)) {
      const r = await fetch(FUENTES[archivo]);
      if (!r.ok) throw new Error(`${archivo}: ${r.status}`);
      writeFileSync(ruta, Buffer.from(await r.arrayBuffer()));
    }
    return readFileSync(ruta, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
  };
  /** nombre -> por registro, [varones, mujeres] */
  const veces = new Map(), suma = (nombre, de, i, n) => {
    const k = norma(nombre);
    if (!sirve(k) || !(n > 0)) return;
    const v = veces.get(k) ?? { cl: [0, 0], es: [0, 0], br: [0, 0] };
    v[de][i] += n;
    veces.set(k, v);
  };
  for (const l of await lee("chile.csv")) { const [anio, nombre, sexo, n] = l.split(","); if (+anio >= 1940 && /^[MF]$/.test(sexo)) suma(nombre, "cl", +(sexo === "F"), +n); }
  for (const [archivo, i] of [["hombres.csv", 0], ["mujeres.csv", 1]]) for (const l of await lee(archivo)) { const [nombre, n] = l.split(","); suma(nombre, "es", i, +n); }
  for (const l of await lee("brasil.csv")) { const [nombre, sexo, n] = l.split(";"); if (/^[MF]$/.test(sexo)) suma(nombre, "br", +(sexo === "F"), +n); }

  const PESO = { cl: 0.68, es: 0.27, br: 0.05 }, total = { cl: 0, es: 0, br: 0 };
  for (const v of veces.values()) for (const de in total) total[de] += v[de][0] + v[de][1];
  /** nombre -> qué parte de la gente es, [varones, mujeres] */
  const nombres = new Map();
  for (const [k, v] of veces) {
    const varones = v.cl[0] + v.es[0], mujeres = v.cl[1] + v.es[1], contradice = varones + mujeres >= 5 && varones > mujeres !== v.br[0] > v.br[1];
    if (v.cl[0] + v.cl[1] + v.es[0] + v.es[1] + v.br[0] + v.br[1] < 5) continue;
    nombres.set(k, [0, 1].map((i) => (contradice ? ["cl", "es"] : ["cl", "es", "br"]).reduce((s, de) => s + (PESO[de] * v[de][i]) / total[de], 0)));
  }
  /** Los que casi nadie lleva en Chile ni en España: ahí manda lo escrito a mano. Los 57 Vero de Brasil son varones, y acá Vero es Verónica. */
  const casiNadie = (n) => { const v = veces.get(n); return !v || v.cl[0] + v.cl[1] + v.es[0] + v.es[1] < 40; };
  const deAca = new Map([...DE_VARON.map((n) => [n, 0]), ...DE_MUJER.map((n) => [n, 1])]);
  for (const [n, i] of deAca) {
    const v = nombres.get(n) ?? [0, 0];
    if (casiNadie(n)) v[1 - i] = 0;
    // Si los registros dicen que es de los dos, no se le suma a nadie.
    if (v[0] + v[1] === 0 || v[i] / (v[0] + v[1]) > 0.9) v[i] += 0.45 / deAca.size;
    nombres.set(n, v);
  }
  // Con un apodo se anota la gente de acá, y en un registro es otra cosa: el nombre entero de alguien de lejos. De quién es lo dice la lista.
  for (const [lista, i] of [[APODO_DE_VARON, 0], [APODO_DE_MUJER, 1]]) for (const n of lista) {
    const v = nombres.get(n);
    if (v?.[i]) v[1 - i] = 0;
    else nombres.delete(n);
  }
  const todos = [...nombres.values()].reduce((s, v) => s + v[0] + v[1], 0);
  for (const v of nombres.values()) { v[0] /= todos; v[1] /= todos; }

  /** apellido -> qué parte de la gente es. Más de la mitad, los de acá. */
  const apellidos = new Map(), espana = [];
  const deLista = APELLIDOS.map((a, i) => [a, 1 / (i + 4)]), pesoLista = deLista.reduce((s, [, p]) => s + p, 0);
  for (const [a, p] of deLista) apellidos.set(a, (0.6 * p) / pesoLista);
  for (const archivo of ["apellidos.csv", "apellidos-20.csv"]) for (const l of await lee(archivo)) { const [a, n] = l.split(","); if (sirve(norma(a)) && +n) espana.push([norma(a), +n]); }
  const pesoEspana = espana.reduce((s, [, n]) => s + n, 0);
  for (const [a, n] of espana) apellidos.set(a, (apellidos.get(a) ?? 0) + (0.4 * n) / pesoEspana);
  return { nombres, apellidos };
}

// ---------- La cuenta ----------

const alReves = (t) => [...t].reverse().join("");

/**
 * Los finales que menos cuestan para `filas`, de [palabra, peso de una clase, peso de la otra, lo que cuesta dudar si no es lo de siempre]. Recorre las palabras por su final,
 * de la última letra para atrás, y en cada punto decide si conviene pagar un final nuevo o seguir con lo que dice el más corto.
 */
function aprender(filas, { duda, porLetra }) {
  const v = filas.map(([p, ...resto]) => [alReves(p), ...resto]).sort((x, y) => (x[0] < y[0] ? -1 : 1)), decide = new Map(), cuesta = (letras) => porLetra * (0.6 * letras + 0.7);
  // La clase 0 se equivoca con los de la 1, la 1 con los de la 0, y la 2 es no decir nada.
  const hoja = ([, a, b, cara = duda]) => [b, a, cara * (a + b)];
  const elige = (sin, entrada, sufijo) => {
    const menor = Math.min(...sin), cual = sin.indexOf(menor), va = sin.map((s, hereda) => cual !== hereda && menor + entrada < s - 1e-15);
    if (va.some(Boolean)) decide.set(sufijo, va.map((x) => (x ? cual : -1)));
    return sin.map((s, hereda) => (va[hereda] ? menor + entrada : s));
  };
  const ramas = function* (desde, hasta, hondo) {
    for (let i = desde; i < hasta;) {
      let a = i + 1, b = hasta;
      while (a < b) { const m = (a + b) >> 1; if (v[m][0][hondo] === v[i][0][hondo]) a = m + 1; else b = m; }
      yield [i, a];
      i = a;
    }
  };
  const baja = (desde, hasta, hondo) => {
    const sufijo = v[desde][0].slice(0, hondo);
    if (hasta - desde === 1) return elige(hoja(v[desde]), cuesta(hondo), sufijo);
    const entera = v[desde][0].length === hondo, s = entera ? elige(hoja(v[desde]), cuesta(hondo + 1), `${sufijo}^`) : [0, 0, 0];
    for (const [i, a] of ramas(desde + +entera, hasta, hondo)) baja(i, a, hondo + 1).forEach((x, c) => (s[c] += x));
    return elige(s, cuesta(hondo), sufijo);
  };
  baja(0, v.length, 0);
  const salen = [[], [], []];
  const recorre = (desde, hasta, hondo, clase) => {
    const sufijo = v[desde][0].slice(0, hondo), d = decide.get(sufijo)?.[clase] ?? -1;
    if (d >= 0) salen[(clase = d)].push(alReves(sufijo));
    if (hasta - desde === 1) return;
    const entera = v[desde][0].length === hondo, e = entera ? (decide.get(`${sufijo}^`)?.[clase] ?? -1) : -1;
    if (e >= 0) salen[e].push(`^${alReves(sufijo)}`);
    for (const [i, a] of ramas(desde + +entera, hasta, hondo)) recorre(i, a, hondo + 1, clase);
  };
  recorre(0, v.length, 0, 2);
  return salen.map((finales) => finales.map(alReves).sort().map(alReves).join(" "));
}

function armar({ nombres, apellidos }) {
  const suma = (en, k, a, b) => { const v = en.get(k) ?? [0, 0]; en.set(k, [v[0] + a, v[1] + b]); };
  // Una parte se reparte igual entre todos los nombres: así cuentan también los que casi nadie lleva.
  const IGUAL = 0.1, APODO = 3e-4, genero = new Map(), tipo = new Map();
  for (const [k, [m, f]] of nombres) {
    suma(genero, k, (1 - IGUAL) * m + ((IGUAL / nombres.size) * m) / (m + f), (1 - IGUAL) * f + ((IGUAL / nombres.size) * f) / (m + f));
    suma(tipo, k, 0, (1 - IGUAL) * (m + f) + IGUAL / nombres.size);
  }
  for (const [lista, i] of [[APODO_DE_VARON, 0], [APODO_DE_MUJER, 1]]) for (const k of lista) {
    suma(genero, k, i ? 0 : APODO, i ? APODO : 0);
    suma(tipo, k, 0, APODO);
  }
  for (const k of DE_NADIE) suma(genero, k, 4.4e-4, 4.4e-4);
  for (const [k, p] of apellidos) suma(tipo, k, (1 - IGUAL) * p + IGUAL / apellidos.size, 0);
  // Con un nombre de la lista de acá, dudar cuesta más: está escrito justamente para que se lea.
  const deLista = new Set([...DE_VARON, ...DE_MUJER, ...APODO_DE_VARON, ...APODO_DE_MUJER]);
  const filas = (de) => [...de].map(([k, [a, b]]) => [k, a, b, de === genero && deLista.has(k) ? 0.3 : undefined]);
  const [m, f, nada] = aprender(filas(genero), { duda: 0.05, porLetra: 3.2e-6 }), [a, p, nose] = aprender(filas(tipo), { duda: 0.08, porLetra: 1.6e-5 });
  return { DE_QUIEN: { f, m, "": nada }, QUE_ES: { a, p, "": nose } };
}

const escribir = ({ DE_QUIEN, QUE_ES }) => `/**
 * Qué dice el final de una palabra, de más de doscientos mil nombres y setenta mil apellidos de registros públicos (Chile, España y
 * Brasil) y de los nombres de Bolivia. Lo arma \`scripts/aprender-nombres.mjs\`, que cuenta de dónde sale y cómo se mide: no se
 * escribe a mano. Manda el final más largo que coincida, y ^ es donde empieza la palabra. Lo lee solo \`genero.ts\`.
 */
type Finales = Readonly<Record<string, string>>;

/** De quién es un nombre de pila: de mujer, de varón, o nada seguro. */
export const DE_QUIEN: Finales = {
${Object.entries(DE_QUIEN).map(([k, t]) => `  ${k || '""'}: "${t}",`).join("\n")}
};

/** Si una palabra es un apellido, un nombre de pila, o puede ser las dos cosas. */
export const QUE_ES: Finales = {
${Object.entries(QUE_ES).map(([k, t]) => `  ${k || '""'}: "${t}",`).join("\n")}
};
`;

// ---------- La medida ----------

const sorteador = (pares) => {
  let s = 0;
  const hasta = pares.map(([k, p]) => [k, (s += p)]);
  return (r) => { let a = 0, b = hasta.length - 1; while (a < b) { const m = (a + b) >> 1; if (hasta[m][1] < r * s) a = m + 1; else b = m; } return hasta[a][0]; };
};

async function medir({ nombres, apellidos }) {
  const { module: { leerNombre } } = await runnerImport(join(RAIZ, "src/personajes/genero.ts"), { root: RAIZ, configFile: false, logLevel: "error" });
  let semilla = 20261224;
  const azar = () => { semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gente = [0, 1].map((i) => sorteador([...nombres].map(([k, v]) => [k, v[i]]))), apellido = sorteador([...apellidos]);
  const formas = { nombre: (n) => n(), "nombre apellido": (n, a) => `${n()} ${a()}`, "nombre dos apellidos": (n, a) => `${n()} ${a()} ${a()}`, "dos nombres dos apellidos": (n, a) => `${n()} ${n()} ${a()} ${a()}`, "apellido nombre": (n, a) => `${a()} ${n()}`, "dos apellidos nombre": (n, a) => `${a()} ${a()} ${n()}`, "dos apellidos dos nombres": (n, a) => `${a()} ${a()} ${n()} ${n()}`, "título dos apellidos nombre": (n, a) => `Univ. ${a()} ${a()} ${n()}`.toLowerCase() };
  const VECES = 60_000;
  for (const [forma, arma] of Object.entries(formas)) console.log(forma.padEnd(27), ["m", "f"].map((es, i) => {
    let bien = 0, mal = 0;
    for (let k = 0; k < VECES; k++) { const l = leerNombre(arma(() => gente[i](azar()), () => apellido(azar()))); if (l === es) bien++; else if (l) mal++; }
    return `${i ? "mujeres" : "varones"}: bien ${((100 * bien) / VECES).toFixed(1)} %, en duda ${((100 * (VECES - bien - mal)) / VECES).toFixed(1)} %, mal ${((100 * mal) / VECES).toFixed(2)} %`;
  }).join("   "));
  // Un apellido solo no dice de quién es: acá lo bueno es la duda.
  let callan = 0;
  for (let k = 0; k < VECES; k++) if (!leerNombre(apellido(azar()))) callan++;
  console.log("un apellido solo".padEnd(27), `en duda ${((100 * callan) / VECES).toFixed(1)} %`);
}

const carpeta = opcion("--datos");
if (!carpeta) throw new Error("Falta --datos <carpeta>: dónde bajar los registros, fuera del repositorio.");
const datos = await registros(carpeta);
if (process.argv.includes("--escribir")) {
  const tabla = armar(datos), texto = escribir(tabla), fin = existsSync(SALIDA) && readFileSync(SALIDA, "utf8").includes("\r\n") ? texto.replaceAll("\n", "\r\n") : texto;
  writeFileSync(SALIDA, fin);
  console.log("finales:", Object.entries({ ...tabla.DE_QUIEN, ...tabla.QUE_ES }).map(([k, t]) => `${k || "nada"} ${t.split(" ").length}`).join(", "));
}
await medir(datos);
