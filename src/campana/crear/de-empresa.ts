/**
 * El armador de una empresa que organiza con su cuenta de Tinkazo (#557): empieza en premio en mano con tres montos en un toque, cuatro
 * botones de día y una sola hora, la del sorteo. Lo trae la página solo con `VITE_EMPRESA_PROPIA` (`src/crear-campana.ts`): sin la bandera
 * nada de este archivo viaja. Las cuentas son puras y el dibujo lo pide `panel.ts`.
 */
import type { Lang } from "../../idioma";
import { horaTexto } from "../formato";
import type { FormularioDeCampana } from "./estado";
import { fechaYHoraDe, hoyEn, instanteDe, instantesDe, sumarDias } from "./horas";

export const TEXTOS_DE_EMPRESA = {
  es: {
    queSeLleva: "¿Qué se lleva cada persona?",
    otroPremio: "Otro premio",
    elegilo: "Elegí qué se lleva cada persona.",
    enLaMano: "Se lo das en la mano, ese día.",
    enDolares: "Prefiero premios en dólares",
    viernes: "Viernes",
    aQueHora: "¿A qué hora se sortea?",
    seAnotan: "La gente se anota desde las {abre} y hasta las {cierra}.",
    cambiarHoras: "Cambiar las horas",
    dondeEs: "¿Dónde es?",
    enNegocio: "En {negocio}",
    otroLugar: "Otro lugar",
  },
  en: {
    queSeLleva: "What does each winner get?",
    otroPremio: "Another prize",
    elegilo: "Choose what each winner gets.",
    enLaMano: "You hand it over, that day.",
    enDolares: "I prefer prizes in dollars",
    viernes: "Friday",
    aQueHora: "What time is the draw?",
    seAnotan: "People can join from {abre} until {cierra}.",
    cambiarHoras: "Change the times",
    dondeEs: "Where is it?",
    enNegocio: "At {negocio}",
    otroLugar: "Another place",
  },
} as const;
type Clave = keyof (typeof TEXTOS_DE_EMPRESA)["es"];

/** Los premios de un toque, en la moneda del lugar: solo donde se cobra en bolivianos. */
export const PREMIOS_DE_UN_TOQUE = ["Bs 50", "Bs 100", "Bs 200"] as const;
const ZONA_DE_LOS_BOLIVIANOS = "America/La_Paz";

const MINUTO = 60_000;
/** Cuánto antes del sorteo empieza a anotarse la gente, y cuánto antes se cierra. */
const SE_ANOTAN_ANTES_MS = 180 * MINUTO;
const CIERRA_ANTES_MS = 5 * MINUTO;
/** Con menos que esto no alcanza para que la gente se anote: se ofrecen las próximas horas que sirven. */
const LO_MINIMO_MS = 20 * MINUTO;
/** Hasta esta hora, un sorteo es el final de la noche del día elegido: Viernes a la 1:00 es la madrugada del sábado. */
const FIN_DE_LA_NOCHE = "05:00";

export type HorasElegidas = Pick<FormularioDeCampana, "fecha" | "abre" | "cierra" | "sorteo">;

/** Las horas con que arranca una campaña nueva, antes de elegir el día. */
export const HORAS_DEL_COMIENZO = { abre: "17:00", cierra: "19:55", sorteo: "20:00" } as const;

/** El instante de un sorteo a esa hora del día elegido. */
function instanteDelSorteo(fecha: string, sorteo: string, ahora: number, zona: string): number | null {
  const suyo = instanteDe(fecha, sorteo, zona);
  if (suyo === null || sorteo >= FIN_DE_LA_NOCHE) return suyo;
  // De madrugada y con el sorteo en un rato, es esta misma madrugada.
  if (suyo - ahora >= LO_MINIMO_MS && fecha === hoyEn(ahora, zona) && fechaYHoraDe(ahora, zona).hora < FIN_DE_LA_NOCHE) return suyo;
  return instanteDe(sumarDias(fecha, 1), sorteo, zona);
}

/**
 * Las horas del evento para un sorteo a esa hora de ese día, que manda siempre: la gente se anota desde 3 horas antes (o desde la próxima
 * hora de 5 minutos, si ya pasó) y se cierra 5 minutos antes. Null si para el sorteo falta muy poco, o ya pasó.
 */
export function horasDelSorteo(fecha: string, sorteo: string, ahora: number, zona: string): HorasElegidas | null {
  const sorteoMs = instanteDelSorteo(fecha, sorteo, ahora, zona);
  if (sorteoMs === null || sorteoMs - ahora < LO_MINIMO_MS) return null;
  const deCinco = Math.floor(ahora / (5 * MINUTO)) * 5 * MINUTO + 5 * MINUTO;
  const abre = fechaYHoraDe(Math.max(sorteoMs - SE_ANOTAN_ANTES_MS, deCinco), zona);
  const cierra = fechaYHoraDe(sorteoMs - CIERRA_ANTES_MS, zona).hora;
  // Un sorteo de madrugada no empieza a anotar al día siguiente del elegido: desde el final de ese día.
  if (abre.fecha > fecha && deCinco < (instanteDe(fecha, "23:55", zona) ?? 0)) return { fecha, abre: "23:55", cierra, sorteo };
  return { fecha: abre.fecha, abre: abre.hora, cierra, sorteo };
}

/** Las tres próximas horas que sirven hoy, de media en media. */
export function proximasHoras(ahora: number, zona: string): string[] {
  const media = 30 * MINUTO;
  const primera = Math.ceil((ahora + LO_MINIMO_MS) / media) * media;
  return [0, 1, 2].map((n) => fechaYHoraDe(primera + n * media, zona).hora);
}

/** El próximo viernes. Si hoy es viernes, el de la semana que viene. */
export function proximoViernes(hoy: string): string {
  const dia = new Date(`${hoy}T00:00:00Z`).getUTCDay();
  return sumarDias(hoy, (5 - dia + 7) % 7 || 7);
}

/** Si las tres horas son las que salen de la hora del sorteo: con otras, puestas a mano, se muestran las tres. */
export function salenDelSorteo(f: FormularioDeCampana): boolean {
  const t = instantesDe({ ...f, fecha: f.fecha || "2027-01-01" });
  if (t === null || t.sorteoMs - t.cierraMs !== CIERRA_ANTES_MS) return false;
  const seAnotan = t.sorteoMs - t.abreMs;
  return seAnotan > CIERRA_ANTES_MS && seAnotan <= SE_ANOTAN_ANTES_MS;
}

/* --- el dibujo --- */

/** Lo que el panel le presta: sus piezas y cómo cambiar lo cargado. */
export interface PiezasDelPanel {
  idioma: () => Lang;
  ahora: () => number;
  boton: (texto: string, clase: string, alTocar: () => void, id?: string) => HTMLButtonElement;
  campo: (rotulo: string, id: string, control: HTMLElement) => HTMLElement;
  entrada: (id: string, valor: string, maximo: number, alEscribir: (v: string) => void, tipo?: string) => HTMLInputElement;
  formulario: () => FormularioDeCampana;
  poner: (horas: HorasElegidas) => void;
  premio: (valor: string) => void;
  lugar: (valor: string, repintar: boolean) => void;
  repintar: () => void;
  masUno: () => string;
  maximoDelLugar: number;
}

export interface ArmadorDeEmpresa {
  tx: (clave: Clave) => string;
  /** Los botones del premio y, con Otro premio, el campo que ya dibujó el panel. */
  premio: (campo: HTMLElement) => HTMLElement[];
  /** Falta el premio y el campo no está a la vista: qué se dice y dónde va el foco, que es el primer botón. Si no, null. */
  faltaElPremio: () => { texto: string; foco: string } | null;
  /** Si se ve una sola hora. */
  unaHora: () => boolean;
  /** Los días de un toque que se suman a Hoy y Mañana. */
  viernes: (hoy: string) => string;
  elegirDia: (fecha: string) => void;
  hora: () => HTMLElement[];
  lugar: () => HTMLElement[];
  /** Pone al día las horas con el reloj de ahora. Falso si la hora elegida ya no sirve: quedan a la vista las próximas. */
  alDia: () => boolean;
}

export function crearArmadorDeEmpresa(p: PiezasDelPanel): ArmadorDeEmpresa {
  const tx = (clave: Clave): string => TEXTOS_DE_EMPRESA[p.idioma()][clave];
  let conOtroPremio = false;
  let verLasTres = false;
  let conOtroLugar = false;
  /** Las próximas horas, si la que había no alcanzaba. */
  let ofrecidas: string[] = [];

  const parrafo = (clase: string, texto: string, id = ""): HTMLElement => {
    const e = document.createElement("p");
    e.className = clase;
    e.textContent = texto;
    if (id) e.id = id;
    return e;
  };
  const grupo = (clase: string, rotulo: string, botones: HTMLElement[]): HTMLElement => {
    const g = document.createElement("div");
    g.className = clase;
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", rotulo);
    g.append(...botones);
    return g;
  };
  const opcion = (texto: string, id: string, elegida: boolean, tocar: () => void): HTMLButtonElement => {
    const b = p.boton(texto, "ccp-monto ccp-dia", tocar, id);
    b.setAttribute("aria-pressed", String(elegida));
    return b;
  };

  /** Pone ese sorteo ese día. Si no alcanza, la próxima hora que sirve, con las que siguen a la vista. */
  function ponerElSorteo(fecha: string, sorteo: string): boolean {
    const { zona } = p.formulario();
    const ahora = p.ahora();
    const horas = horasDelSorteo(fecha, sorteo, ahora, zona);
    if (horas !== null) {
      if (!ofrecidas.includes(sorteo) || fecha !== hoyEn(ahora, zona)) ofrecidas = [];
      p.poner(horas);
      return true;
    }
    ofrecidas = proximasHoras(ahora, zona);
    const primera = horasDelSorteo(hoyEn(ahora, zona), ofrecidas[0] ?? sorteo, ahora, zona);
    if (primera !== null) p.poner(primera);
    return false;
  }

  const deUnToque = (): boolean => PREMIOS_DE_UN_TOQUE.some((x) => x === (p.formulario().premioEnMano ?? "").trim());
  /** Con un monto de un toque, o sin nada elegido todavía, el campo no se ve. En otro país va solo el campo. */
  const verElCampo = (): boolean => {
    const f = p.formulario();
    return f.zona !== ZONA_DE_LOS_BOLIVIANOS || (!deUnToque() && (conOtroPremio || (f.premioEnMano ?? "").trim() !== ""));
  };

  const unaHora = (): boolean => {
    const f = p.formulario();
    return !verLasTres && f.conservado === null && f.origen === null && salenDelSorteo(f);
  };

  return {
    tx,
    unaHora,
    viernes: proximoViernes,
    elegirDia: (fecha) => void ponerElSorteo(fecha, p.formulario().sorteo),
    premio(campo) {
      const f = p.formulario();
      const escrito = (f.premioEnMano ?? "").trim();
      if (f.zona !== ZONA_DE_LOS_BOLIVIANOS) return [campo];
      const seVe = verElCampo();
      campo.hidden = !seVe;
      const botones = PREMIOS_DE_UN_TOQUE.map((premio) =>
        opcion(premio, `ccp-mano-${premio.slice(3)}`, premio === escrito, () => {
          conOtroPremio = false;
          p.premio(premio);
        }),
      );
      botones.push(
        opcion(tx("otroPremio"), "ccp-mano-otro", seVe, () => {
          if (seVe) return void document.getElementById("ccp-premio-mano")?.focus();
          conOtroPremio = true;
          p.premio("");
          // Derecho a los premios dibujados (`src/sitio/crear.ts`). El campo queda abajo, para escribir el que no esté.
          const dibujados = document.getElementById("cr-elegir");
          if (dibujados) dibujados.click();
          else document.getElementById("ccp-premio-mano")?.focus();
        }),
      );
      return [parrafo("ccp-rotulo", tx("queSeLleva")), grupo("ccp-montos ccp-de-un-toque", tx("queSeLleva"), botones), campo];
    },
    faltaElPremio: () => (verElCampo() || deUnToque() ? null : { texto: tx("elegilo"), foco: `ccp-mano-${PREMIOS_DE_UN_TOQUE[0].slice(3)}` }),
    hora() {
      const f = p.formulario();
      const poner = (v: string): void => {
        // Un campo de hora a medio borrar manda vacío: queda la que estaba.
        if (v === "") return p.repintar();
        if (f.fecha !== "") return void ponerElSorteo(f.fecha, v);
        const deMuestra = horasDelSorteo("2027-01-01", v, 0, f.zona);
        if (deMuestra) p.poner({ ...deMuestra, fecha: "" });
      };
      const i = p.entrada("ccp-sorteo", f.sorteo, 0, () => undefined, "time");
      i.step = "300";
      i.addEventListener("change", () => poner(i.value));
      const bloque = p.campo(tx("aQueHora"), "ccp-sorteo", i);
      bloque.classList.add("ccp-una-hora");
      const t = f.fecha === "" ? null : instantesDe(f);
      if (t?.sorteoMasUno) bloque.append(Object.assign(document.createElement("span"), { className: "ccp-mas-un-dia", textContent: p.masUno() }));
      const hora = (ms: number | undefined, escrita: string): string => (ms === undefined ? escrita : horaTexto(ms, f.zona, p.idioma()));
      const linea = tx("seAnotan").replace("{abre}", hora(t?.abreMs, f.abre)).replace("{cierra}", hora(t?.cierraMs, f.cierra));
      const seAnotan = parrafo("ccp-linea", linea, "ccp-se-anotan");
      seAnotan.setAttribute("role", "status");
      // En la compu, al lado: así la gente del paso sigue a la vista.
      const conSuBoton = document.createElement("div");
      conSuBoton.className = "ccp-se-anotan";
      conSuBoton.append(
        seAnotan,
        p.boton(
          tx("cambiarHoras"),
          "ccp-secundario ccp-cambiar-horas",
          () => {
            verLasTres = true;
            p.repintar();
            document.getElementById("ccp-abre")?.focus();
          },
          "ccp-cambiar-horas",
        ),
      );
      return [
        bloque,
        ...(ofrecidas.length > 0 ? [grupo("ccp-dias", tx("aQueHora"), ofrecidas.map((h) => opcion(h, `ccp-a-las-${h.replace(":", "")}`, h === f.sorteo, () => poner(h))))] : []),
        conSuBoton,
      ];
    },
    lugar() {
      const f = p.formulario();
      const negocio = f.nombre.trim();
      const campo = p.campo(tx("dondeEs"), "ccp-lugar", p.entrada("ccp-lugar", f.lugar, p.maximoDelLugar, (v) => p.lugar(v, false)));
      if (negocio === "") return [campo];
      // El lugar arranca con el nombre del negocio: con él puesto no hay nada que escribir.
      if (!conOtroLugar && f.lugar.trim() === "") p.lugar(negocio, false);
      const suyo = !conOtroLugar && p.formulario().lugar.trim() === negocio;
      campo.hidden = suyo;
      const botones = [
        opcion(tx("enNegocio").replace("{negocio}", negocio), "ccp-en-negocio", suyo, () => {
          conOtroLugar = false;
          p.lugar(negocio, true);
        }),
        opcion(tx("otroLugar"), "ccp-otro-lugar", !suyo, () => {
          if (suyo) {
            conOtroLugar = true;
            p.lugar("", true);
          }
          document.getElementById("ccp-lugar")?.focus();
        }),
      ];
      return [grupo("ccp-dias ccp-donde", tx("dondeEs"), botones), campo];
    },
    alDia() {
      const f = p.formulario();
      if (f.fecha === "" || !unaHora()) return true;
      const ahora = p.ahora();
      // Un borrador de otro día: se elige el día de nuevo, con su misma hora.
      if (f.fecha < sumarDias(hoyEn(ahora, f.zona), -1)) {
        p.poner({ fecha: "", abre: f.abre, cierra: f.cierra, sorteo: f.sorteo });
        return true;
      }
      const horas = horasDelSorteo(f.fecha, f.sorteo, ahora, f.zona);
      if (horas !== null && horas.abre === f.abre && horas.fecha === f.fecha) return true;
      // La hora de anotarse que se mostró y todavía no pasó queda como está.
      if (horas !== null && (instantesDe(f)?.abreMs ?? 0) > ahora) return true;
      return ponerElSorteo(f.fecha, f.sorteo);
    },
  };
}
