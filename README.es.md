<div align="center">

# Tinkazo 🦙

### Sorteos verificables para comunidades y promociones, sellados antes de que exista el azar y comprobados en Stellar.

[![Probalo](https://img.shields.io/badge/demo-tinkazo.app-e93d9c?style=flat-square)](https://tinkazo.app)
[![Contrato Soroban en mainnet](https://img.shields.io/badge/Soroban-en%20mainnet-7b61ff?style=flat-square)](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K)
[![Contrato Soroban en testnet](https://img.shields.io/badge/Soroban-testnet-9d8cff?style=flat-square)](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A)
[![CI](https://github.com/nema1502/tinkazo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/tinkazo/actions/workflows/ci.yml)
[![drand quicknet](https://img.shields.io/badge/azar-drand%20quicknet-14b8a6?style=flat-square)](https://drand.love)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-ffc629?style=flat-square)](LICENSE)

**[Probalo](https://tinkazo.app)**, [Cómo funciona](#cómo-funciona), [Comprobar un sorteo](#comprobar-un-sorteo), [Seguridad](#seguridad), [Qué está andando](#qué-está-andando-hoy), [Qué cuesta](#qué-cuesta), [Correr en local](#correr-en-local), [English](README.md)

<img src="docs/capturas/readme/hero-es.webp" alt="La portada de Tinkazo en modo Oficial: Sorteos que cualquiera puede comprobar, un grupo de muñecos sobre el botón para entrar y sortear gratis, y atrás una carrera de llamas en el altiplano" width="860">

</div>

---

Toda comunidad tiene algo que repartir: entradas, libros, licencias, becas, turnos para hablar, quién expone primero. Y cada vez alguien en la sala piensa que el organizador eligió a un amigo. Lo que se usa hoy es un `ALEATORIO()` en una planilla, una ruleta en una página web o "confíen en mí". Nada de eso se puede revisar después. Y quien gana casi nunca tiene cómo saber que la selección fue justa.

**Tinkazo hace que cualquiera pueda revisar el sorteo, desde su celular.** Quien organiza pega la lista, la lista se sella en Stellar, y el ganador sale de un número público que todavía no existía cuando se selló. Un contrato de Soroban verifica la firma de ese número dentro de la cadena. El resultado se cuenta en pantalla grande con un juego, y cualquiera rehace el sorteo entero en su navegador desde un enlace.

**El contrato está en la red principal de Stellar desde el 11 de noviembre de 2026**, en [`CANQLUVT…VL3K`](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K). El sitio publicado abre en el modo Oficial, sobre la red principal de Stellar, y el modo Prueba, sobre la red de prueba, se elige en la cabecera o con `?red=prueba`. En local, sin la variable `VITE_STELLAR_NETWORK`, abre en Prueba.

Los participantes no necesitan nada: ni billetera, ni cuenta, ni aplicación. Solo en dos casos se les pide entrar con Google. Uno es recibir el cupón de su equipo, en un evento con cupones, porque va a la cuenta de quien anotó al equipo. El otro es la campaña de una empresa: para anotarse, una sola vez por persona, y para recibir un premio en dólares digitales. Quien lo gana toca Recibir mi premio en su celular, su cuenta le llega sola a quien organiza, y quien organiza se lo manda.

El sorteo es por donde empieza. Para lo que existe Tinkazo es más amplio: que repartir entre la gente sea justo (un premio, un turno para exponer, una beca, un cupo en un viaje), y que cualquiera lo pueda comprobar desde su celular, sin saber que abajo hay una blockchain.

## Participar es gratis

Tinkazo decide quién se lleva algo que ya se está regalando. Nadie paga por participar:

- **Participar es gratis, siempre.** No hay entrada paga ni nada que comprar. Los [términos](https://tinkazo.app/terminos.html) prohíben usar Tinkazo para sorteos que cobren por participar.
- **Nadie pone plata.** El premio lo pone quien organiza o un patrocinador, nunca los participantes, así que nadie gana con la plata de otros participantes.
- **El contrato no guarda fondos.** Guarda la huella de la lista, los datos del sorteo y el resultado, nunca los nombres de la lista.
- **Tinkazo nunca toca lo que se reparte.** Lo entrega quien organiza, como siempre, y Tinkazo no se queda con ninguna parte. Una campaña de empresa con premios en dólares digitales (USDC) le paga a Tinkazo el costo del servicio desde la cuenta de la empresa, aparte de los premios y nunca de ellos ([Qué cuesta](#qué-cuesta)). Participar sigue gratis, y quien ganó recibe el premio entero ([docs/premios.md](docs/premios.md)).
- **Recibir un premio es gratis.** También si llega a una cuenta de Google de Tinkazo. Quien lo recibe paga solo si después lo retira a otra cuenta ([Qué cuesta](#qué-cuesta)).

Entrar a un sorteo es gratis, siempre, sin nada que comprar. El marco legal, país por país, está en [docs/legal.md](docs/legal.md). Algunos identificadores del contrato todavía dicen *raffle* (`tinkazo-raffle`, `raffle_id`), de antes de que el nombre se asentara. Son parte de la interfaz del contrato desplegado, así que quedan como están.

## Cómo funciona

```mermaid
sequenceDiagram
    autonumber
    participant O as Quien organiza (navegador)
    participant C as tinkazo-raffle (Soroban)
    participant D as drand quicknet
    participant A as Cualquiera
    O->>O: lista canónica, y de ahí su huella SHA-256
    O->>C: seal(huella, cantidad, ganadores, ronda R)
    Note over C: R tiene que estar al menos 30 s en el futuro:<br/>la semilla todavía no existe
    D-->>A: se publica la ronda R con su firma BLS12-381
    A->>C: draw(id, firma), sin pedir permiso
    C->>C: verifica la firma en la cadena (CAP-0059)<br/>semilla = SHA-256(firma), y de ahí los ganadores
    A->>A: abre el comprobante, rehace el sorteo y recibe el veredicto
```

1. **Sellar.** La lista se normaliza y se resume con SHA-256. El contrato anota, entre otras cosas, la huella, la cantidad de personas, cuántos ganan y una ronda **futura** de drand, y rechaza una ronda a menos de treinta segundos.
2. **Esperar el número.** [drand](https://drand.love) quicknet, el faro público de aleatoriedad de la League of Entropy (Cloudflare, Protocol Labs, la EPFL y otros), publica una ronda firmada cada tres segundos. Nadie, ni quien organiza ni Tinkazo, puede conocerla ni elegirla antes.
3. **Sortear.** `draw` verifica la firma BLS12-381 de la ronda **dentro del contrato**, deriva la semilla y elige a los ganadores de forma determinista. No le pide permiso a nadie: si quien organiza desaparece en medio del evento, cualquiera lo finaliza y el ganador es el mismo.
4. **El show.** Uno de ocho juegos a pantalla completa cuenta el resultado. Cuando arranca la animación, el ganador ya está fijado: el juego solo lo relata.
5. **Revisar.** El comprobante es un enlace. Quien lo abre ve a la página rehacer el sorteo desde cero y recibe un veredicto: verde si el contrato atestigua la lista, amarillo si el sorteo no se ancló, rojo con el motivo si algo no cuadra. Si sorteaste varias veces en el mismo evento, el [enlace de evento](docs/evento.md) junta esos sorteos en una sola página y dice si falta alguno.

La selección completa es una especificación normativa, el [protocolo v2](docs/protocolo.md), con vectores de prueba que comparten el contrato en Rust y el cliente en TypeScript ([docs/vectors.json](docs/vectors.json)). Cualquiera puede reimplementarlo y llegar a los mismos ganadores.

## Comprobar un sorteo

- **Con el comprobante.** Cada sorteo termina con un enlace a la página de verificación. Al abrirlo, el navegador rehace el sorteo desde cero y da el veredicto. Comprobar es gratis y no pide cuenta.
- **Una noche entera, en una sola página.** Quien hizo varios sorteos en un evento los manda en un solo enlace. La página los rehace uno por uno y da un solo veredicto. También busca en la red los otros sellos que hizo esa cuenta esa noche: si falta un sorteo lo dice, con su número y su hora, y el veredicto queda en amarillo ([docs/evento.md](docs/evento.md)).
- **Sin Tinkazo.** El sello y el resultado son públicos en stellar.expert, la ronda está en la API pública de drand y la selección, en el [protocolo](docs/protocolo.md). El sitio explica cómo juntarlos [sin pasar por Tinkazo](https://tinkazo.app/como-funciona.html#sin-nosotros).
- **Por los archivos de historial.** `node scripts/verificar-archivo.mjs <red> <hash de la transacción>` lee los archivos públicos de historial de Stellar de varias organizaciones y confirma que una transacción de sello o de sorteo estuvo en un ledger y a qué hora cerró. Verde solo si dos organizaciones devuelven la misma cabecera de ledger ([protocolo §7.2](docs/protocolo.md)).

<div align="center">
<img src="docs/capturas/readme/resultado-celular-es.webp" alt="El resultado de un sorteo en un celular: quien ganó levanta su libro en el podio, con el resto de la lista atrás. Abajo, la tarjeta con su nombre y el botón Compartir" width="250">
<img src="docs/capturas/readme/verificar-es.webp" alt="La página de verificación: un sorteo de ejemplo del modo Prueba rehecho en el navegador, con quien ganó y su personaje, el veredicto de que cuadra y está en Stellar, y tres comprobaciones en verde" width="560">
</div>

## Por qué Stellar

- **Verificar azar público en la cadena acá es barato.** Las funciones nativas de BLS12-381 ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md)) dejan que el contrato compruebe la firma de drand por su cuenta. La verificación en sí cuesta **0,003 XLM** (medido en testnet el 16 de septiembre de 2026). El resto de lo que cuesta un sorteo es renta de almacenamiento, que la red fija y ya cambió más de una vez ([historial con fechas](docs/deployments.md)). En mainnet, la mediana de los sorteos ya medidos es de 0,148 XLM cada uno ([qué cuesta](#qué-cuesta)).
- **Sin oráculo que operar.** La prueba es la firma del propio drand, verificable contra su clave pública dentro de años. No hay nodo que mantener vivo ni operador en quien confiar.
- **Inmutable y sin custodia.** El contrato no tiene administrador ni forma de actualizarse, y no guarda fondos. Una versión nueva es una dirección nueva: mainnet corre la versión 0.2.0 en su propia dirección, y cada despliegue está anotado en [docs/deployments.md](docs/deployments.md).
- **Entrar funciona en un meetup.** En el modo Oficial, quien organiza entra con Google y prepara su aparato una sola vez. Desde ahí sella con lo mismo con que lo desbloquea: su huella, su cara o su PIN. Puede organizar 5 eventos gratis cada mes, mientras haya lugar, y Tinkazo cubre la comisión de la red mientras le queden eventos ([qué cuesta](#qué-cuesta)). Quien entra con su propia billetera paga de ahí la comisión de la red, que es de centavos. En el modo Prueba, quien organiza entra con Google mediante Pollar, que guarda la llave de su cuenta, con Varial (antes Freighter), o con una cuenta de prueba que el navegador crea y fondea, y Tinkazo cubre la comisión de la red. La cuenta de prueba solo funciona en el modo Prueba. Para participar nadie necesita una billetera.

## Qué está andando hoy

**Dos modos.** El sitio publicado abre en el modo **Oficial**, que sella en la red principal de Stellar, para los sorteos que cuentan. El modo **Prueba**, que se elige en la cabecera o con `?red=prueba`, usa la red de prueba de Stellar: funciona igual y cada sorteo se puede comprobar, pero Stellar borra esa red cada tanto. En local, sin la variable `VITE_STELLAR_NETWORK`, el sitio abre en Prueba, y un enlace con `?red=oficial` abre directo en Oficial.

<div align="center">
<img src="docs/capturas/readme/modo-hoja-es.webp" alt="La ventana Oficial o Prueba, abierta sobre la herramienta con la carrera de llamas atrás: Oficial queda guardado y cualquiera lo comprueba, y Prueba se borra cada tanto" width="392">
</div>

| Pieza | Estado | Evidencia |
|---|---|---|
| Contrato Soroban `tinkazo-raffle` en mainnet | Desplegado el 11 de noviembre de 2026, versión 0.2.0, hasta 300 ganadores por sorteo | [`CANQLUVT…VL3K`](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K), el WASM de 11.737 bytes del release `v0.2.0` que compila GitHub Actions ([cómo comprobar la compilación](docs/deployments.md#verificar-la-compilación)) |
| Contrato Soroban en testnet | Desplegado el 25 de octubre de 2026, hasta 32 ganadores por sorteo. Stellar borra testnet entera cada tanto | [`CDNWNY26…YV3A`](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A), WASM de 11.687 bytes |
| Sitio | En producción | [tinkazo.app](https://tinkazo.app), modos Prueba y Oficial, español e inglés, con la portada también en portugués, tema claro y oscuro. El resultado no depende de un servidor nuestro: lo decide el contrato y cualquiera puede finalizar un sorteo. Unos Workers chicos de Cloudflare cubren la comisión de la red y llevan los eventos que le quedan a cada cuenta ([workers/patrocinio](workers/patrocinio/README.md)), atienden las campañas de empresa y el registro de equipos ([workers/sala](workers/sala/README.md)) y guardan los enlaces cortos, los que llevan nombre y la noche en vivo ([workers/enlaces](workers/enlaces/README.md)) |
| La herramienta para sortear | En producción | Un lugar con gente en vez de un formulario: el juego elegido es el fondo, en 3D, y se cambia con las flechas o tocando su nombre. Adelante están los premios y la gente de la lista, cada quien con su personaje ([docs/ux.md](docs/ux.md)) |
| Eventos gratis para quien organiza | En producción | Quien organiza y entra con Google puede organizar 5 eventos gratis cada mes, con todos sus premios, mientras haya lugar, y más con un cupón. Un evento es todo lo que sortea en las 12 horas desde su primer sello ([Qué cuesta](#qué-cuesta)). Tinkazo cubre la comisión de la red mientras le queden eventos ([precios](https://tinkazo.app/precios.html)) |
| Sellar con el celular o la compu | En producción | En el modo Oficial, quien organiza entra con Google, prepara su aparato una vez y sella con su desbloqueo (una passkey), sin activar la cuenta de siempre. Recibe sus eventos gratis al prepararlo y pide los de cada mes con un botón, por ese camino y nunca también por la cuenta de siempre. Los [términos](https://tinkazo.app/terminos.html#sellar-con-tu-aparato) dicen qué se guarda, y [docs/amenazas.md](docs/amenazas.md), qué no cubre. Los participantes siguen sin necesitar nada |
| Modos del sorteo | En producción | Premios, orden de turnos (toda la lista, en orden) y Amigo secreto, que se sellan igual. En el Amigo secreto cada persona recibe un enlace propio que dice solo a quién le regala, y el comprobante entero queda con quien organiza |
| Campañas de empresa | En producción | Una empresa reparte premios en dólares digitales desde [tinkazo.app/crear-campana.html](https://tinkazo.app/crear-campana.html). La gente se anota desde el celular con Google, la lista se sella como cualquier otra y la empresa paga el costo del servicio antes de abrir la inscripción ([Qué cuesta](#qué-cuesta)) |
| Pagar un premio en dólares digitales | En producción | Cuando quien ganó es una cuenta de Stellar, quien organiza le paga desde su propia cuenta, y la pantalla del resultado y el comprobante le muestran a cualquiera si se pagó ([docs/premios.md](docs/premios.md)) |
| Importar de Luma | En producción | Se suelta el export de invitados y se elige quién entra: los que hicieron check-in, los aprobados o a mano |
| Página de verificación | En producción | Rehace cualquier sorteo en el navegador desde su comprobante, y todos los de una noche desde un solo enlace ([Comprobar un sorteo](#comprobar-un-sorteo)) |
| La noche en vivo, en el celular | En producción | Un solo QR deja seguir todos los sorteos de una noche desde el celular, a la par de la sala ([El show](#el-show)) |
| Enlaces con nombre | En producción | La noche en vivo y la página de un evento pueden tener una dirección corta, `tinkazo.app/<nombre>`, que se dicta o se escribe a mano. Dura 30 días desde la última vez que alguien entró. El servicio que la guarda no sabe qué nombre es, pero un nombre fácil se adivina: para una lista que no puede ver cualquiera va el QR o el enlace entero ([workers/enlaces](workers/enlaces/README.md#los-nombres)) |
| Guía para organizar | En producción | [tinkazo.app/sorteo-para-meetup.html](https://tinkazo.app/sorteo-para-meetup.html), en español y en inglés, con tarjetas para imprimir y dejar en las mesas ([docs/kit-organizador.md](docs/kit-organizador.md)) |
| Ocho juegos de estadio | En producción | Deterministas: la misma ronda cuenta la misma historia en cualquier equipo, en 3D en todo aparato con WebGL |
| Protocolo v2 | Especificado | [docs/protocolo.md](docs/protocolo.md) y vectores que las dos implementaciones tienen que pasar |
| Protocolo v3 | Contrato en testnet desde el 22 de diciembre de 2026, sin desplegar en la red principal. El sitio puede comprobar un evento de la v3, y todavía no hace ninguno: [`CAYUHUWW…FZDW`](https://stellar.expert/explorer/testnet/contract/CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW) | Eventos con tandas de sorteos a pedido: [docs/protocolo-v3.md](docs/protocolo-v3.md), vectores compartidos en [docs/vectors-v3.json](docs/vectors-v3.json), una referencia en TypeScript y el contrato en `contracts/raffle-v3`. Todo lo sellado con la v2 se sigue comprobando con la v2 |
| Controles de calidad | Tests en la CI, auditores antes de la revisión | La CI corre más de 41.000 tests del sitio, sus servicios y sus herramientas, y más de 180 de los contratos, con rondas reales de quicknet entre ellos. Los 33 auditores de [`scripts/`](scripts) (abajo) revisan el sitio y sus juegos |

Probado con mil participantes (el 22 de septiembre, con el motor anterior): el sorteo andaba a sesenta cuadros por segundo y se anclaba igual. Los juegos de hoy están pensados para hasta doscientas personas en pantalla.

**Quién estaba de verdad en la sala.** En el primer export real de Luma que probamos se habían inscrito 67 personas e hicieron check-in 35. Sortear con el export entero le daba a gente que no estaba la mitad de los lugares del sorteo. La ventana de importar propone a los que hicieron check-in, dice quién queda afuera y por qué (no vino, pendiente, invitado, rechazado) y deja marcar a alguien que vino y nunca le hicieron check-in. El archivo no sale del navegador, y al sorteo entran solo los nombres.

<div align="center">
<img src="docs/capturas/readme/importar-es.webp" alt="La ventana de importar: un export de Luma con 18 filas y marcados los 11 que vinieron, cada quien con su personaje y la hora en que llegó. Al costado se puede elegir a los 14 aprobados o a todos" width="860">
<br><sub>La ventana con un export de ejemplo de 18 filas.</sub>
</div>

## El show

La justicia es matemática. El show es lo que hace que a la sala le importe. Ocho juegos, casi todos de la cultura boliviana y latinoamericana, sembrados con la misma ronda de drand, así que la animación de un sorteo se puede reproducir:

<div align="center">
<img src="docs/capturas/readme/partidas-es.webp" alt="Los ocho juegos del selector: carrera de llamas, sapo, trompo, piñata, ruleta, Guajojó, El Toborochi y Bolillas" width="860">
</div>

| Juego | Qué es |
|---|---|
| Carrera de llamas | Todas las llamas van a la fiesta del pueblo. En el camino, de a una se van quedando de picnic, y hasta ocho corren la recta final. Con más de 30, corren por tandas. Sale elegida la primera que llega, corta la cinta y abre la fiesta |
| Trompo | El juego de patio: los trompos se tiran al ruedo de tiza, chocan y se sacan hasta el mano a mano |
| Sapo | El de las ferias y los patios: cada persona es una ranita que canta para que llueva. Con más de doce, las demás saltan a la fuente del patio y siguen cantando desde ahí. Las argollas pegan en la madera, bailan en un borde y se van, y la última le queda de corona a la elegida: canta, y llueve para todas |
| Piñata | La estrella de siete picos de las posadas, colgada en el patio: con cada palo, cada quien ataja su dulce y nadie se va. Cuando se abre, una estrella baja a las manos de la persona elegida |
| Guajojó | Una noche en un curichi del oriente, y cada quien tiene su vela. El canto del guajojó da sueño: a quien se duerme se le apaga la vela y las luciérnagas lo tapan. Sale elegida la última persona en vela al amanecer, y el guajojó le deja una pluma de oro |
| Toborochi | El toborochi en flor, el árbol de Santa Cruz: cada persona está sentada en su flor. El surazo las va soltando y bajan como en paracaídas, hasta que quedan las últimas. Ahí el colibrí encuentra la elegida |
| Bolillas | Canicas en un círculo de tiza, al atardecer en el Salar de Uyuni: por turnos una empuja a otra, la que sale vuelve a la mano de su dueño y pinta la sal, y la última que queda pinta el Salar entero |
| Ruleta | Una feria a oscuras: la luz de la flecha visita a toda la gente de la lista, y donde se queda se enciende la ciudad. Cuando todos los premios van en un solo show (la opción Todos en un juego, una campaña de empresa o el ensayo con la lista de ejemplo), gira una sola vez con una luz por premio, hasta diez, y cada premio deja una medalla en su gajo |

Mientras la sala espera el número público no hay reloj: la gente viaja en micros de colores, cinco por micro, cada quien en su ventanilla con su personaje, y se asoma a saludar mientras pasan lugares como La Paz, Uyuni, Cusco o Cartagena. El viaje sale de la ronda sellada, así que la sala y cada celular ven el mismo. Quien organiza todavía puede cambiar de juego ahí mismo: cada uno se elige por su foto en 3D, y ninguna muestra un ganador.

**Ninguno decide nada.** Un *director de emoción* escribe la historia de cada sorteo con la misma ronda. En la carrera una llama se planta, otra tropieza y dos se escupen. La ruleta a veces se para del todo en un nombre y después se queda o avanza uno o dos gajos. En el trompo, a uno lo mandan contra la tiza y vuelve. El final no se adivina, y un auditor comprueba en dieciséis semillas por juego que la historia no delata al ganador.

Un director de cámara filma cada juego como una transmisión: sigue a la punta, se mete en el susto, va en cámara lenta en la foto final, sacude en los choques y, cuando sale quien gana, lo deja a la vista con su nombre en grande, también en el celular. Los ocho se ven siempre en 3D con three.js, sin interruptor, en todo aparato con WebGL. Un equipo justo (sin placa de video, con poca memoria) ve el mismo show con menos detalle, y si se pone lento en el medio, el detalle baja solo. En un equipo sin WebGL, el show es una imagen del mundo de cada juego con las personas de la lista adentro: el sorteo nunca se queda en blanco.

La música sigue la tensión y se calla un respiro justo antes de cada ganador. En la carrera de llamas y en la piñata es una pista del servicio de música propio de Tinkazo, cortada en partes que el show encadena, de la entrada al festejo. Los otros seis suenan con música andina con beat, generada en el navegador, que también entra cuando una pista no llega. Unos subtítulos cortos cuentan cada momento en pantalla, y al final quien ganó ocupa toda la pantalla, con su premio en la mano y la gente de la lista festejando atrás. La historia de cada juego está en [docs/juegos](docs/juegos).

En un sorteo de verdad, un solo QR deja seguir toda la noche desde el celular. Quien lo escanea entra una vez y se queda hasta el último premio: ve el mismo viaje y el mismo show, en vivo y medio segundo detrás de la sala. Su celular comprueba la firma del número, calcula por su cuenta quién ganó y espera a la sala antes de mostrarlo. Al enlace se le puede poner el nombre del evento, para dictarlo. La página de la sala tiene que quedar abierta.

## Seguridad

> **El número que decide el sorteo no existe cuando se cierra la lista, y un contrato en Stellar lo verifica.** Lo que queda abierto no es tecnología, es gente: por eso todo se muestra antes de que ese número exista.

**Lo que está cerrado**

| Riesgo | Por qué no pasa |
|---|---|
| Elegir el número ganador | La ronda se fija antes de que exista, al menos treinta segundos en el futuro, y su firma se verifica en la cadena |
| Cambiar la lista después de sellar | Cambia la huella, y la que vale quedó anotada antes de la semilla |
| Retener un resultado que no gustó | `draw` no pide permiso: cualquiera lo finaliza y el ganador es el mismo |
| Sortear dos veces | El contrato guarda el primer resultado y rechaza otro |
| Que el juego muestre otro ganador | Los juegos reciben el ganador ya decidido, y un auditor lo comprueba en los ocho |
| Tomar el contrato | No tiene administrador, no se actualiza y no guarda fondos |

**Lo que queda abierto, y lo que hay contra eso**

| Riesgo | Lo que hay |
|---|---|
| **Armar mal la lista** antes de sellar: un nombre dos veces, alguien que falta | "Ver la lista en grande": la lista en el proyector con los repetidos marcados y un QR para que cada uno se busque en su celular. El comprobante también tiene el buscador, y la importación de Luma propone solo a los que hicieron check-in |
| **Sellar varias veces** y publicar el resultado que convino | El número del sorteo queda a la vista durante toda la espera, para que salga en las fotos. La verificación marca los sellos repetidos de la cuenta y la misma lista sellada antes desde otra, y la página de una noche entera dice si falta un sorteo |
| **Un sitio falso** en el proyector | Lo que vale es el contrato, y un sitio falso no puede escribir ahí. El sorteo se puede comprobar en stellar.expert y con la ronda pública de drand, [sin pasar por Tinkazo](https://tinkazo.app/como-funciona.html#sin-nosotros) |

En mainnet corre la versión 0.2.0 de este contrato, que cambia dos cosas respecto del de testnet: hasta 300 ganadores por sorteo en vez de 32, y las entradas de cada sorteo se renuevan a 120 días ([despliegues](docs/deployments.md)). No limita los sorteos abiertos de una cuenta ni deja cancelar uno, y la ronda la elige quien sella (el contrato solo exige que falten al menos treinta segundos). Como no se puede actualizar, cualquiera de esas cosas pediría un contrato nuevo, en otra dirección. El análisis completo, con el método STRIDE, está en [docs/amenazas.md](docs/amenazas.md), y la versión para todo público en la [página de seguridad](https://tinkazo.app/seguridad.html).

**Privacidad.** En la cadena va la huella de la lista y otros datos del sorteo, nunca los nombres. El comprobante viaja en el fragmento de la URL, que el navegador no le manda a ningún servidor. El sitio cuenta visitas con la analítica de Vercel, sin cookies, y corta cada dirección hasta la ruta antes de contar ([src/analytics.ts](src/analytics.ts)). Compartir o mostrar el resultado en grande arma un enlace corto, que guarda en Cloudflare una copia cifrada en el navegador, con la clave solo en el fragmento del enlace: Tinkazo no la puede leer. No vence, para que el sorteo se pueda volver a comprobar. Si alguien necesita que se borre, lo pide a hola@tinkazo.app ([workers/enlaces](workers/enlaces/README.md)). La noche en vivo guarda, cifradas del mismo modo, la lista y en qué va el evento. Se borran cuando quien organiza la termina o a las doce horas del último sorteo, y si para entonces su página estaba cerrada, la próxima vez que la abre en ese navegador. Un enlace con nombre lo abre quien conoce el nombre o lo adivina: el servicio que lo guarda no sabe qué nombre es. Cuando un equipo se anota en un evento con cupón, su nombre y los de sus integrantes viajan cifrados, así que Tinkazo no los puede leer. El servicio solo ve la dirección pública de la cuenta que recibe el cupón, y el registro de equipos se borra a más tardar 10 horas después de abrirse. Cuando alguien se anota en una campaña de empresa con Google, la pantalla de inscripción le avisa que Tinkazo guarda su correo, su nombre y su foto, como cuentan los [términos](https://tinkazo.app/terminos.html). Cuando quien organiza entra con Google o con su correo en el modo Oficial, la ventana de entrar dice que Tinkazo guarda su nombre y su correo para ayudarle con sus sorteos. Quedan cifrados, los ve solo el equipo y se borran si lo pide a hola@tinkazo.app. Las novedades le llegan solo si las pidió. El servicio guarda además resúmenes con clave de su identificador de Google y de su correo, para reconocerle.

## Cómo se compara

El azar de drand en Stellar ya lo resolvió más de un proyecto, y vale nombrarlos:

| | Planilla o ruleta web | [Stellar-VRF](https://github.com/NibrasD/Stellar-VRF) | [Drand-Relay](https://github.com/kaankacar/Drand-Relay) | Tinkazo |
|---|---|---|---|---|
| Qué es | Un botón | Un oráculo: un contrato pide y un nodo de afuera entrega la ronda | Un relé que sube las rondas de drand y un contrato que las verifica | Un sorteo para quien organiza y una sala |
| Quién puede revisar | Nadie | Cualquiera que lea la cadena | Cualquiera que lea la cadena | Cualquiera con el enlace, desde el celular |
| Qué hay que operar | Nada | El nodo del oráculo | El que sube las rondas | Nada: el navegador arma la transacción |
| Para quién | Cualquiera, sin prueba | Otros contratos | Otros contratos | Comunidades que reparten turnos, cupos y premios |

Los tres verifican la firma BLS de drand quicknet en la cadena con CAP-0059. Stellar-VRF y Drand-Relay son primitivas para otros contratos, y buenas. Tinkazo es el producto para la gente, encima de la misma idea: una lista comprometida antes de que exista la semilla, un `draw` que cualquiera puede disparar y una página de prueba que corre en el celular. Fuera de la cadena, [Wallop](https://wallop.run) hace compromiso y drand para sorteos sin un ledger.

Por eso Tinkazo no publica otro crate verificador más. Su comprobación en la cadena, [`drand.rs`](contracts/raffle/src/drand.rs), son 112 líneas. Lo que el ecosistema está pidiendo es una guía que compare los enfoques ([stellar-docs#2874](https://github.com/stellar/stellar-docs/issues/2874)), y eso está en el plan de abajo. Para tu propio contrato hay un ejemplo corto para copiar, con sus pruebas: [examples/drand-randomness](examples/drand-randomness/README.es.md).

## Qué cuesta

Lo que cuesta un sorteo en la red lo fija la red, no nosotros, y se mueve. Casi todo es alquiler de almacenamiento, y Stellar cambia esa tarifa: el 16 de septiembre de 2026 el mismo contrato pagaba 0,18 XLM por sorteo en testnet, tres semanas después la renta de testnet lo había multiplicado por cuatro, y el 25 de octubre se disparó mucho más cuando el estado vivo de la red cruzó su objetivo, hasta que la red subió ese objetivo. Lo único que no se mueve es la verificación BLS: **0,003 XLM**, medido en testnet el 16 de septiembre de 2026.

En mainnet, según [docs/deployments.md](docs/deployments.md):

| Qué | XLM | De dónde sale |
|---|---|---|
| Subir el código del contrato | 14,2453 | Cobrado por la red, 11 de noviembre de 2026 |
| Crear la instancia del contrato | 0,0178 | Cobrado por la red, 11 de noviembre de 2026 |
| Un sorteo de los ya hechos (`seal` + `draw`) | 0,148 | Cobrado por la red: la mediana de los 11 sorteos hechos del 30 de noviembre al 19 de diciembre de 2026, que fueron de 0,146 a 0,152 ([docs/metricas](docs/metricas/linea-de-base-mainnet.json)) |
| Un sorteo de 3 ganadores | 0,178 | Proyectado con simulaciones |
| Un sorteo de 100 ganadores | 0,331 | Proyectado |
| Un sorteo de 300 ganadores | 0,647 | Proyectado |

Las proyecciones valen mientras el estado vivo de la red siga bajo los 2.000 MB (el 11 de noviembre de 2026 estaba en 1.608 MB). Por encima, la renta se multiplica, y docs/deployments.md tiene la tabla de cada nivel. En el modo Prueba la comisión de la red la cubre Tinkazo. En el modo Oficial la cubre mientras a quien organiza le queden eventos, y quien entra con su propia billetera la paga de ahí.

**Lo que cobra Tinkazo.** Participar, comprobar un sorteo y recibir un premio son gratis siempre.

- **Eventos.** Quien organiza y entra con Google puede organizar 5 eventos gratis cada mes, con todos sus premios, mientras haya lugar. Un evento es todo lo que sortea en las 12 horas desde su primer sello ([la regla completa](https://tinkazo.app/terminos.html#un-evento)). Entran hasta 8 sorteos si sella con un aparato preparado, y 2 si sella de otra forma, y hasta 50 premios, contando los suplentes. Con más premios, usa 2. Los primeros 5 valen 60 días, y los de cada mes siguiente, hasta que ese mes termina. Se piden con un botón y por un solo camino, el aparato preparado o la cuenta de siempre, y un cupón suma más. Después, cada evento se paga aparte, una compra que hoy es un piloto ([Lo que viene](#lo-que-viene)).
- **Campañas de empresa.** Una campaña con premios en dólares digitales (USDC) le paga a Tinkazo el 2 % del total de los premios, con un mínimo de 1,50 dólares digitales, y 0,50 por cada premio que se le manda a quien ganó desde el panel de la campaña. La empresa paga el costo del servicio desde su propia cuenta antes de abrir la inscripción, y todo se suma a los premios, nunca sale de ellos: para repartir 120 en tres premios de 40, carga 123,90.
- **Retiros.** Pasar dólares digitales de una cuenta de Google de Tinkazo a otra cuenta cuesta 0,50 por retiro, y lo menos que se retira son 1,50.
- **Envío de premios fuera de una campaña.** Pagarle a quien ganó desde una cuenta de Google de Tinkazo, con premios de 1 dólar digital o más, cuesta lo mismo que en una campaña: 0,50 por premio. Se suma al premio, que llega entero, y la pantalla dice el total antes de pagar.

Están por salir dos opciones pagas más para quien organiza: comprar más eventos y la inscripción desde el celular para eventos con premio en mano. Sus precios están en [Lo que viene](#lo-que-viene), y los números vigentes, siempre en la [página de precios](https://tinkazo.app/precios.html) ([diseño](docs/premios.md)).

## Calidad

33 auditores en [`scripts/`](scripts) revisan el sitio y sus juegos, la mayoría corriendo el sitio de verdad en Chrome sin interfaz. Estos son los principales:

- **El de juegos**, veinte comprobaciones por juego contra drand de verdad. La que importa: el nombre en pantalla es el que fijó el protocolo.
- **El exigente**, que cambia el reloj del navegador para comparar dos corridas cuadro contra cuadro: la misma ronda dibuja lo mismo, ni un `Math.random`, nunca cuatro segundos sin novedad, el cartel del ganador se lee desde el fondo de la sala, con dos personas y con doscientas, en un celular.
- **El de emoción**, dieciséis semillas por juego: los arcos de la historia varían y el puesto de la ganadora a mitad de carrera no la delata.
- **El de sonido**, que engancha cada oscilador y mide afinación, registro, volumen y silencios de los efectos, con la música contada aparte.
- **El de interfaz**, en escritorio y celular, en los dos temas: imágenes rotas, texto cortado, contraste y blancos de toque.
- **El de física**, para el bombo y el aguayo, dos juegos que salieron del selector pero siguen abriendo con `?demo=`: nadie encimado, nadie se escapa, y la misma ronda da los mismos rebotes.
- **El de choques**, para el trompo: cada golpe toca de verdad, con acción y reacción, y nadie atraviesa a nadie.
- **El de identificación**, con 8, 18 y 50 personas: cuántos llegan a leer su nombre antes del ganador.
- **El de mezcla**, que graba lo que sale por el parlante y mide la sonoridad con la norma BS.1770, los picos, cuánto se pierde en un parlante de proyector y el golpe del ganador.
- **El de flujo**, la QA de UX: recorre el sorteo de verdad con una cuenta de prueba en cinco tamaños de pantalla y a 200 % de zoom, y comprueba que en cada paso hay una sola acción principal, entera, a la vista y sin nada que la tape, y que cada texto se lee contra lo que tiene atrás ([`docs/ux.md`](docs/ux.md)).

## Lo que viene

Cada punto tiene una comprobación que cualquiera puede hacer desde afuera:

| Qué | Está hecho cuando |
|---|---|
| Cinco sorteos reales en mainnet, al menos tres hechos por otra persona con su propia cuenta | Cinco enlaces de comprobación en verde en mainnet, cinco direcciones de organizador y un comentario corto de cada uno |
| Una guía sobre aleatoriedad en contratos de Soroban, para la documentación de Stellar. Está escrita y espera revisión en el pedido [stellar-docs#3223](https://github.com/stellar/stellar-docs/pull/3223), enlazado a [stellar-docs#2874](https://github.com/stellar/stellar-docs/issues/2874), y cubre el [alcance que se aceptó](https://github.com/stellar/stellar-docs/issues/2874#issuecomment-6017505047) | La guía entra a la documentación de Stellar |
| Comprar más eventos por unidad, de 1 a 50 por vez, que valen un año. Hoy es un piloto, y el sitio todavía no lo muestra a todos | La [página de precios](https://tinkazo.app/precios.html) muestra la venta a todos |
| La inscripción desde el celular para eventos con premio en mano. Quien organiza la abre pagando una sola vez por todo el evento: 3 dólares digitales hasta 150 personas o 5 hasta 300. Anotarse sigue gratis | La página de precios muestra el precio del evento, y quien organiza abre un evento pagándolo desde su cuenta |

Los participantes siguen sin pagar nada, y Tinkazo nunca guarda ni mueve el dinero de los premios: va de la cuenta de quien organiza a la de quien ganó ([diseño](docs/premios.md)).

## Correr en local

Hace falta Node 24 y pnpm 11. Copiá `.env.example` a `.env.local`: la llave de Pollar es opcional, y sin ella no aparece la entrada con Google (Varial y la cuenta de prueba andan igual).

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # más de 41.000 tests, entre ellos el protocolo v2 contra los vectores compartidos
pnpm build
```

La cara del sitio publicado sale con cuatro variables en `1`, y sin ellas se ve la anterior. Para verla en local:

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm dev
```

El contrato necesita Rust con el target `wasm32v1-none`:

```bash
cargo test --workspace
cargo build --release --target wasm32v1-none -p tinkazo-raffle
```

Parámetros de URL útiles: `?lang=en`, `?theme=light|dark`, `?red=prueba|oficial` (el modo Prueba u Oficial, y el sitio publicado abre en Oficial), `?demo=race|sapo|trompo|pinata|wheel|guajojo|toborochi|bolillas` (los que salieron del selector, entre ellos `chovena`, `teleferico`, `oruro`, `quien` y `trueque`, siguen abriendo con su identificador, que está en [docs/juegos.md](docs/juegos.md)), `?instant=1`, `?pose=1`, `?motor=3d` (el 3D, solo donde el aparato puede), `?motor=2d` o `?motor=clasico` (los dibujos en 2D y el motor anterior, para probar: solo en la compu propia o junto con `?auditar=`) y `?grifo=0` (solo en el modo Prueba: apaga el grifo de XLM de prueba, para probar con una cuenta de verdad vacía, y `?grifo=1` lo vuelve a prender).

## El repositorio

```
index.html, verificar.html      La portada y la herramienta, y la página que rehace un sorteo desde su comprobante
evento.html, vivo.html          Los sorteos de una noche en una sola página, y el show en el celular de quien mira
lista.html                      La lista para revisar antes de sellar, en el celular de cada uno
src/protocol/                   Lista canónica, selección, drand, comprobante
src/stellar/                    Red, billeteras y cliente del contrato
src/games/                      Los juegos y el andamiaje que comparten
src/ui/mundo/, src/juntos/      La pantalla de la herramienta, y la noche en vivo
contracts/raffle/               El contrato Soroban, en Rust
contracts/raffle-v3/            El contrato de la v3, sin desplegar en la red principal
workers/                        Los servicios chicos de Cloudflare, uno por carpeta
examples/drand-randomness/      Un contrato corto para copiar: azar verificable para tu propio proyecto en Soroban
docs/                           Protocolo, arquitectura, amenazas, despliegues, legal, juegos
scripts/                        Despliegue, prueba de humo y los auditores
```

Documentación: [protocolo](docs/protocolo.md), [arquitectura](docs/architecture.md), [amenazas](docs/amenazas.md), [despliegues y costos](docs/deployments.md), [juegos](docs/juegos.md), [legal](docs/legal.md), [marca](docs/marca.md), [UX](docs/ux.md).

## Quién lo hace

Tinkazo lo creó en Bolivia **Nicolás Emir Mejía Agreda** ([@nema1502](https://github.com/nema1502)), fundador y desarrollador principal, con **Guido Salazar** ([@GuidoSV7](https://github.com/GuidoSV7)), desarrollador frontend. Quién lleva cada parte del código está en [CONTRIBUTING.md](CONTRIBUTING.md#las-zonas).

El nombre es boliviano: un *tinkazo* es un presentimiento, una corazonada.

## Contribuir

Issues y pull requests son bienvenidos. Antes de escribir mucho código, abrí un issue, y para ver cómo van las ramas, los commits y la revisión, leé [CONTRIBUTING.md](CONTRIBUTING.md). Para agregar un juego, mirá [docs/juegos.md](docs/juegos.md). Un juego nuevo nace apagado y entra al selector recién cuando pasa los auditores, la revisión cultural y la de su momento, y con el sí de quien mantiene el proyecto.

**Si encontrás una forma de torcer un sorteo, o de lograr que uno de los servicios pague o firme algo que no corresponde, escribí a hola@tinkazo.app antes de contarlo en público** ([cómo avisar](SECURITY.md)). Es el reporte que más sirve.

## Licencia

[MIT](LICENSE) © 2026 Nicolás Emir Mejía Agreda
