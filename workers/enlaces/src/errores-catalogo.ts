/**
 * Qué quiere decir cada código de error (issue 525): qué ve la persona, qué lo causa y qué hacer. Lo leen el vigilante para
 * sus correos, el guion que lista los errores y `docs/errores.md`, que se genera con `node scripts/errores-tabla.mjs`.
 *
 * Va aparte de las listas (`errores.ts`) para que el sitio no baje estos textos.
 */
import type { Codigo } from "./errores";

export interface Ficha {
  /** Qué falla, en pocas palabras: va en el asunto del correo. */
  titulo: string;
  /** Lo que lee la persona. */
  ve: string;
  causa: string;
  /** Lo que se puede hacer en el momento, con la persona esperando. */
  ahora: string;
  /** Dónde se arregla. */
  despues: string;
  /** El archivo donde nace. Una prueba comprueba que existe y que nombra al código o a una de sus claves. */
  archivo: string;
}

const ficha = (titulo: string, ve: string, causa: string, ahora: string, despues: string, archivo: string): Ficha => ({ titulo, ve, causa, ahora, despues, archivo });

const REINTENTAR = "Nada. Con el mismo botón se prueba otra vez y la lista no se pierde.";
const PRUEBA = "Pasar a Prueba para no parar el sorteo.";

export const CATALOGO: Readonly<Record<Codigo, Ficha>> = {
  "SELLO-01": ficha("lo grabado no coincide", "Algo falló en Tinkazo: lo que quedó guardado no coincide con el resultado de la pantalla.", "El contrato eligió otros ganadores que la página. No puede pasar.", "Avisar a quien organiza que no comparta ese resultado y hacer el sorteo de nuevo.", "Comparar la selección de la página con la del contrato, con los vectores de prueba.", "src/ui/draw.ts"),
  "SELLO-02": ficha("el número público no pasa la comprobación", "No pudimos confirmar el número del sorteo.", "La ronda que llegó no tiene una firma válida.", "Probar de nuevo: se pide a otro de los servicios que la publican.", "Mirar qué servicio la entregó y si cambió el formato.", "src/ui/draw.ts"),
  "SELLO-03": ficha("el sorteo no está en el registro", "No encontramos ese sorteo en el registro.", "Se quiso sortear un sello que el contrato no tiene.", "Mirar en Mis sorteos si quedó sellado antes de sellar otra vez.", "Ver si se usó un contrato anterior u otra red.", "src/stellar/errores.ts"),
  "SELLO-04": ficha("el sello llegó tarde a su ronda", "La lista no quedó sellada a tiempo.", "El sello entró cuando su ronda ya estaba muy cerca, también en los reintentos. O la hora del aparato está corrida y no se pudo corregir.", "Mirar que la hora del aparato esté bien y tocar el mismo botón: la lista no se pierde.", "Mirar el margen de los sellos con node scripts/margen-sellos.mjs.", "src/ui/freeze.ts"),
  "SELLO-05": ficha("no se sabe si el sello entró", "No pudimos confirmar si quedó.", "Se mandó y la red no contestó cómo terminó.", "Esperar y tocar el mismo botón: primero averigua si entró.", "Ver cómo estuvo la red en esa hora.", "src/stellar/errores.ts"),
  "SELLO-06": ficha("el número público no llega", "Todavía no llegó el número del sorteo.", "El faro público está atrasado o no contesta.", "Esperar. La ronda llega igual y el sorteo sigue.", "Mirar el estado de los servicios de drand.", "src/ui/draw.ts"),
  "SELLO-07": ficha("la lista o los ganadores no los acepta el contrato", "La cantidad o el título no van.", "El sitio dejó pasar algo que el contrato rechaza.", "Cambiar la cantidad de ganadores o acortar el título.", "Frenarlo antes de sellar, en los controles de la lista.", "src/stellar/errores.ts"),
  "SELLO-08": ficha("sellar cuesta más de lo que se cubre", "El sello cuesta más de lo que cubrimos ahora.", "La comisión de la red pasó el tope del servicio que la paga.", PRUEBA, "Revisar el tope de comisión del portero contra el costo medido.", "src/ui/freeze.ts"),
  "SELLO-99": ficha("falla al sellar o al sortear", "No se pudo registrar el sorteo.", "Un error que todavía no tiene causa conocida.", REINTENTAR, "Mirar la pista y la línea, y darle su código.", "src/stellar/errores.ts"),
  "RED-01": ficha("el registro no contesta", "El registro no contesta.", "Los servidores de la red de Stellar no respondieron.", REINTENTAR, "Ver si cayó uno de los servidores y sacarlo de la lista.", "src/stellar/errores.ts"),
  "RED-02": ficha("la red está ocupada", "La red está ocupada.", "Mucho movimiento, o la comisión ofrecida quedó corta.", REINTENTAR, "Revisar la comisión que se ofrece.", "src/stellar/errores.ts"),
  "RED-03": ficha("sin internet", "No hay conexión.", "El aparato se quedó sin internet.", "Pasar a los datos del celular.", "Nada, salvo que sea de muchos a la vez.", "src/stellar/errores.ts"),
  "RED-04": ficha("la red cambió de versión", "La red cambió y estamos revisando que todo ande.", "El protocolo de Stellar no es el que el sitio conoce.", PRUEBA, "Revisar la versión nueva y actualizar la línea base.", "src/ui/red-acciones.ts"),
  "CUENTA-01": ficha("el servicio de cuentas se quedó sin saldo", "Ahora no podemos activar cuentas nuevas.", "Faltan créditos en el proveedor de cuentas.", "Cargar créditos ya. Mientras tanto, pasar a Prueba.", "Subir el piso con que avisa el vigilante.", "src/ui/cuenta-lista-estado.ts"),
  "CUENTA-02": ficha("el portero no cubre la comisión", "Ahora no podemos cubrir el costo.", "La cuenta que paga está sin fondo, o el servicio está apagado. Con la pista muchos-fallos no es ninguna de las dos: ese sorteo ya falló tres veces en 15 minutos.", "Recargar la cuenta que paga o prender el servicio. Mientras tanto, pasar a Prueba. Con muchos-fallos, no recargar: esperar 15 minutos y guardarlo desde Mis sorteos.", "Ver el registro del portero. Con muchos-fallos, las líneas no-se-paga.", "src/stellar/errores.ts"),
  "CUENTA-03": ficha("muchos sorteos desde la misma conexión", "Desde esta conexión ya se hicieron muchos sorteos.", "El tope por conexión del portero.", "Usar los datos del celular.", "Ver si el tope queda chico para un salón.", "src/errores/codigo-de.ts"),
  "CUENTA-04": ficha("la cuenta no entra en lo que se cubre", "Esta cuenta no la podemos cubrir.", "La cuenta no es de las que abrió el sitio, o el acceso es de otra.", "Entrar con la cuenta que canjeó el cupón.", "Buscar el acceso en el portero.", "src/stellar/errores.ts"),
  "CUENTA-05": ficha("el portero rechaza al sitio", "Ahora no podemos cubrir el costo.", "La dirección del sitio no está entre las permitidas.", PRUEBA, "Revisar los orígenes permitidos de los servicios.", "src/errores/codigo-de.ts"),
  "CUENTA-06": ficha("la cuenta no aprobó la operación", "No pudimos activar tu cuenta y no cambió nada.", "Lo que había que aprobar no coincidía, o nadie lo aprobó.", "Cerrar sesión y entrar de nuevo.", "Comparar lo que arma el proveedor con la regla del voto.", "src/ui/cuenta-lista-estado.ts"),
  "CUENTA-07": ficha("la cuenta tarda en estar lista", "Está tardando más de lo normal.", "La cuenta todavía se está creando.", "Esperar unos segundos y probar de nuevo.", "Medir cuánto tarda el alta en esa hora.", "src/ui/cuenta-lista-estado.ts"),
  "CUENTA-08": ficha("falla al activar la cuenta", "No se pudo activar tu cuenta.", "El proveedor rechazó la activación o no creó la cuenta.", "Cerrar sesión y entrar de nuevo.", "Mirar la pista y el panel del proveedor.", "src/ui/cuenta-lista-estado.ts"),
  "CUENTA-09": ficha("falla al proteger la cuenta", "No pudimos proteger tu cuenta.", "No salió el código del correo o el desbloqueo del aparato.", "Probar con la otra forma de protegerla.", "Mirar la pista y el paso de proteger.", "src/ui/cuenta-lista-estado.ts"),
  "CUENTA-10": ficha("no se sabe si la cuenta guarda dinero", "No pudimos comprobar tu cuenta.", "La lectura de la cuenta no contestó y, ante la duda, no se firma.", "Probar de nuevo en un momento.", "Ver si cayó el servidor de lectura.", "src/ui/freeze.ts"),
  "CUENTA-11": ficha("la billetera no contesta", "Tu billetera no contestó.", "La extensión está cerrada o bloqueada.", "Abrir la billetera y probar de nuevo.", "Ver si cambió la versión de la billetera.", "src/stellar/errores.ts"),
  "CUENTA-12": ficha("el paso de la cuenta no cargó", "No se pudo cargar el paso de tu cuenta.", "Una parte del sitio no bajó.", "Cargar la página de nuevo.", "Ver si hubo una publicación en ese momento.", "src/ui/aviso-no-cargo.ts"),
  "ENTRAR-01": ficha("Google no abre la sesión", "No pudimos abrir la entrada con Google.", "La ventana se abrió y el proveedor no entregó la sesión.", "Probar de nuevo o entrar con el correo.", "Mirar el límite de ingresos por minuto del proveedor.", "src/ui/wallet-ui.ts"),
  "ENTRAR-02": ficha("el navegador frenó la ventana de Google", "Tu navegador no dejó abrir la ventana.", "El navegador frena las ventanas emergentes.", "Permitir la ventana y tocar de nuevo.", "Ver si el clic llega con una espera en el medio.", "src/ui/wallet-ui.ts"),
  "ENTRAR-03": ficha("no se completó la conexión al entrar", "No pudimos completar la conexión.", "El proveedor de cuentas no contestó.", "Probar de nuevo.", "Ver el estado del proveedor.", "src/ui/ingreso-errores.ts"),
  "ENTRAR-04": ficha("falla el código del correo", "No pudimos mandar o comprobar el código.", "El proveedor no mandó el código o no lo aceptó.", "Pedir otro código o entrar con Google.", "Mirar el panel del proveedor.", "src/ui/ingreso-errores.ts"),
  "ENTRAR-05": ficha("no cargaron las formas de entrar", "No pudimos cargar las formas de entrar.", "Una parte del sitio no bajó.", "Cargar la página de nuevo.", "Ver si hubo una publicación en ese momento.", "src/ui/wallet-ui.ts"),
  "ENTRAR-06": ficha("no salió la cuenta de prueba", "No pudimos preparar la cuenta de prueba.", "El servicio que da saldo de prueba no contestó.", "Probar de nuevo o entrar con Google.", "Nada: es de la red de prueba.", "src/ui/wallet-ui.ts"),
  "ENTRAR-99": ficha("falla al entrar", "No pudimos entrar.", "Un error que todavía no tiene causa conocida.", "Probar de nuevo o con otra forma.", "Mirar la pista y la línea, y darle su código.", "src/ui/wallet-ui.ts"),
  "CUPON-01": ficha("no se pueden revisar cupones", "Ahora no podemos revisar cupones.", "El servicio de cupones contestó algo inesperado.", "Probar de nuevo en un momento.", "Mirar la pista y el registro del portero.", "src/ui/cuenta-lista.ts"),
  "PAGO-01": ficha("no se sabe si un pago salió", "Estamos buscando tu pago.", "Se mandó y la red no contestó cómo terminó.", "Que no pague de nuevo. Buscar el pago en la red.", "Comprobar la compra en el portero antes de contestar.", "src/ui/pago-saldo.ts"),
  "PAGO-02": ficha("se pagó y la compra se frenó", "Tu pago llegó y la compra se frenó.", "El dinero se recibió y el paso siguiente falló.", "Escribirle a la persona y acreditar a mano.", "Ver en qué etapa se frenó la orden.", "src/ui/compra-qr-estado.ts"),
  "PAGO-03": ficha("un pago no salió", "No se pudo pagar. Tu dinero sigue en tu cuenta.", "La red o el proveedor no tomaron el pago.", "Probar de nuevo o usar el otro medio.", "Mirar la pista: dice por qué no lo tomaron.", "src/ui/pago-saldo.ts"),
  "PAGO-04": ficha("no se pudo leer el saldo", "No pudimos mirar tu cuenta ahora.", "La lectura de la cuenta no contestó.", "Probar de nuevo en unos minutos.", "Ver si cayó el servidor de lectura.", "src/ui/saldo.ts"),
  "PREMIO-01": ficha("no se sabe si el premio salió", "Todavía no sabemos si salió. No vuelvas a pagar.", "Se mandó y la red no contestó cómo terminó.", "Que no pague de nuevo y toque Volver a mirar.", "Buscar el pago en la red.", "src/ui/pagar-premio.ts"),
  "PREMIO-02": ficha("el envío del premio no coincide", "No pudimos comprobar el envío, así que no mandamos nada.", "Lo que armó el proveedor no era lo que pidió la persona.", "No salió dinero. Pagar con otra billetera.", "Comparar lo armado con la regla del envío.", "src/ui/pagar-premio.ts"),
  "PREMIO-03": ficha("no se pudo mandar el premio", "No se pudo pagar. El dinero sigue en la cuenta.", "El envío no salió.", "Probar de nuevo o pagar con otra billetera.", "Mirar la pista: dice cuál de las causas fue.", "src/ui/pagar-premio.ts"),
  "PREMIO-04": ficha("la red rechazó el premio", "La red no aceptó el pago.", "La firma, el orden o el plazo del pago no valían.", "Probar de nuevo.", "Mirar la pista y cómo se arma el pago.", "src/ui/pagar-premio.ts"),
  "PREMIO-05": ficha("no se pudo mirar el premio en la red", "No pudimos hablar con la red.", "La lectura no contestó.", "Probar de nuevo en un momento.", "Ver si cayó el servidor de lectura.", "src/ui/pagar-premio.ts"),
  "SALA-01": ficha("no se pudo armar el QR de la sala", "No pudimos armar el QR.", "El servicio de la sala contestó algo inesperado.", "Escribir los nombres a mano.", "Mirar la pista y el registro de la sala.", "src/ui/stand-sala.ts"),
  "SALA-02": ficha("tope de salas", "Ya se armaron muchos QR.", "El tope por conexión o por día del servicio.", "Usar los datos del celular o escribir los nombres.", "Ver si el tope queda chico para un evento.", "src/ui/stand-sala.ts"),
  "SALA-03": ficha("la sala no tomó el cambio", "No pudimos cerrar el QR o quitar el nombre.", "El servicio no contestó o dijo que no.", "Probar de nuevo.", "Mirar la pista: el texto dice que no hay conexión y puede no ser eso.", "src/ui/stand-sala.ts"),
  "SALA-04": ficha("falla en el panel de la campaña", "No pudimos leer o guardar la campaña.", "El servicio de la sala contestó algo inesperado.", "Cargar la página de nuevo.", "Mirar la pista y el registro de la sala.", "src/ui/campana-sala.ts"),
  "CEL-01": ficha("la página del celular se cortó", "No hay conexión.", "Un error del código mientras cargaba: el texto dice conexión y no es eso.", "Escanear el QR otra vez.", "Mirar la línea.", "src/participar.ts"),
  "CEL-02": ficha("la campaña no se pudo mostrar", "No pudimos mostrar esta campaña.", "La sala y el sitio no se entienden.", "Anotar a la persona desde el panel.", "Comparar la versión de la sala con la del sitio.", "src/participar.ts"),
  "CEL-03": ficha("la campaña está apagada en el sitio", "Esta campaña no abre desde acá.", "El sitio se publicó sin las opciones de la campaña.", "Anotar a la persona desde el panel.", "Revisar las variables de la publicación.", "src/participar.ts"),
  "CEL-04": ficha("no se pudo anotar a la persona", "No pudimos anotarte.", "La sala contestó algo que el celular no espera.", "Anotar a la persona desde el panel.", "Mirar el registro de la sala.", "src/campana/celular.ts"),
  "CEL-05": ficha("el salón llegó al tope de anotados por conexión", "No pudimos anotarte por la wifi del lugar.", "Muchos celulares con la misma conexión.", "Pedir que usen los datos del celular.", "Subir el tope por conexión de la sala.", "src/campana/celular.ts"),
  "CEL-06": ficha("no se pudo crear la cuenta en el celular", "No pudimos entrar con Google.", "El proveedor de cuentas no contestó o frenó el ingreso.", "Esperar un minuto y probar de nuevo.", "Mirar el límite de ingresos del proveedor.", "src/campana/celular.ts"),
  "CEL-07": ficha("la sala no contesta al celular", "No hay conexión.", "El celular tiene conexión y la sala no respondió.", "Probar de nuevo.", "Ver si la sala está arriba.", "src/participar.ts"),
  "EQUIPO-01": ficha("falla en el registro de equipos", "No pudimos anotar al equipo o armar los cupones.", "El servicio o la red contestaron algo inesperado.", "Tocar Revisar de nuevo.", "Mirar la pista.", "src/ui/equipos-sala.ts"),
  "CREAR-01": ficha("no se pudo armar la campaña", "Algo no salió.", "El archivo, la tarjeta o el correo no se pudieron preparar.", "Probar de nuevo.", "Mirar la línea.", "src/campana/crear/panel.ts"),
  "ENLACE-01": ficha("no salió el enlace corto", "Nada: el QR sale con el enlace largo, que se lee peor de lejos.", "El servicio de enlaces no lo tomó.", "Acercar el QR o compartir por mensaje.", "Mirar la pista: puede ser el tope por hora.", "src/enlace-corto.ts"),
  "ENLACE-02": ficha("no abrió un enlace corto", "No pudimos abrir el comprobante.", "El servicio de enlaces contestó con un error.", "Probar de nuevo en un momento.", "Ver el registro del servicio de enlaces.", "src/enlace-corto.ts"),
  "LLAVE-01": ficha("el aparato no sirve para sellar con la llave", "No pudimos usar este celular para sellar.", "El aparato hizo la llave, pero lo que dio no se puede usar.", "Tocar Sellar de otra forma: la lista no se pierde.", "Anotar el aparato y el navegador, y probarlo con uno igual.", "src/llave/textos.ts"),
  "LLAVE-02": ficha("el servicio de la llave no contesta", "No pudimos conectarnos.", "El portero de la llave o los servidores de la red no respondieron.", "Probar de nuevo. Si sigue, tocar Sellar de otra forma.", "Ver el estado del portero y los servidores de la red.", "src/llave/textos.ts"),
  "LLAVE-03": ficha("un sello con la llave no entró", "No se pudo sellar.", "El sello salió y la red no lo tomó, o no llegó a entrar.", REINTENTAR, "Ver el registro del portero en esa hora.", "src/llave/textos.ts"),
  "LLAVE-04": ficha("un sorteo de la llave no se pudo guardar", "El ganador ya salió y no cambia. Todavía no pudimos guardar el sorteo.", "El servicio no lo tomó: está ocupado o sin fondo, o hay algo archivado en la red.", "Nada: el ganador no cambia. Guardarlo después desde Mis sorteos.", "Ver el registro del portero. Si hay algo archivado, restaurarlo.", "src/ui/draw.ts"),
  "LLAVE-05": ficha("la llave está apagada o en su tope del día", "Esta forma de sellar no está disponible ahora.", "La llave está en pausa, o se llenó lo que se puede gastar en un día.", "Tocar Sellar de otra forma: la lista no se pierde.", "Mirar la pausa y la bolsa de la llave en el portero.", "src/llave/textos.ts"),
  "LLAVE-06": ficha("no se pudo comprobar el aparato", "No pudimos comprobar tu celular. Por cuidado no seguimos.", "Lo que firmó el aparato, o la cuenta que sella, no es lo que esperábamos.", "Tocar Sellar de otra forma: la lista no se pierde.", "Buscar la causa antes que nada: puede ser un cambio en la cuenta.", "src/llave/textos.ts"),
  "LLAVE-07": ficha("la persona no puede seguir con la llave", "No podemos seguir por acá.", "El portero rechazó la cuenta o el pedido.", "Tocar Sellar de otra forma: la lista no se pierde.", "Buscar el motivo en el registro del portero.", "src/llave/textos.ts"),
  "LLAVE-08": ficha("los sorteos gratis de la llave no se pudieron dar", "No pudimos darte tus sorteos gratis. Probá de nuevo.", "El portero de la llave no contestó, no aceptó la sesión o no pudo darlos.", "Probar de nuevo en un rato. Mientras tanto, sellar con un cupón o de otra forma.", "Buscar el pedido del regalo en el registro del portero de esa hora.", "src/llave/textos.ts"),
  "VER-01": ficha("no se pudo comprobar contra la red", "No se pudo confirmar.", "La lectura del registro o del historial no contestó.", "Probar de nuevo en unos minutos.", "Ver si cayó el servidor de lectura.", "src/verify.ts"),
  "SITIO-01": ficha("error inesperado", "Nada, o algo que no responde.", "El código falló sin que nadie lo esperara.", "Cargar la página de nuevo.", "Mirar la línea.", "src/version-nueva.ts"),
  "SITIO-02": ficha("algo falló sin avisar", "Nada, o algo que no responde.", "Una parte que corre de fondo falló sin que nadie la esperara.", "Cargar la página de nuevo.", "Mirar la línea.", "src/version-nueva.ts"),
  "SITIO-03": ficha("el show se rompió", "El resultado sin el juego.", "El juego falló. El ganador no cambia.", "Nada: el resultado ya está a la vista.", "Mirar la línea y el juego.", "src/ui/draw.ts"),
  "SITIO-04": ficha("una parte del sitio no bajó", "Nada, o un botón que no responde.", "Un archivo del sitio no bajó, con conexión y sin una versión nueva.", "Cargar la página de nuevo.", "Ver si el archivo existe en la publicación.", "src/version-nueva.ts"),
  "SITIO-05": ficha("no se pudo leer un archivo de lista", "Ese archivo no se puede leer.", "Un formato que no conocemos.", "Copiar y pegar los nombres.", "Pedir un ejemplo inventado con el mismo formato.", "src/ui/participants.ts"),
  "SITIO-06": ficha("el resultado no se pudo mostrar", "La pantalla sin el ganador.", "El sorteo terminó y la página no pudo pintarlo.", "Cargar la página: el sorteo está en Mis sorteos.", "Mirar la línea.", "src/ui/draw.ts"),
  "SITIO-07": ficha("no se pudo decir si quedó guardado", "El resultado, sin saber si quedó guardado.", "La grabación terminó y la página no pudo contarlo.", "Mirar el sorteo en Mis sorteos.", "Mirar la línea.", "src/ui/draw.ts"),
  "SITIO-99": ficha("aviso de prueba", "Nada.", "Lo mandamos nosotros para probar el camino entero.", "Nada.", "Nada.", "scripts/errores.mjs"),
};

export const NOMBRE_DE_LA_PAGINA: Readonly<Record<string, string>> = { index: "la herramienta", participar: "el celular de quien participa", verificar: "la comprobación", evento: "la página del evento", c: "el enlace corto", "crear-campana": "armar la campaña", otra: "una página sin nombre" };
export const NOMBRE_DEL_PASO: Readonly<Record<string, string>> = {
  abrir: "al abrir", entrar: "al entrar", cuenta: "al dejar la cuenta lista", cupon: "al usar un cupón", lista: "al armar la lista", sellar: "al sellar", esperar: "en la espera", sortear: "al sortear", show: "en el show", resultado: "con el resultado a la vista",
  compartir: "al compartir", pagar: "al pagar", premio: "al mandar un premio", sala: "en la sala", anotarse: "al anotarse", verificar: "al comprobar", otro: "sin paso conocido",
};
export const NOMBRE_DEL_MODO: Readonly<Record<string, string>> = { oficial: "Oficial", prueba: "Prueba", practica: "la práctica" };
/** `SELLO-99` como lo lee la persona: `SELLO 99`. */
export const codigoALaVista = (c: string): string => c.replace("-", " ");
