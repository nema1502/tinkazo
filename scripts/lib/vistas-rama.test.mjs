import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { candidatosDeRama, ejecutarGit, leerOrigenDeLaRama, problemaDeCommitDelRepositorio } from "./vistas-rama.mjs";

const SHA = "a".repeat(40);

/** Un git de mentira: responde según una tabla de claves (los argumentos unidos por un espacio). */
function gitDeMentira(tabla = {}) {
  const pedidos = [];
  const git = (raiz, args) => {
    pedidos.push({ raiz, args });
    return tabla[args.join(" ")] ?? "";
  };
  return { git, pedidos };
}

describe("leerOrigenDeLaRama: qué es lo pedido dentro de este repositorio", () => {
  it("los candidatos son la rama remota, la etiqueta y el nombre pelado, en ese orden", () => {
    expect(candidatosDeRama("feat/x")).toEqual(["refs/remotes/origin/feat/x", "refs/tags/feat/x", "feat/x"]);
  });

  it("una rama de este repositorio existe y cuenta cuántas ramas y etiquetas la contienen", () => {
    const commit = "abc123";
    const { git } = gitDeMentira({
      "rev-parse --verify --quiet refs/remotes/origin/main^{commit}": commit,
      [`for-each-ref --contains ${commit} --format=%(refname) refs/remotes/origin refs/tags`]: "refs/remotes/origin/main\nrefs/tags/v1",
    });
    const lectura = leerOrigenDeLaRama("main", { raiz: "/repo", git });
    expect(lectura).toEqual({ existe: true, commit, ramasQueLaContienen: 2 });
    expect(problemaDeCommitDelRepositorio("main", lectura)).toBe("");
  });

  it("otra rama de este repositorio, pedida desde una corrida que no sale de la principal, no tiene problema", () => {
    const { git } = gitDeMentira({
      "rev-parse --verify --quiet refs/remotes/origin/otra^{commit}": "otra1",
      "for-each-ref --contains otra1 --format=%(refname) refs/remotes/origin refs/tags": "refs/remotes/origin/otra",
    });
    const lectura = leerOrigenDeLaRama("otra", { raiz: "/repo", git });
    expect(lectura).toEqual({ existe: true, commit: "otra1", ramasQueLaContienen: 1 });
    expect(problemaDeCommitDelRepositorio("otra", lectura)).toBe("");
  });

  it("una etiqueta de este repositorio vale igual que una rama", () => {
    const { git } = gitDeMentira({
      "rev-parse --verify --quiet refs/tags/v1^{commit}": "tag1",
      "for-each-ref --contains tag1 --format=%(refname) refs/remotes/origin refs/tags": "refs/tags/v1",
    });
    const lectura = leerOrigenDeLaRama("v1", { raiz: "/repo", git });
    expect(lectura.existe).toBe(true);
    expect(lectura.ramasQueLaContienen).toBe(1);
    expect(problemaDeCommitDelRepositorio("v1", lectura)).toBe("");
  });

  it("un SHA que solo está en una bifurcación no se encuentra y el problema lo nombra", () => {
    const { git, pedidos } = gitDeMentira();
    const lectura = leerOrigenDeLaRama(SHA, { raiz: "/repo", git });
    expect(lectura).toEqual({ existe: false, commit: "", ramasQueLaContienen: 0 });
    expect(pedidos).toHaveLength(3);
    const m = problemaDeCommitDelRepositorio(SHA, lectura);
    expect(m).toContain(SHA);
    expect(m).toContain("no encuentro");
  });

  it("un commit presente pero sin rama ni etiqueta viene de una bifurcación", () => {
    const { git } = gitDeMentira({
      "rev-parse --verify --quiet abc123^{commit}": "abc123",
    });
    const lectura = leerOrigenDeLaRama("abc123", { raiz: "/repo", git });
    expect(lectura).toEqual({ existe: true, commit: "abc123", ramasQueLaContienen: 0 });
    expect(problemaDeCommitDelRepositorio("abc123", lectura)).toContain("bifurcación");
  });

  it("sin rama no hay nada que comprobar", () => {
    expect(problemaDeCommitDelRepositorio("", { existe: false, commit: "", ramasQueLaContienen: 0 })).toBe("");
    expect(problemaDeCommitDelRepositorio(undefined, { existe: false, commit: "", ramasQueLaContienen: 0 })).toBe("");
  });

  it("un nombre largo se corta a 80 caracteres en el mensaje", () => {
    const largo = "r".repeat(100);
    const m = problemaDeCommitDelRepositorio(largo, { existe: false, commit: "", ramasQueLaContienen: 0 });
    expect(m).toContain("r".repeat(80));
    expect(m).not.toContain("r".repeat(81));
  });

  it("los argumentos que recibe git son los esperados", () => {
    const pedidos = [];
    const git = (raiz, args) => {
      pedidos.push(args);
      return args[0] === "for-each-ref" ? "" : "c1";
    };
    leerOrigenDeLaRama("main", { raiz: "/repo", git });
    expect(pedidos).toEqual([
      ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main^{commit}"],
      ["for-each-ref", "--contains", "c1", "--format=%(refname)", "refs/remotes/origin", "refs/tags"],
    ]);
  });

  it("ejecutarGit en una carpeta que no es un repositorio devuelve vacío y no lanza", () => {
    const carpeta = join(tmpdir(), "tinkazo-vistas-rama-inexistente", String(Date.now()));
    expect(ejecutarGit(carpeta, ["rev-parse", "--verify"])).toBe("");
  });
});
