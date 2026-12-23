/**
 * Lo que dice la herramienta cuando el servicio cuenta el evento entero como uno (`evento-cuenta.ts`), en español y en inglés.
 *
 * - `LINEAS_DEL_EVENTO`: lo que hace el sello que se está armando, junto a la tecla y antes del toque. La corta es la que se ve, y la
 *   entera la lee el lector de pantalla y sale al pasar el mouse.
 * - `PALABRAS_DEL_EVENTO`: las claves de siempre que cuentan sorteos oficiales, dichas en eventos. Van encima del diccionario mientras
 *   el servicio cuente así (`hablarDeEventos`), y se van si deja de hacerlo: el sitio dice siempre lo que hace el servicio.
 *
 * Las reglas de siempre: las mismas claves en los dos idiomas, sin punto y coma ni palabras técnicas, y el inglés solo en ASCII.
 */
import { gratisMesEnElBuild, sorteosDelGratisMes } from "./alta-textos-con-cobro";
import { PAGO_CON_EVENTOS } from "./alta-textos-pago";
import { hablaDeEventos, ponerPorEvento } from "./evento-cuenta";
import { type Lang, textos } from "./idioma";
import { altaPagoActivo } from "./stellar/alta-config";

type Textos = Readonly<Record<string, string>>;

const LINEAS_ES = {
  usaUno: "Este evento usa 1 de los {n} que te quedan.",
  usaElUltimo: "Este evento usa el último que te queda.",
  usaDos: "Con más de 50 premios, este evento usa 2 de los {n} que te quedan.",
  entra: "Este sorteo entra en tu evento de hoy. No gasta otro.",
  porCerrar: "Tu evento de hoy está por terminar. Este sorteo entra solo si sellás ahora.",
  porCerrarElUltimo: "Tu evento de hoy está por terminar. Este sorteo entra solo si sellás ahora, y usa el último que te queda.",
  abreOtro: "Este sorteo abre otro evento. Usa 1 de los {n} que te quedan.",
  abreElUltimo: "Este sorteo abre otro evento. Usa el último que te queda.",
  abreDos: "Este sorteo abre otro evento. Con más de 50 premios, usa 2 de los {n} que te quedan.",
  agranda: "Tu evento de hoy pasa de 50 premios. Usa 1 más de los {n} que te quedan.",
  agrandaElUltimo: "Tu evento de hoy pasa de 50 premios. Usa el último que te queda.",
  cortesia: "Ya no te quedan eventos. Este sorteo pasa igual, sin gastar nada.",
  noAlcanza: "No te quedan eventos para este sorteo.",
  noAlcanzaDos: "Con más de 50 premios, este sorteo usa 2 eventos y te queda 1.",
  tope: "Llegaste al tope de {max} sorteos. Podés volver a sellar {cuando}.",
  sinLugar: "Hoy ya hubo muchos sorteos y ahora no entra otro. Probá más tarde o sorteá en Prueba.",
  entranHasta: "Entran hasta {tandas} sorteos en {horas} horas",
  esElUltimo: "Es el último que entra",
  esElUltimoDelTope: "Es el último que podés sellar por ahora",
  seLlena: "Con estos premios, el evento queda completo",
  deCampana: "Usa los {tandas} lugares de tu campaña. Para ensayar, pasá a Prueba",
  siguiente: "El premio que sigue entra en tu evento de hoy. No gasta otro.",
  siguienteAbre: "El premio que sigue abre otro evento. Te quedan {n}.",
  siguienteAbreElUltimo: "El premio que sigue abre otro evento. Te queda 1.",
  hoyALas: "hoy a las {hora}",
  mananaALas: "mañana a las {hora}",
  elDia: "el {dia}",
  cortaUsa: "Usa {usa} de {n} eventos",
  cortaElUltimo: "Usa tu último evento",
  cortaEntra: "Entra en tu evento de hoy",
  cortaPorCerrar: "Entra solo si sellás ahora",
  cortaAbre: "Abre otro evento, quedan {n}",
  cortaAbreElUltimo: "Abre otro evento, queda 1",
  cortaAgranda: "Usa 1 evento más",
  cortaCortesia: "Pasa sin gastar",
  cortaTope: "Podés sellar {cuando}",
  cortaSinLugar: "Ahora no entra, probá más tarde",
  cortaNoAlcanza: "Sin eventos",
  cortaNoAlcanzaDos: "Usa 2 eventos y te queda 1",
} as const;

export type LineaDelEvento = keyof typeof LINEAS_ES;

const LINEAS_EN: Readonly<Record<LineaDelEvento, string>> = {
  usaUno: "This event uses 1 of the {n} you have left.",
  usaElUltimo: "This event uses the last one you have.",
  usaDos: "With more than 50 prizes, this event uses 2 of the {n} you have left.",
  entra: "This draw is part of today's event. It does not use another one.",
  porCerrar: "Today's event is about to end. This draw fits only if you seal now.",
  porCerrarElUltimo: "Today's event is about to end. This draw fits only if you seal now, and it uses the last one you have.",
  abreOtro: "This draw starts another event. It uses 1 of the {n} you have left.",
  abreElUltimo: "This draw starts another event. It uses the last one you have.",
  abreDos: "This draw starts another event. With more than 50 prizes, it uses 2 of the {n} you have left.",
  agranda: "Today's event goes over 50 prizes. It uses 1 more of the {n} you have left.",
  agrandaElUltimo: "Today's event goes over 50 prizes. It uses the last one you have.",
  cortesia: "You have no events left. This draw goes through anyway and uses nothing.",
  noAlcanza: "You have no events left for this draw.",
  noAlcanzaDos: "With more than 50 prizes, this draw uses 2 events and you have 1 left.",
  tope: "You reached the limit of {max} draws. You can seal again {cuando}.",
  sinLugar: "There were many draws today and there is no room for another one now. Try again later or draw in Test mode.",
  entranHasta: "It fits up to {tandas} draws in {horas} hours",
  esElUltimo: "It is the last one that fits",
  esElUltimoDelTope: "It is the last one you can seal for now",
  seLlena: "With these prizes, the event is full",
  deCampana: "It uses your campaign's {tandas} spots. To rehearse, switch to Test mode",
  siguiente: "The next prize is part of today's event. It does not use another one.",
  siguienteAbre: "The next prize starts another event. You have {n} left.",
  siguienteAbreElUltimo: "The next prize starts another event. You have 1 left.",
  hoyALas: "today at {hora}",
  mananaALas: "tomorrow at {hora}",
  elDia: "on {dia}",
  cortaUsa: "Uses {usa} of {n} events",
  cortaElUltimo: "Uses your last event",
  cortaEntra: "Part of today's event",
  cortaPorCerrar: "Fits only if you seal now",
  cortaAbre: "Starts another event, {n} left",
  cortaAbreElUltimo: "Starts another event, 1 left",
  cortaAgranda: "Uses 1 more event",
  cortaCortesia: "Uses nothing",
  cortaTope: "You can seal {cuando}",
  cortaSinLugar: "No room now, try later",
  cortaNoAlcanza: "No events left",
  cortaNoAlcanzaDos: "Uses 2 events and you have 1",
};

export const LINEAS_DEL_EVENTO: Readonly<Record<Lang, Readonly<Record<LineaDelEvento, string>>>> = { es: LINEAS_ES, en: LINEAS_EN };

/** Una línea con sus datos puestos. */
export const lineaDelEvento = (clave: LineaDelEvento, idioma: Lang, datos: Record<string, string | number> = {}): string =>
  Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), LINEAS_DEL_EVENTO[idioma][clave] as string);

/** Las claves del diccionario que cuentan sorteos oficiales, dichas en eventos. */
export const PALABRAS_DEL_EVENTO: Readonly<Record<Lang, Textos>> = {
  es: {
    altaCuponOk: "Tu cupón trae {n} eventos.",
    altaCuponOk1: "Tu cupón trae 1 evento.",
    altaYaActivada: "Usá un cupón o sumá eventos.",
    altaErrLote: "Ya usaste un cupón como este, y lo que trae está en esta cuenta.",
    cupoOfQuedan: "Te quedan {n} eventos.",
    cupoOfQueda1: "Te queda 1 evento.",
    cupoOfRegalo: "Tenés {n} eventos gratis.",
    cupoOfRegalo1: "Tenés 1 evento gratis.",
    cupoOfPocos: "Te quedan {n} eventos. Sumá más antes del próximo.",
    cupoOfUnoPorPremio: "Todo lo que sorteás en 12 horas cuenta como un solo evento.",
    cupoOfDoble: "Con más de 50 premios, el evento usa 2.",
    cupoOfSumar: "Sumar eventos",
    cupoOfCeroTitulo: "Se te acabaron los eventos",
    cupoOfVencidoTexto: "Tus eventos vencieron el {fecha}. Usá un cupón o sumá más. En Prueba seguís gratis.",
    cupoOfCeroSumar: "Se te acabaron los eventos. Usá un cupón o sumá más.",
    cupoOfTopeMes: "Llegaste al tope de {max} sorteos. Podés volver a sellar el {fecha}. Si necesitás más, escribinos a hola@tinkazo.app.",
    altaTituloSorteos: "Tus eventos",
    altaBienvenida: "Organizá {n} eventos gratis, con todos sus premios.",
    altaBienvenidaLlena: "Ahora no hay eventos gratis para dar.",
    cupoOfRegaloListo: "Ya podés recibir tus {n} eventos gratis.",
    cupoOfRegaloError: "No se pudieron recibir tus eventos gratis, probá de nuevo.",
    cupoOfRegaloYa: "Tus eventos gratis ya los recibiste.",
    modeOfficialBodyRegalo: "Para los sorteos que cuentan. Organizás {n} eventos gratis.",
    "errAnchor.porteroCupoSellos": "Llegaste al tope de sorteos por ahora. Podés volver a sellar el {fecha}.",
    "errAnchor.porteroSinSorteos": "Se te acabaron los eventos. Usá otro cupón o seguí gratis en Prueba.",
    cupoCorto0: "Sin eventos",
    cupoCorto1: "Queda 1 evento",
    cupoCorto: "Quedan {n} eventos",
    momQueda1: "Queda 1 evento",
    momUsa2: "Usa 2 eventos",
    momTeQuedan: "Quedan {n} eventos",
    momTeclaDelMes: "Dame mis eventos del mes",
    ...PAGO_CON_EVENTOS.es,
    momSinSorteos: "No te alcanzan los eventos. Este sorteo todavía no se selló.",
    // Un sello que llegó tarde: lo que gastó vuelve si no dejó a otro sorteo sin su evento, y muchas veces no gastó nada.
    selloTardeSinSorteos:
      "La lista no quedó sellada a tiempo, y no fue un error tuyo. Si ese intento gastó un evento y no tiene otro sorteo, vuelve solo en unos minutos. Después tocá Sellar otra vez. Si no lo ves de vuelta, escribinos a hola@tinkazo.app.",
    selloTardeAviso: "No fue un error tuyo. Si algún intento gastó un evento y no tiene otro sorteo, vuelve solo en unos minutos. Si no lo ves de vuelta, escribinos a hola@tinkazo.app.",
    selloTardeAvisoSinDevolucion: "No fue un error tuyo. Si algún intento gastó un evento y te hace falta, escribinos a hola@tinkazo.app.",
    selloTardeSinSorteosSinDevolucion: "La lista no quedó sellada. Un intento alcanzó a enviarse. Si gastó un evento y te hace falta, escribinos a hola@tinkazo.app.",
    // Lo que gastó vuelve, o sigue pagando el evento de hoy si otro sello lo usa: en los dos casos sirve para sellar de nuevo.
    selloTardeSinSorteosDevuelto:
      "La lista no quedó sellada a tiempo, y no fue un error tuyo. Este intento ya no cuenta, y si gastó un evento, te sirve para sellar de nuevo. Tocá Sellar otra vez. Si te falta algo, escribinos a hola@tinkazo.app.",
    selloTardeSinSorteosDevueltoSinReintento:
      "La lista no quedó sellada a tiempo, y no fue un error tuyo. Este intento ya no cuenta. Si te falta algo, escribinos a hola@tinkazo.app.",
    selloTardeAvisoDevuelto: "No fue un error tuyo. Este intento ya no cuenta, y si gastó un evento, te sirve para sellar de nuevo. Si te falta algo, escribinos a hola@tinkazo.app.",
    csTenes: "Tenés {n} eventos.",
    csTenes1: "Tenés 1 evento.",
  },
  en: {
    altaCuponOk: "Your coupon comes with {n} events.",
    altaCuponOk1: "Your coupon comes with 1 event.",
    altaYaActivada: "Use a coupon or add events.",
    altaErrLote: "You already used a coupon like this one, and what it brings is on this account.",
    cupoOfQuedan: "You have {n} events left.",
    cupoOfQueda1: "You have 1 event left.",
    cupoOfRegalo: "You have {n} free events.",
    cupoOfRegalo1: "You have 1 free event.",
    cupoOfPocos: "You have {n} events left. Add more before the next one.",
    cupoOfUnoPorPremio: "Everything you draw within 12 hours counts as a single event.",
    cupoOfDoble: "With more than 50 prizes, the event uses 2.",
    cupoOfSumar: "Add events",
    cupoOfCeroTitulo: "You're out of events",
    cupoOfVencidoTexto: "Your events expired on {fecha}. Use a coupon or add more. Test mode is still free.",
    cupoOfCeroSumar: "You're out of events. Use a coupon or add more.",
    cupoOfTopeMes: "You've reached the limit of {max} draws. You can seal again on {fecha}. If you need more, write to us at hola@tinkazo.app.",
    altaTituloSorteos: "Your events",
    altaBienvenida: "Run {n} events for free, with all their prizes.",
    altaBienvenidaLlena: "There are no free events to give right now.",
    cupoOfRegaloListo: "You can now get your {n} free events.",
    cupoOfRegaloError: "We couldn't get your free events, try again.",
    cupoOfRegaloYa: "You already got your free events.",
    modeOfficialBodyRegalo: "For the draws that count. Run {n} events for free.",
    "errAnchor.porteroCupoSellos": "You've reached the limit of draws for now. You can seal again on {fecha}.",
    "errAnchor.porteroSinSorteos": "You're out of events. Use another coupon or keep going for free in Test mode.",
    cupoCorto0: "No events left",
    cupoCorto1: "1 event left",
    cupoCorto: "{n} events left",
    momQueda1: "1 event left",
    momUsa2: "Uses 2 events",
    momTeQuedan: "{n} events left",
    momTeclaDelMes: "Get my events for this month",
    ...PAGO_CON_EVENTOS.en,
    momSinSorteos: "You do not have enough events. This draw is not sealed yet.",
    selloTardeSinSorteos:
      "Your list wasn't sealed in time, and it wasn't your fault. If that attempt used an event with no other draw in it, it comes back in a few minutes. Then tap Seal again. If you don't see it back, write to us at hola@tinkazo.app.",
    selloTardeAviso: "It wasn't your fault. If an attempt used an event with no other draw in it, it comes back on its own in a few minutes. If you don't see it back, write to us at hola@tinkazo.app.",
    selloTardeAvisoSinDevolucion: "It wasn't your fault. If an attempt used an event and you need it back, write to us at hola@tinkazo.app.",
    selloTardeSinSorteosSinDevolucion: "Your list wasn't sealed. An attempt did get sent. If it used an event and you need it back, write to us at hola@tinkazo.app.",
    selloTardeSinSorteosDevuelto:
      "Your list wasn't sealed in time, and it wasn't your fault. This attempt no longer counts, and if it used an event, you can use it to seal again. Tap Seal again. If something is missing, write to us at hola@tinkazo.app.",
    selloTardeSinSorteosDevueltoSinReintento:
      "Your list wasn't sealed in time, and it wasn't your fault. This attempt no longer counts. If something is missing, write to us at hola@tinkazo.app.",
    selloTardeAvisoDevuelto: "It wasn't your fault. This attempt no longer counts, and if it used an event, you can use it to seal again. If something is missing, write to us at hola@tinkazo.app.",
    csTenes: "You have {n} events.",
    csTenes1: "You have 1 event.",
  },
};

/** Lo que dice de Oficial la hoja del modo si los eventos gratis son de cada mes: con su condición, como en el diccionario del mes. */
export const REGALO_DEL_MES_EN_EVENTOS: Readonly<Record<Lang, string>> = {
  es: "Para los sorteos que cuentan. Organizás {n} eventos gratis cada mes, mientras haya lugar.",
  en: "For the draws that count. Run {n} events for free every month, while there's room.",
};

/**
 * Con la compra apagada no hay dónde sumar: estas van en lugar de las de arriba, y ninguna lo ofrece. `null` deja la del diccionario,
 * que sin la compra ya no cuenta sorteos (`alta-textos-sin-pago.ts`).
 */
export const PALABRAS_SIN_VENTA: Readonly<Record<Lang, Readonly<Record<string, string | null>>>> = {
  es: { altaYaActivada: null, cupoOfVencidoTexto: "Tus eventos vencieron el {fecha}. Usá otro cupón o seguí gratis en Prueba." },
  en: { altaYaActivada: null, cupoOfVencidoTexto: "Your events expired on {fecha}. Use another coupon or keep going for free in Test mode." },
};

/** La tecla que pide los de cada mes, con cuántos son. */
const DAME_MIS: Readonly<Record<Lang, string>> = { es: "Dame mis {n} eventos", en: "Get my {n} events" };

/**
 * La tecla que pide los de cada mes, con su número: el del armado (`VITE_GRATIS_MES_SORTEOS`), que se compara con el que da el servicio
 * antes de publicar. `null` si este armado no lo sabe: entonces va la de siempre, Dame mis eventos del mes.
 */
function teclaConCuantos(idioma: Lang): string | null {
  const n = gratisMesEnElBuild() ? sorteosDelGratisMes() : null;
  return n !== null && n > 1 ? DAME_MIS[idioma].replace("{n}", String(n)) : null;
}

/** Lo mismo para la tecla de quien sella con su llave, que no sale del diccionario: `null` contando sorteos, y va la de siempre. */
export const teclaDelMes = (idioma: Lang): string | null => (hablaDeEventos() ? teclaConCuantos(idioma) : null);

/** Lo que decía el diccionario antes de poner las palabras del evento, o null si no están puestas. */
let antes: Record<Lang, Record<string, unknown>> | null = null;

/**
 * Pone o saca las palabras del evento encima del diccionario de la página. No repinta nada: lo que ya está a la vista cambia en su
 * próxima pintada, así ninguna palabra cambia sola en el momento del sorteo. Devuelve si cambió algo.
 */
export function hablarDeEventos(si: boolean): boolean {
  if (si === hablaDeEventos()) return false;
  const idiomas: readonly Lang[] = ["es", "en"];
  if (si) {
    const guardado = { es: {}, en: {} } as Record<Lang, Record<string, unknown>>;
    for (const l of idiomas) {
      const dict = textos(l);
      const conCuantos = teclaConCuantos(l);
      const palabras: Record<string, string | null> = {
        ...PALABRAS_DEL_EVENTO[l],
        ...(altaPagoActivo() ? {} : PALABRAS_SIN_VENTA[l]),
        ...(conCuantos === null ? {} : { momTeclaDelMes: conCuantos }),
      };
      for (const [clave, valor] of Object.entries(palabras)) {
        // Solo lo que esta página dice: una página de lectura no trae las claves de la herramienta.
        if (valor === null || !(clave in dict)) continue;
        guardado[l][clave] = dict[clave];
        dict[clave] = valor;
      }
    }
    antes = guardado;
  } else {
    for (const l of idiomas) Object.assign(textos(l), antes?.[l]);
    antes = null;
  }
  ponerPorEvento(si);
  return true;
}
