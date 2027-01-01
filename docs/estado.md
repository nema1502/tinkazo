# Qué está andando hoy

[In English](status.en.md)

Comprobado el 25 de diciembre de 2026. Lo que el sitio tiene prendido es público, en [tinkazo.app/banderas.json](https://tinkazo.app/banderas.json).

<img src="capturas/readme/hero-es.webp" alt="La portada en el modo Oficial: Sorteos que cualquiera puede comprobar, un grupo de muñecos de vinilo sobre el botón para entrar y sortear gratis, un botón para empresas y una carrera de llamas detrás" width="860">

## Dos modos

El sitio abre en el modo **Oficial**, que sella en la red principal de Stellar, para los sorteos que cuentan. El modo **Prueba**, que se elige en la cabecera o con `?red=prueba`, usa la red de prueba de Stellar. Funciona igual y cada sorteo se puede comprobar, pero Stellar borra esa red cada tanto.

<img src="capturas/readme/modo-hoja-es.webp" alt="La ventana Oficial o Prueba sobre la herramienta: Oficial queda guardado y cualquiera lo comprueba, y Prueba se borra cada tanto" width="392">

## Lo que anda para todos

| Pieza | Qué hace |
|---|---|
| La herramienta para sortear | Elegís un juego de fondo, sumás los premios y la gente, y cada persona tiene su propio personaje. En español y en inglés, en claro y en oscuro. La portada está también en portugués |
| Traer la lista | Pegás los nombres o soltás el archivo de invitados de Luma o de Excel. Con Luma te propone a quienes hicieron check-in, dice quién queda afuera y por qué, y deja marcar a alguien que vino y nunca le hicieron check-in. El archivo no sale del navegador, y al sorteo entran solo los nombres |
| Mostrar la lista antes | La lista va a la pantalla grande con los repetidos marcados y un QR, para que cada quien se busque antes de sellar |
| Sellar con tu propio aparato | Quien organiza entra con Google, prepara su celular o su compu una vez y sella con lo mismo con que lo desbloquea: su huella, su cara o su PIN. [Qué no cubre](amenazas.md) |
| Premios, turnos y Amigo secreto | Se sellan igual. En el Amigo secreto cada persona recibe un enlace que dice solo a quién le regala, y el comprobante entero queda con quien organiza |
| Ocho juegos | Muestran el resultado y no deciden nada. [Cómo es cada uno](juegos.md) |
| Seguirlo desde el celular | Con un solo QR cualquiera sigue los sorteos de la noche, a la par de la sala. La página de la sala tiene que quedar abierta |
| Comprobar un sorteo | El enlace rehace el sorteo en el navegador. Verde quiere decir que el contrato confirma la lista. Amarillo, que hay algo para mirar, por ejemplo que el sorteo no quedó en Stellar. Rojo, que algo no coincide, y dice qué |
| Comprobar un evento entero | Un solo enlace junta sus sorteos en una página y dice si falta alguno. [Cómo funciona](evento.md) |
| Enlaces con nombre | Una noche en vivo o la página de un evento pueden tener una dirección corta, `tinkazo.app/<nombre>`. La dirección dura 30 días desde la última visita, y [algunas copias quedan más tiempo](privacidad.md#en-nuestros-servicios). Un nombre fácil se adivina: para una lista que no puede ver cualquiera, va el QR o el enlace entero |
| Campañas de empresa | Para una empresa que sortea con su marca, con un premio que entrega en mano o en dólares digitales (USDC). La gente se anota desde el celular con Google, la lista se sella como cualquier otra y la empresa paga un precio fijo antes de abrir la inscripción. Mandar cada premio en dólares cuesta aparte |
| Pagar un premio | Cuando quien ganó tiene una cuenta de Stellar, quien organiza le paga desde la suya, y el resultado muestra si se pagó. [Cómo funcionan los premios](premios.md) |
| Guía para organizar | [Una página para meetups](https://tinkazo.app/sorteo-para-meetup.html), con tarjetas para imprimir y dejar en las mesas |

<img src="capturas/readme/importar-es.webp" alt="La ventana de importar con un archivo de ejemplo de 18 filas. Están marcados los 11 que vinieron, cada uno con su personaje y la hora en que llegó. Al costado se puede elegir a los 14 aprobados o a todos" width="860">

La ventana de importar, con un archivo de ejemplo de 18 filas y nombres inventados.

## Quién necesita una cuenta

Quien organiza entra con la suya. Para mirar, seguir y comprobar no hace falta. A quien participa se le pide entrar con Google en dos casos: para recibir el cupón de su equipo en un evento con cupones, y para anotarse en una campaña de empresa y recibir su premio.

## Los contratos

| Contrato | Dónde | Cómo está |
|---|---|---|
| Sorteos, versión 0.2.0 | [Red principal de Stellar](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K) | En vivo desde el 11 de noviembre de 2026. Hasta 300 ganadores por sorteo |
| Sorteos, para probar | [Red de prueba](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A) | Desde el 25 de octubre de 2026. Hasta 32 ganadores por sorteo |
| Eventos con muchos sorteos, versión 3 | [Red de prueba](https://stellar.expert/explorer/testnet/contract/CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW) | Desde el 22 de diciembre de 2026. No está en la red principal, y el sitio puede comprobar uno de esos eventos pero todavía no los hace. [El diseño](protocolo-v3.md) |

Ninguno tiene administrador, ni se puede actualizar, ni guarda plata. Una versión nueva es una dirección nueva, y todas están en [despliegues](deployments.md), con cómo comprobar que el código de la red es el de este repositorio.

Algunos nombres del primer contrato todavía dicen *raffle*, de antes de que el nombre se asentara. Son parte de una interfaz ya publicada, así que quedan. Tinkazo es para sorteos en los que participar es gratis, y los [términos](https://tinkazo.app/terminos.html) no permiten otros.

## Lo que anda solo en la red de prueba

- [El paquete para sortear desde un programa](../packages/sdk/README.es.md)
- [El servidor para asistentes](../packages/mcp/README.es.md)

Ninguno de los dos está todavía en npm.

## Los servicios detrás del sitio

El resultado no depende de un servidor nuestro: lo decide el contrato, y cualquiera puede terminar un sorteo sellado. Unos servicios chicos de Cloudflare hacen el resto.

- [workers/patrocinio](../workers/patrocinio/README.md) paga la comisión de la red y lleva los eventos que le quedan a cada cuenta
- [workers/sala](../workers/sala/README.md) atiende las campañas y el registro de equipos
- [workers/enlaces](../workers/enlaces/README.md) guarda los enlaces cortos, los que llevan nombre y la noche en vivo

Qué guarda cada uno está en [qué guardamos](privacidad.md).
