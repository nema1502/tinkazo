/**
 * Los correos de los errores de la gente (issue 525). Todo lo que dicen sale de las listas cerradas y del catálogo: acá no
 * llega ningún dato de una persona, y por eso tampoco se puede escribir ninguno.
 *
 * Con pocos casos, el navegador va sin su número ni el idioma: un solo aparato descrito al detalle se parece demasiado a
 * señalar a alguien. El detalle está en el guion, que pide la clave.
 */
import { CATALOGO, NOMBRE_DEL_MODO, NOMBRE_DEL_PASO, NOMBRE_DE_LA_PAGINA, codigoALaVista } from "../../enlaces/src/errores-catalogo";
import type { Codigo, Con, FilaDeError, Listado } from "../../enlaces/src/errores";
import type { EstadoDeErrores, Motivo, Suceso } from "./errores";
import type { Mensaje } from "./mensaje";

const SISTEMA: Record<string, string> = { android: "Android", iphone: "iPhone", ipad: "iPad", windows: "Windows", mac: "Mac", linux: "Linux", otro: "otro sistema" };
const NAVEGADOR: Record<string, string> = { app: "el navegador de adentro de una app", edge: "Edge", opera: "Opera", samsung: "Samsung Internet", firefox: "Firefox", chrome: "Chrome", safari: "Safari", otro: "otro navegador" };
const SE_SABE = 3;

const avisos = (n: number): string => (n === 1 ? "1 aviso" : `${n} avisos`);
const pagina = (p: string): string => NOMBRE_DE_LA_PAGINA[p] ?? `la página ${p}`;
const version = (v: string): string => (v === "varias" ? "varias versiones" : v === "otra" ? "versión sin confirmar" : `versión ${v}`);
const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const PIE = [
  "Son una señal y no una prueba: cada aviso es una pestaña, no una persona, y cualquiera puede mandar uno inventado. Antes de actuar por algo grave, confirmalo en la red o en el portero.",
  "Qué quiere decir cada código: docs/errores.md.",
];

/** Con qué navegadores, del más repetido al menos. */
export function conQue(filas: readonly FilaDeError[]): string {
  const total: Con = {};
  for (const f of filas) for (const [k, n] of Object.entries(f.con)) total[k] = (total[k] ?? 0) + n;
  const casos = Object.values(total).reduce((a, b) => a + b, 0);
  const juntos = new Map<string, number>();
  let sinConexion = 0;
  for (const [k, n] of Object.entries(total)) {
    const [nav = "otro", numero = "", sistema = "otro", , conexion] = k.split(" ");
    if (conexion === "0") sinConexion += n;
    const dice = k === "mas" ? "otros" : `${NAVEGADOR[nav] ?? "otro navegador"}${casos >= SE_SABE && numero !== "0" ? ` ${numero}` : ""} en ${SISTEMA[sistema] ?? "otro sistema"}`;
    juntos.set(dice, (juntos.get(dice) ?? 0) + n);
  }
  const lista = [...juntos].sort((a, b) => b[1] - a[1]);
  const dichos = lista.slice(0, 4).map(([d, n]) => `${d} (${n})`);
  if (lista.length > 4) dichos.push("y otros");
  return `${dichos.join(", ")}.${sinConexion > 0 ? ` Sin conexión: ${sinConexion}.` : ""}`;
}

/** En qué horas pasó, en la hora de Bolivia: dice si fue durante el evento o antes. */
export function enQueHoras(l: Listado, c: Codigo): string {
  const horas = l.horas.filter((h) => h.c === c).slice(-6);
  return horas.map((h) => `${String((h.h + 20) % 24).padStart(2, "0")}:00 (${h.n})`).join(", ");
}

/** Cómo van los sellos y los sorteos de hoy: tres fallas no dicen lo mismo en tres que en ciento cuarenta. */
export interface Embudo {
  sellos: { pedidos: number; hechos: number; fallidos: number };
  sorteos: { hechos: number; fallidos: number };
}
const lineaDelEmbudo = (e: Embudo | null): string[] =>
  e
    ? [
        `Sellos de hoy: ${e.sellos.pedidos} pedidos, ${e.sellos.hechos} hechos, ${e.sellos.fallidos} fallidos. Sorteos: ${e.sorteos.hechos} guardados, ${e.sorteos.fallidos} fallidos.`,
        ...(e.sellos.pedidos - e.sellos.hechos - e.sellos.fallidos >= 2 ? [`De ${e.sellos.pedidos - e.sellos.hechos - e.sellos.fallidos} sellos no supimos cómo terminaron: puede haber avisos que no llegaron a salir.`] : []),
      ]
    : [];

const POR_QUE: Record<Motivo, string> = { urgente: "Urgente", nuevo: "Nuevo", muchos: "Se repite", prueba: "Prueba" };

function bloque(x: Suceso, l: Listado): string[] {
  const f = x.filas[0] as FilaDeError;
  const ficha = CATALOGO[x.c];
  const lugares = [...new Set(x.filas.map((y) => `${pagina(y.p)}, ${NOMBRE_DEL_PASO[y.s] ?? ""}, en ${NOMBRE_DEL_MODO[y.m] ?? ""}`))];
  const pistas = [...new Set(x.filas.map((y) => y.k).filter(Boolean))].slice(0, 4);
  const guiones = [...new Set(x.filas.map((y) => y.u.split(" ")[0] ?? "").filter(Boolean))].slice(0, 3);
  return [
    `${POR_QUE[x.motivo]}: ${ficha.titulo} (${codigoALaVista(x.c)})`,
    `En esta vuelta: ${x.ahora}. Hoy: ${x.hoy}.${enQueHoras(l, x.c) ? ` Por hora, en Bolivia: ${enQueHoras(l, x.c)}.` : ""}`,
    `Qué ven: ${ficha.ve}`,
    `Dónde: ${lugares.slice(0, 3).map(mayuscula).join(". ")}${lugares.length > 3 ? ", y en otros lugares" : ""}. ${mayuscula(version(f.v))}.`,
    ...(x.dudoso ? ["Ojo: dice una versión que no es ninguna de las publicadas. Puede ser inventado, o de una pestaña muy vieja. Hoy no sale otro así de este código, y si llega uno de una versión publicada, ese sale igual."] : []),
    `Con qué: ${conQue(x.filas)}`,
    ...(pistas.length ? [`Pista: ${pistas.join(", ")}`] : []),
    ...(guiones.length ? [`Lugar: ${guiones.join(", ")}`] : []),
    `Qué hacer ahora: ${ficha.ahora}`,
    `Para arreglarlo: ${ficha.despues} node scripts/errores.mjs --codigo ${x.c}`,
  ];
}

const MAX_BLOQUES = 6;

export function mensajeDeSucesos(xs: readonly Suceso[], l: Listado, embudo: Embudo | null): Mensaje {
  const primero = xs[0] as Suceso;
  const titulo = CATALOGO[primero.c].titulo;
  const deQue = primero.dudoso ? "Puede ser inventado" : primero.motivo === "urgente" ? "Error urgente" : primero.motivo === "nuevo" ? "Error nuevo" : primero.motivo === "muchos" ? "Error que se repite" : "Prueba del aviso de errores";
  const asunto = `${deQue}: ${titulo} (${codigoALaVista(primero.c)}, ${avisos(primero.ahora)})${xs.length > 1 ? ` y ${xs.length - 1} más` : ""}`;
  const texto = xs.slice(0, MAX_BLOQUES).flatMap((x) => [...bloque(x, l), ""]);
  if (xs.length > MAX_BLOQUES) texto.push(`Y otros ${xs.length - MAX_BLOQUES}: ${xs.slice(MAX_BLOQUES).map((x) => codigoALaVista(x.c)).join(", ")}.`, "");
  return { asunto, texto: [...texto, ...lineaDelEmbudo(embudo), ...PIE].join("\n") };
}

/** El resumen del día, o `null` si no hubo nada: sin errores no hay correo. */
export function mensajeDelDia(e: EstadoDeErrores, embudo: Embudo | null): Mensaje | null {
  const junto = Object.values(e.junto);
  const total = junto.reduce((s, x) => s + x.n, 0);
  if (total === 0 && e.cortes === 0) return null;
  const porCodigo = new Map<Codigo, typeof junto>();
  for (const x of junto) porCodigo.set(x.c, [...(porCodigo.get(x.c) ?? []), x]);
  const orden = [...porCodigo].map(([c, xs]) => ({ c, xs: xs.sort((a, b) => b.n - a.n), n: xs.reduce((s, x) => s + x.n, 0) })).sort((a, b) => b.n - a.n);
  const antes = e.anterior;
  const nuevos = antes ? orden.filter((x) => !antes.codigos.includes(x.c)).map((x) => codigoALaVista(x.c)) : [];
  const idos = antes ? antes.codigos.filter((c) => !porCodigo.has(c as Codigo)).map(codigoALaVista) : [];
  const texto = [
    `${mayuscula(avisos(total))} desde el resumen anterior${antes ? `, que tuvo ${antes.total}` : ""}.`,
    "",
    ...orden.flatMap(({ c, xs, n }) => {
      const lugares = xs.slice(0, 3).map((x) => `${pagina(x.p)}, ${NOMBRE_DEL_PASO[x.s] ?? ""}, en ${NOMBRE_DEL_MODO[x.m] ?? ""} (${x.n}, ${version(x.v)})`);
      return [`${codigoALaVista(c)}: ${n}. ${mayuscula(CATALOGO[c].titulo)}.`, `  ${lugares.map(mayuscula).join(". ")}.`];
    }),
    "",
    ...(nuevos.length ? [`No estaban en el resumen anterior: ${nuevos.join(", ")}.`] : []),
    ...(idos.length ? [`Ya no aparecieron: ${idos.join(", ")}.`] : []),
    ...(e.cortes ? [`Los topes dejaron afuera ${avisos(e.cortes)}: pueden ser muchos iguales de un mismo lugar o alguien que los inventa.`] : []),
    ...lineaDelEmbudo(embudo),
    "El detalle, con el archivo y la línea: node scripts/errores.mjs",
    ...PIE,
  ];
  return { asunto: `Resumen de errores: ${avisos(total)}, ${orden.length === 1 ? "1 código" : `${orden.length} códigos`}`, texto: texto.join("\n") };
}

export const mensajeSinLeer = (vueltas: number, motivo: string): Mensaje => ({
  asunto: "No podemos leer los errores de la gente",
  texto: [`El vigilante no pudo leer los avisos de error en ${vueltas} vueltas seguidas (${motivo}). Mientras siga así, que no lleguen correos no quiere decir que no haya errores.`, "", "Mirá que el servicio de enlaces conteste y que las dos claves ERRORES_TOKEN sean la misma."].join("\n"),
});
export const mensajeSeLeeOtraVez = (): Mensaje => ({ asunto: "Los errores de la gente se leen otra vez", texto: "El vigilante volvió a leer los avisos de error. Lo que llegó mientras tanto sale en esta vuelta o en el resumen." });

/** El pulso para el resumen del portero: que no haya correos de errores tiene que querer decir algo. */
export function pulso(e: EstadoDeErrores, configurado: boolean, ahora: number): string {
  if (!configurado) return "Errores de la gente: todavía no se leen, falta configurar el enlace o su clave.";
  const horas = e.leido ? (ahora - Date.parse(e.leido)) / 3_600_000 : Number.POSITIVE_INFINITY;
  if (horas > 2) return "Errores de la gente: no se pudieron leer en las últimas horas.";
  const n = Object.values(e.junto).reduce((s, x) => s + x.n, 0);
  return `Errores de la gente: se están leyendo bien. ${n === 0 ? "Ninguno" : mayuscula(avisos(n))} desde el último resumen de errores.`;
}
