/**
 * Lo que hace el guion que mira los errores de la gente (issue 525), sin red propia: leer las opciones, juntar los
 * renglones, ordenarlos y pasar un lugar del sitio publicado al archivo y la línea del código.
 *
 * Todo lo leído del servicio se vuelve a validar (`leerListado`) antes de escribirlo en la pantalla o de armar una
 * dirección con eso: es texto que llegó de afuera.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { join } from "node:path";
import { CODIGOS, FORMA_DEL_GUION, esCodigo, guionesDelLugar, leerListado } from "../../workers/enlaces/src/errores.ts";
import { CATALOGO, NOMBRE_DEL_MODO, NOMBRE_DEL_PASO, NOMBRE_DE_LA_PAGINA } from "../../workers/enlaces/src/errores-catalogo.ts";

export const USO = `Uso: node scripts/errores.mjs [--dias 7] [--codigo SELLO-99] [--json] [--sin-mapas] [--mapas carpeta] [--probar]
  Pide ERRORES_TOKEN en el entorno (la clave del servicio de enlaces). No escribe nada en el repositorio.`;

/** Las opciones, o un error con el uso. */
export function opciones(args) {
  const o = { dias: 7, codigo: null, json: false, mapas: true, carpeta: null, probar: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") o.json = true;
    else if (a === "--sin-mapas") o.mapas = false;
    else if (a === "--probar") o.probar = true;
    else if (a === "--mapas" && args[i + 1]) o.carpeta = args[++i];
    else if (a === "--dias" && /^\d{1,2}$/.test(args[i + 1] ?? "") && Number(args[i + 1]) >= 1 && Number(args[i + 1]) <= 30) o.dias = Number(args[++i]);
    else if (a === "--codigo" && esCodigo((args[i + 1] ?? "").toUpperCase().replace(" ", "-"))) o.codigo = args[++i].toUpperCase().replace(" ", "-");
    else throw new Error(`No entiendo ${a}${args[i + 1] ? ` ${args[i + 1]}` : ""}.\n${USO}`);
  }
  return o;
}

/** Los avisos de los últimos `dias`, ya validados. La clave viaja solo en la cabecera y no se siguen redirecciones. */
export async function pedirErrores({ fetch, servicio, clave, dias, ahora }) {
  const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
  const r = await fetch(`${servicio}/v1/errores?desde=${dia(ahora - (dias - 1) * 86_400_000)}&hasta=${dia(ahora)}`, { headers: { Authorization: `Bearer ${clave}` }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  if (r.status === 401) throw new Error("El servicio no acepta la clave: ERRORES_TOKEN tiene que ser la misma que se cargó en tinkazo-enlaces.");
  if (r.status === 404) throw new Error("El servicio publicado todavía no junta errores: es el de antes.");
  if (!r.ok) throw new Error(`El servicio contestó ${r.status}.`);
  const l = leerListado(await r.json());
  if (!l) throw new Error("No se entiende lo que contestó el servicio.");
  return l;
}

/** Los iguales de varios días, juntos, del más repetido al menos. Los avisos de prueba no cuentan. */
export function juntar(filas, codigo = null) {
  const grupos = new Map();
  for (const f of filas) {
    if (f.c === "SITIO-99" ? codigo !== "SITIO-99" : codigo && f.c !== codigo) continue;
    const k = [f.c, f.p, f.s, f.m, f.v, f.t, f.k, f.u].join("|");
    const g = grupos.get(k) ?? { ...f, n: 0, con: {}, primero: f.dia, ultimo: f.dia };
    g.n += f.n;
    if (f.dia < g.primero) g.primero = f.dia;
    if (f.dia > g.ultimo) g.ultimo = f.dia;
    for (const [q, n] of Object.entries(f.con)) g.con[q] = (g.con[q] ?? 0) + n;
    grupos.set(k, g);
  }
  return [...grupos.values()].map(({ dia: _dia, ...g }) => g).sort((a, b) => b.n - a.n || (a.ultimo < b.ultimo ? 1 : -1));
}

/** La línea del código de un lugar del sitio publicado, con su mapa. `null` si el mapa no la sabe. */
export function lineaDelCodigo(mapa, linea, columna) {
  const e = new SourceMap(mapa).findEntry(linea - 1, columna - 1);
  if (!e?.originalSource) return null;
  const archivo = e.originalSource.replace(/\\/g, "/").replace(/^(?:\.\.\/)+/, "");
  return `${archivo}:${e.originalLine + 1}`;
}

/**
 * De dónde salen los mapas. El sitio publicado no los deja bajar a cualquiera, así que se piden a la publicación de ese
 * commit con el permiso para automatismos de Vercel. Ese secreto va solo a una dirección que contestó la API de Vercel,
 * nunca a una armada con lo que trae un aviso, y sin seguir redirecciones. Se guardan con la huella del nombre, nunca con
 * el nombre que llegó.
 */
export function mapasDeVercel({ fetch, token, permiso, proyecto, equipo, commitEntero, cache }) {
  const publicaciones = new Map();
  const publicacionDe = async (v) => {
    const sha = commitEntero(v);
    if (!sha || !/^[0-9a-f]{40}$/.test(sha)) return null;
    const q = new URLSearchParams({ projectId: proyecto, "meta-githubCommitSha": sha, target: "production", state: "READY", limit: "1", ...(equipo ? { teamId: equipo } : {}) });
    const r = await fetch(`https://api.vercel.com/v6/deployments?${q}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const url = r.ok ? (await r.json())?.deployments?.[0]?.url : null;
    return typeof url === "string" && /^[a-z0-9-]+\.vercel\.app$/.test(url) ? url : null;
  };
  return async (v, guion) => {
    if (!/^[0-9a-f]{7}$/.test(v) || !FORMA_DEL_GUION.test(guion)) return null;
    const archivo = join(cache, `${createHash("sha256").update(`${v}/${guion}`).digest("hex").slice(0, 32)}.map`);
    if (existsSync(archivo)) return JSON.parse(readFileSync(archivo, "utf8"));
    if (!publicaciones.has(v)) publicaciones.set(v, publicacionDe(v).catch(() => null));
    const host = await publicaciones.get(v);
    if (!host) return null;
    const r = await fetch(`https://${host}/assets/${guion}.map`, { headers: { "x-vercel-protection-bypass": permiso }, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return null;
    const texto = await r.text();
    const mapa = JSON.parse(texto);
    mkdirSync(cache, { recursive: true });
    writeFileSync(archivo, texto);
    return mapa;
  };
}

/** Los mapas de un armado de esta máquina (`dist/`): sirve si es el mismo armado, con las mismas variables. */
export const mapasDeCarpeta = (carpeta) => async (_v, guion) => {
  const archivo = join(carpeta, "assets", `${guion}.map`);
  return FORMA_DEL_GUION.test(guion) && existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : null;
};

/** Los lugares de un renglón, con la línea del código si hay mapa. Sin mapa va el lugar crudo, dicho como es. */
export async function lugares(g, buscar) {
  const guiones = guionesDelLugar(g.u) ?? [];
  return Promise.all(
    guiones.map(async (guion, i) => {
      const crudo = g.u.split(" ")[i];
      const [, linea, columna] = crudo.split(":").map(Number);
      const mapa = buscar ? await buscar(g.v, guion).catch(() => null) : null;
      const donde = mapa ? lineaDelCodigo(mapa, linea, columna) : null;
      return donde ?? `${crudo} (sin mapa)`;
    }),
  );
}

const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;

/** El listado para leer en la terminal. */
export function comoTexto(grupos, l, dias) {
  const total = grupos.reduce((s, g) => s + g.n, 0);
  if (total === 0) return `Ningún error en ${plural(dias, "día", "días")}.`;
  const renglones = [`${plural(total, "aviso", "avisos")} en ${plural(dias, "día", "días")}, en ${plural(grupos.length, "grupo", "grupos")}. Un aviso es una pestaña, no una persona.`, ""];
  for (const g of grupos) {
    const ficha = CATALOGO[g.c];
    const cuando = g.primero === g.ultimo ? g.ultimo : `${g.primero} a ${g.ultimo}`;
    const quienes = Object.entries(g.con).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([q, n]) => `${q.replace(/ (es|en) ([01])$/, (_, idioma, red) => `, ${idioma}${red === "0" ? ", sin conexión" : ""}`)} (${n})`);
    renglones.push(
      `${g.c}  ${plural(g.n, "vez", "veces")}  ${cuando}  [${CODIGOS[g.c].clase}]`,
      `  ${ficha.titulo}: ${NOMBRE_DE_LA_PAGINA[g.p] ?? g.p}, ${NOMBRE_DEL_PASO[g.s]}, en ${NOMBRE_DEL_MODO[g.m]}. Versión ${g.v}.`,
      `  ${g.t}${g.k ? `, ${g.k}` : ""}. ${quienes.join("; ")}`,
      ...(g.lugares?.length ? g.lugares.map((x) => `  en ${x}`) : []),
      `  Qué hacer: ${ficha.despues}`,
      "",
    );
  }
  const horas = new Map();
  for (const h of l.horas) if (grupos.some((g) => g.c === h.c)) horas.set(`${h.dia} ${String(h.h).padStart(2, "0")}`, (horas.get(`${h.dia} ${String(h.h).padStart(2, "0")}`) ?? 0) + h.n);
  renglones.push(`Por hora (UTC): ${[...horas].slice(-12).map(([h, n]) => `${h}h ${n}`).join(", ")}`);
  const cortes = l.cortes.reduce((s, c) => s + c.n, 0);
  if (cortes) renglones.push(`Los topes dejaron afuera ${plural(cortes, "aviso", "avisos")}.`);
  return renglones.join("\n");
}

/** El aviso de prueba, con la clave: tiene que llegar por correo en la vuelta siguiente, diez minutos como mucho. */
export async function probar({ fetch, servicio, clave }) {
  const cuerpo = JSON.stringify({ c: "SITIO-99", p: "otra", s: "otro", v: "local", l: "es", m: "prueba", o: "1", t: "otro" });
  const r = await fetch(`${servicio}/v1/errores`, { method: "POST", body: cuerpo, headers: { Authorization: `Bearer ${clave}` }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  if (r.status !== 204) throw new Error(`El servicio contestó ${r.status} al aviso de prueba.`);
}
