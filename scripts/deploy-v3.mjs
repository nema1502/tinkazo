#!/usr/bin/env node
/**
 * Despliega el contrato v3 (contracts/raffle-v3) y lo registra. El v2 se despliega con scripts/deploy.sh.
 *
 * Uso:
 *   node scripts/deploy-v3.mjs <testnet|mainnet> [identidad] --wasm archivo.wasm --first-room N
 *        [--sha256 huella] [--id C...] [--ensayo] [--red-propia http://localhost:8000]
 *
 *   identidad     el nombre de la identidad de stellar-cli. En la red de prueba, por defecto tinkazo-deployer. En la
 *                 principal es obligatoria y no puede ser esa.
 *   --wasm        el .wasm del release. Este guion no compila. Solo acepta el archivo cuya huella está escrita en
 *                 scripts/lib/huella-v3.mjs, firmado por GitHub en el release de una versión (vN.N.N) y desde un commit que esté
 *                 en main, en las dos redes. A la principal, además, solo va si ya corre en la de prueba.
 *   --first-room  el número de la primera sala: 10001 en la red principal y 100001 en la de prueba, y ningún otro. Se escribe
 *                 igual, porque no se puede cambiar después, y se compara con el próximo número del contrato v2.
 *   --sha256      la huella del .wasm del release. En la red principal es obligatoria.
 *   --id          no despliega: retoma ese contrato, que ya existe, desde las comprobaciones.
 *   --ensayo      comprueba todo, muestra la pantalla y para ahí. No manda ni escribe nada.
 *   --red-propia  solo para ensayar, y solo con testnet: la raíz de una red armada en esta misma máquina (scripts/ensayo-v3.mjs).
 *                 Se corre en una copia del repositorio con la lista preparada para esa red. Con otra dirección no sigue.
 *
 * Primero comprueba todo y lo muestra: qué se sube, con qué cuenta, cuánto cuesta ahora y cuánto saldo queda. Si algo está
 * en rojo no manda nada. Después sube el código, crea el contrato, comprueba en la red su código y su primera sala, llama a
 * `extend`, busca la transacción que creó el contrato y escribe docs/deployments.md, docs/protocolo-v3.md (§13.1) y
 * src/stellar/deployments.json. En la red de prueba, el de ensayo de la lista se reemplaza por el nuevo. Mientras tanto deja una
 * marca en .despliegue/<red>-v3.en-curso, que se borra al registrar.
 *
 * Salidas: 0 bien, 1 algo frenó o falló, 2 una opción mal escrita. Los pasos, en docs/deployments.md. La lógica y el porqué
 * de cada freno, en scripts/lib/despliegue-v3.mjs.
 */
import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hacerCorrer } from "./lib/correr-orden.mjs";
import { desplegarV3 } from "./lib/despliegue-v3.mjs";

const entorno = {
  raiz: resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  pedir: (url, opciones) => fetch(url, opciones),
  correr: hacerCorrer(process.env),
  esperar: (ms) => new Promise((listo) => setTimeout(listo, ms)),
  decir: (texto) => console.log(texto),
  quejarse: (texto) => console.error(texto),
  enCurso: null,
  /** La carpeta con la copia del .wasm, mientras exista. */
  temporal: null,
};

// Un corte a mitad de camino (Ctrl+C, la ventana cerrada) también deja dicho qué mirar, y no deja la copia del .wasm atrás.
for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(senal, () => {
    if (entorno.enCurso) console.error(`\n${entorno.enCurso}`);
    try {
      if (entorno.temporal) rmSync(entorno.temporal, { recursive: true, force: true });
    } catch {
      // Si el comando que la estaba leyendo todavía la tiene tomada, queda en la carpeta temporal del sistema.
    }
    process.exit(1);
  });
}

process.exitCode = await desplegarV3(process.argv.slice(2), entorno);
