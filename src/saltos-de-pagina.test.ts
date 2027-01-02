import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuandoSeVa, irAPagina, recargarPagina, reemplazarPagina } from "./se-va";

/**
 * Todo lo que cambia o vuelve a cargar la página, anotado (#854). Un salto que ocurre solo y se repite deja a la persona dando vueltas
 * y al sitio atendiendo miles de pedidos. Cada uno dice por qué no puede pasar:
 *
 * - `toque`: ocurre porque la persona tocó algo. No se repite solo.
 * - `freno`: es del freno mismo (`sin-vueltas.ts`).
 * - `suyo`: ocurre solo y ya tiene su propio tope, con la prueba que lo muestra.
 * - `queda`: no carga otra página, solo lee la dirección o se mueve adentro de esta.
 *
 * Y todos salen de `src/se-va.ts`, que avisa que la página se va (los que no, en `APARTE`).
 */
type Porque = "toque" | "freno" | "queda" | { readonly suyo: string; readonly dice: string };
const BAJAR = { suyo: "src/juntos/mundo/bajar.test.ts", dice: "la página se carga de nuevo una vez" } as const;

const SALTOS: Readonly<Record<string, readonly (readonly [salto: string, porque: Porque])[]>> = {
  "public/verificado.js": [['location.assign("/")', "toque"]],
  "src/analytics.ts": [["(location,", "queda"]],
  "src/blog/blog.ts": [["irAPagina(par.pathname + location.search + location.hash)", "toque"]],
  "src/campana/celular.ts": [["recargarPagina", { suyo: "src/campana/celular-despues.test.ts", dice: "expect(recargar).toHaveBeenCalledTimes(1)" }]],
  // Entró con su Google, o sacó a quien había entrado: los dos con un toque.
  "src/campana/conectar-persona.ts": [["recargarPagina", "toque"]],
  "src/campana/recarga.ts": [["recargarPagina", { suyo: "src/campana/recarga.test.ts", dice: "la primera vez recarga, y la segunda" }]],
  "src/campana/sala-borrada.ts": [["recargarPagina", "toque"]],
  "src/confirmado/ventana.ts": [["irAPagina", "toque"]],
  // Vuelve a la vista de la herramienta de donde salió: cambia el ancla, una vez, y no carga otra página.
  "src/confirmado/vuelta.ts": [["reemplazarPagina(a)", "queda"]],
  "src/contar.ts": [["(location,", "queda"]],
  "src/crear-campana.ts": [["irAPagina(direccionDelPanel(location.search))", "toque"]],
  "src/equipos-registro.ts": [["irAPagina(direccionDelSorteo(network.name, hayModoOficial))", "toque"]],
  "src/errores/avisar.ts": [["(location,", "queda"]],
  // Comprobar de nuevo, el botón del cartel cuando faltó leer algo de la red.
  "src/evento.ts": [["recargarPagina", "toque"]],
  "src/evento-de-ahora.ts": [["irAPagina(dir)", "toque"], ["recargarPagina", "toque"]],
  // La herramienta no terminó de bajar: una vez por pestaña, y solo antes de que arranque.
  "src/cura-de-la-carga.ts": [["recargarPagina", { suyo: "src/cura-de-la-carga.test.ts", dice: "recarga una vez y deja la marca" }]],
  "src/ingreso/plata.ts": [["recargarPagina", "toque"]],
  "src/juntos/mundo/noche.ts": [['irAPagina("/")', "toque"], ["recargarPagina", "toque"]],
  "src/juntos/mundo/vestibulo.ts": [['irAPagina("/")', "toque"]],
  "src/marca-de-empresa/en-el-creador.ts": [["irAPagina", "toque"]],
  "src/marca-de-empresa/en-la-cuenta.ts": [["irAPagina", "toque"]],
  "src/marca-de-empresa/en-la-herramienta.ts": [["irAPagina(conIdiomaYTema(DIRECCION_DE_CREAR, location.search))", "toque"]],
  "src/marca-de-empresa/mapa.ts": [["irAPagina(d.direccion())", "toque"], ["irAPagina(d.direccion())", "toque"]],
  "src/marca-de-empresa/recorrido.ts": [["history.back()", "queda"], ["history.go(-pasos)", "queda"], ["history.go(x.aparte ? -2 : -1)", "queda"], ["irAPagina", "toque"]],
  "src/marca-de-empresa/traer.ts": [["history.back()", "queda"]],
  "src/n.ts": [["irAPagina(`/${encodeURIComponent(otra)}${location.search}`)", "toque"]],
  "src/pagina.ts": [["irAPagina(a.href)", "toque"]],
  "src/participar.ts": [
    ["irAPagina(destinoDeRecibir(network.name))", "toque"],
    ["irAPagina", "toque"],
    ["recargarPagina", "toque"],
  ],
  "src/pegar-comprobante.ts": [["irAPagina", "toque"]],
  "src/prueba-llave/pagina.ts": [
    ['irAPagina("/")', "toque"],
    ["irAPagina(rutaSinDestino(location.pathname, location.search))", "toque"],
    ["recargarPagina", "toque"],
  ],
  // Probar de nuevo, en el enlace sin nombres, cuando la red no contestó o el sorteo todavía no salió.
  "src/redes.ts": [["recargarPagina", "toque"]],
  "src/respuestas-confianza.ts": [["(location,", "queda"]],
  "src/sin-vueltas.ts": [["recargarPagina", "freno"], ["recargarPagina", "toque"], ["reemplazarPagina(destino)", "freno"]],
  "src/sitio/comprobar.ts": [["recargarPagina", "toque"]],
  // No es esta página: es la ventana de la billetera, que se apartó en el toque de sellar.
  "src/stellar/billeteras/ventana.ts": [["location.replace(direccion)", "toque"]],
  "src/stellar/config.ts": [["irAPagina(next)", "toque"], ["recargarPagina", "toque"]],
  "src/stellar/wallet-pollar.ts": [["location.href = url", "toque"]],
  "src/ui/abrir-afuera.ts": [["irAPagina", "toque"]],
  "src/ui/abrir-comprobante.ts": [["irAPagina", "toque"]],
  "src/ui/atras-cierra.ts": [["history.back()", "queda"], ["history.forward()", "queda"]],
  "src/ui/aviso-no-cargo.ts": [["recargarPagina", "toque"]],
  "src/ui/campana-lista-a-tiempo.ts": [["irAPagina(`mailto:${ESCRIBIR_A}?subject=${encodeURIComponent(tx.asunto)}`)", "toque"]],
  "src/ui/campana-pasar-real.ts": [["recargarPagina", "toque"]],
  "src/ui/campana-pendiente.ts": [["irAPagina", "toque"]],
  // Volver a cargar, el botón de una parte del panel que no bajó.
  "src/ui/campana-sala.ts": [["irAPagina", "toque"], ["recargarPagina", "toque"]],
  "src/ui/cobro.ts": [["recargarPagina", "toque"], ["recargarPagina", "toque"]],
  "src/ui/compra-qr.ts": [["location.href = url", "toque"]],
  "src/ui/cuenta-lista-flujo.ts": [["recargarPagina", "toque"]],
  "src/ui/cuenta-lista.ts": [["recargarPagina", "toque"]],
  "src/ui/ensayo.ts": [["recargarPagina", "toque"]],
  "src/ui/espectador.ts": [["irAPagina", "toque"], ["recargarPagina", "toque"]],
  "src/ui/momentos/momentos.ts": [["history.back()", "queda"]],
  "src/ui/participante-arranque.ts": [["recargarPagina", "toque"]],
  "src/ui/premio-esperando.ts": [["irAPagina(direccionDeRecibir(premio.sala, location.href))", "toque"]],
  "src/ui/premios-sin-mandar.ts": [["irAPagina", "toque"]],
  // Los botones de recargar que primero miran que haya internet.
  "src/ui/recargar-con-internet.ts": [["recargarPagina", "toque"]],
  "src/ui/stand.ts": [["recargarPagina", "toque"]],
  // Ver la campaña y Ver Tus campañas, los botones de lo que se dice al salir.
  "src/ui/wallet-ui.ts": [["irAPagina(va.direccion)", "toque"], ["recargarPagina", "toque"]],
  "src/verify-v3.ts": [["recargarPagina", "toque"], ["recargarPagina", "toque"]],
  // Terminar un sorteo pendiente: un segundo después del toque.
  // Probar de nuevo, cuando la página del enlace sin nombres no bajó, y la de siempre.
  "src/verify.ts": [["recargarPagina", "toque"], ["recargarPagina", "toque"], ["recargarPagina", "toque"], ["recargarPagina", "toque"]],
  "src/version-nueva.ts": [["recargarPagina", "toque"]],
  // Recargar, el botón de su aviso. El vigía nunca recarga por su cuenta.
  "src/vigia-de-carga.js": [["location.reload()", "toque"]],
  "src/vivo.ts": [["recargarPagina", BAJAR], ["reemplazarPagina(aLaDeSiempre(id, clave, location.search))", BAJAR]],
};

/** Los que no salen de `se-va.ts`, y por qué no hace falta que avisen. */
const APARTE: Readonly<Record<string, string>> = {
  "public/verificado.js": "un guion suelto, sin módulos, en una página sin ventanas",
  "src/vigia-de-carga.js": "un guion suelto, que corre cuando el código de la página no bajó",
  "src/stellar/billeteras/ventana.ts": "es la dirección de otra ventana",
  "src/stellar/wallet-pollar.ts": "es la dirección de otra ventana",
  "src/ui/compra-qr.ts": "es la dirección de otra ventana",
  "src/analytics.ts": "solo la lee",
  "src/contar.ts": "solo la lee",
  "src/errores/avisar.ts": "solo la lee",
  "src/respuestas-confianza.ts": "solo la lee",
};

/** Los de `src/se-va.ts`, llamados o pasados a otro. */
const DE_SE_VA = /(?<!\.)\b(?:irAPagina|recargarPagina|reemplazarPagina)\b/g;
/** Lo que cambia de página: llamar, escribir en la dirección, pasarla entera a otro (que podría hacerlo) o la etiqueta que recarga. */
const FORMAS = [
  DE_SE_VA,
  /\blocation\s*\??\.\s*(?:replace|assign|reload)\b/g,
  /\blocation(?:\s*\.\s*(?:href|search|pathname|host|hostname|port|protocol))?\s*=(?![=>])/g,
  /\blocation\s*\[/g,
  /[(,=]\s*(?:(?:window|document|globalThis|self|top|parent)\.)?location\s*[,;)]/g,
  /\bnavigation\s*\??\.\s*(?:navigate|reload|back|forward|traverseTo)\b/g,
  /\bhistory\s*\??\.\s*(?:back|forward|go)\b/g,
  /http-equiv\s*=\s*["']?refresh/gi,
  /\.(?:submit|requestSubmit)\s*\(/g,
];

/** El salto como está escrito, con lo que va entre sus paréntesis o hasta el final de la orden. */
function entero(linea: string, desde: number, hallado: string): string {
  const cola = linea.slice(desde + hallado.length);
  if (hallado.endsWith("=")) return hallado + (/^[^;]*/.exec(cola)?.[0] ?? "");
  if (!cola.startsWith("(") || cola.startsWith("()") && !hallado.includes(".")) return hallado.replace(/\s+/g, "");
  let nivel = 0;
  for (let i = 0; i < cola.length; i++) {
    if (cola[i] === "(") nivel++;
    else if (cola[i] === ")" && --nivel === 0) return hallado + cola.slice(0, i + 1);
  }
  return hallado + cola;
}

function saltosEn(codigo: string): string[] {
  return codigo
    .split(/\r?\n/)
    // Un comentario puede nombrarlos. Solo el renglón que es entero un comentario: lo que va al lado del código se mira.
    .filter((l) => !/^\s*(?:\/\/|\*|\/\*(?!.*\*\/\s*\S))/.test(l))
    // Traerlos no es saltar, salvo que se les cambie el nombre: ahí no se los vería.
    .filter((l) => !/^import \{(?!.*\sas\s)[^}]*\} from "[./]*se-va";/.test(l))
    .flatMap((l) => FORMAS.flatMap((f) => [...l.matchAll(f)].map((m) => entero(l, m.index, m[0]))))
    .sort();
}

const archivosDe = (carpeta: string, vale: (f: string) => boolean): string[] =>
  readdirSync(carpeta, { recursive: carpeta !== ".", encoding: "utf8" })
    .map((f) => (carpeta === "." ? f : `${carpeta}/${f.split("\\").join("/")}`))
    .filter(vale);

const DE_PRUEBA = /\.test\.[mc]?[jt]s$|ayuda-de-pruebas/;
const mirados = [
  ...archivosDe("src", (f) => /\.[mc]?[jt]s$/.test(f) && !DE_PRUEBA.test(f)),
  ...archivosDe("public", (f) => /\.(?:[mc]?js|html)$/.test(f)),
  ...archivosDe("blog", (f) => f.endsWith(".html")),
  ...archivosDe(".", (f) => f.endsWith(".html")),
].filter((f) => f !== "src/se-va.ts").sort();

const QUE_HACER = `
Todo salto sale de src/se-va.ts: irAPagina, reemplazarPagina o recargarPagina, y nunca location.
Un salto que ocurre solo va con irSolo o recargarSolo, de src/sin-vueltas.ts. Uno que ocurre porque la persona tocó algo se anota en
SALTOS, en src/saltos-de-pagina.test.ts, con "toque". Uno que ya no está se saca de ahí.`;

describe("los saltos de página", () => {
  it("cada uno pasa por el freno, o dice por qué no puede dar vueltas", () => {
    expect(mirados.length).toBeGreaterThan(500);
    const hay: Record<string, string[]> = {};
    for (const f of mirados) {
      const suyos = saltosEn(readFileSync(f, "utf8"));
      if (suyos.length) hay[f] = suyos;
    }
    const anotados = Object.fromEntries(Object.entries(SALTOS).map(([f, s]) => [f, s.map(([salto]) => salto).sort()]));
    expect(hay, QUE_HACER).toEqual(anotados);
  });

  it("ninguno llama a location por su cuenta: todos salen de se-va.ts, que avisa", () => {
    for (const [archivo, saltos] of Object.entries(SALTOS)) {
      for (const [salto, porque] of saltos) {
        const esDeAca = salto.search(DE_SE_VA) === 0, enElHistorial = salto.startsWith("history.");
        expect(esDeAca || archivo in APARTE || (enElHistorial && porque === "queda"), `${archivo}: ${salto}${QUE_HACER}`).toBe(true);
      }
    }
    for (const archivo of Object.keys(APARTE)) expect(SALTOS[archivo], `${archivo} ya no salta por su cuenta: sacalo de APARTE`).toBeDefined();
  });

  it("quien cambia la dirección y vuelve a cargar deja lo que decía el historial: el paso de la ventana que se cerró se reconoce por eso", () => {
    for (const archivo of mirados) {
      const lineas = readFileSync(archivo, "utf8").split(/\r?\n/);
      lineas.forEach((l, i) => {
        if (!/\brecargar(?:Pagina)?\(\)/.test(l)) return;
        expect(lineas.slice(Math.max(0, i - 12), i).join("\n"), `${archivo}:${i + 1}: va history.state`).not.toMatch(/history\.replaceState\(null/);
      });
    }
  });

  it("el que tiene su propio tope tiene la prueba que lo muestra", () => {
    for (const [archivo, saltos] of Object.entries(SALTOS)) {
      for (const [salto, porque] of saltos) {
        if (typeof porque === "string") continue;
        expect(existsSync(porque.suyo), `${archivo}: ${salto}`).toBe(true);
        expect(readFileSync(porque.suyo, "utf8"), `${archivo}: ${salto}`).toContain(porque.dice);
      }
    }
  });

  it("encuentra uno nuevo como sea que se escriba, y no se confunde con lo que solo lee la dirección", () => {
    for (const nuevo of [
      'location.replace("/x")', 'window.location.assign("/x")', "setTimeout(() => location.reload(), 5)", 'location.href = "/x"', 'window.location = "/x"',
      'location.search = "?a=1"', 'location["reload"]()', "const l = window.location;", "boton.onclick = location.reload", 'navigation.navigate("/x")', "history.go(0)",
      '<meta http-equiv="refresh" content="0;url=/x">', "formulario.submit()", "irAPagina(d)", "boton.onclick = recargarPagina;", 'import { irAPagina as ir } from "./se-va";', '/* a la portada */ location.assign("/")',
    ]) {
      expect(saltosEn(nuevo), nuevo).toHaveLength(1);
    }
    for (const nada of ["// location.reload() no va acá", " * `location.reload()`", 'if (location.href === "/x") seguir();', "new URL(location.href)", "location.hash.slice(1)", "history.replaceState(null, '', x)", 'import { irAPagina, recargarPagina } from "../se-va";']) {
      expect(saltosEn(nada), nada).toEqual([]);
    }
  });
});

describe("los de se-va.ts", () => {
  const orden: string[] = [];
  /** La página está en `aca`, y lo que se le pida queda anotado. */
  const en = (aca: string): void => {
    orden.length = 0;
    const anota = (que: string) => (d = ""): void => void orden.push(`${que} ${d}`.trim());
    vi.stubGlobal("location", { href: aca, assign: anota("va a"), replace: anota("reemplaza por"), reload: anota("recarga") });
    cuandoSeVa(() => void orden.push("avisa"));
  };
  afterEach(() => {
    cuandoSeVa(null);
    vi.unstubAllGlobals();
  });

  it("avisan antes de irse", () => {
    en("https://example.org/?red=prueba#sortear");
    irAPagina("/crear-campana.html");
    irAPagina("/?red=oficial#sortear");
    // Sin nada después del numeral se carga de nuevo, aunque sea la misma.
    irAPagina("/?red=prueba");
    reemplazarPagina("https://example.org/verificar.html");
    recargarPagina();
    expect(orden).toEqual([
      "avisa", "va a /crear-campana.html", "avisa", "va a /?red=oficial#sortear", "avisa", "va a /?red=prueba",
      "avisa", "reemplaza por https://example.org/verificar.html", "avisa", "recarga",
    ]);
  });

  it("cambiar solo lo que va después del numeral o abrir el correo no es irse", () => {
    en("https://example.org/#sortear");
    reemplazarPagina("/#mis-sorteos");
    irAPagina("mailto:ana@example.org");
    expect(orden).toEqual(["reemplaza por /#mis-sorteos", "va a mailto:ana@example.org"]);
  });
});
