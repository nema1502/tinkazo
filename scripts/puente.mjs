#!/usr/bin/env node
// Dónde está el dinero de un envío a Stellar por el puente de Circle, y cómo terminar de traerlo si quedó a la mitad.
// Anda sin el servicio y sin ninguna llave de Tinkazo. Sirve igual para un envío que hizo otro.
//
//   node scripts/puente.mjs ver 0x...
//   node scripts/puente.mjs terminar 0x... --si       (con PUENTE_LLAVE_LLEGADA en el entorno)
//   --red mainnet|testnet   --dominio 7
//
// Sale con 0 si llegó, con 1 si va en camino y con 2 si hay que mirarlo. El código es el mismo del servicio:
// workers/puente/src/rescate.ts. Ver workers/puente/README.md.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { module } = await runnerImport(join(root, "workers/puente/src/rescate.ts"), { root, configFile: false, logLevel: "error" });
process.exitCode = await module.correr(process.argv.slice(2), { llave: process.env.PUENTE_LLAVE_LLEGADA, decir: (linea) => console.log(linea) });
