# El ingreso propio: cada lugar que lee o cambia la sesión (#557)

Inventario del 18 de diciembre de 2026, hecho con búsquedas en el código (`currentSession`, `session.address`, `activeWallet`, `esSesionPropia`, `esDireccionG`, `haySesionGuardada`, `redPrincipalConPollar`, `esCuentaDePollar`, `restorePollar`, `restoreSession`, `entrar`, `openPicker`, `pedirEntrar`, `salir`, `seguirPorElProveedor`, `laSesion`, el evento `tinkazo:sesion` y el evento `storage`) y no de memoria. Para cada lugar: qué hace con la bandera `VITE_INGRESO_PROPIO` apagada, qué tiene que hacer con la sesión propia (la clave `tk:`, sin billetera) y si hoy lo hace.

Con la bandera apagada el armado es el de siempre: cada cambio de esta tabla va detrás del literal de la bandera y el armado lo borra.

Desde el 20 de diciembre de 2026 a las 09:27 de Bolivia la bandera está en `1`, para todos. Lo que esta tabla marca como límite ya no es de un piloto: es un límite vigente, y `docs/operacion.md` dice qué cambio lo cierra.

Las columnas:

- **Apagada**: lo de siempre, con la cuenta del proveedor (una dirección G) o una billetera propia.
- **Con la sesión propia**: lo que tiene que pasar cuando quien organiza entró con el Google de Tinkazo.
- **Hoy**: *Sí* (ya lo hacía), *Arreglado* (lo arregla este cambio, con su prueba), o *Límite vigente* (es del paso siguiente, la plata con la cuenta del proveedor: la persona ve una línea y un botón que la lleva, y está escrito en `docs/operacion.md`). Una excepción: las monedas del primer sorteo de quien no tiene cuenta de antes no muestran ninguna línea, porque su bandera (`VITE_MONEDAS`) está apagada en producción. Si se prende antes del paso siguiente, hace falta esa línea.

## La sesión en la página (`src/ui/wallet-ui.ts`)

| Lugar | Apagada | Con la sesión propia | Hoy |
| --- | --- | --- | --- |
| `currentSession()` y `session.address` | La cuenta del proveedor o la billetera, con su dirección | La clave de la persona (`tk:` y el resumen de su cuenta de Google), con la etiqueta Tinkazo, su nombre y su foto. Sin dirección de la red | Sí |
| `activeWallet()` | La billetera que firma | Ninguna: todo lo que firma o paga con la billetera no corre con la sesión propia | Sí (lo que pide billetera: ver Dólares, Campañas, Pagar premios y Equipos, y la tabla de quién lee la billetera) |
| `esSesionPropia` (`src/ingreso/tecla.ts`) | No se usa | Distingue la sesión propia de la del proveedor por la etiqueta y la forma de la clave | Sí |
| `haySesionGuardada`, `restorePollar`, `restoreSession` | Retoman la cuenta guardada | Primero la sesión propia guardada. La de Google del proveedor que quedó en el navegador no se usa para entrar ni se borra. La del correo se retoma como siempre. Con la marca de que siguió por el proveedor, se retoma esa cuenta | Sí |
| `entrar`, `openPicker`, `pedirEntrar` | La ventana de entrar, con el Google del proveedor | La ventana de entrar, la misma en los dos modos, con el Google de Tinkazo. Donde la cuenta tiene que ser la del proveedor (un premio, los sorteos de antes) lleva el Google del proveedor y el correo. Con la sesión propia adentro, lo que pide una cuenta con dirección (el panel de una campaña) va a la cuenta del proveedor. Con la ventana del proveedor abierta, ninguna se abre encima | Sí (la ventana encima, arreglado) |
| La cuenta guardada en el otro modo (`hayCuentaGuardada` en `src/ui/modo-ui.ts`) | El tipo de sesión o la marca del proveedor | También la sesión propia guardada en Oficial (`hayIngresoPropioGuardado`): pasar a Oficial no pide entrar de nuevo. Pasar de modo se hace en la hoja del modo | Arreglado |
| La ventana de entrar al tocar Entrar | Conectando en la cabecera | Se abre en el acto, con Un momento, y el botón de Google aparece cuando llega lo de la llave. Pasado el tope dice No pudimos entrar, con Probar de nuevo y Correo | Arreglado |
| La ventana de entrar abierta cuando entra alguien por otro lado (otra pestaña, una retoma tardía, la cuenta del proveedor) | No aplica | Se cierra: ya hay alguien adentro | Arreglado |
| Salir (`disconnect`) | Olvida la cuenta | Olvida la sesión propia y cierra también la cuenta del proveedor de este navegador, en las dos redes, sin cortar a otra pestaña que esté sorteando o pagando. El detalle, en [operacion.md](operacion.md), Salir (código en `src/stellar/pollar-guardado.ts` y `src/stellar/pollar-ocupada.ts`) | Arreglado |
| El correo y la billetera en la ventana de entrar | En la misma ventana | En la misma ventana, a la vista. El correo pasa por el proveedor y sigue por `afterConnect`, con los términos ya aceptados | Arreglado |
| La sesión propia que vence con la página abierta (`src/ingreso/entrada.ts`, `releer`) | No aplica | Al volver a la pestaña, a la tecla o al armar la lista siguiente, con la página quieta, sale de esta página y la línea junto a la tecla dice Tu sesión terminó. Entrá de nuevo para sellar. Nunca en el momento del sorteo | Arreglado |
| `seguirPorElProveedor` | No existe | La sesión propia queda guardada y se anota que siguió por el proveedor, y con qué cuenta. El cupón que llegó en el enlace no se pierde | Arreglado (el cupón y la cuenta anotada) |
| `laSesion` (`src/ingreso/entrada.ts`) | No existe | La guardada o, si el navegador no deja guardar, la de esta página | Sí |
| El evento `storage` | No se oye | Si otra pestaña sale, esta sale. Si entra otra persona, esta la retoma. En el momento del sorteo las dos cosas esperan a que la página quede quieta, y lo que llega solo se mira: una guardada vencida se borra recién al salir | Arreglado (la entrada y el borrado esperan) |
| La marca del piloto | No existe | Vale 30 días y se renueva al abrir o renovar una sesión propia: la sesión no queda guardada sin uso | Arreglado |
| Renovar la sesión (Confirmá que sos vos) | No existe | Al abrir la herramienta, si vence pronto. Antes de abrirse vuelve a mirar que siga la misma persona, sin un sorteo en curso, sin otra ventana y sin que esté armando la lista | Arreglado |

## Quién oye `tinkazo:sesion`

| Lugar | Apagada | Con la sesión propia | Hoy |
| --- | --- | --- | --- |
| `src/main.ts` (portada y herramienta) | Pasa a la herramienta al entrar | Lo mismo. El botón grande dice Entrar y sortear gratis, sin la G | Sí |
| `src/ui/terminos-al-sellar.ts` | La línea de los términos junto a la tecla | Ya se aceptaron en la ventana de entrar: la línea no vuelve | Sí |
| `src/ui/cupon-enlace.ts` | La franja del cupón | La franja se va y el cupón se ofrece con la llave al entrar o al abrir la herramienta. Ir a la cuenta del proveedor no lo borra | Arreglado (al ir al proveedor) |
| `src/ui/cupo-patrocinio.ts` | La línea del cupo del proveedor | No cuenta la sesión propia como del proveedor: lo que queda lo dice la tecla | Sí |
| `src/ui/red.ts` | Olvida lo medido y vuelve a mirar la red | Lo mismo, y la caja de la red de hoy (pagar con la cuenta, cargar saldo) no sale: la sesión propia sella con la llave, que paga el servicio | Arreglado (la caja) |
| `src/ui/draw.ts` | Termina de grabar con la cuenta que selló | Lo mismo, con la clave de la persona | Sí |
| `src/ui/anchor.ts` | Corta lo que esperaba la cuenta anterior | Lo mismo | Sí |
| `src/ui/cuenta-lista.ts` y `src/ui/cuenta-lista-flujo.ts` | El paso de la cuenta se cierra al cambiar la sesión | Lo mismo. Con la sesión propia el paso no se abre al sellar (`cuenta-al-sorteo.ts`) | Sí |
| `src/ui/pagos-resultado.ts` | Pagar premio con la cuenta | Ver Pagar premios | Arreglado si la cuenta del proveedor quedó guardada. Si no, límite vigente |
| `src/ui/campana-arranque.ts` (quien ganó, `?premio=1`) | Abre Tus dólares con la cuenta que ganó | El premio llega a la cuenta del proveedor: una línea lo dice, con Elegir mi cuenta de Google. Al llegar esa cuenta se abre, como siempre. Si después vuelve la sesión propia, el permiso sigue siendo de esa cuenta (`src/ui/premio-entrada.ts`) | Arreglado |
| `src/ui/campana-sala.ts`, `campana-pendiente.ts` | La sala de la campaña con la cuenta | No cambian: con la sesión propia, la lista de la campaña no llega a sellarse con la llave. `src/ui/freeze.ts` corta antes y escribe junto a la tecla Esta lista es de una campaña y se sella con tu cuenta de Google, y la tecla dice Elegir tu cuenta para sellar esta lista, que lleva a la cuenta del proveedor con la ventana de Otra forma de sellar antes | Límite vigente |
| `src/ui/campana-pasar-real.ts` (`cuenta`) | La dirección de la sesión, que se compara con la cuenta que la campaña nombra para sellar | Da la clave `tk:`, que nunca es esa cuenta: la sala dice que la lista se sella con la cuenta que termina en las cuatro letras de la campaña, y suelta el cuadro. Es verdad: esa lista se sella con la cuenta del proveedor | Límite vigente |
| `src/ui/campana-resultado-real.ts` (`billeteraPendiente`) | Espera a que la cuenta que selló vuelva a estar abierta | Sin billetera espera hasta 12 s y después muestra el aviso de otra billetera: el resultado de la campaña se maneja con la cuenta del proveedor que la selló | Límite vigente |
| `src/ui/equipos-sala.ts` | La sala de equipos con la cuenta del evento o la de Google | Entrar y Dar cupones llevan directo a las billeteras (la lista con Varial), sin otra ventana de Google, y con la sesión propia se ven Entrar con Varial y Armar en Prueba antes de abrir el registro (#680) | Arreglado |

## Lo que usa la dirección para leer o escribir

| Lugar | Apagada | Con la sesión propia | Hoy |
| --- | --- | --- | --- |
| Mis sorteos (`src/ui/history.ts`) | Las filas de la cuenta y lo que trae la cadena | Las filas de la persona y las de sus cuentas de antes, sin moverlas. A la cadena se le pregunta también por ellas | Sí |
| Mis sorteos mientras se pregunta otra vez | No aplica | Lo que la cadena ya había traído sigue a la vista hasta que llega lo nuevo | Arreglado |
| Borrar de este navegador | Borra las filas de la cuenta | Borra las de la persona. Las de sus cuentas de antes quedan a nombre de esa cuenta, para la vuelta atrás, y dejan de verse con la sesión propia, también las que el estado dice después (`src/ingreso/borrado.ts`) | Arreglado |
| Mis sorteos con la cuenta del proveedor a la que se siguió | Lo de esa cuenta | También lo sellado con la sesión propia, que es de la misma persona. Con cualquier otra cuenta, no | Arreglado |
| Retomar un sorteo sellado con una cuenta de antes (`remember` de `src/ui/history.ts`) | No aplica | Lo que se anota al sortearlo completa la fila de esa cuenta de antes, que sigue a su nombre: no aparece otra fila ni la vieja queda para retomar. Si esa fila es de antes de su último Borrar, no se completa (quedaría oculta): el sorteo se anota a nombre de la sesión | Arreglado |
| Los eventos guardados en Mis sorteos (`eventosConLosDeAntes` de `src/ui/history.ts`) | Los eventos de la cuenta | Los de la persona, los de sus cuentas de antes (menos los de antes de su último Borrar) y, con la cuenta del proveedor a la que se siguió, los de la sesión propia | Arreglado |
| Guardarlo ahora de un sorteo de una cuenta de antes (`grabarLoQueFalta` de `src/ui/history.ts`) | Otra cuenta: la nota dice que lo guarda la cuenta que lo selló | Si se selló con la llave, lo graba el servicio, que la reconoce como suya, y Mis sorteos se vuelve a pintar con la sesión de ahora. Si se selló con la cuenta del proveedor, la nota Este sorteo se termina de guardar con tu cuenta de siempre, con Elegir mi cuenta de siempre (`ofrecerLaCuentaDeAntes`), que abre la ventana de siempre con todas sus formas | Límite vigente (el de la cuenta del proveedor) |
| Descargar la lista (CSV) | Lo de la cuenta | Lo que muestra Mis sorteos | Sí |
| Elegir mi cuenta de siempre (Mis sorteos y Tu cuenta) | No existe | La ventana de siempre con todas sus formas: esa cuenta pudo ser de Google o de correo | Arreglado |
| La llave de este aparato (`src/ui/llave-sello.ts`, `src/llave/dueno.ts`) | Marcada a nombre de la cuenta | A nombre de la persona, y la de su cuenta de antes sigue siendo suya (`src/ingreso/las-de-antes.ts`) | Sí |
| Preparar con la sesión recién hecha (`src/llave/aparato.ts`) | Con el token de Google | Sin token y con la sesión. Si el primer pedido no llegó, se repite con la misma sesión, y recién si el servicio no la acepta pide Google | Arreglado (el reintento) |
| Lo sin resolver, Ahora no y Mis cuentas (`src/llave/sin-resolver.ts`) | Filas por cuenta, hasta 12 personas | Filas de la persona, que leen también las de sus cuentas de antes sin reescribirlas. Esas filas no le quitan el lugar a otras personas del navegador | Arreglado (el tope) |
| La ventana de Otra forma de sellar (`src/ingreso/ventana.ts`, #694) | No existe | Un solo texto con el nombre del proveedor. Si el aparato puede guardar la llave, la principal es Preparar este celular (o esta compu) y Seguir con Pollar va segunda. Si no puede, si se llegó por Sellar de otra forma después de un fallo o si la lista es de una campaña, la principal es Seguir con Pollar. Ahora no en Preparar no la abre (#792) | Sí |
| El descanso de la pantalla de preparar (`anotarDescanso` de `src/llave/sin-resolver.ts`, #694) | No aplica | Cerrar la pantalla de preparar después de cualquier falla deja una marca de la persona en el almacén de la pestaña y, por 6 horas, en el del navegador (#737), no los 30 días de Ahora no: la pantalla no se abre sola otra vez y la tecla sigue ofreciendo Preparar | Sí |
| Preparar el aparato a quien entró con la cuenta del proveedor (`ofrecerConCalma`) | En el toque | Con la página quieta y nunca con la portada a la vista: se ofrece al abrir la herramienta | Arreglado (la portada) |
| Preparar al volver de Google | No aplica | Enseguida si el aparato no tiene ninguna cuenta guardada ni una creación a medias (no hay nada de antes que reconocer). Si tiene alguna, espera con tope la lectura del estado. Si tarda, la tecla pasa a Probar de nuevo (su toque pide otra lectura sin esperar a la que tarda) y una línea junto a ella dice que también puede armar la lista | Arreglado |
| La tecla de sellar (`src/ingreso/tecla.ts`, `src/ingreso/momento.ts`) | Sellar | Dice antes del toque lo que su toque hace: Entrar para sellar, Preparar este celular, Elegir tu cuenta para sellar, Elegir tu cuenta para sellar esta lista (una campaña), Recibir mis sorteos del mes o Sumar sorteos | Arreglado (los textos) |
| El freno de sellar con la sesión propia (`src/ui/freeze.ts`) | No aplica | Sella solo con la llave de este aparato y corta antes del camino del proveedor: la clave `tk:` nunca se usa como quien organiza en el contrato. Una lista de campaña corta con su línea | Sí |
| La demo, el ensayo y el stand (`src/ensayo-modo.ts`, `src/ui/ensayo.ts`, `src/ui/stand.ts`) | No graban nada | Igual: la tecla es la de siempre y miran solo si hay alguien adentro, que con la sesión propia es el camino de siempre | Sí |
| Las compuertas del acceso (`src/ui/sin-sorteos.ts`) | Antes de firmar con la cuenta del proveedor | No corren: la sesión propia sella con la llave antes de llegar a ellas, y lo que falta lo dice la tecla | Sí |
| Sortear pagando con mi cuenta (`src/ui/sortear-propio.ts`) | Si la cuenta tiene saldo | No se ofrece: la sesión propia no tiene billetera ni saldo. Se corta antes de preguntar nada, así su clave no sale de la página | Arreglado (antes se sostenía porque el saldo de la clave no se podía leer) |
| Monedas del primer sorteo (`src/stellar/monedas-eventos.ts`, detrás de `VITE_MONEDAS`, apagada en producción) | Se acreditan a la cuenta | La clave no es una cuenta: se acreditan a su primera cuenta de antes, una sola. Sin cuenta de antes no se manda nada | Arreglado con cuenta de antes. Sin ella, límite vigente |
| Mis sorteos de quien no tiene ninguna cuenta (`sellosDeLaPersona` de `src/ui/llave-historia.ts`) | `sealsOfAccount` con la cuenta | Sin cuentas de antes ni cuentas de sellar no se recorre la cadena: la clave `tk:` nunca organiza un sello | Arreglado |
| Páginas de lectura (`src/pagina.ts`) | La cabecera dice Mi cuenta con la sesión guardada | Lo mismo con la sesión propia, y el botón del final dice Entrar y sortear gratis, sin la G | Arreglado (el botón) |

## Grabar el sorteo, el paso de Sortear

Una lista sellada con la llave se termina de grabar después del show. Con la cuenta del proveedor la graba solo el servicio, para no pedirle a esa cuenta una firma que paga Tinkazo. La sesión propia no tiene billetera: si estos lugares no la reconocieran, seguirían por el camino de siempre, que necesita una cuenta que firme, y el sorteo quedaría sin grabar.

| Lugar | Apagada | Con la sesión propia | Hoy |
| --- | --- | --- | --- |
| Quién graba una lista de la llave (`src/ui/llave-grabar.ts`, `loGrabaSoloElServicio` y `grabarConLlave`) | El servicio, si quien está adentro es la cuenta del proveedor | El servicio, nunca el camino de siempre | Arreglado |
| Un sorteo retomado sin nada en el navegador (`src/ui/grabar-sorteo.ts`, `faltaSaberQuienSello`) | Se le pregunta a la cadena quién lo selló, con la cuenta del proveedor | Lo mismo: se le pregunta a la cadena, y si es de la llave lo graba el servicio | Arreglado |
| El sorteo de la lista por el servicio (`src/ui/sorteo-del-servicio.ts`, `loTomaElServicio`) | Lo manda el servicio con la cuenta del proveedor | Lo mismo: la sesión propia cuenta como una cuenta que no firma | Arreglado |
| El sorteo retomado en la pantalla del sorteo (`src/ui/draw.ts`, `loGrabaElServicio`) | Pregunta a la cadena si la lista es de la llave, con la cuenta del proveedor | Lo mismo con la sesión propia | Arreglado |

Lo reconocen con `src/ui/sesion-sin-billetera.ts`: quien está adentro es la sesión propia y no hay ninguna billetera. Lo prueban `src/ui/draw-grabar-con-llave.test.ts`, `src/ui/draw-llave.test.ts` y `src/ui/sorteo-del-servicio-condicion.test.ts`.

## Otros lugares que miran la cuenta

| Lugar | Apagada | Con la sesión propia | Hoy |
| --- | --- | --- | --- |
| Cambiar de modo (`src/ui/modo-ui.ts`, `cuentaParaElModo`) | La cuenta del proveedor es una cuenta del sitio: cada modo retoma la suya, y la hoja lo avisa | La sesión propia también es una cuenta del sitio, con el mismo aviso. Antes se tomaba como si no hubiera nadie adentro | Arreglado |
| La franja de quien siguió sin cuenta (`src/ui/wallet-ui.ts`, solo en la red de prueba con su plan B) | Abre la ventana de entrar | Abre la ventana de entrar, con el Google de Tinkazo | Arreglado |
| Recibir mis sorteos del mes desde la tecla (`src/ingreso/entrada.ts`) | Abre su pantalla | La tecla espera y lo dice, no pide dos veces, y al volver una línea junto a ella dice cómo salió | Arreglado |
| La sesión que el servicio da por terminada (`src/ingreso/entrada.ts`) | No aplica | Sale, y una línea junto a la tecla dice por qué | Arreglado |

## Lo que necesita la cuenta del proveedor (el paso siguiente)

Con la sesión propia no hay billetera. Estos lugares la necesitan y siguen con la cuenta del proveedor: está decidido que el proveedor queda para la plata y para los aparatos que no pueden guardar la llave. Ninguno es un callejón: cada uno dice dónde está y lleva con un botón.

| Lugar | Lo que ve la persona con la sesión propia |
| --- | --- |
| Tus dólares (`src/ui/saldo.ts`, `src/ui/mandar-usdc.ts`) | En Tu cuenta, la puerta Mis dólares, con Entrar con Google |
| Pagar premios (`src/ui/pagos-resultado.ts`, `src/ui/pagar-premio.ts`, `src/ui/cuenta-que-paga.ts`) | Si la cuenta de Google del proveedor quedó guardada en el navegador y es una de sus cuentas de antes, cada fila trae Pagar premio, como antes: el toque la retoma sin ninguna ventana y abre el pago ahí mismo. Pagado el premio, o cerrado el pago sin pagar, la página vuelve sola a la sesión propia de la misma persona, nunca con un sorteo en marcha, y un pago que se está mandando o en duda sigue con la cuenta del proveedor hasta saber si salió (#647). Si la cuenta tarda más de ocho segundos, la fila lo dice, con Probar de nuevo y Elegir mi cuenta de Google. Si no quedó guardada, o es de otra persona, la fila o el panel dicen El premio se paga desde tu cuenta de Google, con Elegir mi cuenta de Google (`docs/operacion.md`) |
| Campañas de empresa (`src/ui/campana-*.ts`, `src/campana/en-curso.ts`) | La tecla dice Elegir tu cuenta para sellar esta lista. Su toque abre Otra forma de sellar, con Seguir con Pollar como principal y sin Preparar, porque la llave no sella esas listas (#694). La línea de junto a la tecla la escribe `src/ui/freeze.ts`. El panel de la campaña ofrece entrar con Google, que va a esa cuenta |
| Quien ganó un premio | La línea Tu premio llega a tu cuenta de Google, con Elegir mi cuenta de Google |
| Monedas | Van a su primera cuenta de antes. Quien no tiene ninguna no las recibe y no se dice nada (`src/stellar/monedas-eventos.ts` sale sin avisar). Es la excepción a la línea con su botón, porque la bandera está apagada en producción |

## Quién lee la billetera (`activeWallet()`) y qué hace sin ella

Con la sesión propia no hay billetera (`activeWallet()` da null), y por diseño todo lo que firma o paga con ella no corre. Cada familia, con lo que hace:

| Lugar | Sin billetera |
| --- | --- |
| El cliente del contrato y el sello de siempre (`getClient` de `src/stellar/contract.ts`, `src/ui/anchor.ts`) | No llega a correr: la sesión propia sella con la llave y `src/ui/freeze.ts` corta antes del camino de siempre |
| Mandar con el kit (`src/ui/envio-sdk.ts`) y mandar dólares (`src/ui/mandar-usdc.ts`) | No se ofrecen: Tus dólares se manejan desde la cuenta de Google del proveedor |
| El aviso de que no se cobró (`frenarSinElPaso` de `src/ui/aviso-no-cargo.ts`) | Sin billetera no frena. Es del camino de la cuenta del proveedor, al que la sesión propia no llega |
| El detalle de un error (`src/ui/detalle-error.ts`) | Anota sin-cuenta como tipo de cuenta, sin decir cuál |
| El cobro por uso (`esCuentaDePollar` y `redPrincipalConPollar` de `src/stellar/cobro-oficial.ts`) | Dan falso: el cobro y sus compuertas no corren, porque lo que queda lo cuenta el servicio de la llave y lo dice la tecla. Donde se leen: la puerta del premio antes de sellar (`frenarPorElPremio` de `src/ui/freeze.ts`) no sale, la caja de la red (`src/ui/red.ts`) tampoco, Sortear pagando con mi cuenta (`src/ui/sortear-propio.ts`) no se ofrece, y quien graba (`src/ui/llave-grabar.ts`, `src/ui/grabar-sorteo.ts` y `src/ui/sorteo-del-servicio.ts`) reconoce antes a la sesión propia: ver Grabar el sorteo |
| Las campañas (`src/ui/campana-comision-real.ts`, `src/ui/campana-mandar-real.ts`, `src/campana/en-curso.ts`) | Piden la cuenta del proveedor: ver Campañas de empresa |
| La sala de equipos (`src/ui/equipos-sala.ts`) | Abrir sin cuenta, Dar cupones y Entrar con la cuenta del evento abren las billeteras, sin la cuenta del proveedor (#680) |
| Pagar un premio (`billeteraActiva` de `src/ui/pagar-premio.ts`) | No llega a correr sin billetera: el panel de la sesión propia retoma antes la cuenta del proveedor o dice cómo seguir |

## Lo que queda abierto

- **Quien ganó un premio y vuelve pasada la media hora** (o en otra pestaña) ya no entra por la cuenta del proveedor, que es la que recibe el premio: entra con la sesión propia y la línea Tu premio llega a tu cuenta de Google le ofrece abrirla. Saber que tiene un premio por cobrar pide leer la red: es para el paso siguiente.
- **En el navegador de una app**, la ventana ofrece Abrir en el navegador (un enlace de Android hacia Chrome, Safari en iPhone donde se sabe que anda, o el compartir del teléfono), y enseguida Con mi correo. Copiar el enlace queda de respaldo si la página sigue a la vista o si el navegador de la app la vuelve a cargar en vez de abrir el otro. Falta probarlo en aparatos de verdad, app por app. El registro de equipos ya lo lleva. La página de pruebas de la llave todavía ofrece Probar acá y Copiar el enlace.
- **Los toques de la primera vez.** Son 6 toques y 2 desbloqueos (contados a mano en `src/ingreso/toques.ts`), y la meta es 5: sobra uno, y lo sigue #639. Falta que el primer toque ya sea el botón de Google, sin la ventana en el medio. Hay dos caminos, los dos para un cambio aparte: dibujar el botón de Google en la portada y en la tecla (pide traer el desafío del servicio con la portada quieta, para cada persona que la abre) o un botón propio que entre a Google por redirección (pide una llave secreta nueva en el servicio). En un aparato que no guarda la llave son 7, con meta de 6 (`src/ingreso/toques.ts`).
- **Con la cuenta lista, una vez por mes** hay un toque más: si los sorteos que quedan no alcanzan y los del mes están para pedir, la tecla dice Recibir mis sorteos del mes antes de Sellar (`CON_LOS_DEL_MES_POR_PEDIR`, 3 toques). Pedirlos solos al abrir la herramienta dejaría el camino de siempre en 2: es para un cambio aparte.
- ~~**Una llave perdida** se avisa recién después de la huella: es #608.~~ Arreglado: se dice al abrir la herramienta, junto a la tecla, y la tecla ofrece prepararlo otra vez. Si la marcan entre esa lectura y el toque, el motivo va en una línea arriba de la tecla, sin una pantalla encima.
- **Lo que el toque necesita** se baja con la página quieta: lo sigue #576.
