# Las alternativas, y por qué Stellar

[In English](comparison.en.md)

Comprobado el 30 de diciembre de 2026. Si algo quedó viejo, abrí un issue.

## Para quien hace un sorteo

| | Qué te da | En quién tenés que confiar |
|---|---|---|
| Una planilla o una ruleta común en una página | Un nombre, en el acto y gratis | En quien está frente al teclado. No queda nada con que comprobar el resultado |
| [El servicio de sorteos de RANDOM.ORG](https://www.random.org/draws/) | Una empresa de afuera elige a quienes ganan y guarda un registro público | En RANDOM.ORG |
| [wheelofnames.io](https://wheelofnames.io/) | Una ruleta que puede cerrar la lista, elegir la hora y mandar un enlace antes de girar. Según su sitio, usa drand como nosotros y cualquiera revisa quién ganó en su navegador. No la probamos | Según su sitio, la cuenta la podés rehacer. El enlace es de su página |
| [Wallop](https://wallop.run) | Cierra la lista, usa drand como nosotros y además una segunda fuente pública, y muestra en una página pública todos los sorteos de cada organizador. Cualquiera rehace el sorteo. Todavía no abrió para todos: hay que anotarse en una lista de espera | La cuenta la podés rehacer. El registro es de Wallop, firmado y publicado para que otros lo copien |
| Tinkazo | Cierra la lista, usa drand y le muestra el sorteo a una sala. Cualquiera lo rehace | La cuenta la podés rehacer. El registro está en Stellar, una red pública que no controlamos |

wheelofnames.io y Wallop son los que más se nos parecen. La página pública con todos los sorteos de cada organizador es de Wallop, y nosotros no la tenemos. La nuestra muestra los otros sorteos recientes de quien organiza adentro de la página que comprueba cada uno.

Para un regalo chico entre amigos, una planilla alcanza.

## Para quien escribe contratos

Otros equipos usaron drand en Stellar antes que nosotros.

| | [Stellar-VRF](https://github.com/NibrasD/Stellar-VRF) | [Drand-Relay](https://github.com/kaankacar/Drand-Relay) | Tinkazo |
|---|---|---|---|
| Qué es | Un oráculo. Un contrato pide y un servicio de afuera entrega el número | Un relé que sube los números de drand y un contrato que los verifica | Un sorteo, para quien organiza y una sala |
| Qué tiene que seguir andando | El servicio del oráculo | El servicio que sube los números | Nada para la comprobación en sí. Cualquiera puede mandar el número para terminar un sorteo |
| Para quién es | Otros contratos | Otros contratos | Gente |

Los tres verifican la firma de drand adentro del contrato. Los dos primeros son piezas para otros contratos, y buenas. Por eso no publicamos otra más. Si estás escribiendo tu propio contrato, hay un [ejemplo corto para copiar](../examples/drand-randomness/README.es.md), con sus pruebas. También escribimos una guía para la documentación de Stellar que compara las formas de conseguir azar, y está [esperando revisión](https://github.com/stellar/stellar-docs/pull/3223). La comprobación de nuestro contrato está en [`drand.rs`](../contracts/raffle/src/drand.rs).

## Por qué Stellar

- **El contrato comprueba el número por su cuenta.** Stellar trae incorporadas las operaciones para esa firma ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md)). No hay nadie en el medio en quien confiar.
- **Nadie puede editar el registro,** tampoco nosotros. El contrato no tiene administrador ni se puede actualizar.
- **La gente no necesita saber que está ahí.** Quien organiza entra con Google y cierra la lista con su huella, su cara o su PIN. Quien participa no necesita una billetera.

Lo que cobra la red cambia con el tiempo. Las medidas, con su fecha, están en [despliegues](deployments.md).
