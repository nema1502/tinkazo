/**
 * Lo que se lee, en español y en inglés. Quien llega acá está preocupado por su plata: una idea por pantalla, palabras de todos los días, y
 * siempre dónde están sus dólares.
 *
 * El inglés va con letras de siempre (ASCII). En ninguna de las dos lenguas van punto y coma, comillas angulares, rayas largas, flechas ni
 * palabras de la técnica: `textos.test.ts` mira todas.
 */
import { UN_DOLAR } from "../../../src/dolares/redes";
import type { Aviso, FallaAlPegar, FallaDelPedido, Por, PorQueNoSalio } from "./camino";

export type Idioma = "es" | "en";

// ---------- los montos ----------

const CENTAVO = UN_DOLAR / 100n;
const deATres = (n: bigint, corte: string): string => n.toString().replace(/\B(?=(\d{3})+$)/g, corte);

/** Un monto en dos partes: el número grande y su palabra. Lo que alguien tiene se redondea para abajo, y lo que le cuesta, para arriba. */
export function enPartes(monto: bigint, idioma: Idioma, como: "tiene" | "cuesta" = "tiene"): { numero: string; palabra: string } {
  const centavos = como === "tiene" ? monto / CENTAVO : (monto + CENTAVO - 1n) / CENTAVO;
  const es = idioma === "es";
  if (monto === 0n) return { numero: "0", palabra: es ? "dólares" : "dollars" };
  if (centavos < 100n) {
    const numero = centavos === 0n ? (es ? "menos de 1" : "less than 1") : centavos.toString();
    return { numero, palabra: centavos > 1n ? (es ? "centavos" : "cents") : es ? "centavo" : "cent" };
  }
  const resto = centavos % 100n, entero = deATres(centavos / 100n, es ? "." : ",");
  const numero = resto === 0n ? entero : `${entero}${es ? "," : "."}${resto.toString().padStart(2, "0")}`;
  return { numero, palabra: centavos === 100n ? (es ? "dólar" : "dollar") : es ? "dólares" : "dollars" };
}
export const enDolares = (monto: bigint, idioma: Idioma, como: "tiene" | "cuesta" = "tiene"): string => Object.values(enPartes(monto, idioma, como)).join(" ");

/** Cuánto falta, para decirlo de un vistazo. */
export function enTiempo(minutos: number, idioma: Idioma): string {
  const es = idioma === "es", n = minutos > 60 ? Math.ceil(minutos / 60) : minutos;
  if (minutos > 60) return es ? `${n} horas` : `${n} hours`;
  return es ? `${n} ${n === 1 ? "minuto" : "minutos"}` : `${n} ${n === 1 ? "minute" : "minutes"}`;
}

/** Una dirección en pedazos de cuatro, para compararla con los ojos. La de Base lleva su 0x pegado al primero. */
export function enPedazos(a: string): string[] {
  const [cabeza, resto] = a.startsWith("0x") ? [a.slice(0, 6), a.slice(6)] : [a.slice(0, 4), a.slice(4)];
  return [cabeza, ...(resto.match(/.{1,4}/g) ?? [])];
}

// ---------- los textos ----------

export interface Textos {
  /** El nombre de la otra lengua, para cambiarla. */
  otraLengua: string;
  deQueEs: string;
  dePrueba: string;
  paso(n: number): string;
  pie: string;
  volver: string;
  aviso: Record<Aviso, string>;

  inicioT: string;
  inicio: string;
  soyYo: string;
  ayudarBoton: string;

  huellaT: string;
  huella: string;
  noAparecio: string;
  siNoAparecio: string;

  buscandoT: string;
  mirandoT: string;
  preparandoT: string;
  mandandoT: string;
  anulandoT: string;
  unosSegundos: string;
  siCerras: string;
  /** Lo mismo que las dos de arriba, cuando ya pasaron más segundos de los normales. */
  sigueTardando: string;
  siCerrasTarda: string;

  sinCuentaT: string;
  sinCuenta: string;
  noAbreT: string;
  noAbre: string;
  probarConOtra: string;
  tengoLaDireccion: string;
  miDireccionT: string;
  miDireccion: string;
  miDireccionMal: string;
  buscar: string;

  tenes: string;
  hay: string;
  /** Contestó uno solo de los dos lugares. */
  haySolo: string;
  sacarTodo: string;
  /** El pedido que le pasó a alguien y todavía vale. */
  pedidoVivo(monto: string, fin: string, tiempo: string): string;
  anularPedido: string;
  vaciaT: string;
  vacia: string;
  conOtraCuenta: string;
  yaSacoT: string;
  yaSaco: string;
  volverAlPrincipio: string;
  dudosaT: string;
  dudosa(a: string, b: string): string;
  sacarEsto(monto: string): string;
  noSeSabeT: string;
  noSeSabe: string;
  mirarDeNuevo: string;

  aDondeT: string;
  aMiCasa: string;
  aMiCasaPara: string;
  aMiCuenta: string;
  aMiCuentaPara: string;
  ningunaDeLasDos: string;
  sinLugarT: string;
  sinLugar: string;
  sinLugarComo: string;
  entendido: string;

  pegarT: Record<Por, string>;
  pasosDeLaCasa: readonly [string, string, string];
  pegarCuenta: string;
  direccion: string;
  pegar: string;
  pegarAMano: string;
  seguir: string;
  esDeMiCasa: string;
  falla: Record<FallaAlPegar, string>;
  /** Cuando lo que se esperaba era de una casa de cambio. */
  noEsDeBase: string;

  confirmarT: string;
  confirmarPruebaT: string;
  confirmarPrueba: Record<Por, string>;
  va: Record<Por, string>;
  compara(principio: string, fin: string): string;
  teLlegan(llegan: string, costo: string): string;
  noCuesta: string;
  sinVuelta: string;
  /** La dirección no trae su propio control, así que la tienen que comparar los ojos. */
  sinControl(principio: string, fin: string): string;
  sinSaberDeQuien: string;
  /** Lo mismo, cuando va primero un dólar. */
  sinSaberConPrueba: string;
  /** Recibe como una casa de cambio, y puede no serlo. */
  pareceDeUnaCasa: string;
  pareceDeUnaCasaConPrueba: string;
  siMandar: string;
  preparar(monto: string): string;
  todoDeUna: string;
  otraDireccion: string;

  faltaUnaT: string;
  faltaUna: string;
  mandar(monto: string): string;

  faltaPagarT: string;
  faltaPagar: string;
  faltaPagarAjeno: string;
  probarDeNuevo: string;
  conVarial: string;
  pedirAyuda: string;
  paraOtroT: string;
  paraOtro: Record<Por, string>;
  paraOtroFalta: string;
  pedidoT: string;
  pedido: Record<Por, string>;
  compartirPedido: string;
  copiarPedido: string;
  /** El mensaje que le llega a quien ayuda, con el pedido atrás. */
  mensajeDelPedido(direccion: string, por: Por): string;
  esperandoAlOtro: string;

  noSalioT: string;
  noSalio: Record<PorQueNoSalio, string>;
  noSalioAjeno: string;
  noSeSabeSiSalioT: string;
  noSeSabeSiSalio: string;
  noSeSabeSiSalioAjeno: string;

  listoT: string;
  listoCuenta(monto: string): string;
  enCaminoT: string;
  enCamino: string;
  enCaminoSinComprobante: string;
  enCaminoLaPruebaT: string;
  enCaminoLaPrueba: string;
  /** Por el puente, y ya pasó bastante más de lo normal. */
  tardaT: string;
  tarda: string;
  tardaLaPruebaT: string;
  tardaLaPrueba: string;
  /** Salieron, y el puente no los termina de entregar: los puede terminar cualquiera con los datos. */
  sinTerminarT: string;
  sinTerminar: string;
  copiarDatos: string;
  paraTerminar: string;
  llegoT: string;
  llego(monto: string): string;
  copiarComprobante: string;
  verLoQueQueda: string;
  yaLoVeo: string;
  llegoLaPruebaT: Record<Por, (monto: string) => string>;
  llegoLaPrueba(costo: string): string;
  llegoLaPruebaCuenta: string;
  siElResto: string;
  noMeLlego: string;
  noLlegoT: string;
  noLlego(monto: string): string;
  noLlegoSinComprobante(monto: string): string;
  noLlegoCuenta: string;
  mandarAOtroLado: string;

  ayudarT: string;
  ayudar: string;
  elPedido: string;
  verElPedido: string;
  fallaDelPedido: Record<FallaDelPedido, string>;
  ayudarVerT(monto: string): string;
  ayudarVer(de: string, a: string): string;
  vanA: string;
  mandarlo: string;
  ayudarListoT: string;
  ayudarListo: string;
  ayudarAOtra: string;

  otroNavegadorT: string;
  otroNavegador: string;
  otroLugarT: string;
  otroLugar(direccion: string): string;
  copiarDireccion: string;
  copiado: string;
  noSePudoCopiar: string;
}

const es: Textos = {
  otraLengua: "English",
  deQueEs: "Sacá tus dólares",
  dePrueba: "De prueba. Estos dólares no son de verdad",
  paso: (n) => `Paso ${n} de 3`,
  pie: "Esta página anda sola, aunque Tinkazo no ande. No guarda nada.",
  volver: "Volver",
  aviso: {
    "no-se-completo": "No se completó, y no pasó nada. Probá de nuevo cuando quieras. Si te dijo que acá no hay nada guardado, abrí esta página en el celular donde ganaste.",
    "toca-de-nuevo": "Tocá otra vez para que aparezca.",
    "paso-el-tiempo": "Pasó mucho tiempo y eso ya no vale. Tus dólares no se movieron. Hay que confirmar de nuevo.",
    "una-vez-mas": "No entró a la primera, y no se movió nada. Confirmá una vez más.",
    "costo-de-nuevo": "Pasó un rato, así que miramos de nuevo cuánto cuesta el envío. Fijate y tocá otra vez.",
    "pedido-anulado": "Listo, ese pedido ya no vale. Nadie lo puede mandar.",
    "pedido-mandado": "El pedido que pasaste ya se mandó. Esto es lo que queda.",
    "no-se-anulo": "No pudimos anularlo ahora. Si no lo anulás, deja de valer solo.",
    "sigue-sin-andar": "Sigue sin contestar. No se movió nada.",
    "otra-no-quiso": "Varial no lo aprobó. No se movió nada.",
    "otra-otra-red": "Tu Varial está en otro modo. Cambialo ahí y probá de nuevo.",
    "otra-sin-fondos": "Esa cuenta no tiene con qué pagar el envío. Le hacen falta unos centavos.",
    "otra-no-se-sabe": "No nos contestaron. Probá de nuevo.",
    "otra-no-sale": "Así no sale. No se movió nada.",
  },

  inicioT: "Tus dólares siguen siendo tuyos",
  inicio: "Acá los sacás aunque Tinkazo no ande. Hace falta tu huella, tu cara o tu PIN, lo mismo de siempre.",
  soyYo: "Confirmar que soy yo",
  ayudarBoton: "Ayudar a otra persona",

  huellaT: "Esperamos tu huella, tu cara o tu PIN",
  huella: "Seguí el aviso que te apareció. Podés tomarte tu tiempo.",
  noAparecio: "No me apareció nada",
  siNoAparecio: "Si no ves ningún aviso, tocá No me apareció nada.",

  buscandoT: "Buscando tu cuenta",
  mirandoT: "Un momento, estamos mirando",
  preparandoT: "Preparando el envío",
  mandandoT: "Mandando los dólares",
  anulandoT: "Anulando el pedido",
  unosSegundos: "Son unos segundos.",
  siCerras: "Son unos segundos. Si cerrás la página, no se pierden.",
  sigueTardando: "Está tardando más que otras veces. Seguimos en eso.",
  siCerrasTarda: "Está tardando más que otras veces. Seguimos en eso, y si cerrás la página no se pierden.",

  sinCuentaT: "Acá no encontramos tu cuenta",
  sinCuenta: "Puede estar guardada en otro aparato. Probá desde el celular donde ganaste.",
  noAbreT: "Así no se abre esa cuenta",
  noAbre: "Se abre desde otro aparato tuyo. Probá con el que usás siempre.",
  probarConOtra: "Probar de nuevo",
  tengoLaDireccion: "Tengo la dirección de mi cuenta",
  miDireccionT: "Pegá la dirección de tu cuenta",
  miDireccion: "Empieza con la letra C.",
  miDireccionMal: "Esa no es. Copiala de nuevo, entera. Empieza con la letra C.",
  buscar: "Buscar mi cuenta",

  tenes: "Tenés",
  hay: "Están en tu cuenta, y solo vos los podés mover.",
  haySolo: "Uno de los dos lugares donde miramos no contestó. El número puede no ser exacto.",
  sacarTodo: "Sacar todo",
  pedidoVivo: (monto, fin, tiempo) => `El pedido que pasaste vale ${tiempo} más, aunque cambies la dirección. Manda ${monto} a la que termina en ${fin}.`,
  anularPedido: "Anular ese pedido",
  vaciaT: "En esta cuenta no hay dólares",
  vacia: "Si ya los mandaste, es por eso. Lo miramos en dos lugares. Si no los mandaste, pueden estar en otra cuenta tuya.",
  conOtraCuenta: "Probar con otra cuenta",
  yaSacoT: "Ya sacaste todo",
  yaSaco: "En esta cuenta no queda nada.",
  volverAlPrincipio: "Volver al principio",
  dudosaT: "Todavía no sabemos cuánto hay",
  dudosa: (a, b) => `Preguntamos en dos lugares y no dicen lo mismo. Uno dice ${a} y el otro ${b}. Tus dólares no se movieron.`,
  sacarEsto: (monto) => `Sacar ${monto} ahora`,
  noSeSabeT: "No pudimos ver tu cuenta",
  noSeSabe: "No nos contestaron. Tus dólares siguen donde estaban. Fijate si tenés internet y probá de nuevo.",
  mirarDeNuevo: "Mirar de nuevo",

  aDondeT: "¿A dónde los mandamos?",
  aMiCasa: "A mi casa de cambio",
  aMiCasaPara: "La aplicación donde cambiás dólares digitales por tu moneda",
  aMiCuenta: "A otra cuenta mía de Stellar",
  aMiCuentaPara: "No cuesta nada",
  ningunaDeLasDos: "No tengo ninguna de las dos",
  sinLugarT: "No hay apuro",
  sinLugar: "Tus dólares siguen en tu cuenta y no vencen. Los podés dejar ahí todo el tiempo que quieras.",
  sinLugarComo: "Para pasarlos a tu moneda hace falta una casa de cambio que reciba USDC por Base. Te abrís una cuenta ahí, casi siempre con tu documento, y volvés a esta página.",
  entendido: "Entendido",

  pegarT: { casa: "Pegá la dirección de tu casa de cambio", cuenta: "Pegá la dirección de tu otra cuenta" },
  pasosDeLaCasa: ["En tu casa de cambio tocá Depositar.", "Elegí USDC y después Base.", "Copiá la dirección. Empieza con\u00a00x."],
  pegarCuenta: "Empieza con la letra G. Tiene que ser tuya, y no de una casa de cambio.",
  direccion: "Dirección",
  pegar: "Pegar",
  pegarAMano: "Mantené apretado el cuadro y tocá Pegar.",
  seguir: "Seguir",
  esDeMiCasa: "Es de mi casa de cambio",
  falla: {
    vacio: "Falta pegar la dirección.",
    secreta: "Eso es una clave secreta y no una dirección. Ya la borramos de acá. No se la pases a nadie.",
    "mal-copiada": "Esa dirección está mal copiada. Copiala de nuevo, entera.",
    "no-es": "Eso no es una dirección de Stellar. Empieza con la letra G.",
    "es-de-stellar": "Esa es para Stellar, y por ahí se pueden perder. En tu casa de cambio elegí USDC y después Base.",
    "es-de-base": "Esa es de Base, como las que dan las casas de cambio. Por acá va una que empieza con G.",
    "de-una-casa": "Esa cuenta es de una casa de cambio, y por acá se perderían. Para ahí hay otro camino.",
    "no-existe": "Esa cuenta todavía no existe. Fijate si es la tuya.",
    "no-los-recibe": "Esa cuenta no acepta dólares. Primero activá USDC ahí y después volvé.",
    "no-vale": "A esa dirección no los podemos mandar. Se perderían.",
    "no-es-una-cuenta": "Esa no es la dirección de una cuenta, y ahí se perderían. En tu casa de cambio tocá Depositar y copiá la que te dan.",
    "no-alcanza": "No alcanza. El envío a una casa de cambio cuesta unos centavos. A otra cuenta de Stellar no cuesta nada.",
    caro: "Hoy mandar a una casa de cambio cuesta demasiado. Probá más tarde, o mandalos a otra cuenta de Stellar.",
    "puente-caido": "La dirección está bien, pero el servicio que lleva los dólares hasta ahí no contesta ahora. Probá en un rato. A otra cuenta de Stellar sí los podés mandar.",
    "no-se-sabe": "No pudimos comprobarla porque no nos contestaron. Probá de nuevo.",
  },
  noEsDeBase: "Eso no es una dirección de Base. Empieza con 0x.",

  confirmarT: "¿Es esta dirección?",
  confirmarPruebaT: "Mandemos 1 dólar primero",
  confirmarPrueba: { casa: "Cuando lo veas en tu casa de cambio, mandamos el resto.", cuenta: "Cuando lo veas en tu otra cuenta, mandamos el resto." },
  va: { casa: "A tu casa de cambio", cuenta: "A tu otra cuenta" },
  compara: (principio, fin) => `Fijate que empiece con ${principio} y termine con ${fin}.`,
  teLlegan: (llegan, costo) => `Te llegan ${llegan}. El envío cuesta ${costo}.`,
  noCuesta: "Mandarlos no te cuesta nada.",
  sinVuelta: "Después no se puede deshacer.",
  sinControl: (principio, fin) => `Comparala con la de tu casa de cambio, letra por letra. Empieza con ${principio} y termina con ${fin}.`,
  sinSaberDeQuien: "No pudimos ver si esa cuenta es de una casa de cambio. Si lo es, no sigas, porque se perderían.",
  sinSaberConPrueba: "No pudimos ver si es de una casa de cambio. Si lo es, no sigas. Si es tuya, cuando veas el dólar ahí mandamos el resto.",
  pareceDeUnaCasa: "Ojo, parece de una casa de cambio. Si lo es, no sigas, porque se perderían. Si es tuya, podés seguir.",
  pareceDeUnaCasaConPrueba: "Ojo, parece de una casa de cambio. Si lo es, no sigas, porque se pierde. Si es tuya, cuando lo veas ahí mandamos el resto.",
  siMandar: "Sí, mandar todo",
  preparar: (monto) => `Preparar ${monto}`,
  todoDeUna: "Ya lo probé, mandar todo",
  otraDireccion: "Cambiar la dirección",

  faltaUnaT: "Falta una vez más",
  faltaUna: "Ya está preparado. Confirmá de nuevo y salen.",
  mandar: (monto) => `Mandar ${monto}`,

  faltaPagarT: "Todavía no salió",
  faltaPagar: "Mandar cuesta unos centavos, y el servicio que los paga gratis no anda ahora. Tus dólares siguen en tu cuenta.",
  faltaPagarAjeno: "Mandar cuesta unos centavos, y el servicio que los paga gratis no anda ahora. No se movió nada.",
  probarDeNuevo: "Probar de nuevo",
  conVarial: "Pagarlo con mi Varial",
  pedirAyuda: "Pedirle a alguien que lo mande",
  paraOtroT: "Otra persona lo puede mandar por vos",
  paraOtro: {
    casa: "Te damos un pedido ya listo. No va a poder cambiar a dónde van ni cuánto. Vale diez minutos, así que avisale antes. Hay que confirmar dos veces.",
    cuenta: "Te damos un pedido ya listo. No va a poder cambiar a dónde van ni cuánto. Vale dos horas.",
  },
  paraOtroFalta: "Falta una vez más y el pedido está listo.",
  pedidoT: "Pasale este pedido",
  pedido: {
    casa: "Se pega en esta misma página, en Ayudar a otra persona. Tiene diez minutos para mandarlo.",
    cuenta: "Se pega en esta misma página, en Ayudar a otra persona. Tiene dos horas para mandarlo.",
  },
  compartirPedido: "Mandar el pedido",
  copiarPedido: "Copiar el pedido",
  mensajeDelPedido: (direccion, por) =>
    `¿Me ayudás a sacar mis dólares? Abrí ${direccion}, tocá Ayudar a otra persona y pegá este mensaje entero. De tu cuenta no sale nada. Vale ${por === "casa" ? "diez minutos" : "dos horas"}.`,
  esperandoAlOtro: "Cuando lo mande, lo vas a ver acá.",

  noSalioT: "No salió",
  noSalio: {
    "no-alcanza": "En la cuenta ya no hay tanto. Miremos de nuevo cuánto queda.",
    destino: "Esa cuenta no los pudo recibir. Tus dólares siguen en la tuya.",
    "no-abre": "Tu cuenta no aceptó esa confirmación. Tus dólares siguen ahí. Empecemos de nuevo.",
    otra: "Tus dólares siguen en tu cuenta. Probá de nuevo.",
  },
  noSalioAjeno: "No se movió nada, ni de su cuenta ni de la tuya. Avisale, y que te pase un pedido nuevo.",
  noSeSabeSiSalioT: "Todavía no sabemos si salió",
  noSeSabeSiSalio: "No se perdieron. Están en tu cuenta o ya llegaron. Antes de mandar de nuevo, mirá otra vez.",
  noSeSabeSiSalioAjeno: "No se perdieron. Están en la cuenta de esa persona o ya llegaron. Mirá otra vez en un momento.",

  listoT: "Listo, ya llegaron",
  listoCuenta: (monto) => `Mandamos ${monto} y ya están en tu otra cuenta.`,
  enCaminoT: "Van en camino",
  enCamino: "Tardan cerca de un minuto en llegar a tu casa de cambio. Copiá el comprobante antes de cerrar esta página.",
  enCaminoSinComprobante: "Tardan cerca de un minuto en llegar a tu casa de cambio. Esperá un momento, que ya aparece el comprobante.",
  enCaminoLaPruebaT: "El dólar va en camino",
  enCaminoLaPrueba: "Tarda cerca de un minuto en llegar a tu casa de cambio. El resto sigue en tu cuenta.",
  tardaT: "Siguen en camino",
  tarda: "Están tardando más que otras veces. No se pierden. Guardá el comprobante, que con él los podés reclamar.",
  tardaLaPruebaT: "El dólar sigue en camino",
  tardaLaPrueba: "Está tardando más que otras veces. No se pierde. El resto sigue en tu cuenta. Conviene ver ese dólar antes de mandar más.",
  sinTerminarT: "Falta el último paso",
  sinTerminar: "Salieron de tu cuenta y no se perdieron, pero no terminan de llegar. Copiá los datos y pasáselos a quien te ayude. Con eso cualquiera los termina de entregar, siempre en tu misma dirección.",
  copiarDatos: "Copiar los datos",
  paraTerminar: "Con esto se termina de entregar un envío de USDC que salió de Stellar hacia Base. Lo puede hacer cualquiera desde Base, y llega siempre a la dirección que eligió quien lo mandó.",
  llegoT: "Listo, ya llegaron",
  llego: (monto) => `${monto} a tu casa de cambio. Si todavía no los ves ahí, esperá unos minutos. Con el comprobante los podés reclamar.`,
  copiarComprobante: "Copiar el comprobante",
  verLoQueQueda: "Ver cuánto queda",
  yaLoVeo: "Ya lo veo ahí, mandar el resto",
  llegoLaPruebaT: { casa: (monto) => `¿Ya ves ${monto} en tu casa de cambio?`, cuenta: (monto) => `¿Ya ves ${monto} en tu otra cuenta?` },
  llegoLaPrueba: (costo) => `Es el dólar menos ${costo} del envío. De nuestro lado ya llegó. Ahí puede tardar unos minutos en aparecer.`,
  llegoLaPruebaCuenta: "De nuestro lado ya llegó. Abrí esa cuenta y fijate. El resto sigue en tu cuenta de siempre.",
  siElResto: "Sí, mandar el resto",
  noMeLlego: "No me llegó",
  noLlegoT: "No mandes más ahí por ahora",
  noLlego: (monto) => `El resto sigue en tu cuenta. Pasale el comprobante a tu casa de cambio y pedile que busque un envío de ${monto}.`,
  noLlegoSinComprobante: (monto) => `El resto sigue en tu cuenta. Pedile a tu casa de cambio que busque un envío de ${monto}.`,
  noLlegoCuenta: "El resto sigue en tu cuenta. Esa dirección puede ser de otra persona o de una casa de cambio. Fijate bien cuál es la tuya antes de mandar más.",
  mandarAOtroLado: "Mandar el resto a otro lado",

  ayudarT: "Ayudar a otra persona",
  ayudar: "Pegá el pedido que te pasaron. No hace falta que tengas una cuenta.",
  elPedido: "Pedido",
  verElPedido: "Ver el pedido",
  fallaDelPedido: {
    "no-es": "Eso no es un pedido, o no está entero. Copialo de nuevo.",
    vencido: "Ese pedido ya venció. Pedile uno nuevo.",
    "ya-salio": "Ese pedido ya se mandó. No hace falta nada más.",
    anulado: "Esa persona anuló este pedido. Preguntale si te pasa otro.",
    "no-se-sabe": "No pudimos comprobarlo porque no nos contestaron. Probá de nuevo.",
  },
  ayudarVerT: (monto) => `Vas a mandar ${monto}`,
  ayudarVer: (de, a) => `Salen de la cuenta de esa persona, que termina en ${de}, y van a la que termina en ${a}. De la tuya no sale nada.`,
  vanA: "Van a esta dirección",
  mandarlo: "Mandarlos",
  ayudarListoT: "Listo, ya salieron",
  ayudarListo: "Avisale que ya está. Gracias por ayudar.",
  ayudarAOtra: "Ayudar con otro pedido",

  otroNavegadorT: "Abrí esta página en Chrome o en Safari",
  otroNavegador: "Acá no podemos pedirte la huella, la cara ni el PIN. Tus dólares siguen en tu cuenta.",
  otroLugarT: "Esta página se abre en otra dirección",
  otroLugar: (direccion) => `Tu huella, tu cara o tu PIN solo funcionan en ${direccion}.`,
  copiarDireccion: "Copiar la dirección",
  copiado: "Copiado",
  noSePudoCopiar: "No se pudo copiar solo. Mantené apretado el texto y copialo.",
};

const en: Textos = {
  otraLengua: "Español",
  deQueEs: "Take your dollars out",
  dePrueba: "Test mode. These dollars are not real",
  paso: (n) => `Step ${n} of 3`,
  pie: "This page works on its own, even if Tinkazo is down. It saves nothing.",
  volver: "Back",
  aviso: {
    "no-se-completo": "It was not completed, and nothing happened. Try again whenever you want. If it said there is nothing saved here, open this page on the phone where you won.",
    "toca-de-nuevo": "Tap again to make it appear.",
    "paso-el-tiempo": "It took too long and that is no longer valid. Your dollars did not move. You need to confirm again.",
    "una-vez-mas": "It did not go through the first time, and nothing moved. Confirm once more.",
    "costo-de-nuevo": "It took a while, so we checked again what sending costs. Take a look and tap again.",
    "pedido-anulado": "Done, that request is no longer valid. Nobody can send it.",
    "pedido-mandado": "The request you gave was already sent. This is what is left.",
    "no-se-anulo": "We could not cancel it now. If you do not cancel it, it expires on its own.",
    "sigue-sin-andar": "Still no answer. Nothing moved.",
    "otra-no-quiso": "Varial did not approve it. Nothing moved.",
    "otra-otra-red": "Your Varial is in another mode. Change it there and try again.",
    "otra-sin-fondos": "That account cannot pay for sending. It needs a few cents.",
    "otra-no-se-sabe": "We got no answer. Try again.",
    "otra-no-sale": "It cannot go out like this. Nothing moved.",
  },

  inicioT: "Your dollars are still yours",
  inicio: "Take them out here, even if Tinkazo is down. You need your fingerprint, your face or your PIN, same as always.",
  soyYo: "Confirm it's me",
  ayudarBoton: "Help someone else",

  huellaT: "Waiting for your fingerprint, your face or your PIN",
  huella: "Follow the message on your screen. Take your time.",
  noAparecio: "Nothing showed up",
  siNoAparecio: "If you do not see any message, tap Nothing showed up.",

  buscandoT: "Looking for your account",
  mirandoT: "One moment, we are checking",
  preparandoT: "Getting it ready",
  mandandoT: "Sending the dollars",
  anulandoT: "Canceling the request",
  unosSegundos: "It takes a few seconds.",
  siCerras: "It takes a few seconds. If you close the page, they are not lost.",
  sigueTardando: "It is taking longer than other times. We are still on it.",
  siCerrasTarda: "It is taking longer than other times. We are still on it, and if you close the page they are not lost.",

  sinCuentaT: "We did not find your account here",
  sinCuenta: "It may be saved on another device. Try from the phone where you won.",
  noAbreT: "That does not open this account",
  noAbre: "It opens from another device of yours. Try with the one you always use.",
  probarConOtra: "Try again",
  tengoLaDireccion: "I have my account's address",
  miDireccionT: "Paste your account's address",
  miDireccion: "It starts with the letter C.",
  miDireccionMal: "That is not it. Copy it again, all of it. It starts with the letter C.",
  buscar: "Find my account",

  tenes: "You have",
  hay: "They are in your account, and only you can move them.",
  haySolo: "One of the two places we checked did not answer. The number may not be exact.",
  sacarTodo: "Take it all out",
  pedidoVivo: (monto, fin, tiempo) => `The request you gave is valid for ${tiempo} more, even if you change the address. It sends ${monto} to the one that ends in ${fin}.`,
  anularPedido: "Cancel that request",
  vaciaT: "There are no dollars in this account",
  vacia: "If you already sent them, that is why. We checked in two places. If you did not send them, they may be in another account of yours.",
  conOtraCuenta: "Try another account",
  yaSacoT: "You took it all out",
  yaSaco: "There is nothing left in this account.",
  volverAlPrincipio: "Back to the start",
  dudosaT: "We don't know yet how much there is",
  dudosa: (a, b) => `We asked in two places and they do not agree. One says ${a} and the other says ${b}. Your dollars did not move.`,
  sacarEsto: (monto) => `Take ${monto} out now`,
  noSeSabeT: "We could not see your account",
  noSeSabe: "We got no answer. Your dollars are still where they were. Check your internet and try again.",
  mirarDeNuevo: "Check again",

  aDondeT: "Where should we send them?",
  aMiCasa: "To my exchange",
  aMiCasaPara: "The app where you turn digital dollars into your currency",
  aMiCuenta: "To another Stellar account of mine",
  aMiCuentaPara: "It costs nothing",
  ningunaDeLasDos: "I have neither of them",
  sinLugarT: "There is no rush",
  sinLugar: "Your dollars are still in your account and they do not expire. You can leave them there as long as you want.",
  sinLugarComo: "To turn them into your currency you need an exchange that takes USDC on Base. You open an account there, almost always with your ID, and come back to this page.",
  entendido: "Got it",

  pegarT: { casa: "Paste your exchange's address", cuenta: "Paste your other account's address" },
  pasosDeLaCasa: ["In your exchange, tap Deposit.", "Pick USDC, then Base.", "Copy the address. It starts with\u00a00x."],
  pegarCuenta: "It starts with the letter G. It has to be yours, not an exchange's.",
  direccion: "Address",
  pegar: "Paste",
  pegarAMano: "Press and hold the box, then tap Paste.",
  seguir: "Continue",
  esDeMiCasa: "It is from my exchange",
  falla: {
    vacio: "Paste the address first.",
    secreta: "That is a secret key, not an address. We already deleted it from here. Never give it to anyone.",
    "mal-copiada": "That address was not copied right. Copy it again, all of it.",
    "no-es": "That is not a Stellar address. It starts with the letter G.",
    "es-de-stellar": "That one is for Stellar, and they could get lost that way. In your exchange pick USDC, then Base.",
    "es-de-base": "That one is for Base, like the ones exchanges give. Here it has to start with G.",
    "de-una-casa": "That account belongs to an exchange, and they would be lost this way. There is another way to send them there.",
    "no-existe": "That account does not exist yet. Check that it is yours.",
    "no-los-recibe": "That account does not accept dollars. Turn on USDC there first, then come back.",
    "no-vale": "We cannot send them to that address. They would be lost.",
    "no-es-una-cuenta": "That is not the address of an account, and they would be lost there. In your exchange tap Deposit and copy the one they give you.",
    "no-alcanza": "It is not enough. Sending to an exchange costs a few cents. Sending to another Stellar account costs nothing.",
    caro: "Sending to an exchange costs too much today. Try later, or send them to another Stellar account.",
    "puente-caido": "The address is fine, but the service that takes the dollars there is not answering now. Try in a while. You can still send them to another Stellar account.",
    "no-se-sabe": "We could not check it because we got no answer. Try again.",
  },
  noEsDeBase: "That is not a Base address. It starts with 0x.",

  confirmarT: "Is this the right address?",
  confirmarPruebaT: "Let's send 1 dollar first",
  confirmarPrueba: { casa: "Once you see it in your exchange, we send the rest.", cuenta: "Once you see it in your other account, we send the rest." },
  va: { casa: "To your exchange", cuenta: "To your other account" },
  compara: (principio, fin) => `Check that it starts with ${principio} and ends with ${fin}.`,
  teLlegan: (llegan, costo) => `You get ${llegan}. Sending costs ${costo}.`,
  noCuesta: "Sending them costs you nothing.",
  sinVuelta: "This cannot be undone.",
  sinControl: (principio, fin) => `Compare it with the one in your exchange, letter by letter. It starts with ${principio} and ends with ${fin}.`,
  sinSaberDeQuien: "We could not tell if that account belongs to an exchange. If it does, stop here, because they would be lost.",
  sinSaberConPrueba: "We could not tell if it belongs to an exchange. If it does, stop here. If it is yours, once you see the dollar there we send the rest.",
  pareceDeUnaCasa: "Careful, it looks like an exchange's account. If it is, stop here, because they would be lost. If it is yours, you can go on.",
  pareceDeUnaCasaConPrueba: "Careful, it looks like an exchange's account. If it is, stop here, because it would be lost. If it is yours, once you see it there we send the rest.",
  siMandar: "Yes, send it all",
  preparar: (monto) => `Get ${monto} ready`,
  todoDeUna: "I already tried it, send it all",
  otraDireccion: "Change the address",

  faltaUnaT: "One more time",
  faltaUna: "It is ready. Confirm again and they go out.",
  mandar: (monto) => `Send ${monto}`,

  faltaPagarT: "It has not gone out yet",
  faltaPagar: "Sending costs a few cents, and the service that pays them for free is not working now. Your dollars are still in your account.",
  faltaPagarAjeno: "Sending costs a few cents, and the service that pays them for free is not working now. Nothing moved.",
  probarDeNuevo: "Try again",
  conVarial: "Pay it with my Varial",
  pedirAyuda: "Ask someone to send it",
  paraOtroT: "Someone else can send it for you",
  paraOtro: {
    casa: "We give you a request that is ready to go. They cannot change where it goes or how much. It is valid for ten minutes, so tell them first. You need to confirm twice.",
    cuenta: "We give you a request that is ready to go. They cannot change where it goes or how much. It is valid for two hours.",
  },
  paraOtroFalta: "One more time and the request is ready.",
  pedidoT: "Give them this request",
  pedido: {
    casa: "They paste it on this same page, in Help someone else. They have ten minutes to send it.",
    cuenta: "They paste it on this same page, in Help someone else. They have two hours to send it.",
  },
  compartirPedido: "Send the request",
  copiarPedido: "Copy the request",
  mensajeDelPedido: (direccion, por) =>
    `Can you help me take my dollars out? Open ${direccion}, tap Help someone else and paste this whole message. Nothing leaves your account. It is valid for ${por === "casa" ? "ten minutes" : "two hours"}.`,
  esperandoAlOtro: "When they send it, you will see it here.",

  noSalioT: "It did not go out",
  noSalio: {
    "no-alcanza": "The account no longer has that much. Let's check how much is left.",
    destino: "That account could not receive them. Your dollars are still in yours.",
    "no-abre": "Your account did not accept that confirmation. Your dollars are still there. Let's start over.",
    otra: "Your dollars are still in your account. Try again.",
  },
  noSalioAjeno: "Nothing moved, not from their account and not from yours. Let them know, and ask for a new request.",
  noSeSabeSiSalioT: "We don't know yet if it went out",
  noSeSabeSiSalio: "They are not lost. They are in your account or they already arrived. Before sending again, check once more.",
  noSeSabeSiSalioAjeno: "They are not lost. They are in that person's account or they already arrived. Check again in a moment.",

  listoT: "Done, they arrived",
  listoCuenta: (monto) => `We sent ${monto} and they are now in your other account.`,
  enCaminoT: "They are on their way",
  enCamino: "They take about a minute to reach your exchange. Copy the receipt before you close this page.",
  enCaminoSinComprobante: "They take about a minute to reach your exchange. Wait a moment, the receipt is about to appear.",
  enCaminoLaPruebaT: "The dollar is on its way",
  enCaminoLaPrueba: "It takes about a minute to reach your exchange. The rest is still in your account.",
  tardaT: "Still on their way",
  tarda: "They are taking longer than other times. They are not lost. Keep the receipt, because you can claim them with it.",
  tardaLaPruebaT: "The dollar is still on its way",
  tardaLaPrueba: "It is taking longer than other times. It is not lost. The rest is still in your account. It is better to see that dollar before you send more.",
  sinTerminarT: "One last step is missing",
  sinTerminar: "They left your account and they are not lost, but they have not finished arriving. Copy the details and give them to someone who can help. With them anyone can finish the delivery, always to your same address.",
  copiarDatos: "Copy the details",
  paraTerminar: "This finishes the delivery of USDC that left Stellar for Base. Anyone can do it from Base, and it always goes to the address chosen by the person who sent it.",
  llegoT: "Done, they arrived",
  llego: (monto) => `${monto} to your exchange. If you do not see them there yet, wait a few minutes. With the receipt you can claim them.`,
  copiarComprobante: "Copy the receipt",
  verLoQueQueda: "See what is left",
  yaLoVeo: "I see it there, send the rest",
  llegoLaPruebaT: { casa: (monto) => `Do you see ${monto} in your exchange?`, cuenta: (monto) => `Do you see ${monto} in your other account?` },
  llegoLaPrueba: (costo) => `It is the dollar minus ${costo} for sending. On our side it already arrived. It may take a few minutes to show up there.`,
  llegoLaPruebaCuenta: "On our side it already arrived. Open that account and check. The rest is still in your usual account.",
  siElResto: "Yes, send the rest",
  noMeLlego: "It did not arrive",
  noLlegoT: "Don't send more there for now",
  noLlego: (monto) => `The rest is still in your account. Give the receipt to your exchange and ask them to look for a transfer of ${monto}.`,
  noLlegoSinComprobante: (monto) => `The rest is still in your account. Ask your exchange to look for a transfer of ${monto}.`,
  noLlegoCuenta: "The rest is still in your account. That address may belong to someone else or to an exchange. Make sure which one is yours before you send more.",
  mandarAOtroLado: "Send the rest somewhere else",

  ayudarT: "Help someone else",
  ayudar: "Paste the request they gave you. You do not need an account.",
  elPedido: "Request",
  verElPedido: "See the request",
  fallaDelPedido: {
    "no-es": "That is not a request, or it is not complete. Copy it again.",
    vencido: "That request has expired. Ask for a new one.",
    "ya-salio": "That request was already sent. Nothing else to do.",
    anulado: "That person canceled this request. Ask them if they have another one.",
    "no-se-sabe": "We could not check it because we got no answer. Try again.",
  },
  ayudarVerT: (monto) => `You are about to send ${monto}`,
  ayudarVer: (de, a) => `They leave that person's account, which ends in ${de}, and go to the one that ends in ${a}. Nothing leaves yours.`,
  vanA: "They go to this address",
  mandarlo: "Send them",
  ayudarListoT: "Done, they went out",
  ayudarListo: "Let them know it is done. Thank you for helping.",
  ayudarAOtra: "Help with another request",

  otroNavegadorT: "Open this page in Chrome or Safari",
  otroNavegador: "Here we cannot ask for your fingerprint, your face or your PIN. Your dollars are still in your account.",
  otroLugarT: "This page opens at another address",
  otroLugar: (direccion) => `Your fingerprint, your face or your PIN only work at ${direccion}.`,
  copiarDireccion: "Copy the address",
  copiado: "Copied",
  noSePudoCopiar: "We could not copy it for you. Press and hold the text, then copy it.",
};

export const TEXTOS: Readonly<Record<Idioma, Textos>> = { es, en };
