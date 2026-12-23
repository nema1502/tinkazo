# Bolillas

Estado: **en el selector** desde el 23 de diciembre de 2026, como octavo juego. Abre con `?demo=bolillas` y `?pose=bolillas` ([issue 72](https://github.com/nema1502/tinkazo/issues/72)). Se ve en 3D (`src/games/tres/bolillas-3d.ts`) y, sin WebGL, en el mundo de la imagen con la misma ronda. Ahí, si la lista entera entra en la pantalla, tampoco se va nadie: quien sale se queda en su lugar con su color a los pies. Con más gente de la que entra se ven algunos de los que siguen, y al salir alguien su lugar lo toma otro. Cuando ya entran todos los que siguen, los lugares que sobran los llenan quienes salieron, con su color: primero quien ya estaba a la vista, que no se va más. Con el golpe el piso toma el de quien ganó.

> **Cada canica guarda un color. La última en el círculo se lleva el último sol.**

Atardece en el Salar de Uyuni. Cada persona de la lista está ahí, detrás de un círculo de tiza, con su canica. Por turnos, una canica saca a otra. La que sale rebota en la tiza y vuelve a la mano de su dueño, que la levanta, y su color se abre en la sal como un vitral, que queda hasta el final. El sol baja. La última atrapa el último rayo y pinta el Salar entero.

Quién gana ya lo decidió el sorteo antes del primer tiro: el plan puro (`src/games/pixi/bolillas-plan.ts`) solo lo cuenta, y todo lo que se ve sale de él y de la hora.

## De dónde sale

**El nombre.** El [Diccionario de americanismos](https://www.asale.org/damer/bolilla) de la Asociación de Academias de la Lengua Española registra **bolillas**, en plural, en Bolivia y la Argentina, como el "juego de niños que se hace con bolas pequeñas de barro, vidrio u otra materia dura", y **bolilla**, en singular, como la "pequeña esfera, generalmente de vidrio, que se usa en este juego" (copia del 13 de diciembre de 2026 en [archive.org](https://web.archive.org/web/20261213131851/https://www.asale.org/damer/bolilla)). Es la tarjeta de historia del juego (`loreBolillasA`). Lo que no se dice, porque no tiene fuente: que en Santa Cruz la forma de jugar del círculo se llame **la troya**. El mismo diccionario la registra en Chile, el norte argentino y Uruguay. En el código, la troya es el círculo.

**El lugar.** El Salar de Uyuni, con sus [hexágonos de sal y el Tunupa al norte](https://iugs-geoheritage.org/geoheritage_sites/uyuni-salt-flat/), la isla Incahuasi con sus cactus gigantes y los [bloques de sal](https://en.wikipedia.org/wiki/Palacio_de_Sal) con que ahí se construye: en ellos se sienta la gente. La historia de la luz y el color es nuestra. No es una costumbre ni una ceremonia de nadie, y no se la presenta así.

**Ojo con la lotería.** El primer sentido de "bolilla" en el diccionario es la "bola pequeña numerada que se usa en los sorteos". El juego nunca la muestra así: las canicas son de vidrio con el remolino adentro, sin números. Nada de bolilleros ni bombos.

## Lo que se ve

| Cuándo | Qué pasa |
|---|---|
| Al empezar | Un segundo a ras de la sal: el sol y la gente. Cada quien tira su canica al círculo, con su nombre, y su sombra ya es de color |
| Con más de doce | Los nombres van en el cielo. Los que no entran levantan su canica por grupos y pintan su bloque de sal: las gradas se colorean como un vitral, y así quedan. Su ficha suma el punto de su color. Los doce bajan de un salto, y con hasta sesenta en la lista quienes miran se juntan en el medio y sus bloques vacíos se hunden |
| Cada turno | Tira el dueño de la canica a la que le toca, desde su lugar. Choca, la otra cruza la tiza y en medio segundo está en la mano de su dueño, que la levanta. Delante suyo queda su vitral |
| El último tiro | Todos los que quedan amagan, y uno suelta |
| El casi | Las dos ruedan a la tiza. Cuando la otra ya cruzó, el sol se mete: la penumbra entra por los costados y se cierra hasta dejar un solo rayo, quieto, encima de la que queda |
| El golpe | El vitral se abre desde ella hasta el horizonte. Su dueño entra de un salto, de oro, y la levanta: el gesto de todos, en grande. Con un solo premio la ronda se abre a los costados, con sus bloques, y él no le tapa la cara a nadie. Con hasta sesenta en la lista, las gradas también se abren. Con más de sesenta y varios premios, bajan: el cartel de varios nombres llega más abajo |

Nadie queda eliminado ni tachado: quien sale recupera lo suyo y suma un color. Al final la escena está más llena que al principio.

**Nada delata.** La gente está en el orden de la lista. Todas las canicas miden y se mueven igual, y ninguna es dorada. En el último turno todos sacan su canica y hacen el mismo gesto hasta el instante en que uno suelta la suya. El oro, el salto y el vitral grande llegan con el golpe. `bolillas-3d.test.ts` lo comprueba.

## Para cuántas personas y cuántos premios

De 2 a 200, ideal de 5 a 12, y hasta 11 premios (`rango` en `src/games/pixi/kit/catalogo.ts`). Con más premios el sorteo se cuenta en la ruleta (`playableGame` en `src/state.ts`), y si igual llegara acá, el show pasa directo al resultado completo (`bolillas-premios.test.ts`). El círculo lleva hasta 12 canicas (`CANICAS_MAX`): con 11 premios queda una sola que sacar.

Con un premio, el último turno lo tira quien gana. **Con dos o más se elige como en los demás turnos**, y titila la canica de quien tiró: hasta el 22 de diciembre de 2026 lo tiraba siempre la del primer premio, y se sabía cinco segundos antes. La última que sale cruza siempre antes del golpe, también con un premio.

El juego dura lo mismo con uno que con once. `duracion` es el golpe del último lugar, y los demás caen después, en segundos reales (`golpesDePremios`, `src/games/pixi/kit/golpes.ts`, la misma regla de todos los juegos): con dos, el primero a 0,9. Con tres, a 0,8 y 1,7. De cuatro a diez, una ola que termina en el primero. Con once, o si gana más de la mitad de la gente, los de atrás juntos y los tres primeros con el suyo. Todos los que ganan saltan adelante y se ponen de oro, y quedan debajo del cartel y a cara vista (`puestoDeGanar`): los tres primeros en grande, cada uno con su rayo y su vitral (0,9 del radio del círculo el tercero, 1,3 el segundo y todo el Salar el primero), y del cuarto en adelante, más chicos, a los costados. En una pantalla parada van en filas atrás de los primeros, como en una foto de equipo. El cartel sale con el primero.

## Las reglas de los tiros

- **El orden sale de la ronda**: la misma ronda saca siempre a las mismas canicas, de a una por turno.
- **Cada turno es una cadena**: la canica que tiran pica en la sal detrás de la canica de quien tira, la toca con los dos vidrios pegados, esa rueda y empuja a la otra, que sale por delante hasta cruzar la tiza.
- **Nada atraviesa nada**: el plan mide cada tramo sobre la sal, y `src/games/tres/bolillas-3d-vuelos.ts` elige, para cada canica que vuela, un arco que no roza a ninguna otra. En 720 rondas de prueba lo peor es un 2,6 % de los dos radios, contra el 12 % que perdona `audit-fisica`.
- **El último tiro no lleva el aro** que avisa a cuál le van a pegar: con dos adentro, diría quién gana.

## La cámara y los nombres

`src/games/tres/bolillas-3d-mira.ts`, pura: arranca a ras de la sal, sube a mostrar el círculo entero, baja con el sol a medida que salen canicas (de 27 a 15 grados en una pantalla ancha), se acerca al último tiro con las dos canicas y los dos puntos de la tiza adentro, y con el golpe se abre desde un poco más arriba, para que se vean el piso pintado y los vitrales. Ahí sigue el salto de quien gana: el cartel cae en ese mismo momento y su cara no pasa por detrás ni un cuadro, y quien ganó es lo más grande de la pantalla. Con gente en las gradas baja lo que haga falta, y nunca de los 8 grados, para que las últimas filas no queden detrás del cartel. Con hasta doscientas personas no tapa ninguna cara, con un premio o con varios. Solo falta lugar en un celular chico acostado con diez premios. El horizonte va siempre derecho.

En una pantalla parada la ronda va en hasta tres filas, cada una más arriba que la otra (`puestosEnRonda`): así la gente va grande y llena lo que sobra de alto. La cámara baja de 40 a 26 grados y las cabezas miran menos al piso, porque desde más arriba se veían los sombreros y no las caras. Los vitrales van en un arco al borde de la tiza (`vitralesDe`). Si la pantalla se gira, la gente cambia de lugar sin volver a armarse. El contador no le tapa la cara a nadie: en un celular parado, con hasta doscientas personas.

Los nombres son los de todos los juegos (`src/games/nombres.ts`), pegados a su canica y del lado donde no tapan a nadie, medido sobre lo que ve la cámara. Ningún nombre tapa más de un décimo de una cara, salvo raras veces en un celular parado y con la pantalla muy llena. El de la que sale la acompaña hasta su dueño, arriba o a los pies, donde no tape a nadie (`bolillas-nombres-3d.ts`). Con varios premios, cada nombre deja la canica con su golpe y aparece una sola vez, cuando su dueño cae adelante: a los pies los del segundo y el tercero, y del cuarto en adelante, del lado donde no tape una cara ni otro nombre (`ladosDeVarios`). El que no entra no va, porque está en el cartel, igual que el del primero. En un celular siguen a la vista con el cartel puesto (`PixiStage.deQuienesGanan`).

Con más de doce, la lista va en el cielo con la gente a la vista. Si una hoja durara menos de dos segundos y medio, va a pantalla entera con más nombres por hoja. La letra nunca baja de la que se lee desde el fondo.

## El relator y el sonido

Pocas palabras, un nombre como mucho y ningún número. En cada salida dice quién y qué color deja ("¡Ana pinta de azul!", "¡Vuelve con Ana!", "¡Ana suma su color!"). Desde el último choque no nombra a nadie.

Cada canica que vuelve a la mano suena una nota más arriba que la anterior, y con el golpe suenan todas juntas en escalera. Del último choque al golpe hay casi silencio: un viento bajo y el titileo sobre la tiza.

## Justicia

- El juego no decide nada: recibe a quien gana y su canica es la última adentro (`bolillas-plan.test.ts`).
- El momento decisivo (`plan.decisivo`) es la mano del último turno: antes, nada nombra a quien gana. `decisivo.test.ts` lo comprueba.
- `audit-delatores bolillas` mide hasta "¡Último tiro!" (`bolUltimo` en `scripts/lib/delatores-senales.mjs`).

## Lo que cuesta

La gente es una sola malla (`src/games/tres/gente/`), las canicas otra, sean dos o doscientas, y lo que queda pintado en la sal, otra. El piso es un solo material desde el primer cuadro: la penumbra, el rayo y los vitrales de quienes ganan son números que cambian, así que el golpe no arma nada. En la calidad baja no hay nubes ni grano en la sal, y la gente de las gradas va con el detalle más chico. En las gradas la postura se calcula diez veces por segundo.

## Lo que no hizo el encendedor

Se prendió con `node scripts/nuevo-juego.mjs --encender bolillas`, que suma su botón, su tarjeta en la portada, su ficha en la página de juegos y su fila en los documentos. Lo demás fue a mano, y es lo que va a pedir el próximo juego: la portada nueva y su grilla (`src/sitio/paginas/portada.ts`, `src/sitio/portada.css`), sus fotos en `src/sitio/mundos/` y `public/juegos/carta/`, el color de su piso (`PISOS` en `src/ui/mundo/escenario.ts`), el portugués, el texto para sponsors con su kit (`node scripts/generar-marca.mjs`), la foto de los juegos del README y las fechas del mapa del sitio (`node scripts/fechas-del-mapa.mjs`). `src/juegos-en-todos-lados.test.ts` avisa si a un juego del selector le falta alguna de sus fotos, su piso o su lugar en la portada.

## Batería

El encendedor pide el resultado guardado en `docs/capturas/auditorias/bolillas.json`. Esa carpeta no viaja en el repositorio: en una copia nueva se corre otra vez, con el sitio armado y servido, y con `--out` para que quede ahí:

```bash
node scripts/audit-todo.mjs --juegos bolillas --solo audit-game,audit-rigor,audit-identidad,audit-delatores,audit-emocion,audit-sound,audit-mezcla,audit-fisica,audit-pantalla --base http://localhost:4173 --limite 4 --json --out docs/capturas/auditorias/bolillas.json
```

El `--limite 4` es por `audit-delatores`: con una máquina ocupada, sus doscientas semillas no entran en los diez minutos de siempre.

La corrida para prenderlo, el 23 de diciembre de 2026: `audit-game` 20 de 20, `audit-rigor` 34 de 34, `audit-identidad` 6 de 6, `audit-emocion` 4 de 4, `audit-sound` 1 de 1, `audit-mezcla` 6 de 6, `audit-fisica` 22 de 22, `audit-pantalla` sin hallazgos y `audit-delatores` sin delatores en 177 semillas.
