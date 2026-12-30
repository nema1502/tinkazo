#!/usr/bin/env node
/**
 * El armado en seco de la sala que se despliega: `wrangler deploy --dry-run` con su `wrangler.toml` de verdad. No despliega ni sube
 * nada, ni tiene cómo. Se arma y se revisa igual que el portero (`workers/patrocinio/prueba-local/armado.mjs`, que dice qué mira y
 * con qué código sale). Acá va lo propio de la sala: qué puede traer su toml y qué no puede ir como variable.
 *
 *   node workers/sala/prueba-local/armado.mjs
 *
 * Se corre antes de desplegar la sala (README de la sala), y lo corre el ensayo con un botón.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { revisarTomlContra } from "../../../scripts/lib/wrangler-local.mjs";
import { SECRETOS_DEL_PORTERO, armarElServicio } from "../../patrocinio/prueba-local/armado.mjs";

const SALA = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Lo único que puede traer el `wrangler.toml` de la sala. Una clave nueva se suma acá, con su forma, en el mismo cambio que la agrega. */
const PERMITIDO_EN_LA_SALA = Object.freeze({
  "": Object.freeze({ name: "texto", account_id: "texto", main: Object.freeze({ exacto: "src/index.ts" }), compatibility_date: "texto", workers_dev: "falso", routes: "ruta" }),
  "[observability]": Object.freeze({ enabled: "booleano" }),
  // Los registros de cada pedido guardarían la dirección de red de quien se anota: acá solo pueden ir apagados.
  "[observability.logs]": Object.freeze({ enabled: "booleano", invocation_logs: "falso" }),
  "[[durable_objects.bindings]]": Object.freeze({ name: "texto", class_name: "texto" }),
  "[[send_email]]": Object.freeze({ name: "texto" }),
  "[[migrations]]": Object.freeze({ tag: "texto", new_sqlite_classes: "lista" }),
  "[vars]": "variables",
});

/** Los secretos de la sala y lo que solo vale para probar en local. */
const NO_VARIABLES = Object.freeze([...SECRETOS_DEL_PORTERO, "CAMPANAS_LLAVE_AUTO", "LLAVE_CAMPANAS_PRUEBA", "VIDA_PRUEBA_MS"]);

/** El armado en seco de la sala, con su revisión. Las opciones son las de `armarElServicio`. */
export const armarLaSala = (opciones = {}) =>
  armarElServicio({
    servicio: SALA,
    nombre: "sala",
    revisarToml: (texto) => revisarTomlContra(texto, PERMITIDO_EN_LA_SALA, "el wrangler.toml de la sala"),
    armados: [{ nombre: "sala", env: null, revisar: { variable: "PORTERO_URL", noVariables: NO_VARIABLES } }],
    limpio: "La sala que se despliega sale limpia.",
    ...opciones,
  });

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) process.exit(armarLaSala());
