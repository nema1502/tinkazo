/**
 * Lo que dice la página de precios nueva (`paginas/precios-nueva.ts`), en español y en inglés y ya con sus números. Se arma con el
 * entorno del armado y se suma al diccionario de la página (`vite.config.ts`, `textosPorPagina`): el navegador recibe frases
 * terminadas, sin nada que llenar.
 *
 * Una frase que hoy no es verdad no tiene texto, y la página no la muestra. Cada una depende de su propio dato en `HOY`: el día que
 * cambie, se cambia ese dato y nada más. Los precios salen de `stellar/empresa-config.ts`, y los topes, del código que los hace
 * cumplir.
 */
import { cobroEnElBuild, gratisMesEnElBuild, sorteosDelGratisMes } from "../alta-textos-con-cobro";
import { campanasActivo } from "../campana/bandera";
import { PREMIOS_CON_ENVIO_MAXIMOS } from "../campana/personas-dolares";
import { PREMIOS_MAXIMOS } from "../campana/reglas-de-activar";
import type { Lang } from "../idioma";
import { losPrecios, type Paquete } from "../stellar/empresa-config";
import { minimoDelRetiro, montoEnTexto, STROOPS_POR_DOLAR } from "../stellar/retiro-config";
import { ventaAbiertaATodos } from "../stellar/venta-piloto";

type Entorno = Readonly<Record<string, unknown>>;

/** Lo que hoy es así y un día va a cambiar. */
export const HOY = {
  /** Se paga solo con dólares digitales: ni tarjeta ni el QR de un banco. */
  soloDolaresDigitales: true,
  sinFactura: true,
  /** El QR de una empresa cambia solo cada pocos minutos: sirve en una pantalla y no impreso. */
  elQrVaEnUnaPantalla: true,
  /** Los eventos gratis de cada mes tienen un tope entre todos. */
  gratisMientrasHayaLugar: true,
  /** El logo en el sorteo lo puede poner cualquiera. Desde el 24 de diciembre de 2026 va solo en los sorteos de empresa. */
  logoParaTodos: false,
  /** Un evento de empresa se puede usar cualquier día dentro del año. Hoy queda atado al día que se paga. */
  eventoDeEmpresaPorUnAnio: false,
  /** Un premio espera siete días a que lo abran. */
  premioEsperaSieteDias: false,
  /** Se devuelve lo que se pagó si no se usó y pasaron pocos días. Hoy los términos lo dicen para un sorteo de empresa, y no para lo que compra tu gente. */
  devolucionPorDias: false,
  /** Quien entró con su cuenta de Tinkazo compra eventos. Hoy la ventana de sumar de esa cuenta ofrece solo el cupón. */
  compraConLaCuentaDeTinkazo: false,
};
export type LoDeHoy = typeof HOY;

/**
 * Lo que entra en un evento para tu gente. Lo hace cumplir el portero (`workers/patrocinio/src/eventos.ts` y `cupos.ts`), que no se puede
 * importar desde el sitio: una prueba compara cada número con el suyo.
 */
export const LO_QUE_ENTRA = { horas: 12, conHuella: 8, sinHuella: 2, premios: 50, sorteosPorMes: 60 } as const;

/** Los días que se tiene para abrir un premio y para pedir una devolución. Se dicen recién cuando son verdad (`HOY`). */
export const PLAZOS = { abrirElPremio: 7, devolver: 7 } as const;

/** Si quien entra puede comprar eventos: con la venta abierta a todos y, si acá se entra con la cuenta de Tinkazo, también con ella. */
export function sePuedeComprar(env: Entorno, hoy: LoDeHoy = HOY): boolean {
  const conLaPropia = env.VITE_INGRESO_PROPIO === "1" || env.VITE_INGRESO_PROPIO === "piloto";
  return cobroEnElBuild(env) && ventaAbiertaATodos(env) && (!conLaPropia || hoy.compraConLaCuentaDeTinkazo);
}

/** Con el espacio que no se parte: el monto nunca queda en dos renglones. */
const DURO = String.fromCharCode(0xa0);
const enDolares = (v: bigint, l: Lang): string => `US$${DURO}${v % STROOPS_POR_DOLAR === 0n ? v / STROOPS_POR_DOLAR : montoEnTexto(v, l)}`;
const cuantoVale = (dias: number, l: Lang): string => (dias === 365 ? (l === "es" ? "un año" : "one year") : l === "es" ? `${dias} días` : `${dias} days`);
/** Junta las frases que se dicen hoy. */
const frases = (...f: readonly (string | false | null)[]): string => f.filter(Boolean).join(" ");

/** Un precio en grande: entero para el lector de pantalla, y en dos partes para el dibujo. */
function enGrande(clave: string, v: bigint, l: Lang): Record<string, string> {
  const escrito = montoEnTexto(v, l);
  return { [clave]: `US$${DURO}${escrito}`, [`${clave}Entero`]: escrito.slice(0, -3), [`${clave}Centavos`]: escrito.slice(-3) };
}

/** Cuántos eventos sueltos cuestan más que los que se compran juntos: `3` si cuestan menos que tres. `null` si no conviene. */
export function masBaratoQue(plan: Paquete, suelto: bigint): number | null {
  const n = Number(plan.precio / suelto) + 1;
  return n < plan.eventos ? n : null;
}

/**
 * Los textos de la página en los dos idiomas, o `null` si la página nueva está apagada, si le falta un número o si las campañas de
 * empresas están cerradas: su tarjeta tendría un precio y ningún botón.
 */
export function textosDePreciosNueva(env: Entorno, hoy: LoDeHoy = HOY): Record<Lang, Record<string, string>> | null {
  const p = losPrecios(env), gratis = gratisMesEnElBuild(env) ? sorteosDelGratisMes(env) : null;
  if (p === null || gratis === null || !campanasActivo(env.VITE_CAMPANAS ?? "")) return null;
  const { planes } = p, venta = sePuedeComprar(env, hoy), suelto = venta ? p.suelto : null;
  const { horas, conHuella, sinHuella } = LO_QUE_ENTRA, dias = (x: Paquete): string => String(x.dias);
  const conviene = planes === null ? null : masBaratoQue(planes.empresa, p.evento);
  const armar = (l: Lang): Record<string, string> => {
    const es = l === "es", d = (v: bigint): string => enDolares(v, l), di = (a: string, b: string): string => (es ? a : b);
    const t: Record<string, string | false | null> = {
      // Para tu gente
      pnGenteT: di("Para tu gente", "For your people"),
      pnGenteQ: di("Tu curso, tu grupo, tu comunidad", "Your class, your group, your community"),
      pnGenteGratis: di("Gratis", "Free"),
      pnGenteCuantos: hoy.gratisMientrasHayaLugar ? di(`${gratis} eventos por mes, mientras haya lugar.`, `${gratis} events a month, while there is room.`) : di(`${gratis} eventos por mes.`, `${gratis} events a month.`),
      pnGenteMas: suelto ? di(`Después, ${d(suelto.precio)} cada uno.`, `After that, ${d(suelto.precio)} each.`) : di(`El mes siguiente podés pedir otros ${gratis}.`, `You can ask for ${gratis} more next month.`),
      pnGenteBoton: di("Sortear gratis", "Draw for free"),
      pnSumar: venta && di("Sumar eventos", "Add events"),
      pnGenteJuntos: venta && planes && di(
        `O ${planes.gente.eventos} eventos por ${d(planes.gente.precio)}, para usar en ${dias(planes.gente)} días. Solo si entrás con tu huella, y hasta ${LO_QUE_ENTRA.sorteosPorMes} sorteos en total.`,
        `Or ${planes.gente.eventos} events for ${d(planes.gente.precio)}, to use within ${dias(planes.gente)} days. Only if you sign in with your fingerprint, and up to ${LO_QUE_ENTRA.sorteosPorMes} draws in total.`,
      ),
      // Para tu empresa
      pnEmpresaT: di("Para tu empresa", "For your business"),
      pnEmpresaQ: di("Con tu marca, tu QR y tu página", "With your brand, your QR and your page"),
      ...enGrande("pnSueltoMonto", p.evento, l),
      pnSueltoCuantos: di("Cada evento.", "Each event."),
      pnSueltoPersonas: di(`Hasta ${p.personas} personas.`, `Up to ${p.personas} people.`),
      ...(planes && {
        pnModoL: di("Cuántos eventos", "How many events"),
        pnModoUno: di("Por evento", "Per event"),
        pnModoJuntos: di(`${planes.empresa.eventos} eventos`, `${planes.empresa.eventos} events`),
        ...enGrande("pnJuntosMonto", planes.empresa.precio, l),
        pnJuntosCuantos: di(`${planes.empresa.eventos} eventos, para usar en ${dias(planes.empresa)} días.`, `${planes.empresa.eventos} events, to use within ${dias(planes.empresa)} days.`),
        pnJuntosPersonas: di(`Hasta ${p.personas} personas en cada uno.`, `Up to ${p.personas} people in each one.`),
        pnJuntosRazon: conviene !== null && di(`Cuesta menos que ${conviene} eventos sueltos, y trae ${planes.empresa.eventos}.`, `It costs less than ${conviene} single events, and you get ${planes.empresa.eventos}.`),
      }),
      pnPremiosAparte: di(`Los premios en dólares van aparte, ${d(p.costoPremio)} cada uno, recién al mandarlo.`, `Prizes in dollars are separate, ${d(p.costoPremio)} each, only when you send them.`),
      pnEmpresaBoton: di("Armar mi evento", "Set up my event"),
      // Antes de pagar
      pnAntesT: di("Antes de pagar", "Before you pay"),
      pnConQue: hoy.soloDolaresDigitales && di("Se paga con dólares digitales, y uno vale un dólar. Con tarjeta o con el QR de tu banco, todavía no.", "You pay with digital dollars, and one is worth one dollar. Cards and bank QR codes are not available yet."),
      pnCargar: di("Por cargar tu cuenta no te cobramos nada. Donde compres los dólares pueden cobrarte aparte.", "We charge nothing to add dollars to your account. Whoever sells them to you may charge you."),
      pnFactura: hoy.sinFactura && di("Por ahora no damos factura.", "We do not issue invoices yet."),
      pnQr: hoy.elQrVaEnUnaPantalla && di("El QR de tu empresa se muestra en una pantalla. Impreso o en Instagram, todavía no sirve.", "Your business QR goes on a screen. It does not work printed or on Instagram yet."),
      pnDia: !hoy.eventoDeEmpresaPorUnAnio && di("El evento de tu empresa es para el día y la hora que elegís. Si los cambiás, es otro evento.", "The event for your business is for the day and time you choose. If you change them, it is another event."),
      pnBilletera: di("Si entrás con tu propia billetera no usás eventos: la comisión de cada sorteo la pagás vos.", "If you sign in with your own wallet you do not use events: you pay the fee for each draw yourself."),
      // La tabla
      pnTablaT: di("Qué trae cada uno", "What each one brings"),
      pnColQue: di("Qué trae", "What it brings"),
      pnColGente: di("Tu gente", "Your people"),
      pnColEmpresa: di("Tu empresa", "Your business"),
      pnSi: di("Sí", "Yes"),
      pnNo: "No",
      pnFilaJuegos: di("Juegos en 3D, con música", "3D games, with music"),
      pnFilaComprobar: di("Enlace para que cualquiera compruebe", "A link so anyone can check"),
      pnFilaFoto: di("Foto para compartir", "A photo to share"),
      pnFilaFotoB: di("Con tu marca", "With your brand"),
      pnFilaEntrar: di("Cómo entra la gente", "How people get in"),
      pnFilaEntrarA: di("Pegás tu lista", "You paste your list"),
      pnFilaEntrarB: di("Se anotan con un QR", "They sign up with a QR"),
      pnFilaUnaVez: di("Una vez por cuenta de Google", "Once per Google account"),
      pnFilaCuanta: di("Cuánta gente", "How many people"),
      pnFilaCuantaA: di("La de tu lista", "Everyone on your list"),
      pnFilaCuantaB: di(`Hasta ${p.personas}`, `Up to ${p.personas}`),
      pnFilaSorteos: di("Sorteos en cada evento", "Draws in each event"),
      pnFilaSorteosA: di(`Hasta ${conHuella} con tu huella`, `Up to ${conHuella} with your fingerprint`),
      pnFilaSorteosB: di("Uno, con todos los premios juntos", "One, with every prize together"),
      pnFilaPremios: di("Premios en cada evento", "Prizes in each event"),
      pnFilaPremiosA: di(`Hasta ${LO_QUE_ENTRA.premios}`, `Up to ${LO_QUE_ENTRA.premios}`),
      pnFilaPremiosB: di(`Hasta ${PREMIOS_MAXIMOS}. En dólares, hasta ${PREMIOS_CON_ENVIO_MAXIMOS} del mismo valor`, `Up to ${PREMIOS_MAXIMOS}. In dollars, up to ${PREMIOS_CON_ENVIO_MAXIMOS} of the same amount`),
      pnFilaLogo: hoy.logoParaTodos && di("Tu logo en el sorteo", "Your logo in the draw"),
      pnFilaMarca: hoy.logoParaTodos ? di("Tu color y tu página", "Your color and your page") : di("Tu logo, tu color y tu página", "Your logo, your color and your page"),
      // Las siete reglas
      pnReglasT: di("Las reglas, claras", "The rules, made clear"),
      pnRegla1T: di("Es gratis", "It is free"),
      pnRegla1: di("Participar, ganar y comprobar es gratis, siempre.", "Joining, winning and checking is free, always."),
      pnRegla2T: di("Un evento", "An event"),
      pnRegla2: di(
        `Para tu gente, son tus sorteos de ${horas} horas: hasta ${conHuella} si entrás con tu huella, hasta ${sinHuella} si no. Para tu empresa, es un solo sorteo: cerrás la lista una vez y salen todos los premios juntos.`,
        `For your people, it is every draw you run within ${horas} hours: up to ${conHuella} if you sign in with your fingerprint, up to ${sinHuella} if not. For your business, it is a single draw: you close the list once and every prize comes out together.`,
      ),
      pnRegla3T: di("Hasta cuándo", "How long"),
      pnRegla3: frases(
        suelto && di(`Un evento suelto para tu gente vale ${cuantoVale(suelto.dias, l)}.`, `A single event for your people is good for ${cuantoVale(suelto.dias, l)}.`),
        hoy.eventoDeEmpresaPorUnAnio
          ? di("El de tu empresa lo usás cuando quieras, dentro de un año.", "Use the one for your business whenever you want, within a year.")
          : di("El de tu empresa es para el día y la hora que elegís.", "The one for your business is for the day and time you choose."),
        planes && di("Los que se compran juntos no pasan al mes siguiente.", "Events bought together do not carry over."),
        di("Nada se renueva solo.", "Nothing renews by itself."),
      ),
      pnRegla4T: di("Premios en dólares", "Prizes in dollars"),
      pnRegla4: di(
        `Cada uno que mandás cuesta ${d(p.costoPremio)}, aparte del premio. Si nadie lo abre, no pagás nada. El más chico es de ${d(p.premioMinimo)}.`,
        `Each one you send costs ${d(p.costoPremio)}, on top of the prize. If nobody opens it, you pay nothing. The smallest one is ${d(p.premioMinimo)}.`,
      ),
      pnRegla5T: di("Quien gana", "Winners"),
      pnRegla5: frases(
        // Solo ahí hay un premio que llega a una cuenta: ni con la lista de tu gente ni con un premio en mano.
        hoy.premioEsperaSieteDias
          ? di(`Si una empresa da premios en dólares, recibe el suyo entero en su cuenta de Tinkazo y tiene ${PLAZOS.abrirElPremio} días para abrirlo.`, `If a business gives prizes in dollars, they get theirs in full in their Tinkazo account and have ${PLAZOS.abrirElPremio} days to open it.`)
          : di("Si una empresa da premios en dólares, recibe el suyo entero en su cuenta de Tinkazo.", "If a business gives prizes in dollars, they get theirs in full in their Tinkazo account."),
        di(`Pasarlo a otra cuenta de dólares digitales cuesta ${d(p.retiro)} cada vez, y lo menos que se pasa son ${d(minimoDelRetiro(p.retiro))}. A su banco, todavía no se puede.`, `Moving it to another digital dollar account costs ${d(p.retiro)} each time, and the least they can move is ${d(minimoDelRetiro(p.retiro))}. Moving it to their bank is not possible yet.`),
      ),
      pnRegla6T: di("Una marca", "One brand"),
      pnRegla6: planes
        ? di("Los eventos de empresa que se compran juntos son para una sola marca.", "Business events bought together are for one brand only.")
        : di("Cada evento de empresa es para una sola marca.", "Each business event is for one brand only."),
      pnRegla7T: di("Devolución", "Refunds"),
      pnRegla7: hoy.devolucionPorDias
        ? di(`Te devolvemos todo si pagaste hace ${PLAZOS.devolver} días o menos y no cerraste ninguna lista, y siempre que falle algo nuestro.`, `You get a full refund if you paid ${PLAZOS.devolver} days ago or less and have not closed any list, and always if something fails on our side.`)
        : di("Siempre que falle algo nuestro, te devolvemos todo.", "If something fails on our side, you always get a full refund."),
    };
    return Object.fromEntries(Object.entries(t).filter((x): x is [string, string] => typeof x[1] === "string" && x[1] !== ""));
  };
  return { es: armar("es"), en: armar("en") };
}
