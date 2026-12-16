import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RAIZ } from "../../../scripts/lib/wrangler-local.mjs";
import { carpetaDeCorridas, escribirResumenPrivado, queDiceGitDelArbol, revisarRutaDeEstado, revisarRutaPrivada } from "./ruta-de-estado.mjs";

const borrar = [];
/** Los enlaces de las pruebas: se quitan primero, sin entrar en ellos, y recién después las carpetas. */
const enlaces = [];
afterEach(() => {
  while (enlaces.length) {
    const e = enlaces.pop();
    try {
      unlinkSync(e);
    } catch {
      try {
        rmdirSync(e);
      } catch {
        /* ya no estaba */
      }
    }
  }
  while (borrar.length) rmSync(borrar.pop(), { recursive: true, force: true });
});
/** Un repositorio de git nuevo en la carpeta temporal de la máquina, fuera de esta copia: nunca se toca el árbol de verdad. */
function repositorioTemporal(prefijo = "repo-de-prueba-") {
  const r = mkdtempSync(join(tmpdir(), prefijo));
  borrar.push(r);
  expect(spawnSync("git", ["init", "-q"], { cwd: r }).status).toBe(0);
  return r;
}
/** Una carpeta de corrida de mentira dentro de la carpeta de las corridas de este repositorio. */
function corrida() {
  mkdirSync(carpetaDeCorridas(), { recursive: true });
  const c = mkdtempSync(join(carpetaDeCorridas(), "prueba-ruta-de-estado-"));
  borrar.push(c);
  return c;
}

describe("el archivo de estado entre fases va solo a la carpeta ignorada de las corridas", () => {
  it("acepta un archivo dentro de la carpeta de una corrida, que git ignora", () => {
    const c = corrida();
    const ruta = join(c, "estado-entre-fases.json");
    expect(revisarRutaDeEstado(ruta)).toBe(ruta);
  });

  it.each([
    ["un archivo del árbol versionado, al lado del portero", () => join(RAIZ, "workers", "patrocinio", "estado.json")],
    ["un archivo seguido por git", () => join(RAIZ, "workers", "patrocinio", "README.md")],
    ["la raíz del repositorio", () => join(RAIZ, "estado.json")],
    ["una ruta que sale de la carpeta con ..", () => join(carpetaDeCorridas(), "..", "..", "workers", "patrocinio", "estado.json")],
    ["la carpeta de las corridas misma", () => carpetaDeCorridas()],
    ["otra carpeta de la máquina", () => join(tmpdir(), "estado-entre-fases.json")],
  ])("rechaza %s", (_, ruta) => {
    expect(() => revisarRutaDeEstado(ruta())).toThrow(/--estado/);
  });

  it("rechaza una ruta vacía y una carpeta que no existe", () => {
    expect(() => revisarRutaDeEstado("")).toThrow(/falta la ruta/);
    expect(() => revisarRutaDeEstado(join(carpetaDeCorridas(), "no-existe-esta-corrida", "estado.json"))).toThrow(/no existe/);
  });

  it("dentro de la carpeta, exige además que git la ignore de verdad: en un repositorio sin la regla, no pasa", () => {
    const raiz = mkdtempSync(join(tmpdir(), "repo-sin-regla-"));
    borrar.push(raiz);
    expect(spawnSync("git", ["init", "-q"], { cwd: raiz }).status).toBe(0);
    const carpeta = join(carpetaDeCorridas(raiz), "portero-1");
    mkdirSync(carpeta, { recursive: true });
    const ruta = join(carpeta, "estado-entre-fases.json");
    expect(() => revisarRutaDeEstado(ruta, { raiz })).toThrow(/no está ignorada por git/);
    // Con la regla, sí.
    writeFileSync(join(raiz, ".gitignore"), ".wrangler/\n");
    expect(revisarRutaDeEstado(ruta, { raiz })).toBe(ruta);
  });
});

describe("el resumen privado con las semillas va fuera del repositorio o a una ruta ignorada", () => {
  it("acepta una ruta fuera del repositorio, aunque su carpeta todavía no exista", () => {
    const afuera = mkdtempSync(join(tmpdir(), "resumen-privado-"));
    borrar.push(afuera);
    const ruta = join(afuera, "nueva", "testnet.md");
    expect(revisarRutaPrivada(ruta)).toBe(ruta);
  });

  it("acepta una ruta dentro del repositorio que git ignora", () => {
    const ruta = join(carpetaDeCorridas(), "resumen-de-prueba", "testnet.md");
    expect(revisarRutaPrivada(ruta)).toBe(ruta);
  });

  it.each([
    ["en docs/, que se versiona", () => join(RAIZ, "docs", "testnet-privado.md")],
    ["en la raíz del repositorio", () => join(RAIZ, "testnet-privado.md")],
    ["sobre un archivo seguido", () => join(RAIZ, "workers", "patrocinio", "README.md")],
    ["en una carpeta nueva del árbol versionado", () => join(RAIZ, "workers", "patrocinio", "nueva", "resumen.md")],
  ])("rechaza una ruta %s", (_, ruta) => {
    expect(() => revisarRutaPrivada(ruta())).toThrow(/--privado: .* dentro de un repositorio y git no la ignora/);
  });

  it("rechaza una ruta que entra a un árbol versionado por un enlace", () => {
    // El enlace apunta a una carpeta de un repositorio temporal (no ignorada), nunca al árbol de esta copia.
    const repositorio = repositorioTemporal("repo-del-enlace-");
    const adentro = join(repositorio, "docs");
    mkdirSync(adentro);
    const afuera = mkdtempSync(join(tmpdir(), "resumen-enlace-"));
    borrar.push(afuera);
    const enlace = join(afuera, "al-arbol");
    symlinkSync(adentro, enlace, "junction");
    enlaces.push(enlace);
    expect(() => revisarRutaPrivada(join(enlace, "resumen.md"))).toThrow(/dentro de un repositorio y git no la ignora/);
  });

  it("rechaza una ruta vacía", () => {
    expect(() => revisarRutaPrivada("")).toThrow(/falta la ruta/);
  });
});

describe("el resumen privado, preguntándole a git desde la carpeta de destino", () => {
  /** Un repositorio de git nuevo, fuera de esta copia: como otra copia del mismo repositorio o cualquier otro. */
  const otroRepositorio = () => {
    const r = mkdtempSync(join(tmpdir(), "otro-repo-"));
    borrar.push(r);
    expect(spawnSync("git", ["init", "-q"], { cwd: r }).status).toBe(0);
    return r;
  };

  it("rechaza una ruta versionada de otro repositorio, aunque esté fuera de esta copia", () => {
    const r = otroRepositorio();
    mkdirSync(join(r, "docs"));
    expect(() => revisarRutaPrivada(join(r, "docs", "testnet.md"))).toThrow(/dentro de un repositorio y git no la ignora/);
    expect(() => revisarRutaPrivada(join(r, "nueva", "carpeta", "testnet.md"))).toThrow(/dentro de un repositorio y git no la ignora/);
  });

  it("acepta la misma ruta si ese repositorio la ignora", () => {
    const r = otroRepositorio();
    writeFileSync(join(r, ".gitignore"), "privado/\n");
    const ruta = join(r, "privado", "testnet.md");
    expect(revisarRutaPrivada(ruta)).toBe(ruta);
  });

  it("rechaza un valor que es otra opción, como --llave", () => {
    expect(() => revisarRutaPrivada("--llave")).toThrow(/es otra opción, no la ruta del resumen/);
  });

  it("rechaza un archivo que ya existe y es un enlace a uno versionado", () => {
    const r = otroRepositorio();
    writeFileSync(join(r, "seguido.md"), "hola\n");
    spawnSync("git", ["add", "seguido.md"], { cwd: r });
    const afuera = mkdtempSync(join(tmpdir(), "resumen-enlace-archivo-"));
    borrar.push(afuera);
    const enlace = join(afuera, "resumen.md");
    try {
      symlinkSync(join(r, "seguido.md"), enlace, "file");
    } catch {
      // Sin permiso para enlaces de archivo en esta máquina (Windows sin el modo de desarrollo): no hay caso que probar.
      return;
    }
    expect(() => revisarRutaPrivada(enlace)).toThrow(/dentro de un repositorio y git no la ignora/);
  });

  it("se escribe para su dueño: 0600 al crearlo y también si ya existía con otro modo", () => {
    const c = mkdtempSync(join(tmpdir(), "resumen-0600-"));
    borrar.push(c);
    const nuevo = join(c, "carpeta-nueva", "testnet.md");
    escribirResumenPrivado(nuevo, "uno");
    const viejo = join(c, "viejo.md");
    writeFileSync(viejo, "antes", { mode: 0o644 });
    escribirResumenPrivado(viejo, "dos");
    expect(readFileSync(nuevo, "utf8")).toBe("uno");
    expect(readFileSync(viejo, "utf8")).toBe("dos");
    // En Windows el modo no se aplica: ahí lo que cuida el resumen es la ruta.
    if (process.platform !== "win32") for (const f of [nuevo, viejo]) expect(statSync(f).mode & 0o777).toBe(0o600);
  });
});

describe("--privado falla cerrado: solo es afuera si git dice que no hay ningún repositorio", () => {
  it("rechaza una ruta en una carpeta con un .git roto", () => {
    const r = mkdtempSync(join(tmpdir(), "git-roto-"));
    borrar.push(r);
    writeFileSync(join(r, ".git"), "gitdir: ./no-existe-este-repositorio\n");
    expect(() => revisarRutaPrivada(join(r, "testnet.md"))).toThrow(/no se pudo preguntarle a git/);
  });

  it("rechaza una ruta en un repositorio que git no quiere mirar (de otro dueño, sin safe.directory)", () => {
    const r = mkdtempSync(join(tmpdir(), "git-ajeno-"));
    borrar.push(r);
    expect(spawnSync("git", ["init", "-q"], { cwd: r }).status).toBe(0);
    writeFileSync(join(r, ".gitignore"), "privado/\n");
    const ruta = join(r, "privado", "testnet.md");
    expect(revisarRutaPrivada(ruta)).toBe(ruta);
    // La forma que tiene git de simular otro dueño: con ella, git se niega a mirar el repositorio. La máquina puede tener
    // todas las carpetas marcadas como propias en su configuración (las de GitHub la traen así): acá no se lee ninguna.
    const vacia = join(r, "sin-configuracion");
    writeFileSync(vacia, "");
    const deLaPrueba = { GIT_TEST_ASSUME_DIFFERENT_OWNER: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: vacia };
    const antes = Object.fromEntries(Object.keys(deLaPrueba).map((k) => [k, process.env[k]]));
    Object.assign(process.env, deLaPrueba);
    try {
      expect(() => revisarRutaPrivada(ruta)).toThrow(/no se pudo preguntarle a git/);
    } finally {
      for (const [k, v] of Object.entries(antes)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("rechaza una ruta dentro de la carpeta .git de un repositorio", () => {
    const r = mkdtempSync(join(tmpdir(), "git-adentro-"));
    borrar.push(r);
    expect(spawnSync("git", ["init", "-q"], { cwd: r }).status).toBe(0);
    expect(() => revisarRutaPrivada(join(r, ".git", "testnet.md"))).toThrow(/no se pudo preguntarle a git/);
  });
});

describe("lo que dice git de una carpeta, con sus mensajes de verdad", () => {
  const de = (stderr, status = 128) => queDiceGitDelArbol({ status, stdout: "", stderr });

  it("es afuera solo si git dice que no hay ningún repositorio, hasta la raíz o hasta la frontera de un sistema de archivos", () => {
    expect(de("fatal: not a git repository (or any of the parent directories): .git\n")).toBe("afuera");
    expect(de("fatal: not a git repository (or any parent up to mount point /tmp)\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\n")).toBe("afuera");
    expect(de("fatal: not a git repository (or any parent up to mount point /mnt/c)\n")).toBe("afuera");
  });

  it("cualquier otra falla de git es sin-git, y un sí que no es true también", () => {
    expect(de("fatal: detected dubious ownership in repository at 'C:/x'\n")).toBe("sin-git");
    expect(de("fatal: gitfile does not point to a valid repository: C:/x/.git\n")).toBe("sin-git");
    expect(de("fatal: not a git repository: C:/no/existe\n")).toBe("sin-git");
    expect(de("")).toBe("sin-git");
    expect(queDiceGitDelArbol({ error: new Error("spawn git ENOENT") })).toBe("sin-git");
    expect(queDiceGitDelArbol({ status: 0, stdout: "false\n" })).toBe("sin-git");
    expect(queDiceGitDelArbol({ status: 0, stdout: "true\n" })).toBe("arbol");
  });
});
