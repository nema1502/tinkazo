# tinkazo-mcp

Pedile a tu asistente que sortee entre la gente de un archivo. A él le llega quiénes salieron, y a vos te queda un comprobante que cualquiera comprueba en [Stellar](https://stellar.org). Corre en tu computadora, y Tinkazo no le muestra los nombres de los demás.

[In English](README.md)

> Vos: Quedan 20 lugares y hay una lista de espera en espera.csv. Sortealos, con 10 suplentes.
>
> Asistente: Había 130 personas. Estas son las 20, en orden, y los 10 suplentes. El comprobante está en tu carpeta.
>
> Vos: No me gustó. Hacelo de nuevo.
>
> Asistente: Esta gente ya estuvo en el sorteo número 1687, y ese es el que vale.

## Probalo sin asistente

Todavía no está en npm, así que un paquete con este nombre ahí no es nuestro. Con Node 24 y pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
node packages/mcp/demo.mjs
```

Inventa 130 personas, sortea 20 lugares y 10 suplentes en la red de prueba, lo pide de nuevo y comprueba el comprobante. Tarda cerca de un minuto y no necesita cuenta ni llave.

## Sumalo a tu asistente

La demo ya lo armó. Si te la salteaste, corré `pnpm --filter "./packages/mcp" build`. Casi todos los programas que hablan MCP reciben esto en su configuración:

```json
{
  "mcpServers": {
    "tinkazo": {
      "command": "node",
      "args": ["/ruta/a/tinkazo/packages/mcp/dist/tinkazo-mcp.js", "--folder", "/ruta/a/tus/listas"]
    }
  }
}
```

Solo lee listas de esa carpeta (`.csv`, `.tsv`, `.txt` y `.xlsx`), y ahí guarda los comprobantes.

Empezá el archivo con una fila de encabezados, o directo con los nombres, una persona por renglón. Si el nombre y el apellido están en dos columnas, los junta. Si no queda claro qué columna tiene los nombres o un nombre está dos veces, lo dice apenas lee el archivo, con el renglón que hay que arreglar. Si hay algo de la lista que tenés que mirar, no la sella en ese mismo pedido: el aviso le llega primero al asistente, para que te lo diga. No dejes un título arriba de los nombres: avisa de los que reconoce, pero no los reconoce todos, y uno que quede entra al sorteo como una persona.

**Uso permitido:** entrar es gratis, y tener más participaciones también. No lo uses para un sorteo donde se paga por estar o por tener más chances.

## Lo que puede hacer el asistente

- `search` busca qué hay.
- `execute` corre un programa corto que sortea o lee Stellar. Corre en una caja cerrada: sin red, sin archivos, 50 segundos como mucho, porque muchos asistentes dejan de esperar al minuto. Un sorteo tarda un poco más, así que lo normal es que el asistente pida dos veces: en el medio la lista queda sellada.
- `check` dice si un sorteo es de verdad, tuyo o de otra persona, y qué no prueba eso. También dice si alguien tenía más chances que el resto. Recibe el archivo del comprobante o su enlace entero. Si alguien cambió la página del archivo, como los nombres de quienes ganaron, no la da por buena. De un enlace suelto comprueba solo el enlace, y no el mensaje en el que vino. Un enlace corto (`tinkazo.app/c/...`) hay que abrirlo antes en un navegador.

### Consultar juegos desde el código

Las consultas vienen apagadas. La línea de comandos sigue ofreciendo las mismas tres herramientas. Si integrás `createServer` desde el código fuente, pasale en `games` los identificadores permitidos para la cuenta. El servidor muestra solo los que también aparecen en el selector. No acepta permisos del asistente ni inicia sesión.

- `list_games` muestra nombres, descripciones y límites.
- `get_game` acepta `{"game":"la carrera de llamas"}` o `{"game":"race"}`. Si hay varias coincidencias, preguntá cuál quiere la persona.
- `recommend_games` con `{"entries":20,"winners":2,"alternates":1}` compara los juegos para tres puestos. `entries` es el total de participaciones, no de personas: quien tiene tres cuenta tres. `status` dice cuánto conviene cada uno, con la misma regla que `recommendGames` del SDK. Solo `incompatible` impide usar el juego. No lo cambies sin preguntar.

Ninguna consulta necesita nombres, guarda datos ni sella el sorteo.

## Nadie sortea hasta que le guste

Pedir el mismo sorteo de nuevo da la misma gente. Otro sorteo con gente que ya estuvo en uno necesita un motivo y tu sí. Cuenta personas y no listas, mientras está abierto: pregunta cuando vuelve la mitad de la lista más corta, o cinco personas, o alguien que ya estuvo en dos sorteos, por más nombres nuevos que vengan con ellos. Se guía por los nombres, y por el nombre, el correo, el teléfono o el documento que cada quien tiene en su renglón del archivo, así que sortear por correo en vez de por nombre no lo esquiva, tampoco si el archivo tiene una columna más. Otras personas que se llaman igual también cuentan, y eso lo podés decir en el motivo. Ahí, dos sorteos que comparten la mitad de la lista más corta o más, como un segundo premio que aprobaste, cuentan como uno. Otras chances para la misma gente cuentan como otro sorteo. Si el programa de tu asistente sabe preguntarte, te pregunta ahí. Si no, decís que sí en tu terminal:

```bash
node /ruta/a/tinkazo/packages/mcp/dist/tinkazo-mcp.js approve
```

El motivo queda escrito en el comprobante público. Si decís que no, no te vuelve a preguntar por esa lista, ni por otra con la mitad de la misma gente, hasta que lo abras de nuevo. Una lista con los demás solos, que nunca estuvieron en un sorteo, sí se puede sortear. Si vuelve menos de la mitad puede ser otro grupo, así que vale la regla de arriba: con cinco personas o más, o con alguien que ya estuvo en dos sorteos, te pregunta una vez más. Con menos que eso sortea sin preguntar. Después del segundo no, deja de preguntar por quienes volvieron. Si en una lista vuelve gente como para preguntarte, al leerla le dice ahí mismo al asistente que ya dijiste que no. Si la lista se leyó antes de ese sorteo, se lo dice junto con quiénes salieron. Si vuelven muy pocas personas, lo dice al pedir el sorteo. La pregunta dice cuántas de las personas ya estuvieron en un sorteo, y si alguien tiene más chances que el resto.

Si en la red ya hay un sorteo de tu lista y su comprobante no está en tu carpeta, no lo toma como tuyo: lo puede haber sellado otra persona que tenga la lista. Te lo dice, y uno nuevo también necesita tu sí. Mientras está abierto se acuerda de esa gente, igual que con los sorteos propios: cambiar un nombre no la vuelve una lista nueva.

## Lo que no hace

- **No sella sorteos oficiales.** Solo en la red de prueba, que se borra cada tanto. Para un premio de verdad, hacelo vos en [tinkazo.app](https://tinkazo.app). El asistente puede dejarte la lista exacta en un archivo de tu carpeta y decirte los pasos, y vos la subís ahí.
- **No frena cuántas veces pide cada persona, no reparte códigos y no deja que otro pague la comisión de la red.** Eso llega en una versión siguiente.
- **No pasa de 32 lugares** por sorteo, contando suplentes. Con la lista que te deja para subir al sitio podés pedir hasta 300, también contando suplentes.
- **No puede borrar lo que el asistente ya vio.** Si pegaste la lista en la conversación, o el asistente puede abrir archivos por su cuenta, él puede ver los nombres y la empresa que lo maneja también. Lo que Tinkazo promete es esto: no le muestra la lista al asistente, solo quiénes salieron, y no la manda a ningún servidor.
- **No esconde a quienes salieron.** Un orden, o tantos ganadores como personas, le muestra a todos al asistente. Si elegís la columna de los correos, lo que ve son correos.
- **No acepta a nadie en tu evento.** Te dice quiénes salieron. Los aceptás vos donde manejás el evento.
- **No se da cuenta de todo después de cerrarlo.** Mientras está abierto, reconoce una lista con unas pocas personas cambiadas, o con los nombres escritos con otros signos o con letras chiquitas o en círculos. No reconoce una lista que escribió el asistente con una letra cambiada en cada nombre, o con letras que solo se ven iguales, como las mayúsculas chiquitas o las de otro alfabeto. Una vez cerrado, solo reconoce exactamente la misma lista, entre los últimos 98 sorteos de la red. De un sorteo retomado por su número se acuerda por los nombres del comprobante y no por los renglones del archivo, así que la misma gente por su correo pasaría si el archivo ya no trae los nombres. La misma gente con otro relleno pasaría como una lista nueva. También un sorteo hecho con otro programa. Cada uno queda público en la red.
- **No es un candado contra un asistente que maneja toda tu computadora.** Uno que escribe en tu terminal también podría escribir tu sí.
- **No le esconde la lista a quien tiene el comprobante.** El archivo lleva todos los nombres. Compartilo con quien puede verlos.
- **La página de tinkazo.app muestra a los suplentes como si hubieran ganado**, todos en una sola lista y en orden. El archivo del comprobante los muestra aparte.
- **Todavía no junta más participaciones con varias personas ganadoras distintas.** Cuando alguien tiene más participaciones, un sorteo tiene una sola persona ganadora y ningún suplente, salvo que la misma persona pueda ganar dos veces.
- **Un programa escrito a propósito para trabarlo puede dejarlo colgado.** Cerralo y abrilo de nuevo: los sorteos ya sellados no se pierden.

## Cuánto lee el asistente

Contado con la codificación `o200k_base` de `gpt-tokenizer`, el 24 de diciembre de 2026. Tu asistente puede contar un poco distinto.

| | Tokens |
| --- | --- |
| Las tres herramientas, siempre cargadas | 525 |
| Cada búsqueda | 100 a 950 |
| Una lista de 190 personas, si la leyera el asistente | 2.279 |
| Lo que recibe en su lugar | 25 |
| 43 avisos de la red, leídos uno por uno | 6.632 |
| El programa que los cuenta, y su respuesta | 169 |

Ahorra mucho cuando hay mucho para leer. Para un solo sorteo corto, sellar y sortear con un programa no ahorra nada frente a dos herramientas comunes.

MIT
