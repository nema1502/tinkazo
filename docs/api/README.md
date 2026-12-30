# Contrato HTTP propuesto

**Es una propuesta y el servicio todavía no existe.** No hay ninguna dirección a la que mandar datos.

**This is a proposal and the service does not exist yet.** There is no address to send data to.

[OpenAPI 3.1.1](../../public/docs/openapi-v1.yaml) se sirve como archivo estático en `/docs/openapi-v1.yaml`. El servidor `.invalid` es ficticio.

Todavía no cubre lo que el SDK ya hace con `id`, con `codes` ni con el código de quienes ganan.

## Comprobar un cambio

Desde la raíz, con las dependencias del proyecto y Python 3.12 o posterior (en Windows, `python` en lugar de `python3`):

```sh
python3 -m pip install -r packages/api/requirements.txt
python3 packages/api/check.py
pnpm exec vitest run packages/api/contract.test.mjs
```

La primera prueba resuelve referencias locales, valida esquemas y ejemplos y protege rutas, permisos, cabeceras y veredictos de v1. Ambas usan `packages/api/cases.json`. Cada fila contiene un título, opciones y la expectativa. `true` pasa ambas pruebas, `false` falla en ambas. Un código identifica un rechazo de `review` que el esquema por sí solo no detecta, por ejemplo el peso del texto en UTF-8. No se debe aceptar un pedido sólo porque cumpla el esquema.

Para validar también la estructura OpenAPI completa y comparar con la última versión publicada de la misma serie, usá `openapi-spec-validator` con soporte 3.1 y `oasdiff` sobre archivos locales. Guardá la referencia anterior sin modificar fuera del repositorio. La primera propuesta no tiene versión anterior.

```sh
openapi-spec-validator public/docs/openapi-v1.yaml
oasdiff breaking "$ANTERIOR" public/docs/openapi-v1.yaml --fail-on WARN
```

No reemplaces la referencia para silenciar un cambio incompatible. Revisá también los cambios de significado en las descripciones y aplicá la política de versiones del documento.
