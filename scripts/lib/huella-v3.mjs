/**
 * El .wasm del contrato v3 que se despliega: su huella y con qué orden sale. Sin dependencias y sin efectos al importarse, porque
 * lo usan el despliegue (scripts/lib/despliegue-v3.mjs), la comprobación (scripts/comprobar-v3.mjs), la integración continua y el
 * release.
 *
 * El contrato no se puede cambiar después de subido, así que el archivo está escrito acá y ningún otro se despliega. Un cambio en
 * contracts/raffle-v3/src, aunque sea de un comentario de un tipo, o en la versión del kit, de Rust o de la herramienta de Stellar,
 * da otra huella: la integración continua lo dice en el mismo pedido. Si el cambio es a propósito, se cambia acá después de
 * revisar el contrato de nuevo.
 */
export const HUELLA_DEL_V3 = "ecc47b4ace4ccba33fdfc103802e8a81110345ec8726186cf144fce103aa1e99";
export const BYTES_DEL_V3 = 35_559;

/** La herramienta de Stellar con que se arma, se prueba y se despliega: la de release.yml y ci.yml (una prueba lo exige). */
export const CLI_DEL_V3 = "30.1.0";

/** El repositorio y el flujo que arman y firman el .wasm del release. */
export const REPOSITORIO = "nema1502/tinkazo";
export const FLUJO_DEL_RELEASE = `${REPOSITORIO}/.github/workflows/release.yml`;

export const CARPETA_DEL_CONTRATO = "contracts/raffle-v3";
export const DONDE_QUEDA_EL_WASM = `${CARPETA_DEL_CONTRATO}/target/wasm32v1-none/release/tinkazo_raffle_v3.wasm`;
/** La orden del release, desde la carpeta del contrato. `source_repo` va adentro del .wasm y lo une con su firma de GitHub. */
export const ARMAR_EL_V3 = Object.freeze(["contract", "build", "--locked", "--meta", `source_repo=github:${REPOSITORIO}`]);
