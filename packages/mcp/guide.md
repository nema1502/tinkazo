# Cómo integrar la ayuda pública (#950)

**Es una propuesta y está apagada.** La guía lo dice arriba, y nombra las herramientas que tiene cada servidor. Una prueba las compara con el código.

`src/guide.ts` exporta un manejador de `Request` a `Promise<Response>`. No abre puertos ni registra rutas. Sin `enabled: true` responde 404. No lo conectes al servidor local ni le pases la sesión de quien consulta.

En el futuro adaptador HTTP, derivá solo `/docs` y `/docs-mcp` a esta función. Usá el mismo origen HTTPS que para `/mcp`, sin barra final, fijado por configuración de confianza. No lo armes con `Host`, cabeceras reenviadas ni la URL del pedido.

```ts
const help = guideHandler({ origin: "https://asistente.example", enabled: false });
// Dentro de las dos rutas de ayuda:
return help(request);
```

- `GET /docs` entrega Markdown en español. `?lang=en` elige inglés en ambas rutas.
- `POST /docs-mcp` usa Streamable HTTP sin sesión. Cada pedido crea un servidor de solo lectura, con respuestas JSON y tres herramientas sin argumentos. Un navegador que pide HTML por GET va a la guía.
- Para probar sin red, corré `node_modules/.bin/vitest run packages/mcp/src/guide.test.ts`. Los ejemplos del servidor local se contrastan con las herramientas reales en memoria y una red simulada. El ejemplo de `execute` solo suma.

## Antes de habilitar

1. Acordar con dirección el origen, el adaptador y la activación. Aplicar los límites de tráfico y tamaño del servicio antes del manejador. Evitar registrar cuerpos, cabeceras de autorización o consultas privadas.
2. Coordinar con #949 las instrucciones iniciales de `/mcp` para leer `/docs` antes de actuar. Validar la autorización, la revocación y los ejemplos autenticados con el servidor remoto. La ayuda no concede permisos.
3. Al incorporar #951 a #954, actualizar las fichas y probar la elección del juego, la confirmación, la espera y la entrega del enlace, que abre la página de comprobar, antes de presentar ese recorrido como disponible. Hoy es solo un ejemplo previsto.
