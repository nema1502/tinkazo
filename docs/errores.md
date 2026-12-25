# Los códigos de error

> Este documento se genera con `node scripts/errores-tabla.mjs` desde `workers/enlaces/src/errores-catalogo.ts`. No se edita a mano: una prueba lo compara.

Cuando algo falla, la persona ve un código corto junto al mensaje, por ejemplo `Código RED 01`, y la página nos avisa sola. Acá está qué quiere decir cada uno, qué se puede hacer en el momento y dónde se arregla. Cómo viaja el aviso y qué no lleva nunca está en [workers/enlaces/README.md](../workers/enlaces/README.md).

## Las reglas

- Un código por causa, no por pantalla. El paso en que pasó va aparte.
- Nunca se cambian de número ni se vuelven a usar.
- Lo que es de la persona o del negocio (canceló, el cupón ya se usó, falta un nombre) no lleva código ni avisa. Esas claves están, con su motivo, en `src/errores/sin-codigo.ts`.

## Las clases

| Clase | Qué es | Cuándo manda un correo |
|---|---|---|
| Grave | Rompe el producto o la promesa | En la vuelta de diez minutos en que pasó, con un solo caso |
| Nuestro | Lo tenemos que arreglar | Si es nuevo o se repite mucho. Lo que toca dinero, con un solo caso |
| Pasajero | La red o un servicio de otro | Solo si se repite mucho |
| Prueba | Lo mandamos nosotros | Como mucho uno por hora |

Cualquiera de ellos, si pasa en pleno sorteo oficial (al sellar, en la espera, al sortear, en el show o con el resultado), avisa con un solo caso. Lo demás va en el resumen de cada día.

## SELLO

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `SELLO-01` | Grave | lo grabado no coincide | Algo falló en Tinkazo: lo que quedó guardado no coincide con el resultado de la pantalla. | El contrato eligió otros ganadores que la página. No puede pasar. | Avisar a quien organiza que no comparta ese resultado y hacer el sorteo de nuevo. | Comparar la selección de la página con la del contrato, con los vectores de prueba. Nace en `src/ui/draw.ts`. |
| `SELLO-02` | Grave | el número público no pasa la comprobación | No pudimos confirmar el número del sorteo. | La ronda que llegó no tiene una firma válida. | Probar de nuevo: se pide a otro de los servicios que la publican. | Mirar qué servicio la entregó y si cambió el formato. Nace en `src/ui/draw.ts`. |
| `SELLO-03` | Nuestro | el sorteo no está en el registro | No encontramos ese sorteo en el registro. | Se quiso sortear un sello que el contrato no tiene. | Mirar en Mis sorteos si quedó sellado antes de sellar otra vez. | Ver si se usó un contrato anterior u otra red. Nace en `src/stellar/errores.ts`. |
| `SELLO-04` | Nuestro | el sello llegó tarde a su ronda | La lista no quedó sellada a tiempo. | El sello entró cuando su ronda ya estaba muy cerca, también en los reintentos. O la hora del aparato está corrida y no se pudo corregir. | Mirar que la hora del aparato esté bien y tocar el mismo botón: la lista no se pierde. | Mirar el margen de los sellos con node scripts/margen-sellos.mjs. Nace en `src/ui/freeze.ts`. |
| `SELLO-05` | Pasajero | no se sabe si el sello entró | No pudimos confirmar si quedó. | Se mandó y la red no contestó cómo terminó. | Esperar y tocar el mismo botón: primero averigua si entró. | Ver cómo estuvo la red en esa hora. Nace en `src/stellar/errores.ts`. |
| `SELLO-06` | Pasajero | el número público no llega | Todavía no llegó el número del sorteo. | El faro público está atrasado o no contesta. | Esperar. La ronda llega igual y el sorteo sigue. | Mirar el estado de los servicios de drand. Nace en `src/ui/draw.ts`. |
| `SELLO-07` | Nuestro | la lista o los ganadores no los acepta el contrato | La cantidad o el título no van. | El sitio dejó pasar algo que el contrato rechaza. | Cambiar la cantidad de ganadores o acortar el título. | Frenarlo antes de sellar, en los controles de la lista. Nace en `src/stellar/errores.ts`. |
| `SELLO-08` | Nuestro | sellar cuesta más de lo que se cubre | El sello cuesta más de lo que cubrimos ahora. | La comisión de la red pasó el tope del servicio que la paga. | Pasar a Prueba para no parar el sorteo. | Revisar el tope de comisión del portero contra el costo medido. Nace en `src/ui/freeze.ts`. |
| `SELLO-99` | Nuestro | falla al sellar o al sortear | No se pudo registrar el sorteo. | Un error que todavía no tiene causa conocida. | Nada. Con el mismo botón se prueba otra vez y la lista no se pierde. | Mirar la pista y la línea, y darle su código. Nace en `src/stellar/errores.ts`. |

## RED

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `RED-01` | Pasajero | el registro no contesta | El registro no contesta. | Los servidores de la red de Stellar no respondieron. | Nada. Con el mismo botón se prueba otra vez y la lista no se pierde. | Ver si cayó uno de los servidores y sacarlo de la lista. Nace en `src/stellar/errores.ts`. |
| `RED-02` | Pasajero | la red está ocupada | La red está ocupada. | Mucho movimiento, o la comisión ofrecida quedó corta. | Nada. Con el mismo botón se prueba otra vez y la lista no se pierde. | Revisar la comisión que se ofrece. Nace en `src/stellar/errores.ts`. |
| `RED-03` | Pasajero | sin internet | No hay conexión. | El aparato se quedó sin internet. | Pasar a los datos del celular. | Nada, salvo que sea de muchos a la vez. Nace en `src/stellar/errores.ts`. |
| `RED-04` | Grave | la red cambió de versión | La red cambió y estamos revisando que todo ande. | El protocolo de Stellar no es el que el sitio conoce. | Pasar a Prueba para no parar el sorteo. | Revisar la versión nueva y actualizar la línea base. Nace en `src/ui/red-acciones.ts`. |

## CUENTA

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `CUENTA-01` | Grave | el servicio de cuentas se quedó sin saldo | Ahora no podemos activar cuentas nuevas. | Faltan créditos en el proveedor de cuentas. | Cargar créditos ya. Mientras tanto, pasar a Prueba. | Subir el piso con que avisa el vigilante. Nace en `src/ui/cuenta-lista-estado.ts`. |
| `CUENTA-02` | Grave | el portero no cubre la comisión | Ahora no podemos cubrir el costo. | La cuenta que paga está sin fondo, o el servicio está apagado. Con la pista muchos-fallos no es ninguna de las dos: ese sorteo ya falló tres veces en 15 minutos. | Recargar la cuenta que paga o prender el servicio. Mientras tanto, pasar a Prueba. Con muchos-fallos, no recargar: esperar 15 minutos y guardarlo desde Mis sorteos. | Ver el registro del portero. Con muchos-fallos, las líneas no-se-paga. Nace en `src/stellar/errores.ts`. |
| `CUENTA-03` | Nuestro | muchos sorteos desde la misma conexión | Desde esta conexión ya se hicieron muchos sorteos. | El tope por conexión del portero. | Usar los datos del celular. | Ver si el tope queda chico para un salón. Nace en `src/errores/codigo-de.ts`. |
| `CUENTA-04` | Nuestro | la cuenta no entra en lo que se cubre | Esta cuenta no la podemos cubrir. | La cuenta no es de las que abrió el sitio, o el acceso es de otra. | Entrar con la cuenta que canjeó el cupón. | Buscar el acceso en el portero. Nace en `src/stellar/errores.ts`. |
| `CUENTA-05` | Grave | el portero rechaza al sitio | Ahora no podemos cubrir el costo. | La dirección del sitio no está entre las permitidas. | Pasar a Prueba para no parar el sorteo. | Revisar los orígenes permitidos de los servicios. Nace en `src/errores/codigo-de.ts`. |
| `CUENTA-06` | Nuestro | la cuenta no aprobó la operación | No pudimos activar tu cuenta y no cambió nada. | Lo que había que aprobar no coincidía, o nadie lo aprobó. | Cerrar sesión y entrar de nuevo. | Comparar lo que arma el proveedor con la regla del voto. Nace en `src/ui/cuenta-lista-estado.ts`. |
| `CUENTA-07` | Pasajero | la cuenta tarda en estar lista | Está tardando más de lo normal. | La cuenta todavía se está creando. | Esperar unos segundos y probar de nuevo. | Medir cuánto tarda el alta en esa hora. Nace en `src/ui/cuenta-lista-estado.ts`. |
| `CUENTA-08` | Nuestro | falla al activar la cuenta | No se pudo activar tu cuenta. | El proveedor rechazó la activación o no creó la cuenta. | Cerrar sesión y entrar de nuevo. | Mirar la pista y el panel del proveedor. Nace en `src/ui/cuenta-lista-estado.ts`. |
| `CUENTA-09` | Nuestro | falla al proteger la cuenta | No pudimos proteger tu cuenta. | No salió el código del correo o el desbloqueo del aparato. | Probar con la otra forma de protegerla. | Mirar la pista y el paso de proteger. Nace en `src/ui/cuenta-lista-estado.ts`. |
| `CUENTA-10` | Nuestro | no se sabe si la cuenta guarda dinero | No pudimos comprobar tu cuenta. | La lectura de la cuenta no contestó y, ante la duda, no se firma. | Probar de nuevo en un momento. | Ver si cayó el servidor de lectura. Nace en `src/ui/freeze.ts`. |
| `CUENTA-11` | Pasajero | la billetera no contesta | Tu billetera no contestó. | La extensión está cerrada o bloqueada. | Abrir la billetera y probar de nuevo. | Ver si cambió la versión de la billetera. Nace en `src/stellar/errores.ts`. |
| `CUENTA-12` | Pasajero | el paso de la cuenta no cargó | No se pudo cargar el paso de tu cuenta. | Una parte del sitio no bajó. | Cargar la página de nuevo. | Ver si hubo una publicación en ese momento. Nace en `src/ui/aviso-no-cargo.ts`. |

## ENTRAR

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `ENTRAR-01` | Nuestro | Google no abre la sesión | No pudimos abrir la entrada con Google. | La ventana se abrió y el proveedor no entregó la sesión. | Probar de nuevo o entrar con el correo. | Mirar el límite de ingresos por minuto del proveedor. Nace en `src/ui/wallet-ui.ts`. |
| `ENTRAR-02` | Pasajero | el navegador frenó la ventana de Google | Tu navegador no dejó abrir la ventana. | El navegador frena las ventanas emergentes. | Permitir la ventana y tocar de nuevo. | Ver si el clic llega con una espera en el medio. Nace en `src/ui/wallet-ui.ts`. |
| `ENTRAR-03` | Pasajero | no se completó la conexión al entrar | No pudimos completar la conexión. | El proveedor de cuentas no contestó. | Probar de nuevo. | Ver el estado del proveedor. Nace en `src/ui/ingreso-errores.ts`. |
| `ENTRAR-04` | Nuestro | falla el código del correo | No pudimos mandar o comprobar el código. | El proveedor no mandó el código o no lo aceptó. | Pedir otro código o entrar con Google. | Mirar el panel del proveedor. Nace en `src/ui/ingreso-errores.ts`. |
| `ENTRAR-05` | Pasajero | no cargaron las formas de entrar | No pudimos cargar las formas de entrar. | Una parte del sitio no bajó. | Cargar la página de nuevo. | Ver si hubo una publicación en ese momento. Nace en `src/ui/wallet-ui.ts`. |
| `ENTRAR-06` | Pasajero | no salió la cuenta de prueba | No pudimos preparar la cuenta de prueba. | El servicio que da saldo de prueba no contestó. | Probar de nuevo o entrar con Google. | Nada: es de la red de prueba. Nace en `src/ui/wallet-ui.ts`. |
| `ENTRAR-99` | Nuestro | falla al entrar | No pudimos entrar. | Un error que todavía no tiene causa conocida. | Probar de nuevo o con otra forma. | Mirar la pista y la línea, y darle su código. Nace en `src/ui/wallet-ui.ts`. |

## CUPON

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `CUPON-01` | Nuestro | no se pueden revisar cupones | Ahora no podemos revisar cupones. | El servicio de cupones contestó algo inesperado. | Probar de nuevo en un momento. | Mirar la pista y el registro del portero. Nace en `src/ui/cuenta-lista.ts`. |

## PAGO

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `PAGO-01` | Nuestro, dinero | no se sabe si un pago salió | Estamos buscando tu pago. | Se mandó y la red no contestó cómo terminó. | Que no pague de nuevo. Buscar el pago en la red. | Comprobar la compra en el portero antes de contestar. Nace en `src/ui/pago-saldo.ts`. |
| `PAGO-02` | Grave, dinero | se pagó y la compra se frenó | Tu pago llegó y la compra se frenó. | El dinero se recibió y el paso siguiente falló. | Escribirle a la persona y acreditar a mano. | Ver en qué etapa se frenó la orden. Nace en `src/ui/compra-qr-estado.ts`. |
| `PAGO-03` | Nuestro, dinero | un pago no salió | No se pudo pagar. Tu dinero sigue en tu cuenta. | La red o el proveedor no tomaron el pago. | Probar de nuevo o usar el otro medio. | Mirar la pista: dice por qué no lo tomaron. Nace en `src/ui/pago-saldo.ts`. |
| `PAGO-04` | Pasajero | no se pudo leer el saldo | No pudimos mirar tu cuenta ahora. | La lectura de la cuenta no contestó. | Probar de nuevo en unos minutos. | Ver si cayó el servidor de lectura. Nace en `src/ui/saldo.ts`. |

## PREMIO

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `PREMIO-01` | Nuestro, dinero | no se sabe si el premio salió | Todavía no sabemos si salió. No vuelvas a pagar. | Se mandó y la red no contestó cómo terminó. | Que no pague de nuevo y toque Volver a mirar. | Buscar el pago en la red. Nace en `src/ui/pagar-premio.ts`. |
| `PREMIO-02` | Grave, dinero | el envío del premio no coincide | No pudimos comprobar el envío, así que no mandamos nada. | Lo que armó el proveedor no era lo que pidió la persona. | No salió dinero. Pagar con otra billetera. | Comparar lo armado con la regla del envío. Nace en `src/ui/pagar-premio.ts`. |
| `PREMIO-03` | Nuestro, dinero | no se pudo mandar el premio | No se pudo pagar. El dinero sigue en la cuenta. | El envío no salió. | Probar de nuevo o pagar con otra billetera. | Mirar la pista: dice cuál de las causas fue. Nace en `src/ui/pagar-premio.ts`. |
| `PREMIO-04` | Nuestro, dinero | la red rechazó el premio | La red no aceptó el pago. | La firma, el orden o el plazo del pago no valían. | Probar de nuevo. | Mirar la pista y cómo se arma el pago. Nace en `src/ui/pagar-premio.ts`. |
| `PREMIO-05` | Pasajero | no se pudo mirar el premio en la red | No pudimos hablar con la red. | La lectura no contestó. | Probar de nuevo en un momento. | Ver si cayó el servidor de lectura. Nace en `src/ui/pagar-premio.ts`. |

## SALA

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `SALA-01` | Nuestro | no se pudo armar el QR de la sala | No pudimos armar el QR. | El servicio de la sala contestó algo inesperado. | Escribir los nombres a mano. | Mirar la pista y el registro de la sala. Nace en `src/ui/stand-sala.ts`. |
| `SALA-02` | Nuestro | tope de salas | Ya se armaron muchos QR. | El tope por conexión o por día del servicio. | Usar los datos del celular o escribir los nombres. | Ver si el tope queda chico para un evento. Nace en `src/ui/stand-sala.ts`. |
| `SALA-03` | Nuestro | la sala no tomó el cambio | No pudimos cerrar el QR o quitar el nombre. | El servicio no contestó o dijo que no. | Probar de nuevo. | Mirar la pista: el texto dice que no hay conexión y puede no ser eso. Nace en `src/ui/stand-sala.ts`. |
| `SALA-04` | Nuestro | falla en el panel de la campaña | No pudimos leer o guardar la campaña. | El servicio de la sala contestó algo inesperado. | Cargar la página de nuevo. | Mirar la pista y el registro de la sala. Nace en `src/ui/campana-sala.ts`. |

## CEL

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `CEL-01` | Nuestro | la página del celular se cortó | No hay conexión. | Un error del código mientras cargaba: el texto dice conexión y no es eso. | Escanear el QR otra vez. | Mirar la línea. Nace en `src/participar.ts`. |
| `CEL-02` | Nuestro | la campaña no se pudo mostrar | No pudimos mostrar esta campaña. | La sala y el sitio no se entienden. | Anotar a la persona desde el panel. | Comparar la versión de la sala con la del sitio. Nace en `src/participar.ts`. |
| `CEL-03` | Grave | la campaña está apagada en el sitio | Esta campaña no abre desde acá. | El sitio se publicó sin las opciones de la campaña. | Anotar a la persona desde el panel. | Revisar las variables de la publicación. Nace en `src/participar.ts`. |
| `CEL-04` | Nuestro | no se pudo anotar a la persona | No pudimos anotarte. | La sala contestó algo que el celular no espera. | Anotar a la persona desde el panel. | Mirar el registro de la sala. Nace en `src/campana/celular.ts`. |
| `CEL-05` | Nuestro | el salón llegó al tope de anotados por conexión | No pudimos anotarte por la wifi del lugar. | Muchos celulares con la misma conexión. | Pedir que usen los datos del celular. | Subir el tope por conexión de la sala. Nace en `src/campana/celular.ts`. |
| `CEL-06` | Nuestro | no se pudo crear la cuenta en el celular | No pudimos entrar con Google. | El proveedor de cuentas no contestó o frenó el ingreso. | Esperar un minuto y probar de nuevo. | Mirar el límite de ingresos del proveedor. Nace en `src/campana/celular.ts`. |
| `CEL-07` | Pasajero | la sala no contesta al celular | No hay conexión. | El celular tiene conexión y la sala no respondió. | Probar de nuevo. | Ver si la sala está arriba. Nace en `src/participar.ts`. |

## EQUIPO

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `EQUIPO-01` | Nuestro | falla en el registro de equipos | No pudimos anotar al equipo o armar los cupones. | El servicio o la red contestaron algo inesperado. | Tocar Revisar de nuevo. | Mirar la pista. Nace en `src/ui/equipos-sala.ts`. |

## CREAR

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `CREAR-01` | Nuestro | no se pudo armar la campaña | Algo no salió. | El archivo, la tarjeta o el correo no se pudieron preparar. | Probar de nuevo. | Mirar la línea. Nace en `src/campana/crear/panel.ts`. |

## ENLACE

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `ENLACE-01` | Nuestro | no salió el enlace corto | Nada: el QR sale con el enlace largo, que se lee peor de lejos. | El servicio de enlaces no lo tomó. | Acercar el QR o compartir por mensaje. | Mirar la pista: puede ser el tope por hora. Nace en `src/enlace-corto.ts`. |
| `ENLACE-02` | Nuestro | no abrió un enlace corto | No pudimos abrir el comprobante. | El servicio de enlaces contestó con un error. | Probar de nuevo en un momento. | Ver el registro del servicio de enlaces. Nace en `src/enlace-corto.ts`. |

## LLAVE

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `LLAVE-01` | Nuestro | el aparato no sirve para sellar con la llave | No pudimos usar este celular para sellar. | El aparato hizo la llave, pero lo que dio no se puede usar. | Tocar Sellar de otra forma: la lista no se pierde. | Anotar el aparato y el navegador, y probarlo con uno igual. Nace en `src/llave/textos.ts`. |
| `LLAVE-02` | Pasajero | el servicio de la llave no contesta | No pudimos conectarnos. | El portero de la llave o los servidores de la red no respondieron. | Probar de nuevo. Si sigue, tocar Sellar de otra forma. | Ver el estado del portero y los servidores de la red. Nace en `src/llave/textos.ts`. |
| `LLAVE-03` | Nuestro | un sello con la llave no entró | No se pudo sellar. | El sello salió y la red no lo tomó, o no llegó a entrar. | Nada. Con el mismo botón se prueba otra vez y la lista no se pierde. | Ver el registro del portero en esa hora. Nace en `src/llave/textos.ts`. |
| `LLAVE-04` | Nuestro | un sorteo de la llave no se pudo guardar | El ganador ya salió y no cambia. Todavía no pudimos guardar el sorteo. | El servicio no lo tomó: está ocupado o sin fondo, o hay algo archivado en la red. | Nada: el ganador no cambia. Guardarlo después desde Mis sorteos. | Ver el registro del portero. Si hay algo archivado, restaurarlo. Nace en `src/ui/draw.ts`. |
| `LLAVE-05` | Nuestro | la llave está apagada o en su tope del día | Esta forma de sellar no está disponible ahora. | La llave está en pausa, o se llenó lo que se puede gastar en un día. | Tocar Sellar de otra forma: la lista no se pierde. | Mirar la pausa y la bolsa de la llave en el portero. Nace en `src/llave/textos.ts`. |
| `LLAVE-06` | Grave | no se pudo comprobar el aparato | No pudimos comprobar tu celular. Por cuidado no seguimos. | Lo que firmó el aparato, o la cuenta que sella, no es lo que esperábamos. | Tocar Sellar de otra forma: la lista no se pierde. | Buscar la causa antes que nada: puede ser un cambio en la cuenta. Nace en `src/llave/textos.ts`. |
| `LLAVE-07` | Nuestro | la persona no puede seguir con la llave | No podemos seguir por acá. | El portero rechazó la cuenta o el pedido. | Tocar Sellar de otra forma: la lista no se pierde. | Buscar el motivo en el registro del portero. Nace en `src/llave/textos.ts`. |
| `LLAVE-08` | Nuestro | los sorteos gratis de la llave no se pudieron dar | No pudimos darte tus sorteos gratis. Probá de nuevo. | El portero de la llave no contestó, no aceptó la sesión o no pudo darlos. | Probar de nuevo en un rato. Mientras tanto, sellar con un cupón o de otra forma. | Buscar el pedido del regalo en el registro del portero de esa hora. Nace en `src/llave/textos.ts`. |

## VER

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `VER-01` | Pasajero | no se pudo comprobar contra la red | No se pudo confirmar. | La lectura del registro o del historial no contestó. | Probar de nuevo en unos minutos. | Ver si cayó el servidor de lectura. Nace en `src/verify.ts`. |

## SITIO

| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |
|---|---|---|---|---|---|---|
| `SITIO-01` | Nuestro | error inesperado | Nada, o algo que no responde. | El código falló sin que nadie lo esperara. | Cargar la página de nuevo. | Mirar la línea. Nace en `src/version-nueva.ts`. |
| `SITIO-02` | Nuestro | algo falló sin avisar | Nada, o algo que no responde. | Una parte que corre de fondo falló sin que nadie la esperara. | Cargar la página de nuevo. | Mirar la línea. Nace en `src/version-nueva.ts`. |
| `SITIO-03` | Nuestro | el show se rompió | El resultado sin el juego. | El juego falló. El ganador no cambia. | Nada: el resultado ya está a la vista. | Mirar la línea y el juego. Nace en `src/ui/draw.ts`. |
| `SITIO-04` | Pasajero | una parte del sitio no bajó | Nada, o un botón que no responde. | Un archivo del sitio no bajó, con conexión y sin una versión nueva. | Cargar la página de nuevo. | Ver si el archivo existe en la publicación. Nace en `src/version-nueva.ts`. |
| `SITIO-05` | Nuestro | no se pudo leer un archivo de lista | Ese archivo no se puede leer. | Un formato que no conocemos. | Copiar y pegar los nombres. | Pedir un ejemplo inventado con el mismo formato. Nace en `src/ui/participants.ts`. |
| `SITIO-06` | Grave | el resultado no se pudo mostrar | La pantalla sin el ganador. | El sorteo terminó y la página no pudo pintarlo. | Cargar la página: el sorteo está en Mis sorteos. | Mirar la línea. Nace en `src/ui/draw.ts`. |
| `SITIO-07` | Nuestro | no se pudo decir si quedó guardado | El resultado, sin saber si quedó guardado. | La grabación terminó y la página no pudo contarlo. | Mirar el sorteo en Mis sorteos. | Mirar la línea. Nace en `src/ui/draw.ts`. |
| `SITIO-99` | Prueba | aviso de prueba | Nada. | Lo mandamos nosotros para probar el camino entero. | Nada. | Nada. Nace en `scripts/errores.mjs`. |
