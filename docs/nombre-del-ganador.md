# Volver a mostrar el nombre de quien ganó y poder retirarlo

**Recomendación para #752: separar el nombre que se muestra del comprobante que se verifica.** Esta propuesta no habilita almacenamiento ni cambia la [política de privacidad](privacidad.md).

## Qué se puede retirar

En Stellar quedan la huella y los puestos, no los nombres de la lista. El [enlace largo](privacidad.md#en-el-enlace-que-comprueba-un-sorteo) contiene la lista entera. Un [enlace corto](../workers/enlaces/README.md) guarda una copia cifrada que no vence. Borrar esa copia afecta a todos los que usan el enlace y no borra el enlace largo, una foto ni una descarga. Tampoco se puede editar una fila de la lista original y seguir comprobando la misma huella.

La acción «Sacar mi nombre» debe decir **de dónde** lo saca. La propuesta cubre las vistas de Tinkazo que consulten la publicación nueva, no las copias anteriores ni los comprobantes ya enviados.

## Dos alternativas

| | Simple: ocultar en este aparato | Completa: retirar de las vistas compartidas |
|---|---|---|
| Qué se conserva | El comprobante local actual y una preferencia del navegador. | El comprobante separado y una publicación opcional del nombre por sorteo y puesto, fuera de Stellar. |
| Al volver desde otro equipo | La preferencia no viaja. Si se borran los datos locales, se pierde. | La vista consulta la publicación. Si se retiró o no se puede consultar, muestra solo el puesto. |
| Quién puede actuar | Quien usa ese aparato, no necesariamente quien ganó. | Solo quien acredite su derecho sobre ese puesto. Conocer el nombre o abrir el enlace no lo acredita. |
| Costo | Sin servicio nuevo, pero no cumple el retiro compartido. | Requiere acordar consentimiento, autorización, conservación, copias y recuperación. |

## Elección propuesta y prueba de aceptación

La versión simple no alcanza para prometer el retiro en otros equipos. Para la completa, resolver la autorización **antes** de ofrecer el botón. El permiso para retirar un puesto no debe permitir borrar el sorteo ni alterar otro premio. No guardar nombres en títulos públicos ni en la cadena.

1. Con datos ficticios, mostrar dos puestos con el mismo nombre. Reabrir en otro navegador sin depender del almacenamiento del primero.
2. Con la autorización ya establecida, retirar uno con un toque. Repetir tras un corte de conexión sin restaurar el nombre. No confirmar el retiro hasta que se haya guardado.
3. Volver a abrir ambas vistas. El puesto retirado sigue sin nombre; el otro no cambia. El comprobante original da el mismo resultado. Explicar por separado qué copias siguen siendo legibles.

**Antes de implementar:** ¿qué vistas deben dejar de mostrar el nombre, quién acredita el derecho de quien ganó sin cuenta y qué se conserva sin vencimiento, incluso después del retiro? Sin ese acuerdo no corresponde activar la publicación.
