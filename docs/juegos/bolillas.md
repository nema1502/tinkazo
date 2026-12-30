# Bolillas

Estado: **en el selector** desde el 23 de diciembre de 2026, como octavo juego, y hecho de nuevo el 30 de diciembre de 2026. Abre con `?demo=bolillas` y `?pose=bolillas` ([issue 72](https://github.com/nema1502/tinkazo/issues/72), [issue 810](https://github.com/nema1502/tinkazo/issues/810)). Se ve en 3D (`src/games/tres/bolillas-3d.ts`) y, sin WebGL, en el mundo de la imagen con la misma ronda. Ahí quien se va se queda en su lugar con el color de su bolilla a los pies.

> **Hay un hoyo en la tierra donde entra una sola bolilla. Gana quien se queda en el hoyo.**

De a una, cada persona baja a la raya y tira la suya con el dedo. Si le pega a la que está adentro, la saca y se queda en su lugar. Si no, se va.

- **Cómo se gana:** la tuya es la que está en el hoyo cuando ya tiraron todos.
- **Cómo se pierde:** tirás y no le das, o te sacan.
- **Cómo se tira:** una persona, con una rodilla en la tierra, y el dedo que resbala sobre el pulgar.

Quién gana ya lo decidió el sorteo antes del primer tiro: el plan puro (`src/games/pixi/bolillas-plan.ts`) solo lo cuenta, y todo lo que se ve sale de él y de la hora.

## Dónde está cada quien

La persona nunca se separa de su bolilla, y el lugar donde está dice en qué va. Quiere decir lo mismo con dos personas que con doscientas.

| Dónde | Qué quiere decir |
|---|---|
| En el banco, un tronco caído, con su bolilla en la mano | Todavía le falta tirar |
| En la raya, con una rodilla en la tierra | Está tirando |
| Al lado del hoyo, en un claro de sol | Va ganando. Mientras tiran los grupos, ya tiró y sigue |
| En el pasto, sentada, con su bolilla brillando al lado | Ya tiró. Mira y alienta |

## De dónde sale

**El juego.** Está inspirado en **la tokhoyla**, que cuenta Antonio Paredes Candia en [Juegos tradicionales bolivianos](https://archivodefolkloreboliviano.org/wp-content/uploads/2021/04/Juegos_Tradicionales_Bolivianos_Antonio_Paredes_Candia.pdf) (La Paz, 1998), páginas 71 y 72, escaneado por el Archivo de Folklore Boliviano. La juegan los chicos de las zonas quechuas de Chuquisaca, con bolitas de cristal, de cerámica y con algunos frutos. Tokho quiere decir hueco: al centro se cava un agujerito, se trata de meter ahí las bolitas, y si una quedó cerca se la empuja adentro o se la aparta con otro tiro. El libro cita a José Felipe Costas Arguedas, *Diccionario del folklore boliviano*. Es la tarjeta de historia del juego (`loreBolillasA`). En la tokhoyla gana quien mete más, y en este, quien se queda: **las reglas son de Tinkazo**. En la tokhoyla se juegan las bolitas, y acá cada quien se lleva la suya: nunca se dice que alguien se queda con la de otra persona.

**El tincazo.** [Tincar](https://www.asale.org/damer/tincar), según el Diccionario de americanismos, es en Bolivia y otros países impulsar las bolas con la uña del dedo pulgar en el juego de las canicas. Así tira cada persona, y es el nombre de la casa hecho juego. No se dice que la palabra nació ahí.

**La palabra.** El mismo diccionario registra [bolillas](https://www.asale.org/damer/bolilla), en plural, en Bolivia y la Argentina, como el juego de niños que se hace con bolas pequeñas de barro o de vidrio (copia del 13 de diciembre de 2026 en [archive.org](https://web.archive.org/web/20261213131851/https://www.asale.org/damer/bolilla)). El primer sentido de la palabra es la bola numerada de los sorteos: el juego nunca la muestra así. Son de vidrio, con el remolino adentro y sin números.

**El lugar.** Un claro de tierra colorada bajo un árbol enorme, a media tarde, en un valle con cerros de colores. No se dice cuál es. Los cerros y la tierra se miraron en fotos de los valles de Chuquisaca, como las del [cráter de Maragua](https://commons.wikimedia.org/wiki/Category:Maragua_Crater). El árbol es un **molle** (*Schinus molle*), que crece en esos valles ([guía de plantas de El Palmar](https://usfx.bo/Documentos/Herbario/Frutas_silvestres_ANMI_El_Palmar_web.pdf), de la universidad de Chuquisaca) y que la [Ley 1278](https://www.lexivox.org/norms/BO-L-1278.html) declara árbol símbolo de los valles interandinos de Bolivia. En la pantalla no se lo nombra.

## Segundo a segundo, con doce personas y un premio

En Normal, desde que se va la tarjeta. El golpe cae a los 31,5 segundos.

| Segundo | Qué se ve | Relator |
|---|---|---|
| 0 a 2,2 | La cámara baja entre las hojas. Todos en el banco, con su bolilla en alto y su nombre. El hoyo, vacío, se ilumina | ¡A embocar! |
| 2,2 a 7,2 | **La jugada de muestra.** La cámara se acerca a la mano: la primera tira con el dedo, entra y se para al lado del hoyo. La segunda le pega y la primera deja su lugar. La segunda se queda ahí un segundo entero, en su claro de sol, y vuelve al banco: no se va nadie y el número no baja | ¡De práctica! |
| 7,2 a 9,2 | El primer tiro de verdad entra, y su dueño corre a pararse al lado del hoyo | ¡Ana va ganando! |
| 9,2 a 11,6 | El segundo, despacio: es la primera vez que alguien se va | ¡Chau, Beto! |
| 11,6 a 23,9 | Un tiro cada 1,4 segundos | Uno por hecho |
| 23,9 a 27,3 | Quedan dos. El último apunta más tiempo | ¡Quedan dos! |
| 27,3 a 30,6 | Le pega, y las dos saltan al borde y dan vueltas, cada vez más despacio. Sus dueños, uno a cada lado, con las manos en la cabeza | Nada |
| 30,6 a 31,5 | Una cae adentro. A quien pierde se le apaga el claro de sol, y cuando la bolilla ya cayó baja el número y su nombre pierde el color | Nada |
| 31,5 | El golpe: el hoyo se llena de luz, los colores de todas las bolillas corren por la tierra hasta ahí y de él se abre una flor de colores que pinta el claro | El cartel |

**Por qué hay una muestra.** En una de cada tres rondas los ocho primeros tiros son ocho errores seguidos, y en una de cada seis nadie saca a nadie hasta el último. Sin la muestra, en esas rondas se aprendería que tirar es irse. Quiénes la hacen lo sortea un azar propio entre todas, con quien gana como una más.

**Cómo termina un tiro.** Entra, saca a la que estaba, o falla de cinco maneras: queda corta, pasa de largo, pica en una piedrita, da la vuelta por el borde o le pega de costado a la de adentro, que tiembla y se queda. Nunca dos iguales seguidas, y los errores se van arrimando al hoyo.

**En Rápido** no entran once tiros de a uno: los primeros van de a dos o de a tres, y los últimos cuatro, solos, cada 0,9 segundos (`Contexto.apurado`). La raya tiene una punta más (`PUNTAS_DE_RAPIDO`), así nadie se arrodilla donde todavía está otro.

## Para cuántas personas y cuántos premios

De 2 a 200, ideal de 5 a 12, y hasta 11 premios (`rango` en `src/games/pixi/kit/catalogo.ts`). Con más premios el sorteo se cuenta en la ruleta (`playableGame` en `src/state.ts`), y si igual llegara acá, el show pasa directo al resultado completo (`bolillas-premios.test.ts`). Con más de 200 personas se cuenta en la piñata, también si alguien la eligió a mano.

- **Con dos,** la muestra es la misma que con más gente, una entra y la otra la saca, y después tiran los dos a la vez.
- **Con más de doce,** primero tiran por grupos, todos a la vez y al mismo hoyo, que para eso es más ancho: quien queda en el hoyo sigue, y espera al lado, en su claro de sol, mientras tiran los otros grupos (`juntoAlHoyo`). Después el hoyo se achica a la vista y las doce siguen de a una. Los nombres del grupo que tira van en el cielo, y los que siguen se quedan con el color de su bolilla.
- **Con varios premios** el hoyo es más ancho y entran justo tantas como premios. Desde que está lleno, cada tiro saca a una. Al final dan vueltas una más que los premios, una queda afuera, y las demás caen, cada una en su lugar del hoyo (`dondeCaen`), con las horas de `golpesDePremios` (`src/games/pixi/kit/golpes.ts`, la misma regla de todos los juegos). Hasta que cae la primera nadie está marcado.

Todos los que ganan saltan adelante y se ponen de oro, debajo del cartel y a cara vista (`puestoDeGanar`). En una pantalla parada, quienes no ganaron se corren atrás.

## Quién tira, sin que nadie adivine

El orden en que la gente se va es una mezcla de la ronda con quien gana al final. De ahí sale quién tira: si le toca irse a quien está en el hoyo, tira cualquiera de quienes esperan, sorteado entre todos. Si le toca irse a otra persona, tira ella.

- **Después de cada tiro, quien está en el hoyo gana tan seguido como cualquiera de quienes esperan** (20.000 rondas en `bolillas-plan.test.ts`), y la mitad de las veces lo da vuelta el último tiro.
- Lo que dice el relator depende solo de lo que ya pasó. Después de cuatro tiros sin que cambie quien está en el hoyo puede decir ¡Nadie saca a Ana!, siga lo que siga.
- **Lo que sí se sabe antes:** a quien le toca tirar entre los primeros casi siempre le toca irse. De los ocho tiros que siguen al primero, quien tira gana cerca del 2 % de las veces. Se ve recién cuando baja a la raya y dura menos de dos segundos. Es el precio de que nadie adivine quién gana mirando el hoyo.
- En el último tiro las dos hacen lo mismo, a la misma hora y con la misma luz, hasta que una cae: cambiar quién gana no cambia un cuadro. El momento decisivo (`plan.decisivo`) es ese.
- `audit-delatores bolillas` mide hasta que quedan dos (`bolUltimo`), con dos señales propias: quién entró primero y a quién nadie saca.

## Las reglas de los tiros

Por dónde rueda cada bolilla es una cuenta de dónde sale y dónde para, sin física suelta (`bolillas-plan.ts` y `bolillas-tierra.ts`). El plan prueba varias formas de cada tiro y se queda con la primera que no pasa por encima de ninguna otra, ni por los pies de nadie (`bolillas-lugares.ts` dice dónde está parada la gente), ni por donde ya viene la que sigue. Con grupos de más de setenta no busca nada y cada una va derecho a su lugar: la cuenta crece con el cuadrado y se hace justo antes de empezar. Dos vidrios que se tocan se tocan de verdad, y ninguna atraviesa la tierra: `audit-fisica bolillas` lo mide cuadro a cuadro.

Cuando alguien sale, la suya no cruza sola por el aire: se achica donde quedó y crece en la mano de su dueño.

La bolilla mide cerca de un cuarto de la persona. No es a escala, y así se ve desde el fondo de la sala. Con un premio, el hoyo mide una vez y media la bolilla: se ve que no hay lugar para otra.

## La cámara y los nombres

`src/games/tres/bolillas-3d-mira.ts`, pura. En una pantalla ancha el banco va atrás, la raya a la izquierda, el hoyo al medio y el pasto a la derecha. En una parada, el banco va arriba, en filas de a tres bien abiertas (`enElBancoAbierto`), y el pasto abajo, a los dos costados, con el medio libre para mirar el hoyo. La cámara baja entre las hojas al empezar, se acerca a la mano en el primer tiro (`deCerca`), mira el lugar entero mientras se tira, se acerca al hoyo en el último y con el golpe se abre. En un celular parado muestra solo los lugares ocupados y baja de a poco a medida que se llena el pasto (`tomaAbierta`): así la gente se ve más grande y no queda media pantalla vacía. La carta de antes de empezar tiene su propio banco, más junto. El horizonte va siempre derecho, y el contador no le tapa la cara a nadie.

Llevan su nombre quienes esperan en el banco, quien tira, quien va ganando y quien se acaba de ir (`rotulosDe` en `bolillas-nombres-3d.ts`). Si dos se pisan queda el que cuenta lo que está pasando, y ninguno del banco queda encima de quien está parado adelante. El de quien salió pierde el color. En una pantalla parada, donde hay filas atrás y adelante, cada quien lleva el suyo sobre el cuerpo, justo debajo de la cara y con la inicial del apellido. Ahí nadie lo lleva a los pies al lado del hoyo, para que se vea la bolilla de adentro.

Sin 3D, el dibujo plano mira el claro desde arriba y se encoge lo justo para que entren todos los lugares (`mapeoPlano`).

## El sonido

`bolillas-sonido.ts`. El ¡tink! del dedo en cada tiro, el clic de vidrio con su golpe grave cuando una saca a otra, y el golpe seco en la tierra. Cada persona que se va deja una nota más alta que la anterior, y con el golpe suenan todas juntas. Antes de que una caiga hay silencio.

## Lo que queda listo para sumar

- `Datos.huecos`: los ratos entre dos tiros, sin ninguna bolilla rodando y nunca en el final, donde entra una escena del lugar.
- `Datos.vinetas`: los momentos que merecen verse de cerca (quién, a qué hora, si se va o aguanta, y cómo).
- `golpesConPeso` (`bolillas-3d.ts`): la tierra que salta y lo que se sacude la pantalla en cada golpe, todo en una sola función.

## Lo que cuesta

La gente es una sola malla (`src/games/tres/gente/`), las bolillas otra, sean dos o doscientas, y sus luces en la tierra, otra. El piso y el hoyo comparten un programa, y las hojas y el pasto, otro. El sol que baja, la luz del golpe y el hoyo que se achica son números que cambian: el golpe no arma nada. El tope de llamadas de dibujo es el del Toborochi, porque dejó de ser un lugar vacío. En un celular pide 26 de 45: el porqué está en [motores.md](../motores.md).

## Batería

```bash
node scripts/audit-todo.mjs --juegos bolillas --solo audit-game,audit-rigor,audit-identidad,audit-delatores,audit-emocion,audit-sound,audit-mezcla,audit-fisica,audit-pantalla --base http://localhost:4173 --limite 4 --json --out docs/capturas/auditorias/bolillas.json
```

El `--limite 4` es por `audit-delatores`: con una máquina ocupada, sus doscientas semillas no entran en los diez minutos de siempre.
