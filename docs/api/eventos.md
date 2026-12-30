# Avisos de sorteo v1: propuesta para la red de prueba

Todavía no hay entregas. `eventsForChange` en `packages/api/draw-events.mjs` prepara el cuerpo de cada aviso a partir de dos estados consecutivos del mismo sorteo. No firma, no acepta destinos ni hace pedidos de red.

| Tipo | Cuándo se emite |
|---|---|
| `seal-confirmed` | El sello pasa a confirmado. Un envío sin confirmar no alcanza. |
| `result-available` | Se conoce el resultado, aunque falte grabarlo. |
| `record-confirmed` | La red confirma el registro del resultado. |
| `failed` | El trabajo falla definitivamente. No invalida un resultado conocido. |

```json
{
  "version": 1,
  "type": "result-available",
  "id": "testnet:d_7Ksx9:3:result-available",
  "drawId": "d_7Ksx9",
  "stateVersion": 3,
  "occurredAt": "2026-12-29T12:00:00.000Z"
}
```

El servicio debe aislar cada proyecto y entorno **antes** de comparar estados. La versión del estado es un entero positivo creciente por sorteo. La fecha UTC con milisegundos corresponde al cambio, no al intento de entrega. Una transición puede producir varios avisos con la misma versión y distintos identificadores. No se incluyen nombres, comprobantes, claves ni enlaces.

## Al integrar la entrega

Guardar cada aviso junto al cambio en la misma transacción. Enviar después de confirmar, sin bloquear el sorteo. Un reenvío conserva el cuerpo y el identificador, no vuelve a sortear.

El receptor debe comprobar la firma del cuerpo original y la vigencia de la entrega antes de confiar en los datos. No hay un esquema de firma habilitado todavía. Dentro del proyecto y entorno, guardar el identificador junto con la acción pendiente de forma atómica. Si ya existe, no repetir la acción. Usar la misma clave de idempotencia para el sistema externo. Si llega una versión anterior o falta un aviso, consultar el estado autorizado por ID antes de actuar. El aviso no sustituye al comprobante.

Para comprobar los cambios de estado sin credenciales: `pnpm exec vitest run packages/api/draw-events.test.mjs`.
