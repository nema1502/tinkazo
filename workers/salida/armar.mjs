#!/usr/bin/env node
/**
 * Arma la página de `pagina/` en un solo HTML: el guion, el estilo y las llamas van adentro, y la política de contenido lleva la huella (SHA-256)
 * del guion y la del estilo. Cualquier otro guion, aunque alguien lograra meterlo en la página, no corre.
 *
 * Con quién puede hablar sale de la misma red con que se arma (`pagina/lugares.ts`): dos servidores de la red, Horizon, Circle y el servicio que
 * paga el envío. Con nadie más, y ninguno es de Tinkazo.
 *
 * Qué red va lo dice `configuracion.json`. La de verdad está lista y no se arma mientras no esté prendida ahí.
 *
 *   SALIDA_DESPLEGADOR=G… node workers/salida/armar.mjs        la de prueba, con quien crea las cuentas de esa corrida
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, runnerImport } from "vite";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..", "..");
const deLaPagina = (nombre) => join(aqui, "pagina", nombre);
/** El navegador lee los finales de línea como uno solo antes de sacar la huella: acá también. */
const conUnSoloFinal = (texto) => texto.replaceAll("\r\n", "\n");
const huella = (texto) => `'sha256-${createHash("sha256").update(texto, "utf8").digest("base64")}'`;

export const leerConfiguracion = () => JSON.parse(readFileSync(join(aqui, "configuracion.json"), "utf8"));
const ES_UNA_CUENTA = /^G[A-Z2-7]{55}$/;

/** El guion de la página, en un solo archivo. */
async function guion(entrada, define) {
  const salida = await build({
    configFile: false,
    envDir: false,
    publicDir: false,
    root: raiz,
    logLevel: "warn",
    define,
    build: { write: false, minify: true, target: "es2020", assetsInlineLimit: Number.MAX_SAFE_INTEGER, lib: { entry: deLaPagina(entrada), formats: ["iife"], name: "pagina" } },
  });
  const trozos = [salida].flat().flatMap((s) => s.output);
  if (trozos.length !== 1 || trozos[0].type !== "chunk") throw new Error("la página tiene que salir en un solo guion");
  return conUnSoloFinal(trozos[0].code).trim();
}

/** Pone `texto` donde el molde dice `marca`, que tiene que estar una sola vez. */
function poner(molde, marca, texto) {
  const partes = molde.split(marca);
  if (partes.length !== 2) throw new Error(`el molde tiene que decir ${marca} una sola vez`);
  return partes.join(texto);
}

/** Las únicas direcciones a las que puede hablar la página de un lugar. Con barra al final vale lo que cuelga, y sin ella, esa sola. */
export const conQuienHabla = (lugar) => [...lugar.dolares.servidores, lugar.dolares.horizon, `${lugar.circle}/`, lugar.gratis, `${lugar.gratis}/gen`];

/**
 * La página, su política y su red. Sin decir cuál, la de `configuracion.json`. Pedir la de verdad desde acá es para las pruebas y para `carpeta.mjs`,
 * que mira antes si está prendida. `entrada` la cambia solo el muestrario.
 */
export async function armar({ red = leerConfiguracion().red, desplegador = process.env.SALIDA_DESPLEGADOR ?? "", entrada = `entrada-de-${red}.ts` } = {}) {
  if (red !== "prueba" && red !== "verdad") throw new Error(`no hay una red que se llame ${red}`);
  const deVerdad = red === "verdad";
  if (!deVerdad && !ES_UNA_CUENTA.test(desplegador)) throw new Error("para la red de prueba hace falta SALIDA_DESPLEGADOR, la cuenta que crea las demás en esa corrida");
  const { module: lugares } = await runnerImport(deLaPagina("lugares.ts"), { root: raiz, configFile: false, logLevel: "error" });
  const lugar = deVerdad ? lugares.LUGAR_DE_VERDAD : lugares.lugarDePrueba(desplegador, "http://localhost");
  const codigo = await guion(entrada, { "process.env.NODE_ENV": '"production"', ...(deVerdad ? {} : { DESPLEGADOR_DE_PRUEBA: JSON.stringify(desplegador) }) });
  const estilo = conUnSoloFinal(readFileSync(deLaPagina("estilo.css"), "utf8")).trim();
  // Adentro del HTML, estas letras cerrarían el guion o el estilo antes de tiempo.
  for (const corte of ["</", "<!--"]) {
    if (codigo.includes(corte) || estilo.includes(corte)) throw new Error(`el guion o el estilo trae ${corte}`);
  }
  const reglas = [
    "default-src 'none'",
    `script-src ${huella(codigo)}`,
    `style-src ${huella(estilo)}`,
    // Las llamas y el ícono viajan adentro.
    "img-src data:",
    `connect-src ${conQuienHabla(lugar).join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
  ];
  const molde = conUnSoloFinal(readFileSync(deLaPagina("pagina.html"), "utf8"));
  // La misma política va también adentro de la página, por si quien la aloja pierde las cabeceras. Lo del marco solo vale en la cabecera.
  const conPolitica = poner(molde, "/*POLITICA*/", reglas.join("; "));
  const html = poner(poner(conPolitica, "/*ESTILO*/", estilo), "/*GUION*/", codigo);
  return { html, politica: [...reglas, "frame-ancestors 'none'"].join("; "), red, lugar };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { red, verdadPrendida } = leerConfiguracion();
  if (red === "verdad" && !verdadPrendida) {
    console.error("La de verdad está apagada en configuracion.json. Antes de prenderla, lo que pide el README.");
    process.exit(1);
  }
  const { html } = await armar();
  mkdirSync(join(aqui, "armado"), { recursive: true });
  writeFileSync(join(aqui, "armado", "index.html"), html);
  console.log(`La página quedó armada con la red de ${red}: ${Buffer.byteLength(html)} bytes.`);
}
