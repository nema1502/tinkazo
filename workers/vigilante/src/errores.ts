/**
 * Qué avisos de error (issue 525) merecen un correo ahora y cuáles esperan al resumen del día. Solo decide: no lee, no
 * manda y no guarda nada. Lo enchufa `vuelta-errores.ts`.
 *
 * El servicio de enlaces junta los iguales y acá se mira qué creció desde la vuelta anterior. Enseguida sale:
 * - lo urgente (grave, con dinero o en pleno sorteo oficial), con un solo caso. El primero del día de cada código sale
 *   siempre, por afuera de cualquier tope. Después, uno por hora;
 * - lo nuestro que es nuevo: un código que no se vio en 30 días, también por afuera de los topes, o uno conocido en otro
 *   lugar o en otra versión con dos casos;
 * - lo que se repite mucho en una vuelta.
 * Todo lo de una vuelta va en un solo correo.
 *
 * Cualquiera puede mandar avisos inventados. Para que no callen a uno de verdad:
 * - el que dice una versión que no es ninguna publicada (`otra`) no gasta correos ni marca nada como visto. Si es urgente
 *   sale una vez por día, dicho como dudoso, y el de verdad sale igual cuando llegue. Lo demás espera al resumen;
 * - los topes son por código: gastar los de uno no toca a otro. El de todos juntos es alto y no frena lo que sale siempre.
 * Quien copia la versión publicada pasa por bueno: eso no se puede distinguir, y los correos lo dicen.
 *
 * Un rechazo sin atrapar que llega sin traza suele ser de una extensión o de la aplicación que abrió la página: va al
 * resumen y nunca manda un correo.
 */
import { type Codigo, type FilaDeError, type Listado, PRUEBA, baseDelGuion, claseDe, esCodigo, esUrgente } from "../../enlaces/src/errores";

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

/**
 * Los correos de más en un día: los que repiten un código del que ya se avisó, lo muestran en otro lugar o dicen que se
 * repite mucho. El primero del día de algo urgente y un código que nunca se vio no gastan ninguno.
 */
export const CORREOS = {
  /** De cada código. */
  porCodigo: 4,
  /** Entre todos, contando una vez lo que sale junto. */
  total: 24,
} as const;
/** Cuántos en una vuelta es mucho. */
export const MUCHOS = { nuestro: 5, pasajero: 20, inesperado: 10 } as const;
const VUELVE_A_SER_NUEVO_DIAS = 30;
const VERSION = /^[0-9a-f]{7}$/;
const MAX_FAMILIAS = 400;
const MAX_JUNTO = 150;

export interface Junto {
  c: Codigo;
  p: string;
  s: string;
  m: string;
  v: string;
  n: number;
}

export interface EstadoDeErrores {
  v: 1;
  /** Cuántos iban de cada renglón en la última vuelta, de hoy y de ayer. */
  antes: Record<string, number>;
  /** Lo mismo con lo que cortó cada tope. */
  cortados: Record<string, number>;
  /** Cada código visto: el último día, sus últimas versiones y cuándo se avisó. */
  codigos: Record<string, { visto: string; versiones: string[]; avisado: string | null }>;
  /** Cada familia (código, página, tipo, pista y guion) y el último día que se vio. */
  familias: Record<string, string>;
  /** Los correos de más de hoy, en total y por código, y los códigos urgentes que hoy ya salieron como dudosos. */
  correos: { dia: string; total: number; porCodigo: Record<string, number>; dudosos: string[] };
  /** Lo juntado desde el último resumen. */
  junto: Record<string, Junto>;
  cortes: number;
  /** El resumen anterior, para comparar. */
  anterior: { total: number; codigos: string[] } | null;
  resumenEn: string | null;
  /** Vueltas seguidas sin poder leer, y si ya se avisó. */
  sinLeer: number;
  avisoSinLeer: boolean;
  /** La última lectura buena, por hora. */
  leido: string | null;
}

const correosDe = (dia: string): EstadoDeErrores["correos"] => ({ dia, total: 0, porCodigo: {}, dudosos: [] });
export const estadoVacio = (): EstadoDeErrores => ({
  v: 1, antes: {}, cortados: {}, codigos: {}, familias: {}, correos: correosDe(""), junto: {}, cortes: 0, anterior: null, resumenEn: null, sinLeer: 0, avisoSinLeer: false, leido: null,
});

/** Lo guardado, o un estado vacío si no se entiende: lo peor que pasa es un aviso repetido. */
export function estadoDe(texto: string | null): EstadoDeErrores {
  try {
    const x = JSON.parse(texto ?? "null") as EstadoDeErrores | null;
    if (x && x.v === 1 && [x.antes, x.cortados, x.codigos, x.familias, x.junto, x.correos].every((o) => typeof o === "object" && o !== null)) return { ...estadoVacio(), ...x };
  } catch {
    /* se empieza de nuevo */
  }
  return estadoVacio();
}

/** Una huella corta de un texto, para no guardar claves largas. No protege nada: solo acorta. */
export function huella(t: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const renglon = (f: FilaDeError): string => huella([f.dia, f.c, f.p, f.s, f.m, f.v, f.t, f.k, f.u].join("|"));
/** La familia no cambia al publicar: el guion va sin su huella y sin la línea. */
export const familia = (f: FilaDeError): string => huella([f.c, f.p, f.t, f.k, baseDelGuion((f.u.split(" ")[0] ?? "").replace(/:.*$/, ""))].join("|"));
/** Dice una versión publicada. `otra` es la que el servicio no conoce: un aviso inventado, o una pestaña muy vieja. */
export const esCierto = (f: Pick<FilaDeError, "v">): boolean => f.v !== "otra";
/** Un rechazo que nadie atrapó y que no dice en qué guion del sitio fue. */
const sinTraza = (f: FilaDeError): boolean => f.c === "SITIO-02" && f.u === "";
const navegadores = (f: FilaDeError): string[] => Object.keys(f.con).map((k) => k.split(" ")[0] ?? "");

export type Motivo = "urgente" | "nuevo" | "muchos" | "prueba";
/** Un código que pide un correo, con sus renglones de ahora (el que más creció, primero). */
export interface Suceso {
  c: Codigo;
  motivo: Motivo;
  /** Ninguno dice una versión publicada: puede ser inventado. */
  dudoso: boolean;
  /** Cuántos llegaron en esta vuelta y cuántos van hoy. */
  ahora: number;
  hoy: number;
  filas: FilaDeError[];
}

export interface Decision {
  sucesos: Suceso[];
  siguiente: EstadoDeErrores;
}

export function decidir(estado: EstadoDeErrores, l: Listado, ahora: number): Decision {
  const iso = new Date(ahora).toISOString();
  const dia = iso.slice(0, 10);
  const s: EstadoDeErrores = structuredClone(estado);
  if (s.correos.dia !== dia) s.correos = correosDe(dia);
  let gasto = false;
  /** Si queda lugar para un correo de más de este código. Lo anota. */
  const deMas = (c: Codigo): boolean => {
    const van = s.correos.porCodigo[c] ?? 0;
    if (van >= CORREOS.porCodigo || s.correos.total >= CORREOS.total) return false;
    s.correos.porCodigo[c] = van + 1;
    gasto = true;
    return true;
  };
  s.antes = {};
  s.cortados = {};
  for (const c of l.cortes) {
    const k = `${c.dia} ${c.motivo}`;
    s.cortados[k] = c.n;
    s.cortes += Math.max(0, c.n - (estado.cortados[k] ?? 0));
  }

  const porCodigo = new Map<Codigo, { f: FilaDeError; crecio: number }[]>();
  for (const f of l.filas) {
    const k = renglon(f);
    s.antes[k] = f.n;
    const crecio = f.n - (estado.antes[k] ?? 0);
    if (crecio > 0) porCodigo.set(f.c, [...(porCodigo.get(f.c) ?? []), { f, crecio }]);
  }

  const sucesos: Suceso[] = [];
  for (const [c, crecidos] of porCodigo) {
    crecidos.sort((a, b) => b.crecio - a.crecio);
    const ciertos = crecidos.filter(({ f }) => esCierto(f) && !sinTraza(f));
    const dudosos = crecidos.filter(({ f }) => !esCierto(f) && !sinTraza(f));
    const conocido = s.codigos[c];
    const hace = conocido?.avisado ? ahora - Date.parse(conocido.avisado) : Number.POSITIVE_INFINITY;
    const clase = claseDe(c);
    let motivo: Motivo | null = null;
    if (c === PRUEBA) {
      if (hace >= HORA_MS) motivo = "prueba";
    } else {
      for (const { f, crecio } of crecidos) {
        const k = huella([f.c, f.p, f.s, f.m, f.v].join("|"));
        const ya = s.junto[k];
        if (ya) ya.n += crecio;
        else if (Object.keys(s.junto).length < MAX_JUNTO) s.junto[k] = { c: f.c, p: f.p, s: f.s, m: f.m, v: f.v, n: crecio };
        else {
          // Sin lugar para más detalle: se suma al general de su código, que no se pierde.
          const v = esCierto(f) ? "varias" : "otra";
          const g = `resto ${c} ${v}`;
          s.junto[g] = { c, p: "otra", s: "otro", m: f.m, v, n: (s.junto[g]?.n ?? 0) + crecio };
        }
      }
      if (ciertos.some((x) => esUrgente(x.f)) && (conocido?.avisado?.slice(0, 10) !== dia || (hace >= HORA_MS && deMas(c)))) motivo = "urgente";
      if (!motivo && clase === "nuestro" && ciertos.length > 0) {
        const olvidado = !conocido || ahora - Date.parse(conocido.visto) >= VUELVE_A_SER_NUEVO_DIAS * DIA_MS;
        const otro = ciertos.some(({ f }) => f.n >= 2 && (!(familia(f) in s.familias) || (VERSION.test(f.v) && !(conocido?.versiones ?? []).includes(f.v))));
        if (olvidado || (otro && deMas(c))) motivo = "nuevo";
      }
      if (!motivo && hace >= 6 * HORA_MS) {
        const inesperado = c === "SITIO-01" || c === "SITIO-02";
        const tope = inesperado ? MUCHOS.inesperado : clase === "pasajero" ? MUCHOS.pasajero : MUCHOS.nuestro;
        // Un navegador solo puede fallar por su cuenta al irse de la página: para lo inesperado hacen falta dos distintos.
        if (ciertos.reduce((t, x) => t + x.crecio, 0) >= tope && (!inesperado || new Set(ciertos.flatMap((x) => navegadores(x.f))).size >= 2) && deMas(c)) motivo = "muchos";
      }
    }
    if (c === PRUEBA || ciertos.length > 0) {
      for (const { f } of ciertos) if (f.n >= 2 || motivo) s.familias[familia(f)] = dia;
      const versiones = [...new Set([...ciertos.filter(({ f }) => VERSION.test(f.v) && (f.n >= 2 || motivo)).map(({ f }) => f.v), ...(conocido?.versiones ?? [])])].slice(0, 5);
      s.codigos[c] = { visto: dia, versiones, avisado: motivo ? iso : (conocido?.avisado ?? null) };
    }
    // Un dudoso urgente sale una vez por día y no deja marca: si después llega uno de verdad, ese sale igual.
    const dudoso = !motivo && !s.correos.dudosos.includes(c) && conocido?.avisado?.slice(0, 10) !== dia && dudosos.some(({ f }) => esUrgente(f));
    if (dudoso) {
      s.correos.dudosos.push(c);
      motivo = "urgente";
    }
    if (!motivo) continue;
    // Lo dudoso y lo demás no se mezclan: las cuentas y los lugares del correo son de los avisos que lo hicieron salir.
    const suyos = dudoso ? dudosos : c === PRUEBA ? crecidos : ciertos;
    const hoy = l.filas.filter((f) => f.c === c && f.dia === dia && (c === PRUEBA || esCierto(f) !== dudoso)).reduce((t, f) => t + f.n, 0);
    sucesos.push({ c, motivo, dudoso, ahora: suyos.reduce((t, x) => t + x.crecio, 0), hoy, filas: suyos.map((x) => x.f) });
  }
  if (gasto) s.correos.total += 1;
  // La memoria tiene tope y vence igual que lo guardado: lo más viejo se va primero.
  const limite = new Date(ahora - VUELVE_A_SER_NUEVO_DIAS * DIA_MS).toISOString().slice(0, 10);
  s.familias = Object.fromEntries(Object.entries(s.familias).filter(([, d]) => d > limite).sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, MAX_FAMILIAS));
  s.codigos = Object.fromEntries(Object.entries(s.codigos).filter(([c, x]) => esCodigo(c) && x.visto > limite));
  const peso: Record<Motivo, number> = { urgente: 0, nuevo: 1, muchos: 2, prueba: 3 };
  sucesos.sort((a, b) => Number(a.dudoso) - Number(b.dudoso) || peso[a.motivo] - peso[b.motivo] || b.ahora - a.ahora);
  return { sucesos, siguiente: s };
}
