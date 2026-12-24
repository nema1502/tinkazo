/**
 * De lo que contesta el servicio a qué pantalla va (#849). Puro: sin página, sin red y sin guardar nada. Lo que no se conoce no rompe
 * nada: de un motivo nuevo se dice que no salió, sin inventar por qué, y una respuesta sin la forma que se espera es una falla.
 */

export type Manera = "completo" | "corto" | "nada";
const MOTIVOS = ["menor", "vencido", "otro-nombre", "cara", "no-se-leyo", "abandono", "no-volviste", "otra-conexion", "sin-comparar"] as const;
/** `otro`: uno que esta pantalla todavía no conoce. */
export type Motivo = (typeof MOTIVOS)[number] | "otro";
/** Un día, `2026-12-24`. */
export type Dia = string;

/** Salió bien y falta algo. `conexion`: entrar desde donde se sacaron las fotos. `comparar`: volver no alcanza, hay que hacer otra. */
export type Falta = "conexion" | "comparar";
type EnCurso =
  /** `enlace`: null si ya venció. Se abre otra. */
  | { estado: "esperando"; enlace: string | null; vence: number }
  | { estado: "volver"; falta: Falta; texto: EnLosDos | null }
  | { estado: "no"; motivo: Motivo; texto: EnLosDos | null };
interface Siempre {
  hay: boolean;
  abreEl: Dia | null;
  /** Lo que conviene saber antes de empezar, con las palabras del servicio. */
  antes: EnLosDos | null;
  /** Ahora no puede abrir otra: se dice antes de pedirle nada. */
  frenado: { que: Freno; texto: EnLosDos | null } | null;
}
export type Visto = Siempre & (
  | { estado: "nada" }
  | EnCurso
  | {
      estado: "lista";
      dia: Dia;
      /** Null si lo borró. */
      nombre: string | null;
      corto: string | null;
      /** Null hasta que elige. */
      mostrar: Manera | null;
      /** Borró su nombre y volvió a empezar: cómo sigue lo nuevo. */
      otra: EnCurso | null;
    }
);

export interface EnLosDos {
  es: string;
  en: string;
}
export type CampoDelNombre = "nombre" | "apellido";
export type FallaDelNombre = "falta" | "largo" | "correo" | "simbolos";
const FRENOS = ["persona", "mes", "conexion", "dia", "hora"] as const;
export type Freno = (typeof FRENOS)[number] | "pausado";

export type Respuesta =
  | { tipo: "visto"; visto: Visto }
  | { tipo: "nombre"; campo: CampoDelNombre; que: FallaDelNombre }
  /** `enlace`: el de la revisión que ya tenía abierta, que sigue valiendo. */
  | { tipo: "freno"; que: Freno; texto: EnLosDos | null; enlace: string | null }
  | { tipo: "lleno"; abreEl: Dia | null; enlace: string | null }
  | { tipo: "otra-cuenta" }
  | { tipo: "ya-esta" }
  | { tipo: "sesion" }
  | { tipo: "anulada" }
  /** El servicio no tiene estas rutas. */
  | { tipo: "apagado" }
  | { tipo: "sin-red" }
  | { tipo: "fallo" };

/** La página de la empresa que mira el documento. A ningún otro lado se va desde acá. */
export const PAGINA_DE_DIDIT = "verify.didit.me";

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {});
const uno = <T extends string>(x: unknown, de: readonly T[]): T | null => de.find((y) => y === x) ?? null;
const texto = (x: unknown): string | null => (typeof x === "string" && x !== "" && x.length <= 300 ? x : null);
const dia = (x: unknown): Dia | null => (typeof x === "string" && /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(x) ? x : null);
const enLosDos = (x: unknown): EnLosDos | null => {
  const o = objeto(x), es = texto(o.es), en = texto(o.en);
  return es && en ? { es, en } : null;
};

function enlace(x: unknown): string | null {
  try {
    const u = new URL(String(x));
    return u.protocol === "https:" && u.host === PAGINA_DE_DIDIT ? u.href : null;
  } catch {
    return null;
  }
}

function enCurso(o: Objeto): EnCurso | null {
  if (o.estado === "volver") return { estado: "volver", falta: uno(o.falta, ["conexion", "comparar"]) ?? "conexion", texto: enLosDos(o.texto) };
  if (o.estado === "no") return { estado: "no", motivo: uno(o.motivo, MOTIVOS) ?? "otro", texto: enLosDos(o.texto) };
  return o.estado === "esperando" ? { estado: "esperando", enlace: enlace(o.enlace), vence: Number(o.vence) || 0 } : null;
}

const elFreno = (o: Objeto): { que: Freno; texto: EnLosDos | null } => ({ que: uno(o.que, FRENOS) ?? "persona", texto: enLosDos(o.texto) });

function visto(o: Objeto): Visto | null {
  const l = objeto(o.lugares), f = objeto(o.frenado), siempre: Siempre = { hay: l.hay !== false, abreEl: dia(l.abreEl), antes: enLosDos(o.antes), frenado: typeof f.que === "string" ? elFreno(f) : null };
  if (o.estado === "nada") return { estado: "nada", ...siempre };
  if (o.estado !== "lista") {
    const e = enCurso(o);
    return e && { ...e, ...siempre };
  }
  const cuando = dia(o.dia), nombre = texto(o.nombre), corto = texto(o.corto);
  return cuando === null ? null : { estado: "lista", dia: cuando, nombre, corto: corto ?? nombre, mostrar: nombre ? uno(o.mostrar, ["completo", "corto", "nada"]) : null, otra: nombre ? null : enCurso(objeto(o.otra)), ...siempre };
}

/** Qué contestó el servicio, con el número de la respuesta y su cuerpo. */
export function leer(numero: number, cuerpo: unknown): Respuesta {
  const o = objeto(cuerpo), m = o.motivo, abierta = enlace(objeto(o.abierta).enlace);
  if (numero === 200) {
    if (typeof o.anulada === "boolean") return { tipo: "anulada" };
    const v = visto(o);
    return v ? { tipo: "visto", visto: v } : { tipo: "fallo" };
  }
  if (numero === 404) return { tipo: "apagado" };
  if (numero === 401) return { tipo: "sesion" };
  if (numero === 400 && m === "nombre") return { tipo: "nombre", campo: uno(o.campo, ["nombre", "apellido"]) ?? "nombre", que: uno(o.que, ["falta", "largo", "correo", "simbolos"]) ?? "simbolos" };
  if (numero === 409 && m === "otra-cuenta") return { tipo: "otra-cuenta" };
  if (numero === 409) return { tipo: "ya-esta" };
  if (numero === 429 && m === "freno") return { tipo: "freno", ...elFreno(o), enlace: abierta };
  if (numero === 503 && m === "pausado") return { tipo: "freno", que: "pausado", texto: enLosDos(o.texto), enlace: abierta };
  if (numero === 503 && m === "sin-lugares") return { tipo: "lleno", abreEl: dia(o.abreEl), enlace: abierta };
  return { tipo: "fallo" };
}

export type Pantalla =
  | "que" | "nombre" | "vuelta" | "espera" | "compuespera" | "celfin" | "volver" | "otracuenta" | "fuiyo" | "anulada" | "momento" | "mostrar" | "borrar" | "borrartodo" | "enapp"
  | "noseleyo" | "cara" | "nofue" | "otronombre" | "vencido" | "menor" | "mitad" | "hoy" | "lleno" | "sinred" | "nosalio" | "entrar";

/** Lo que sabe este aparato, además de lo que dice el servicio. */
export interface DeEsteAparato {
  /** Fue a la página de Didit y ya volvió: lo que falta es el resultado. */
  volvio: boolean;
  /** Ya vio la fiesta. */
  fiesta: boolean;
  /** Es una compu: las fotos se sacan en el celular. */
  compu: boolean;
}

const DE_CADA_NO: Readonly<Record<Motivo, Pantalla>> = { menor: "menor", vencido: "vencido", "otro-nombre": "otronombre", cara: "cara", "no-se-leyo": "noseleyo", abandono: "mitad", "no-volviste": "nofue", "otra-conexion": "nofue", "sin-comparar": "nofue", otro: "nofue" };

/** Lo que sigue en marcha, también si es la segunda vez de quien borró su nombre. */
export const loQueSigue = (v: Visto): Exclude<Visto, { estado: "lista" }> | EnCurso | null => (v.estado === "lista" ? v.otra : v);

/** Quedó una abierta y su enlace todavía sirve: se sigue donde estaba. Si no, seguir es empezar otra. */
export function seSigueDeAhi(v: Visto | null, ahora = Date.now()): boolean {
  const s = v && loQueSigue(v);
  return s?.estado === "esperando" && s.enlace !== null && !(s.vence > 0 && s.vence <= ahora);
}

/** A qué pantalla va lo que contestó el servicio. */
export function pantallaDe(v: Visto, a: DeEsteAparato): Pantalla {
  // Quien ya eligió cómo se ve su nombre tuvo su fiesta, quizá en otro aparato: acá no se le cambia lo que eligió.
  if (v.estado === "lista" && v.nombre) return a.fiesta || v.mostrar !== null ? "mostrar" : "momento";
  const s = loQueSigue(v), aMedias = v.frenado ? "hoy" : "mitad";
  if (s?.estado === "esperando") return a.volvio ? "espera" : a.compu && s.enlace ? "compuespera" : aMedias;
  if (s?.estado === "volver") return "volver";
  if (s?.estado === "no") return s.motivo === "abandono" ? aMedias : DE_CADA_NO[s.motivo];
  return v.frenado ? "hoy" : v.hay ? "que" : "lleno";
}

/** Lo que se ve en Tu cuenta. `chico`: solo el botón, para quien dijo Ahora no o hoy no puede. */
export type Tarjeta = "sinhacer" | "chico" | "espera" | "mitad" | "volver" | "lista" | "sinnombre";

export function tarjetaDe(v: Visto, a: { volvio: boolean; ahoraNo: boolean; frenado: boolean }): Tarjeta {
  if (v.estado === "lista" && v.nombre) return "lista";
  const s = loQueSigue(v);
  if (s?.estado === "volver") return "volver";
  if (s?.estado === "esperando" && a.volvio) return "espera";
  if (a.ahoraNo && v.estado !== "lista") return "chico";
  // Con su enlace todavía bueno se sigue aunque haya un tope. Sin él, seguir es abrir otra.
  const frenado = a.frenado || v.frenado !== null;
  if ((s?.estado === "esperando" && (s.enlace || !frenado)) || (s?.estado === "no" && s.motivo === "abandono" && !frenado)) return "mitad";
  if (v.estado === "lista") return "sinnombre";
  // Siendo menor, con el mes lleno o después de un tope, invitar en grande sería prometer algo que hoy no sale.
  const hoyNo = frenado || !v.hay || (s?.estado === "no" && s.motivo === "menor");
  return hoyNo ? "chico" : "sinhacer";
}

/** Ya hay una respuesta: no hace falta seguir preguntando. */
export const esFinal = (v: Visto): boolean => {
  const s = loQueSigue(v);
  return s === null || s.estado === "nada" || s.estado === "no";
};
