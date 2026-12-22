# La gente de Tinkazo en 3D

El mismo personaje que alguien tiene en la lista, hecho juguete de vinilo: la misma cara, el mismo gorro, la misma ropa. Sale de la clave de su nombre (`src/personajes/`), así que "Ana" es siempre la misma Ana en la lista, en el juego, en el podio y en el video.

**Cada muñeco es alguien de la lista y hace algo que se entiende.** Nadie de relleno.

## En un minuto

```ts
import { crearGente, posar } from "./gente/gente";
import { crearVela } from "./gente/utileria";
import { clavesDeLista } from "../../personajes/lista";

const sala = motor.basura.add(crearGente(clavesDeLista(nombres), { distancia: (i) => (i < 20 ? "cerca" : "lejos") }));
motor.escena.add(sala.malla);

// En cada cuadro, con la hora del juego:
for (let i = 0; i < sala.cuantos; i++) {
  sala.poner(i, x[i], 0, z[i], giro[i], escala);
  posar(sala, "alienta", t, i, { mira: [0, 30, 0] });
}
sala.fin();   // una vez, al final
```

Mira hacia +z, pisa en `y = 0` y mide `ALTO` (56) de los pies a la coronilla: para que mida 1,7 en tu mundo, `escala = 1.7 / ALTO`. Sean uno o doscientos es **una sola malla y una sola llamada de dibujo**, y otra más si hay mapa de sombras. Toma la luz, la sombra y la niebla de tu escena.

Crear, poner, posar y sostener no van a cambiar.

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

## Lo que llevan

`sostener` le da una cosa a alguien y desde ahí la sigue sola. El cero de la cosa es por donde se agarra, y se mide en las unidades del muñeco. En `utileria.ts` ya están la vela, la argolla, el palo, la venda y el regalo, y `crearCosa` hace otra en el mismo vinilo.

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
| Bolillas | Cada uno levanta la canica que le vuelve a la mano (`alienta`) | El color que queda pintado en el piso, y el sol que se va |

**Lo de la última columna es de ese juego y de ningún otro.** Nadie llora: `lamenta` va con `animo: "fiesta"`, o no va.

## Cuántos y a qué distancia

| `distancia` | Cuándo | Triángulos |
|---|---|---|
| `cerca` | Mide más de 150 píxeles en la pantalla | unos 8.000 |
| `lejos` | De 60 a 150 | unos 1.300 |
| `muylejos` | Menos de 60, o cuando son cientos en un celular viejo | unos 770 |

Si la cámara se acerca y se aleja, `crearGente(claves, { distancia: "lejos", cambia: true })` guarda las tres y `sala.segun(camara, altoDelLienzo)` elige la de cada uno por lo que mide, sin titilar en el límite.

Lo que suma la gente a un cuadro, en milisegundos, con la placa de video de una laptop. Entre paréntesis, lo que cuesta mover a todos (posar y `fin`), que lo hace el procesador: en un celular viejo, contá cinco veces más. A 60 cuadros por segundo hay 16 ms para todo.

| Calidad | 12 | 60 | 200 |
|---|---|---|---|
| `alta`, con mapa de sombras | 0,9 (0,2), todos de cerca | 1,5 (0,6), 20 de cerca | 3,8 (2,2), 24 de cerca |
| `media` | 0,3 (0,1), todos de cerca | 1,1 (0,6), de lejos | 2,7 (1,9), de lejos |
| `baja` y `minima` | 0,2 (0,1), de lejos | 0,8 (0,5), de lejos | 2,8 (1,9), muy lejos |

Armar la sala tarda más que dibujarla: medio segundo con sesenta de cerca en una computadora lenta, y la quinta parte de lejos. Se arma al empezar, nunca en el medio del juego.

## Memoria y placas

`sala.destruir()` suelta todo, y con la última sala se van también los moldes. `motor.basura.add(sala)` lo hace solo al cerrar el juego. Los huesos viajan en una textura, que toda placa con WebGL2 sabe leer. Si una no pudiera, la misma malla se mueve sin ella: más lento y con menos brillo, pero nadie desaparece.
