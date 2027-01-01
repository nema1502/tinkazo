# La gente de Tinkazo en 3D

El mismo personaje que alguien tiene en la lista, hecho juguete de vinilo: el mismo gesto, el mismo gorro, la misma ropa. Sale de la clave de su nombre (`src/personajes/`), así que "Ana" es siempre la misma Ana en la lista, en el juego, en el podio y en el video. Las excepciones son [los hechos a medida](#los-hechos-a-medida) y [quien eligió el suyo](#quien-eligió-el-suyo).

**Cada muñeco es alguien de la lista y hace algo que se entiende.** Nadie de relleno.

## En un minuto

```ts
import { crearGente, posar } from "./gente/gente";
import { crearVela } from "./gente/utileria";
import { clavesDeLasLineas } from "../../quien-es-quien";

const sala = motor.basura.add(crearGente(clavesDeLasLineas(nombres), { distancia: (i) => (i < 20 ? "cerca" : "lejos") }));
motor.escena.add(sala.malla);

// En cada cuadro, con la hora del juego:
for (let i = 0; i < sala.cuantos; i++) {
  sala.poner(i, x[i], 0, z[i], giro[i], escala);
  posar(sala, "alienta", t, i, { mira: [0, 30, 0] });
}
sala.fin();   // una vez, al final
```

Mira hacia +z, pisa en `y = 0` y mide `ALTO` (56) de los pies a la coronilla: para que mida 1,7 en tu mundo, `escala = 1.7 / ALTO`. Sean uno o doscientos es **una sola malla y una sola llamada de dibujo**, y otra más si hay mapa de sombras. La excepción es quien lleva ropa de la colección de Stellar, que suma una por cada logo (hasta tres). Toma la luz, la sombra y la niebla de tu escena.

Crear, poner, posar y sostener no van a cambiar.

## La cara

Ojos redondos con su brillo, cejas arqueadas, nariz de botón y una sonrisa curva (`cara.ts`). Qué ojos, qué boca y qué lentes le tocan a cada uno lo sigue diciendo la lista: quien ahí se ríe con los dientes, acá también. Antes la cara era el dibujo de la lista, cuadradito por cuadradito, sobre el vinilo: se reconocía, pero de cerca se veía dura.

- **Cada ojo y cada boca tiene su forma.** Si se suma una a la lista, hay que sumarla acá: una prueba falla si dos salen iguales o si una queda vacía.
- **Las pestañas largas** van solo con los pelos que la lista guarda para los nombres que se leen de mujer sin dudas. Ante la duda, los ojos de todos.
- **De lejos las líneas engordan.** A cuarenta píxeles de alto una sonrisa fina no se ve, así que la boca y los ojos cerrados se hacen más gruesos y más oscuros a medida que la persona se aleja.

## Los hechos a medida

A unos pocos nombres les toca un muñeco elegido a mano (`a-medida.ts`). Usan las mismas poses y ganan en el mismo dorado que todos, y a nadie más le cambia nada. En la lista, en el retrato y al comprobar un sorteo llevan su figura de siempre: solo en los juegos en 3D son otros.

No hay ningún nombre escrito: se guarda su marca, un número que sale de él. Eso evita que se lea, pero no es un secreto. Por eso en el código no se cuenta nada de esas personas.

Pesan más que los demás: hasta 26.000 triángulos de cerca, 2.100 de lejos y 1.300 de muy lejos. Una prueba mira que no pasen de ahí.

Sus formas propias (`a-medida-piezas.ts`, 7 KB) bajan aparte, solo si esa persona está en la lista. Quien llama a `crearGente` no hace nada: el muñeco sale en el momento con sus colores y la pieza más parecida, y se completa solo cuando llegan. Si no hay internet, se queda así.

## Quien eligió el suyo

En el vestidor (`src/vestidor/`) una persona cambia su piel, su cara, su pelo, su ropa y su festejo. Lo elegido viaja escrito al final de su clave, y quien llama a `crearGente` no hace nada: la clave ya lo trae.

- **Los colores elegidos**, también el de la piel, van en `paleta` en lugar de los de su nombre.
- **El festejo** (`festejos.ts`) se suma a la pose `gana`. Mueve solo las piernas y el cuerpo entero, así el premio no se cae ni le pasa por la cara. Quien gana sigue todo dorado. Baja con las piezas del vestidor: hasta que llega, queda el premio en alto y nada más.
- **Una pieza nueva** se suma al final de su lista en `CATALOGO` (`src/vestidor/codigo.ts`), nunca en el medio: los códigos ya guardados cuentan por orden.
- **Las piezas que solo salen del vestidor** (`ropero-piezas.ts`, menos de 9 KB) bajan aparte, y solo si alguien de la lista lleva una. Su nombre tiene dos palabras, y la primera es la pieza más parecida de las de siempre: `buzo cierre` sale como `buzo` hasta que llega la suya, y así queda si no hay internet.
- **El logo de Stellar** (`ropero-logos.ts`) es su archivo oficial en un parche plano, en una malla aparte: una sola por cada color de fondo para toda la sala, donde cada logo sigue al mismo hueso que su prenda. La prenda y su logo aparecen juntos o no aparecen. De muy lejos no se dibuja, porque no se podría leer. Las reglas de uso están en [docs/marca.md](../../../../docs/marca.md).
- **Nada atraviesa nada tampoco acá.** `ropero.test.ts` recorre cada pieza en todas las poses y a las tres distancias, y mira que nada tape el logo.

## El prendedor

Quien verificó su cuenta estrena un prendedor tejido, turquesa. **No es parte de la persona**: no está en su clave, en su paleta ni en su ropa, y ningún juego lo puede mostrar. Es un pedido del retrato, y hoy lo piden solo Tu cuenta y la fiesta de la cuenta verificada (`src/confirmado/`):

```ts
const encima = await elPrendedor(); // null si no bajó o si acá no hay 3D
const [suyo] = encima ? await pedirRetratos([clave], { vista: "entero", pose: "saluda", ya: true, encima }) : [null];
```

- Sin pedirlo, el retrato de siempre sale idéntico, y se guardan por separado.
- La pieza (`prendedor-pieza.ts`, 2,4 KB) baja aparte. Se cuelga del pecho con la persona ya posada, y se apoya sobre lo que lleve puesto: mide cuánto sobresalen la bufanda, el poncho, una correa o la cámara. Una ropa nueva no tiene que avisarle nada.
- Con `elPrendedor(true)` sale reflejado, para una imagen que se muestra dada vuelta.
- El estudio sabe solo que hay algo `encima` (`Encima`, en `estudio.ts`): lo trae quien lo pide, y con la llave de la cuenta verificada apagada no baja nada.
- Nunca es dorado: en un retrato en dorado no va.
- Si no baja, no se pide y queda la imagen.

`prendedor.test.ts` mira que nada lo atraviese con cada ropa y cada pelo, y `prendedor-aparte.test.ts`, que nadie más lo nombre.

## Las poses

`posar(sala, pose, t, i, como)`. Es una función de la hora: la misma hora da el mismo cuadro, y dos personas nunca se mueven a la vez.

| Pose | Qué hace |
|---|---|
| `quieto` | Respira, parpadea y se balancea apenas |
| `saluda`, `senala` | Con la mano hábil |
| `alienta` | Sube y baja un puño. Es la de quien mira un juego que todavía no terminó |
| `aplaude` | Para quien no ganó, cuando otro gana |
| `festeja` | Salta con los brazos arriba. **Recién con el golpe** |
| `lamenta` | Se agarra la cara y dice que no |
| `sostiene` | Las dos manos adelante, con algo encima |
| `sentado`, `monta` | Se ponen con `sala.sentar`, que recibe la altura del asiento o del lomo |
| `corre`, `junta` | Corre en el lugar, y agachado junta del piso |
| `tira`, `pega` | Un gesto que se hace una vez, con `avance` de 0 a 1. Sin `avance` se repite, igual que `ataja` y `bosteza` |
| `gana` | Los brazos en alto, para el premio |
| `ataja` | Salta, agarra algo en el aire y se lo lleva al pecho. En `ATRAPA` ya lo tiene: `sostener` desde ahí |
| `espia` | Mira por algo chico, con dos dedos delante de un ojo |
| `cuelga` | Agarrado de un tallo que baja del cielo, con los pies sueltos |
| `bosteza`, `cabecea` | Se tapa la boca y se estira, y la cabeza que se cae y vuelve de golpe |
| `duerme` | Hecho un ovillo en el piso, de costado. Ocupa unos 60 hacia el lado |

```ts
// De una pose a otra en 0,4 segundos.
posar(sala, "lamenta", t, i, { desde: "alienta", k: (t - salio) / 0.4 });

// Un gesto de una vez. En `SUELTA` se abre la mano, y en `GOLPE` llega el palo.
posar(sala, "tira", t, i, { avance: (t - empieza) / 1.2 });

// Que siga algo con la mirada. `atento`, de 0 a 1, lo hace de a poco.
posar(sala, "quieto", t, i, { mira: [rueda.x, rueda.y, rueda.z], atento: 1 });

// Con otra cara: `contento`, `fiesta` o `triste`.
posar(sala, "quieto", t, i, { animo: "triste" });
```

### Nada atraviesa nada

Quien pide una pose no tiene que cuidar nada de esto:

- **Los brazos rodean la cabeza.** Se mide cuánto ocupa cada peinado y cada gorro, y el codo y la mano se corren lo justo (`esquiva.ts`). La mano que va a la cara o agarra algo entre dos se queda en su lugar, y se corre solo el codo.
- **El pelo largo se recoge** cuando un hombro sube, y va para atrás cuando las manos van a la cara.
- **Una pollera sube el ruedo** al sentarse, al montar, al correr y al agacharse, lo justo para que las rodillas y los zapatos queden adentro.
- **Las manos se abren** para algo ancho. En `crearCosa`, `abraza` dice cuánto mide, y con `sostiene` y con `gana` lo agarran por los costados. Así va el ramo.

`a-medida.test.ts` recorre todas las poses con cada pelo y cada largo, y mira también que nadie dé un salto de un cuadro al otro.

## Lo que llevan

`sostener` le da una cosa a alguien y desde ahí la sigue sola. El cero de la cosa es por donde se agarra, y se mide en las unidades del muñeco. En `utileria.ts` ya están la vela, la argolla, el palo, la venda, el regalo y el ramo, y `crearCosa` hace otra en el mismo vinilo.

```ts
const vela = motor.basura.add(crearVela());
sala.sostener(i, vela.malla);                     // entre las dos manos, con "sostiene"

const argolla = motor.basura.add(crearArgolla());
sala.sostener(i, argolla.malla, "habil");         // en la mano hábil, con "tira"
if (avance >= SUELTA) sala.soltar(argolla.malla); // se queda donde está, y de ahí la mueve el juego

sala.sostener(i, crearPalo().malla, "habil");     // con "pega" lo agarran las dos manos
sala.sostener(i, crearVenda().malla, "cabeza");

sala.sostener(i, crearRegalo().malla);            // con "gana", en alto
```

**Muchas cosas iguales** van en una `InstancedMesh`, y `sala.agarre(i, donde, matriz)` dice dónde cae cada una. La soga del trompo es una línea que empieza en `agarre(i, "habil")` y termina en el trompo.

**La luz de una vela** no cuesta una luz: `sala.alumbrar(i, fuerza)` le ilumina la cara, la ropa y las manos, y `sala.oscurecer(i, cuanto)` lo deja en penumbra. `ejemplo-velas.ts` es una ronda entera de noche, para copiar.

**Montar una llama:** la altura del lomo, y el muñeco la acompaña.

```ts
sala.sentar(i, llama.x, llama.lomo, llama.z, llama.giro, escala);
posar(sala, "monta", t, i);
```

## Ganar

`sala.ganar(i)` lo pinta de dorado, y `crearResplandor(radio)` pone la luz de atrás. **El dorado y el resplandor son de quien ganó y de nadie más.** Solo con el golpe, nunca antes: ni un gesto, ni un lugar mejor, ni un color, ni que se esté armando su muñeco. Por eso todos van con el mismo detalle a la misma distancia, y quien gana sale de la misma sala que los demás.

**Los ojos que se ríen son dos arcos cerrados.** Donde cerrar los ojos quiere decir algo, como en la noche en vela, `crearGente(claves, { despiertos: true })` se los deja abiertos a todos hasta que festejan, y de lejos también se ve a quien los cierra.

## Quiénes son en cada juego

| Juego | Quiénes son y qué hacen | Lo que tiene y ningún otro |
|---|---|---|
| Carrera de llamas | Cada uno monta su llama (`monta`). Quien se queda en el camino tiende su aguayo y saluda a las que siguen (`saluda`, `alienta`) | La foto de llegada en blanco y negro, y la cinta que se corta |
| Sapo | Cada persona es una ranita, y su gente canta alrededor de la mesa y la fuente (`alienta`, `mira`) | Llueve, y la argolla queda de corona |
| Trompo | Cada uno tira su trompo (`tira`). Quien guarda el suyo hace girar la piola arriba de la cabeza hasta el final (`alienta`) | La piola: tira, pesca, gira y hace el remolino |
| Piñata | Todos en ronda. Quien pega va vendado (`pega`, el palo y la venda) y se turna. Cada dulce lo ataja su gente (`ataja`) y lo abraza | El dulce que se prende en las manos, la estrella que baja bailando y la mistura: es el único con papelitos |
| Ruleta | En la feria, cada uno con su foquito. Siguen la luz con la mirada (`mira`) | El apagón, y la ola que prende la ciudad |
| Guajojó | Cada uno cuida su vela (`sostiene`). Le da sueño (`bosteza`, `cabecea`) y se duerme en su hoja (`duerme`) | El ave que abre las alas, y el día que amanece |
| Toborochi | Cada uno sentado en su flor (`sentado`). A quien suelta el viento lo baja colgado de ella (`cuelga`) | El árbol que se llena de luz por dentro, la gente que baja en su flor y los sombreros que vuelan |
| Bolillas | Quien tira apoya una rodilla y saca el dedo (`senala` con `arregla`), y quien se fue alienta sentado en el pasto | Las luces de color en la tierra, y el sol que baja |

**Lo de la última columna es de ese juego y de ningún otro.** Nadie llora: `lamenta` va con `animo: "fiesta"`, o no va.

## Cuántos y a qué distancia

| `distancia` | Cuándo | Triángulos |
|---|---|---|
| `cerca` | Mide más de 150 píxeles en la pantalla | unos 8.700 |
| `lejos` | De 60 a 150 | unos 1.500 |
| `muylejos` | Menos de 60, o cuando son cientos en un celular viejo | unos 900 |

Si la cámara se acerca y se aleja, `crearGente(claves, { distancia: "lejos", cambia: true })` lleva las tres y `sala.segun(camara, altoDelLienzo)` elige la de cada uno por lo que mide, sin titilar en el límite. De entrada se arma solo la que se pidió: las otras, la primera vez que alguien las necesita. Con `cambia: ["cerca", "lejos"]` van solo esas, y las dos están desde el principio. Tener más versiones listas ocupa memoria, pero no cuesta nada por cuadro. Si las formas propias de alguien llegan después, las versiones que ya estaban se hacen otra vez en ese momento.

**A quien no se toca, no se lo calcula.** `fin()` rehace la cuenta solo de quien se posó, se movió de lugar o cambió de luz desde el cuadro anterior. Si alguien está lejos y quieto, alcanza con no posarlo en cada cuadro: queda como estaba.

Lo que suma la gente a un cuadro, en milisegundos, con la placa de video de una laptop. Entre paréntesis, lo que cuesta mover a todos (posar y `fin`), que lo hace el procesador: en un celular viejo, contá cinco veces más. A 60 cuadros por segundo hay 16 ms para todo.

| Calidad | 12 | 60 | 200 |
|---|---|---|---|
| `alta`, con mapa de sombras | 0,9 (0,2), todos de cerca | 1,5 (0,6), 20 de cerca | 3,8 (2,2), 24 de cerca |
| `media` | 0,3 (0,1), todos de cerca | 1,1 (0,6), de lejos | 2,7 (1,9), de lejos |
| `baja` y `minima` | 0,2 (0,1), de lejos | 0,8 (0,5), de lejos | 2,8 (1,9), muy lejos |

Estas medidas son de antes de que los brazos rodearan la cabeza. Con sesenta personas levantando los brazos, que es lo que más cuesta, eso suma medio milisegundo por cuadro. Con los brazos bajos casi no se nota.

Armar la sala tarda más que dibujarla: medio segundo con sesenta de cerca en una computadora lenta, y la quinta parte de lejos. Se arma al empezar, nunca en el medio del juego.

## Memoria y placas

`sala.destruir()` suelta todo, y con la última sala se van también los moldes. `motor.basura.add(sala)` lo hace solo al cerrar el juego. Los huesos viajan en una textura, que toda placa con WebGL2 sabe leer. Si una no pudiera, la misma malla se mueve sin ella: más lento y con menos brillo, pero nadie desaparece. Ahí se mueven, y suben a la placa, solo los puntos que se dibujan de quien cambió (`vestir`, en `vinilo.ts`).

Moldear a mucha gente de una vez se nota. Si hay tiempo antes, `for (const _ of moldear(claves, distancia))` lo hace de a una pieza por vuelta, y `const soltar = guardarMoldes()` los conserva hasta que se llame a `soltar()`, aunque no haya ninguna sala.
