/**
 * El ensayo del portero y de la sala antes de publicarlos: qué partes tiene, qué se cuenta como falla, cuándo una parte no se
 * corre y cómo se cuenta el resultado. Lo corre `scripts/ensayo-servicios.mjs`, en GitHub con un botón
 * (`.github/workflows/ensayo-servicios.yml`) o en una máquina propia. Sin efectos al importarse.
 */
import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { VERSION_DE_WRANGLER } from "./wrangler-local.mjs";

/** El guion que tiene que traer la versión que se ensaya. */
export const GUION = "scripts/ensayo-servicios.mjs";

const PORTERO = "workers/patrocinio";
const SALA = "workers/sala";
const MINUTO = 60_000;

/** La línea con que terminan las pruebas del portero, con todas bien: `89 de 89 pruebas en verde`. */
const TODAS = /^([1-9]\d*) de \1 pruebas en verde$/m;
/** Las de la llave corren dos veces, antes y después de reiniciar el portero, y cada una termina con la suya. */
const TODAS_DOS_VECES = /^([1-9]\d*) de \1 pruebas en verde$[\s\S]*^([1-9]\d*) de \2 pruebas en verde$/m;

/**
 * Las partes, en orden. `orden` es lo que corre Node y `npx` lo que baja npx. `pide` son las partes sin las que esta no tiene
 * sentido. `prueba: false` es una parte que prepara algo y no cuenta pruebas. `final` es lo que su programa dice solo cuando llegó
 * al final. `tope` son los minutos que puede tardar. `salaPublicada` es el commit de la sala que está publicada: sin él, la parte
 * que lo usa no corre, y `faltaDato` dice por qué.
 */
export function partesDelEnsayo({ salaPublicada = "" } = {}) {
  return [
    { clave: "herramienta", nombre: "La herramienta que levanta los servicios", npx: ["--yes", `wrangler@${VERSION_DE_WRANGLER}`, "--version"], pide: [], prueba: false, final: /^4\.\d+\.\d+$/m, tope: 5 },
    { clave: "preparar", nombre: "Las cuentas de prueba", orden: [`${PORTERO}/preparar-testnet.mjs`], pide: [], prueba: false, final: /^(?:listo\. P = |\.dev\.vars )/m, tope: 6 },
    { clave: "preparar-llave", nombre: "Las cuentas para probar la llave", orden: [`${PORTERO}/preparar-testnet.mjs`, "--llave"], pide: ["preparar"], prueba: false, final: /^previo: la red de prueba está como la dejó/m, tope: 8 },
    { clave: "hoy", nombre: "Sellar y sortear", orden: [`${PORTERO}/prueba-local/correr.mjs`, "--hoy"], pide: ["herramienta", "preparar"], prueba: true, final: TODAS, tope: 12 },
    { clave: "llave", nombre: "La llave de quien organiza", orden: [`${PORTERO}/prueba-local/correr.mjs`], pide: ["herramienta", "preparar-llave"], prueba: true, final: TODAS_DOS_VECES, tope: 12 },
    { clave: "evento", nombre: "Los eventos", orden: [`${PORTERO}/prueba-local/correr.mjs`, "--evento"], pide: ["herramienta", "preparar"], prueba: true, final: TODAS, tope: 12 },
    { clave: "sala", nombre: "La sala", orden: [`${SALA}/prueba-local/correr.mjs`, "--completo"], pide: ["herramienta"], prueba: true, final: /^Todo en verde$[\s\S]*^El lugar del día, todo en verde$/m, tope: 15 },
    { clave: "sala-vieja", nombre: "La sala nueva sobre lo que guardó la publicada", orden: [`${SALA}/prueba-local/almacen-viejo.mjs`, "--desde", salaPublicada], pide: ["herramienta"], prueba: true, final: /^Todo en verde(?:, \d+ comprobaci.*)?$/m, tope: 8, faltaDato: salaPublicada ? null : "No se corrió, porque no se dijo el commit de la sala publicada. Si vas a publicar la sala, corré el ensayo otra vez con ese commit." },
    { clave: "armado", nombre: "El portero tal como se publica", orden: [`${PORTERO}/prueba-local/armado.mjs`], pide: ["herramienta"], prueba: true, final: /^El portero que se despliega sale limpio en las dos redes\.$/m, tope: 5 },
    { clave: "armado-sala", nombre: "La sala tal como se publica", orden: [`${SALA}/prueba-local/armado.mjs`], pide: ["herramienta"], prueba: true, final: /^La sala que se despliega sale limpia\.$/m, tope: 5 },
  ];
}

/** Una prueba que salió bien: `OK nombre`, y en el armado cada uno que sale limpio. */
const BIEN = /^(?:OK\b|(?:testnet|mainnet|sala): .*, limpio$)/;
/** Una que salió mal: `FALLA nombre`, con sangría en el armado y detrás de `previo` en el control de las cuentas. */
const MAL = /^\s*(?:previo\s+)?(?:FALLA|MAL)\b/;

export function contarPruebas(texto) {
  const lineas = String(texto).split(/\r?\n/).map((l) => l.trimEnd());
  const fallas = lineas.filter((l) => MAL.test(l)).map((l) => l.trim());
  return { bien: lineas.filter((l) => BIEN.test(l)).length, mal: fallas.length, fallas };
}

/**
 * Qué pasó con una parte. Está bien solo si terminó con 0, ninguna prueba dice FALLA y su programa dijo su línea final: con los OK
 * sueltos no alcanza, porque quien lo corre también los dice.
 */
export function juzgarParte(parte, { codigo, porTiempo = false, error = null, texto = "" }) {
  const { bien, mal, fallas } = contarPruebas(texto);
  let razon = null;
  if (porTiempo) razon = "Se cortó porque tardó demasiado.";
  else if (error) razon = `No se pudo arrancar (${error}).`;
  else if (codigo !== 0 && /grifo[^\n]*no fondeó/.test(texto)) razon = "La red de prueba no dio fondos para las cuentas. No es una falla de esta versión. Volvé a correrlo en un rato.";
  else if (mal) razon = mal === 1 ? "Falló una prueba." : `Fallaron ${mal} pruebas.`;
  else if (codigo !== 0) razon = `Terminó con un error (código ${codigo ?? "desconocido"}).`;
  else if (!parte.final.test(texto.replaceAll("\r\n", "\n"))) razon = "Terminó sin decir que llegó al final, así que no se sabe si corrió todo.";
  const colas = String(texto).split(/\r?\n/).filter((l) => l.trim());
  return { estado: razon ? "mal" : "bien", bien, mal, razon, detalle: razon ? (fallas.length ? fallas.slice(0, 12) : colas.slice(-12)) : [] };
}

/**
 * Corre las partes una por una. Una que falla no corta a las demás: solo se saltean las que la piden. `correr(parte, tope)`
 * devuelve cómo terminó, `alTerminar(resultados)` se llama después de cada una (así el resumen existe aunque algo corte la
 * corrida) y `hasta` es la hora en que se acaba el tiempo de todo el ensayo.
 */
export async function correrPartes(partes, { correr, alTerminar = () => {}, hasta = Infinity, ahora = Date.now }) {
  const resultados = partes.map((p) => ({ parte: p, estado: "sin-correr", bien: 0, mal: 0, ms: 0, razon: "Todavía no corrió.", detalle: [] }));
  for (const r of resultados) {
    const falta = r.parte.pide.map((clave) => resultados.find((x) => x.parte.clave === clave)).find((x) => x && x.estado !== "bien");
    const desde = ahora();
    if (r.parte.faltaDato) r.razon = r.parte.faltaDato;
    else if (falta) r.razon = `No se corrió, porque falló ${falta.parte.nombre}.`;
    else if (hasta - desde < 1_000) r.razon = "No se corrió, porque se acabó el tiempo del ensayo.";
    else {
      let fin;
      try {
        fin = await correr(r.parte, Math.min(r.parte.tope * MINUTO, hasta - desde));
      } catch (e) {
        fin = { codigo: null, error: String(e?.message ?? e) };
      }
      Object.assign(r, juzgarParte(r.parte, fin), { ms: ahora() - desde });
    }
    alTerminar(resultados, r);
  }
  return resultados;
}

const duracion = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
const EN_PALABRAS = { bien: "Bien", mal: "Mal", "sin-correr": "No se corrió" };
/** Un renglón de un registro, para mostrarlo entre renglones de código sin que lo corte. */
const renglon = (x) => String(x).replaceAll("`", "'").slice(0, 260);

/** Lo que corrió salió bien, y si algo no corrió es solo porque no se dio el dato que pide. */
export const salioBien = (resultados) => resultados.every((r) => r.estado === "bien" || r.parte.faltaDato);

/** Para qué alcanza el ensayo. `incompleto` es por qué lo que se corrió no alcanza para nada, o null. */
export function veredicto({ resultados, incompleto = null }) {
  if (incompleto || !resultados.length || !salioBien(resultados)) return "No se puede publicar todavía";
  return resultados.every((r) => r.estado === "bien") ? "Se puede publicar el portero y la sala" : "Se puede publicar el portero, y a la sala le falta una parte";
}

/**
 * Por qué lo que corre no alcanza para publicar `commit`, o null. `ahora` es cómo está la copia en este momento (`commit` y si tiene
 * `cambios` sin commit) y `wrangler` la versión que usaron las partes, o null si no hay ninguna.
 */
export function porQueNoAlcanza({ soloUnas, commit, ahora, wrangler }) {
  if (soloUnas) return "Se corrió solo una parte del ensayo, y para publicar hacen falta todas.";
  if (ahora.commit !== commit) return "La copia pasó a otro commit mientras corría, así que no todo lo que se ensayó es este.";
  if (ahora.cambios) return "Hay cambios sin commit, así que lo que se ensayó no es este commit.";
  if (wrangler && wrangler !== VERSION_DE_WRANGLER) return `Se ensayó con wrangler ${wrangler}, y se publica con ${VERSION_DE_WRANGLER}.`;
  return null;
}

/** El resumen en Markdown: arriba el veredicto y el commit entero, después la tabla y, si algo no salió bien, qué dijo. */
export function resumenDelEnsayo({ commit, salaPublicada = "", wrangler = null, resultados, incompleto = null }) {
  const suma = (campo) => resultados.reduce((n, r) => n + r[campo], 0);
  const lineas = [`# ${veredicto({ resultados, incompleto })}`, "", `El commit que se ensayó: \`${commit}\``, ""];
  if (incompleto) lineas.push(`**${incompleto}**`, "");
  if (salaPublicada) lineas.push(`La sala publicada con la que se comparó: \`${salaPublicada}\``, "");
  if (wrangler) lineas.push(`La versión de wrangler que se usó: \`${wrangler}\``, "");
  lineas.push("| Parte | Resultado | Bien | Mal | Tardó |", "| --- | --- | ---: | ---: | ---: |");
  for (const r of resultados) {
    const corrio = r.estado !== "sin-correr";
    const cuenta = corrio && (r.parte.prueba || r.mal > 0);
    lineas.push(`| ${r.parte.nombre} | ${EN_PALABRAS[r.estado]} | ${cuenta ? r.bien : ""} | ${cuenta ? r.mal : ""} | ${corrio ? duracion(r.ms) : ""} |`);
  }
  lineas.push(`| **Todo** | | **${suma("bien")}** | **${suma("mal")}** | **${duracion(suma("ms"))}** |`, "");
  for (const r of resultados.filter((x) => x.estado !== "bien")) {
    lineas.push(`### ${r.parte.nombre}`, "", r.razon, "");
    if (r.detalle.length) lineas.push("```text", ...r.detalle.map(renglon), "```", "");
  }
  lineas.push("El ensayo no publica nada. Cada parte deja su registro entero en el archivo de la corrida.", "");
  return lineas.join("\n");
}

/**
 * Corre un programa con un tope y junta lo que dijo. Al vencer el tope le pide que termine, para que apague lo que levantó, y si
 * no se va en `gracia` lo corta. No espera a que se cierre su salida más de un momento: algo que quedó vivo debajo la tendría
 * abierta para siempre.
 */
export function correrPrograma(programa, args, { tope, gracia = 45_000, cwd, shell = false, alNacer = () => {} }) {
  return new Promise((listo) => {
    const hijo = spawn(programa, args, { cwd, shell, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    alNacer(hijo);
    let texto = "";
    let porTiempo = false;
    let corte = null;
    let ultimo = null;
    for (const flujo of [hijo.stdout, hijo.stderr]) {
      const letras = new StringDecoder("utf8");
      flujo.on("data", (d) => (texto += letras.write(d)));
    }
    const reloj = setTimeout(() => {
      porTiempo = true;
      hijo.kill("SIGTERM");
      corte = setTimeout(() => hijo.kill("SIGKILL"), gracia);
    }, tope);
    const terminar = (fin) => {
      for (const t of [reloj, corte, ultimo]) clearTimeout(t);
      hijo.stdout?.destroy();
      hijo.stderr?.destroy();
      listo({ porTiempo, texto, ...fin });
    };
    hijo.once("error", (e) => terminar({ codigo: null, error: String(e.code ?? e.message) }));
    hijo.once("exit", (codigo) => {
      ultimo = setTimeout(() => terminar({ codigo }), 3_000);
      hijo.once("close", () => terminar({ codigo }));
    });
  });
}

/**
 * De lo que se escribió en GitHub (una rama, una etiqueta o un commit, entero o corto) a los commits enteros. `git(args)` devuelve
 * lo que contestó git, o null si falló. Solo valen los que están en este repositorio. Lanza con un mensaje para quien lo pidió.
 */
export function elegirVersiones({ version, sala = "", git }) {
  const buscar = (escrito, que) => {
    const nombre = String(escrito).trim().replace(/^(?:refs\/heads\/|refs\/tags\/|origin\/)/, "");
    if (/^[0-9A-Za-z][\w./+-]*$/.test(nombre)) {
      const formas = [`refs/remotes/origin/${nombre}`, `refs/tags/${nombre}`, ...(/^[0-9a-f]{7,40}$/.test(nombre) ? [nombre] : [])];
      for (const forma of formas) {
        const commit = git(["rev-parse", "--verify", "--quiet", `${forma}^{commit}`])?.trim();
        if (commit && /^[0-9a-f]{40}$/.test(commit)) return commit;
      }
    }
    throw new Error(`No se encontró ${que}. Escribí una rama, una etiqueta o un commit de este repositorio.`);
  };
  const commit = buscar(String(version ?? "").trim() || "main", "la versión para ensayar");
  if (git(["cat-file", "-e", `${commit}:${GUION}`]) === null) throw new Error("Esa versión es anterior a este ensayo y no trae cómo correrlo. Elegí una más nueva, o traé main a esa rama.");
  return { commit, sala: String(sala ?? "").trim() ? buscar(sala, "el commit de la sala publicada") : "" };
}
