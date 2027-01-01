/**
 * Qué se ve en cada pantalla de la parte del aparato (paquete F), sin DOM: el título, las líneas, qué se dice de la lista, la
 * acción principal y una de texto. La pinta `pantalla.ts` en el armazón de la cuenta (las clases `cl-*`), con sus salidas de
 * siempre en el pie (Volver, Pasar a Prueba y Cerrar sesión).
 *
 * Reglas (decisión 18 y docs/ux.md): un título, una línea y una sola acción principal por estado. La principal es el botón
 * `.cl-principal`, o el botón de Google cuando la pantalla es P0a (`google`). Todo fallo del sello dice si la lista se selló
 * (`lista`). Los de guardar la llave (`sinLista`) no hablan de ninguna lista: no hubo sello (#656). Nada técnico a la vista: los
 * textos viven en `textos.ts` y su prueba los vigila.
 */
import { cuandoVuelve } from "../evento-cuando";
import { lineaParaPedir, textoDePedir } from "../pedir-eventos";
import type { AvisoDeHuerfana, TopeDePreparar } from "./aparato";
import type { Proposito } from "./contrato-portero";
import type { TipoDeAparato } from "./dispositivo";
import { FALLOS, type AccionDelFallo, type Fallo, type LaLista } from "./fallos";
import { vistaDelPermiso, type PantallaDelPermiso } from "./permiso-vista";
import type { AvisoDelRegalo } from "./regalo";
import { textoDeLaLlave, type ClaveDeLaLlave } from "./textos";

/** Dónde tiene la persona su otra llave (#792): el aparato que anotó el servicio, o varios. */
export type OtraLlave = TipoDeAparato | "varios";

/** En qué está la parte del aparato. */
export type Pantalla =
  /**
   * P0a: confirmar con Google. `otraVez`: la sesión o el token ya no sirven al tocar (F7). `antes`: dejaron de servir con la pantalla
   * abierta, antes del toque (#656). Las dos son de guardar la llave: la misma pantalla, con su título y la línea de estado. `otra`: la
   * persona ya tiene su llave en otro aparato, y la pantalla lo dice antes de pedir Google. `rehacer`: ver P0.
   */
  | { p: "P0a"; proposito: Proposito; otraVez?: boolean; antes?: true; otra?: OtraLlave; rehacer?: true }
  /**
   * P0: preparar este aparato. `confirmado`: recién confirmó con Google en esta misma pantalla. `otra`: ya tiene su llave en otro
   * aparato. `espera`: el toque espera a saber qué llaves tiene. `aviso`: el servicio tarda, o ya contestó y hace falta otro toque.
   * `rehacer`: este aparato ya estaba preparado y su llave no contesta: se prepara otra vez (#792).
   */
  | { p: "P0"; confirmado?: true; otra?: OtraLlave; rehacer?: true; espera?: true; aviso?: "tarda" | "ya-esta" }
  /** P2: preparando. `fase`: corre (girando), probar (pasaron 45 s), casi-listo (falta comprobar) u otra-pestana. */
  | { p: "P2"; fase: "corre" | "probar" | "casi-listo" | "otra-pestana" }
  /** P2b: este aparato ya tiene la llave de la persona. */
  | { p: "P2b"; corre?: boolean }
  /**
   * P3: listo. `sorteos`: la cifra que dio el portero, o null si no se sabe. `revision`: el sello todavía se revisa o ya está.
   * `otraCuenta` (#570): la cuenta de siempre de este navegador es de otro correo, y no se unió.
   */
  | { p: "P3"; sorteos: number | null; revision: "revisando" | "listo"; otraCuenta?: true; sinLista?: true }
  /** Una llave que quedó en el aparato sin cuenta: hay que borrarla antes de preparar otra. */
  | { p: "huerfana"; aviso: AvisoDeHuerfana }
  /**
   * Un fallo, con si es el segundo seguido de lo mismo. `copiado`: se probó copiar el enlace (F2a), y si se pudo. Si no,
   * `enlace` es el enlace que la pantalla muestra para copiarlo a mano. `faltaMs` (F3-incierto): cuánto falta para poder saber
   * en qué quedó el sello (hasta que su ronda ya no lo acepta), si se sabe. `tope` (F4a): cuál tope frenó la preparación, y en
   * `faltaMs` cuánto falta para poder preparar otro, si se sabe. `regalo` (F8): los sorteos gratis están para pedir (`listo`),
   * se están pidiendo (`corre`) o no llegaron: no se supo y se prueba de nuevo (`error`), ahora no hay (`lleno`), ya los
   * recibió (`ya` los de este mes, `ya-uno` sin el gratis por mes) o los recibió con otra cuenta (`otro`).
   */
  | {
      p: "fallo";
      fallo: Fallo;
      repetido: boolean;
      copiado?: boolean;
      enlace?: string;
      faltaMs?: number;
      /** F4b-mes: el tope es el del mes, que se cuenta en cada camino. El del día es de la persona en todos. */
      delMes?: true;
      tope?: TopeDePreparar["que"];
      regalo?: "listo" | "corre" | AvisoDelRegalo;
      /** F8 por el botón Sumar sorteos: nadie intentó sellar, y dice cómo conseguir más. `delMes`: en este sitio hay gratis cada mes. */
      sumar?: "delMes" | "cupon";
      /**
       * F8 sin un toque de sellar de por medio (#775): la principal es Quiero más eventos. `mes`: el de los gratis que ya recibió, si se
       * sabe. `sinNinguno`: no le queda ninguno. `tocado`: ya se abrió el mensaje, y se dice a dónde escribir si no se abrió,
       * con el botón que lo manda por correo.
       */
      pedir?: { mes: string | null; sinNinguno?: boolean; tocado?: true };
      /**
       * F2a: Copiar el enlace en vez de Abrir en el navegador. `solo`: este aparato no tiene otro camino. `no-abrio`: se tocó Abrir en
       * el navegador y la página siguió a la vista, y se dice.
       */
      copiar?: "solo" | "no-abrio";
      sinLista?: true;
      /** F1 al preparar: la persona tiene su llave en otro aparato, que sigue sellando. */
      otra?: OtraLlave;
      /**
       * F4a y F4c al preparar (#754): la persona tiene otra llave que pudo llegar sola a este aparato, y se prueba antes de sacar nada.
       * `primero`: es el botón grande. `corre`: se está probando. `otra-vez`: no salió, y se dice.
       */
      llave?: "primero" | "corre" | "otra-vez";
      /** F4c: sacar uno puede no alcanzar para preparar este (`topes.ts`), y no se promete. */
      quizas?: true;
      /** F1 al sellar: acá se puede preparar este aparato otra vez, desde el segundo seguido. */
      rehacer?: true;
    }
  /** Llegaron los sorteos gratis: sellar es otro toque. `sorteos`: cuántos le quedan, o null si no se sabe. */
  | { p: "recibido"; sorteos: number | null }
  /**
   * Buscar los sorteos sellados con otro aparato, desde Mis sorteos: confirmar con Google (P0a para entrar), buscando, y lo que
   * salió mal (no conectó y se prueba de nuevo, o escribirnos). Sin ninguna lista de por medio.
   */
  | { p: "buscar"; fase: "confirmar" | "corre" | "sin-conexion" | "ayuda" }
  /**
   * Sacar un aparato (Tu cuenta): confirmar con Google, hecho, o lo que salió mal (sin lista de por medio: no conectó y se prueba de
   * nuevo, o escribirnos). `otro`: no es este. `cual`: su nombre y desde cuándo, como en la lista que esta pantalla tapa.
   */
  | { p: "ya-no-usa"; fase: "confirmar" | "hecho" | "sin-conexion" | "ayuda"; otro?: true; cual?: string }
  /**
   * Sus aparatos, para sacar uno sin irse de preparar este (#754). La lista la pinta la página. `hayLugar`: ya se puede preparar.
   * `quizas`: como en F4c. `deSello`: hay una lista sin sellar, y sigue la salida de sellar de otra forma.
   */
  | { p: "aparatos"; hayLugar?: true; quizas?: true; deSello?: true }
  /** Dar el permiso por horas (issue 850), solo con `VITE_PERMISO`: ver `permiso-vista.ts`. */
  | PantallaDelPermiso;

/** Lo que hace cada botón. `cerrar`: Ahora no que solo cierra, sin anotar nada ni pasar a otra forma de sellar (#694). */
export type Accion =
  | AccionDelFallo
  | "ahora-no"
  | "cerrar"
  | "preparar"
  | "seguir-creacion"
  | "volver-a-comprobar"
  | "usar-llave"
  | "rehacer"
  | "sellar"
  | "recibir"
  | "ya-la-borre"
  | "buscar-otra-vez"
  | "dar-permiso"
  | "pedir-eventos"
  | "pedir-por-correo";

export interface Boton {
  accion: Accion;
  texto: string;
  /** Corre algo: la ruedita (`aria-busy`). */
  ocupado?: boolean;
  /** Apagado: se ve, pero no se toca. */
  apagado?: boolean;
}

export interface Vista {
  /** Para quien opera y para el auditor (`data-pantalla`): P0a, P0, P2, P2b, P3, huerfana o el fallo (F1, F3...). */
  pantalla: string;
  /** El título, o null cuando lo pinta P0a (hoy siempre lo pone el armazón: P0a va sin cabeza). */
  titulo: string | null;
  lineas: string[];
  /** Lo que se dice de la lista (`data-sello`), o null fuera de un fallo. */
  lista: LaLista | null;
  /** El botón de Google en el lugar de la principal (P0a), con su propósito. */
  google: Proposito | null;
  principal: Boton | null;
  /** Otra acción de texto, entre la principal y la de abajo (#792). Casi siempre null. */
  medio: Boton | null;
  /** Una acción de texto, debajo de la principal. */
  secundario: Boton | null;
  /** La línea de estado del pie (`role=status`). */
  estado: string | null;
}

type Idioma = "es" | "en";

const DE_APARATO: Record<string, { celular: ClaveDeLaLlave; compu: ClaveDeLaLlave }> = {
  p0Titulo: { celular: "llP0TituloCelular", compu: "llP0TituloCompu" },
  p0Linea: { celular: "llP0LineaCelular", compu: "llP0LineaCompu" },
  p0Boton: { celular: "llP0BotonCelular", compu: "llP0BotonCompu" },
  p0OtraTitulo: { celular: "llP0OtraTituloCelular", compu: "llP0OtraTituloCompu" },
  p0OtraLinea: { celular: "llP0OtraLineaCelular", compu: "llP0OtraLineaCompu" },
  rehacerTitulo: { celular: "llRehacerTituloCelular", compu: "llRehacerTituloCompu" },
  rehacerBoton: { celular: "llRehacerCelular", compu: "llRehacerCompu" },
  p2Titulo: { celular: "llP2TituloCelular", compu: "llP2TituloCompu" },
  p2bTitulo: { celular: "llP2bTituloCelular", compu: "llP2bTituloCompu" },
  p3Titulo: { celular: "llP3TituloCelular", compu: "llP3TituloCompu" },
  f2bTitulo: { celular: "llF2bTituloCelular", compu: "llF2bTituloCompu" },
  f2cTitulo: { celular: "llF2cTituloCelular", compu: "llF2cTituloCompu" },
  f5Titulo: { celular: "llF5TituloCelular", compu: "llF5TituloCompu" },
  f5bTitulo: { celular: "llF5bTituloCelular", compu: "llF5bTituloCompu" },
};

/** Con qué sigue sellando quien canceló al preparar este aparato, según dónde está y dónde tiene su otra llave. */
function lineaDeLaOtra(otra: OtraLlave, aparato: TipoDeAparato): ClaveDeLaLlave {
  if (otra === "varios") return "llF1OtrosAparatos";
  if (otra === "compu") return aparato === "compu" ? "llF1OtraCompu" : "llF1TuCompu";
  return aparato === "compu" ? "llF1TuCelular" : "llF1OtroCelular";
}

/** El título y la línea de cada fallo (la línea sin lo que se dice de la lista, que va adelante). */
const TEXTOS_DEL_FALLO: Readonly<Record<Fallo, { titulo: ClaveDeLaLlave | keyof typeof DE_APARATO; linea: ClaveDeLaLlave | null }>> = {
  F1: { titulo: "llF1Titulo", linea: "llF1Linea" },
  F2a: { titulo: "llF2aTitulo", linea: "llF2aLinea" },
  F2b: { titulo: "f2bTitulo", linea: "llF2bLinea" },
  F2c: { titulo: "f2cTitulo", linea: "llF2cLinea" },
  F3: { titulo: "llF3Titulo", linea: "llF3Linea" },
  "F3-incierto": { titulo: "llF3InciertoTitulo", linea: "llF3InciertoLinea" },
  "F3-no-entro": { titulo: "llNoSePudoTitulo", linea: "llF3NoEntroLinea" },
  F4a: { titulo: "llF4aTitulo", linea: "llF4aLinea" },
  F4b: { titulo: "llF4bTitulo", linea: "llF4bLinea" },
  "F4b-mes": { titulo: "llF4bMesTitulo", linea: "llF4bLinea" },
  F4c: { titulo: "llF4cTitulo", linea: "llF4cLinea" },
  F5: { titulo: "f5Titulo", linea: "llF5Linea" },
  F5b: { titulo: "f5bTitulo", linea: "llF5bLinea" },
  "F5b-perdida": { titulo: "f5bTitulo", linea: "llF5bPerdidaLinea" },
  F6: { titulo: "llF6Titulo", linea: "llF6Linea" },
  // F7 es P0a otra vez: su línea la dice la vista de P0a.
  F7: { titulo: "llP0aTitulo", linea: "llErrOtraVez" },
  F8: { titulo: "llF8Titulo", linea: "llF8Linea" },
  ajeno: { titulo: "llAjenoTitulo", linea: "llAjenoLinea" },
  "no-se-pudo": { titulo: "llNoSePudoTitulo", linea: "llNoSePudoLinea" },
  apagada: { titulo: "llApagadaTitulo", linea: "llApagadaLinea" },
  ayuda: { titulo: "llAyudaTitulo", linea: "llAyudaLinea" },
  "sin-almacen": { titulo: "llSinAlmacenTitulo", linea: "llSinAlmacenLinea" },
  "otra-cuenta": { titulo: "llOtraCuentaTitulo", linea: "llOtraCuentaLinea" },
};

/** El texto del botón de cada acción de un fallo. */
const TEXTO_DE_LA_ACCION: Readonly<Record<Exclude<AccionDelFallo, "google">, ClaveDeLaLlave>> = {
  "probar-de-nuevo": "llProbarDeNuevo",
  preguntar: "llProbarDeNuevo",
  "otra-forma": "llOtraForma",
  cupon: "llUsarCupon",
  "abrir-afuera": "llAbrirNavegador",
  "copiar-enlace": "llCopiarEnlace",
  // Con el texto de cada aparato (Preparar este celular o esta compu): `vistaDelFallo` lo cambia.
  "preparar-aparato": "llP0BotonCelular",
  "volver-a-la-lista": "llVolverALaLista",
  "ver-aparatos": "llVerAparatos",
};

/** Lo que se dice cuando los sorteos gratis no llegaron: en F8 y en el panel de la cuenta. */
export const TEXTO_DEL_AVISO: Readonly<Record<AvisoDelRegalo, ClaveDeLaLlave>> = {
  error: "llRegaloError",
  lleno: "llRegaloLleno",
  ya: "llRegaloYa",
  "ya-uno": "llRegaloYaUno",
  otro: "llRegaloOtro",
  "otro-mes": "llRegaloOtroMes",
};

/**
 * El código que acompaña a ese aviso y que nos llega (docs/errores.md). Solo cuando no se pudieron dar: lleno, ya y otra cuenta
 * son reglas del servicio y no llevan.
 */
export const CODIGO_DEL_AVISO: Readonly<Partial<Record<AvisoDelRegalo, string>>> = { error: "LLAVE-08" };

/**
 * Cuánto falta, en palabras simples (unos segundos, un minuto, 3 minutos, 20 horas, 12 días), o null si ya no falta nada. Se lee una vez, al pintar:
 * por eso nunca dice segundos exactos.
 */
export function tiempoQueFalta(faltaMs: number | undefined, idioma: Idioma): string | null {
  if (faltaMs === undefined || !Number.isFinite(faltaMs) || faltaMs <= 0) return null;
  const s = Math.ceil(faltaMs / 1000);
  if (s < 50) return textoDeLaLlave("llTiempoSegundos", idioma);
  if (s < 110) return textoDeLaLlave("llTiempoUnMinuto", idioma);
  if (s < 90 * 60) return textoDeLaLlave("llTiempoMinutos", idioma).replace("{n}", String(Math.ceil(s / 60)));
  if (s < 36 * 3600) return textoDeLaLlave("llTiempoHoras", idioma).replace("{n}", String(Math.ceil(s / 3600)));
  return textoDeLaLlave("llTiempoDias", idioma).replace("{n}", String(Math.ceil(s / 86_400)));
}

/** El título y la línea de F4a con la causa de verdad: el tope que fue y, en los de la persona, cuánto falta. */
function textosDelTope(tope: TopeDePreparar["que"] | undefined, faltaMs: number | undefined, idioma: Idioma): { titulo: ClaveDeLaLlave; linea: string } {
  if (tope === "hora") return { titulo: "llF4aHoraTitulo", linea: textoDeLaLlave("llF4aHoraLinea", idioma) };
  if (tope === "ip") return { titulo: "llF4aConexionTitulo", linea: textoDeLaLlave("llF4aConexionLinea", idioma) };
  const tiempo = tiempoQueFalta(faltaMs, idioma);
  const linea = tiempo === null ? textoDeLaLlave("llF4aLinea", idioma) : textoDeLaLlave("llF4aFalta", idioma).replace("{tiempo}", tiempo);
  return { titulo: tope === "dia" ? "llF4aDiaTitulo" : tope === "30d" ? "llF4aMesTitulo" : "llF4aTitulo", linea };
}

/**
 * La línea de F3-incierto (no se sabe si se selló): con cuánto falta para poder saberlo, si se sabe, y si no, que espere un
 * momento. Siempre dice que no se va a sellar dos veces. La usan la pantalla y la línea de la página (`lineaSinResolver`).
 */
export function lineaDelIncierto(faltaMs: number | undefined, idioma: Idioma): string {
  const tiempo = tiempoQueFalta(faltaMs, idioma);
  return tiempo === null ? textoDeLaLlave("llF3InciertoLinea", idioma) : textoDeLaLlave("llF3InciertoFalta", idioma).replace("{tiempo}", tiempo);
}

/** Una hora corta (10:42) en el idioma de la página, o null si no se sabe. */
function horaCorta(ms: number | undefined, idioma: Idioma): string | null {
  if (ms === undefined || !Number.isFinite(ms)) return null;
  try {
    return new Date(ms).toLocaleTimeString(idioma === "es" ? "es-BO" : "en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  } catch {
    return null;
  }
}

/** La vista de una pantalla, en un idioma y para un celular o una compu. */
export function vistaDe(pantalla: Pantalla, idioma: Idioma, aparato: TipoDeAparato): Vista {
  const tx = (clave: ClaveDeLaLlave): string => textoDeLaLlave(clave, idioma);
  const deAparato = (clave: keyof typeof DE_APARATO): string => tx(DE_APARATO[clave]?.[aparato] ?? DE_APARATO[clave]?.celular ?? "llP0TituloCelular");
  const base: Vista = { pantalla: pantalla.p, titulo: null, lineas: [], lista: null, google: null, principal: null, medio: null, secundario: null, estado: null };
  /** Cuántos sorteos oficiales tiene, o nada si no se sabe o no le quedan. */
  const lineaDeSorteos = (n: number | null): string[] => (n === null || n < 1 ? [] : [n === 1 ? tx("llP3Sorteos1") : tx("llP3SorteosN").replace("{n}", String(n))]);
  switch (pantalla.p) {
    case "P0a":
      // Pedir Google otra vez al guardar la llave (F7, o antes del toque): la misma pantalla, con el botón de Google.
      // Con la llave en otro aparato, también la primera vez: dice para qué es antes de pedir nada (#792).
      if (pantalla.otraVez || pantalla.antes || pantalla.otra || pantalla.rehacer) return googleOtraVez(pantalla.otraVez ? "F7" : "P0a", pantalla.proposito, pantalla.otraVez ? "llP0aPorSeguridad" : "llP0aPrimero", tx, deAparato(tituloDePreparar(pantalla)));
      // El título y la línea de P0a van en la cabeza del armazón (a la izquierda con dos columnas); P0a pinta su nota, su error y
      // el botón de Google. Ahora no, solo en la oferta.
      return { ...base, titulo: tx("llP0aTitulo"), lineas: [tx("llP0aLinea")], google: pantalla.proposito, secundario: pantalla.proposito === "crear" ? { accion: "ahora-no", texto: tx("llAhoraNo") } : null };
    case "P0": {
      const estado = pantalla.aviso ? tx(pantalla.aviso === "tarda" ? "llP0Tarda" : "llP0YaEsta") : pantalla.confirmado ? tx("llP0aConfirmado") : null;
      return {
        ...base,
        titulo: deAparato(tituloDePreparar(pantalla)),
        lineas: [deAparato(pantalla.otra || pantalla.rehacer ? "p0OtraLinea" : "p0Linea")],
        principal: { accion: "preparar", ...(pantalla.espera ? { texto: tx("llP0aEspera"), ocupado: true, apagado: true } : { texto: deAparato("p0Boton") }) },
        secundario: { accion: "ahora-no", texto: tx("llAhoraNo") },
        estado,
      };
    }
    case "P2": {
      const titulo = deAparato("p2Titulo");
      if (pantalla.fase === "corre") return { ...base, titulo, lineas: [tx("llP2Linea")], principal: { accion: "seguir-creacion", texto: tx("llP2Ocupado"), ocupado: true, apagado: true } };
      if (pantalla.fase === "casi-listo") return { ...base, titulo, lineas: [tx("llP2CasiListo")], principal: { accion: "volver-a-comprobar", texto: tx("llProbarDeNuevo") } };
      if (pantalla.fase === "otra-pestana") return { ...base, pantalla: "P2-otra-pestana", titulo, lineas: [tx("llP2OtraPestana")], principal: { accion: "preparar", texto: tx("llProbarDeNuevo") } };
      return { ...base, titulo, lineas: [tx("llP2Linea")], principal: { accion: "seguir-creacion", texto: tx("llProbarDeNuevo") } };
    }
    case "P2b":
      return {
        ...base,
        titulo: deAparato("p2bTitulo"),
        lineas: [tx("llP2bLinea")],
        principal: { accion: "usar-llave", texto: tx("llP2bBoton"), ...(pantalla.corre ? { ocupado: true, apagado: true } : {}) },
        secundario: { accion: "ahora-no", texto: tx("llAhoraNo") },
      };
    case "P3": {
      const lineas = lineaDeSorteos(pantalla.sorteos);
      // Sin lista de por medio (desde Tu cuenta), Listo solo cierra: no espera la revisión del sello.
      const principal: Boton = pantalla.sinLista ? { accion: "sellar", texto: tx("llListo") } : pantalla.revision === "listo" ? { accion: "sellar", texto: tx("llSellarLaLista") } : { accion: "sellar", texto: tx("llRevisando"), ocupado: true, apagado: true };
      return { ...base, titulo: deAparato("p3Titulo"), lineas, principal, ...(pantalla.otraCuenta ? { estado: tx("llCuentaDeSiempreOtra") } : {}) };
    }
    case "recibido":
      return { ...base, titulo: tx("llRecibidoTitulo"), lineas: lineaDeSorteos(pantalla.sorteos), principal: { accion: "sellar", texto: tx("llSellarLaLista") } };
    case "huerfana": {
      const a = pantalla.aviso;
      const lineas = [tx("llHuerfanaLinea").replace("{nombre}", a.nombreVisible)];
      const hora = horaCorta(a.creada, idioma);
      if (hora && a.fin) lineas.push(tx("llHuerfanaDetalle").replace("{hora}", hora).replace("{fin}", a.fin));
      return { ...base, titulo: tx("llHuerfanaTitulo"), lineas, principal: { accion: "ya-la-borre", texto: tx("llHuerfanaBoton") } };
    }
    case "fallo": {
      const sinLista = pantalla.sinLista === true;
      // F7 al guardar la llave: Google otra vez, en la misma pantalla.
      if (sinLista && pantalla.fallo === "F7") return googleOtraVez("F7", "crear", "llP0aPorSeguridad", tx, deAparato("p0Titulo"));
      const v = vistaDelFallo(pantalla.fallo, pantalla.repetido, pantalla.copiado, pantalla.enlace, tx, deAparato, sinLista);
      // Canceló al preparar y tiene su llave en otro aparato: no perdió nada, y se lo dice.
      if (sinLista && pantalla.fallo === "F1" && pantalla.otra) return { ...v, lineas: [tx(lineaDeLaOtra(pantalla.otra, aparato))] };
      // El segundo desbloqueo seguido que no sale: puede ser que la llave ya no esté, y el sistema no lo dice.
      if (!sinLista && pantalla.fallo === "F1" && pantalla.repetido && pantalla.rehacer) return { ...v, medio: { accion: "rehacer", texto: deAparato("rehacerBoton") } };
      // F2a sin otro camino que copiar, o con el navegador que no se abrió: Copiar el enlace es el botón. Lo que pasó al copiar, si se
      // probó, va antes que la línea de que no se abrió.
      if (pantalla.fallo === "F2a" && pantalla.copiar) {
        const estado = v.estado ?? (pantalla.copiar === "no-abrio" ? tx("llNoSeAbrio") : null);
        return { ...v, principal: { accion: "copiar-enlace", texto: tx("llCopiarEnlace") }, estado };
      }
      // F4a con su causa y, si se sabe, cuánto falta.
      if (pantalla.fallo === "F4a") {
        const t = textosDelTope(pantalla.tope, pantalla.faltaMs, idioma);
        return conLaQueYaTiene({ ...v, titulo: tx(t.titulo), lineas: [sinLista ? t.linea : `${tx("llNoSeSello")} ${t.linea}`] }, pantalla.llave, tx);
      }
      if (pantalla.fallo === "F4c") {
        // Con una lista sin sellar, sacar uno y preparar otro es largo: el botón grande sella de otra forma, y los aparatos quedan de texto.
        if (!sinLista) return { ...v, lineas: [`${tx("llNoSeSello")} ${tx("llF4bLinea")}`], principal: v.secundario, secundario: v.principal };
        return conLaQueYaTiene({ ...v, lineas: [tx(pantalla.quizas ? "llF4cQuizas" : pantalla.llave ? "llF4cLlave" : "llF4cLinea")] }, pantalla.llave, tx);
      }
      // Se quedó sin eventos y no está sellando: Quiero más eventos, con el cupón más chico. Si los gratis están para pedir, van primero.
      if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && pantalla.fallo === "F8" && pantalla.pedir && pantalla.regalo !== "listo" && pantalla.regalo !== "corre" && pantalla.regalo !== "error") {
        const { mes, sinNinguno, tocado } = pantalla.pedir;
        const cupon: Boton = { accion: "cupon", texto: tx(TEXTO_DE_LA_ACCION.cupon) };
        return {
          ...v,
          titulo: tx(pantalla.sumar && !sinNinguno ? "llSumarTitulo" : "llF8Titulo"),
          lineas: [lineaParaPedir(idioma, mes)],
          lista: null,
          principal: { accion: "pedir-eventos", texto: textoDePedir("boton", idioma) },
          ...(tocado ? { medio: { accion: "pedir-por-correo", texto: textoDePedir("porCorreo", idioma) }, secundario: cupon } : pantalla.sumar ? { medio: cupon, secundario: { accion: "cerrar", texto: tx("llAhoraNo") } } : { secundario: cupon }),
          estado: tocado ? textoDePedir("noSeAbrio", idioma) : pantalla.regalo ? tx(TEXTO_DEL_AVISO[pantalla.regalo]) : null,
        };
      }
      // Sumar sorteos: lo tocó la persona, no falló nada. Quien no tiene un cupón sale con Ahora no.
      if (pantalla.fallo === "F8" && pantalla.sumar)
        return { ...v, titulo: tx("llSumarTitulo"), lineas: [tx(pantalla.sumar === "delMes" ? "llSumarLineaDelMes" : "llSumarLinea")], lista: null, secundario: { accion: "cerrar", texto: tx("llAhoraNo") } };
      // F8 con los sorteos gratis para pedir: el botón es ese, y el cupón de siempre queda de texto (si pedirlos falla, se puede
      // probar de nuevo sin perder esa salida). Si no llegaron y no hay otra vuelta, el cupón vuelve a ser el botón.
      if (pantalla.fallo === "F8" && pantalla.regalo) {
        const r = pantalla.regalo;
        if (r !== "listo" && r !== "corre" && r !== "error") return { ...v, estado: tx(TEXTO_DEL_AVISO[r]) };
        const corre = r === "corre" ? { ocupado: true, apagado: true } : {};
        return {
          ...v,
          lineas: sinLista ? [] : [tx("llNoSeSello")],
          principal: { accion: "recibir", texto: tx("llRecibir"), ...corre },
          secundario: { accion: "cupon", texto: tx(TEXTO_DE_LA_ACCION.cupon) },
          estado: r === "error" ? tx("llRegaloError") : null,
        };
      }
      // F3 con hasta cuándo frena el servicio los intentos seguidos: cuánto falta, y Sellar de otra forma mientras tanto (probar de
      // nuevo antes no sirve, queda de texto).
      const espera = pantalla.fallo === "F3" ? tiempoQueFalta(pantalla.faltaMs, idioma) : null;
      if (espera !== null) {
        const linea = tx("llF3EsperaLinea").replace("{tiempo}", espera);
        return {
          ...v,
          titulo: tx("llF3EsperaTitulo"),
          lineas: [sinLista ? linea : `${tx("llNoSeSello")} ${linea}`],
          principal: { accion: "otra-forma", texto: tx(TEXTO_DE_LA_ACCION["otra-forma"]) },
          secundario: { accion: "probar-de-nuevo", texto: tx(TEXTO_DE_LA_ACCION["probar-de-nuevo"]) },
        };
      }
      // El tope de sorteos de la persona con su hora. El del día es de la persona: de otra forma tampoco puede, y la tecla ya ofrece Prueba.
      // El del mes de la llave puede ser más bajo que el de la otra forma: esa queda de texto.
      if (pantalla.fallo === "F4b-mes" && pantalla.faltaMs !== undefined && pantalla.faltaMs > 0) {
        const linea = tx("llF4bMesCuando").replace("{cuando}", cuandoVuelve(Date.now() + pantalla.faltaMs, idioma));
        return { ...v, lineas: [`${tx("llNoSeSello")} ${linea}`], principal: { accion: "volver-a-la-lista", texto: tx("llVolverALaLista") }, secundario: pantalla.delMes ? { accion: "otra-forma", texto: tx(TEXTO_DE_LA_ACCION["otra-forma"]) } : null };
      }
      // F3-incierto con lo que falta para poder saberlo, en palabras simples.
      return pantalla.fallo === "F3-incierto" && pantalla.faltaMs !== undefined ? { ...v, lineas: [lineaDelIncierto(pantalla.faltaMs, idioma)] } : v;
    }
    case "buscar":
      if (pantalla.fase === "confirmar") return { ...base, pantalla: "buscar", titulo: tx("llP0aTitulo"), lineas: [tx("llP0aLinea")], google: "entrar" };
      if (pantalla.fase === "corre") return { ...base, pantalla: "buscar", titulo: tx("llBuscando"), principal: { accion: "buscar-otra-vez", texto: tx("llBuscando"), ocupado: true, apagado: true } };
      if (pantalla.fase === "sin-conexion")
        return { ...base, pantalla: "buscar-sin-conexion", titulo: tx("llF3Titulo"), lineas: [tx("llF3Linea")], principal: { accion: "buscar-otra-vez", texto: tx("llProbarDeNuevo") } };
      return { ...base, pantalla: "buscar-ayuda", titulo: tx("llAyudaTitulo"), lineas: [tx("llAyudaLinea")], principal: { accion: "volver-a-la-lista", texto: tx("llVolverALaLista") } };
    case "ya-no-usa":
      if (pantalla.fase === "confirmar") return { ...base, pantalla: "ya-no-usa", titulo: tx("llYaNoUsoTitulo"), lineas: [...(pantalla.cual ? [`${pantalla.cual}.`] : []), tx(pantalla.otro ? "llYaNoUsoLineaOtro" : "llYaNoUsoLinea")], google: "perdida" };
      if (pantalla.fase === "sin-conexion")
        return { ...base, pantalla: "ya-no-usa-sin-conexion", titulo: tx("llF3Titulo"), lineas: [tx("llF3Linea")], principal: { accion: "probar-de-nuevo", texto: tx("llProbarDeNuevo") } };
      if (pantalla.fase === "ayuda")
        return { ...base, pantalla: "ya-no-usa-ayuda", titulo: tx("llAyudaTitulo"), lineas: [tx("llAyudaLinea")], principal: { accion: "volver-a-la-lista", texto: tx("llVolverALaLista") } };
      return { ...base, pantalla: "ya-no-usa-hecho", titulo: tx("llYaNoUsoHecho"), principal: { accion: "volver-a-la-lista", texto: tx("llListo") } };
    case "aparatos":
      return {
        ...base,
        titulo: tx("llPanelAparatos"),
        lineas: pantalla.hayLugar ? [] : [tx(pantalla.quizas ? "llF4cQuizas" : "llF4cLinea")],
        principal: pantalla.hayLugar ? { accion: "preparar-aparato", texto: deAparato("p0Boton") } : null,
        secundario: pantalla.deSello ? { accion: "otra-forma", texto: tx("llOtraForma") } : null,
      };
    case "permiso":
      return import.meta.env.VITE_PERMISO === "1" ? vistaDelPermiso(pantalla, idioma, aparato, tx("llAhoraNo"), tx("llProbarDeNuevo")) : base;
  }
}

/** El título de preparar este aparato: la primera vez, también (tiene su llave en otro) u otra vez (la de acá no contesta). */
const tituloDePreparar = (p: { otra?: OtraLlave; rehacer?: true }): keyof typeof DE_APARATO => (p.rehacer ? "rehacerTitulo" : p.otra ? "p0OtraTitulo" : "p0Titulo");

/**
 * Google otra vez al guardar la llave (#656): la misma pantalla de preparar, con su título, el botón de Google en lugar de la principal,
 * Ahora no si es para crear, y la línea de por qué en la línea de estado, que un lector de pantalla oye al cambiar. Nunca habla de una
 * lista: no hubo ningún sello.
 */
function googleOtraVez(pantalla: string, proposito: Proposito, linea: ClaveDeLaLlave, tx: (c: ClaveDeLaLlave) => string, titulo: string): Vista {
  return {
    pantalla,
    titulo,
    lineas: [],
    lista: null,
    google: proposito,
    principal: null,
    medio: null,
    secundario: proposito === "crear" ? { accion: "ahora-no", texto: tx("llAhoraNo") } : null,
    estado: tx(linea),
  };
}

/**
 * Un tope de preparar, para quien tiene una llave que pudo llegar sola a este aparato (#754): primero se prueba esa, y lo que era el botón
 * queda debajo. Si no salió, lo dice en lugar de la línea y los botones no se mueven: quien toca otra vez en el mismo lugar prueba de nuevo.
 * No suma ningún renglón: en un celular chico taparía al personaje.
 */
function conLaQueYaTiene(v: Vista, llave: "primero" | "corre" | "otra-vez" | undefined, tx: (c: ClaveDeLaLlave) => string): Vista {
  if (!llave) return v;
  const usar: Boton = { accion: "usar-llave", texto: tx("llUsarMiLlave") };
  return {
    ...v,
    ...(llave === "otra-vez" ? { lineas: [], estado: tx("llUsarNoSalio") } : {}),
    principal: llave === "corre" ? { ...usar, texto: tx("llP0aEspera"), ocupado: true, apagado: true } : usar,
    medio: v.principal?.accion === "otra-forma" ? null : v.principal,
    secundario: { accion: "otra-forma", texto: tx("llOtraForma") },
  };
}

/**
 * La misma pantalla sin Sellar de otra forma: la lista de una empresa que organiza con su cuenta de Tinkazo no se puede sellar con otra. Donde
 * era la principal queda Probar de nuevo, así ninguna pantalla se queda sin una acción.
 */
export function soloConLaLlave(v: Vista, idioma: Idioma): Vista {
  const sin = (b: Boton | null): Boton | null => (b?.accion === "otra-forma" ? null : b);
  const secundario = sin(v.secundario);
  const repite = v.medio?.accion === "probar-de-nuevo" || secundario?.accion === "probar-de-nuevo";
  if (v.principal?.accion !== "otra-forma") return { ...v, medio: sin(v.medio), secundario };
  const probar: Boton = { accion: "probar-de-nuevo", texto: textoDeLaLlave("llProbarDeNuevo", idioma) };
  return { ...v, principal: probar, medio: repite && v.medio?.accion === "probar-de-nuevo" ? null : sin(v.medio), secundario: repite && secundario?.accion === "probar-de-nuevo" ? null : secundario };
}

function vistaDelFallo(f: Fallo, repetido: boolean, copiado: boolean | undefined, enlace: string | undefined, tx: (c: ClaveDeLaLlave) => string, deAparato: (c: keyof typeof DE_APARATO) => string, sinLista = false): Vista {
  const def = FALLOS[f];
  const textos = TEXTOS_DEL_FALLO[f];
  const titulo = textos.titulo in DE_APARATO ? deAparato(textos.titulo as keyof typeof DE_APARATO) : tx(textos.titulo as ClaveDeLaLlave);
  const linea = textos.linea ? tx(textos.linea) : "";
  // Lo que se dice de la lista va primero cuando no se selló. Lo que no se sabe y lo que pudo quedar ya lo dice su línea. Al guardar
  // la llave no hubo sello: nada de la lista.
  const lineas = def.lista === "no-sellada" && !sinLista ? [`${tx("llNoSeSello")} ${linea}`.trim()] : [linea];
  const base: Vista = { pantalla: f, titulo, lineas, lista: sinLista ? null : def.lista, google: null, principal: null, medio: null, secundario: null, estado: null };
  const accion = def.principal;
  if (accion === "google") return { ...base, google: "crear" };
  const principal: Boton = { accion, texto: accion === "preparar-aparato" ? deAparato("p0Boton") : tx(TEXTO_DE_LA_ACCION[accion]) };
  // Cancelar el aviso del sistema al guardar la llave no es decir que no (#694): la primera vez, Ahora no solo cierra. A la segunda
  // aparece además la otra forma, para quien no puede guardarla en este aparato (#737): va debajo, y Ahora no queda en el mismo lugar que
  // la vez anterior, así quien lo toca de memoria no abre otra cosa. F3-no-entro: Sellar de otra forma es la principal, y probar de nuevo
  // con la llave queda de texto.
  const ahoraNo: Boton | null = sinLista && f === "F1" ? { accion: "cerrar", texto: tx("llAhoraNo") } : null;
  const secundario: Boton | null =
    def.otraForma === "siempre" || (def.otraForma === "al-segundo" && repetido)
      ? { accion: "otra-forma", texto: tx("llOtraForma") }
      : (ahoraNo ?? (f === "F3-no-entro" ? { accion: "probar-de-nuevo", texto: tx("llProbarDeNuevo") } : null));
  // F2a: lo que pasó al copiar. Si no se pudo (el portapapeles de la app), el enlace a la vista para copiarlo a mano.
  const estado = f !== "F2a" || copiado === undefined ? null : copiado ? tx("llEnlaceCopiado") : tx("llEnlaceNoCopiado").replace("{enlace}", enlace ?? "");
  return { ...base, principal, medio: secundario === ahoraNo ? null : ahoraNo, secundario, estado };
}
