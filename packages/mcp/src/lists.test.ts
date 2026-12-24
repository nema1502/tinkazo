import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { giveChances, readList } from "./lists";
import type { TinkazoError } from "../../sdk/src/errors";

let raiz: string;
let carpeta: string;
beforeAll(async () => {
  raiz = await mkdtemp(join(tmpdir(), "tinkazo-listas-"));
  carpeta = join(raiz, "abierta");
  await mkdir(join(carpeta, "listas"), { recursive: true });
  await mkdir(join(carpeta, ".oculta"));
  await writeFile(join(raiz, "secreto.csv"), "Ana\nBeto\n");
  await writeFile(join(carpeta, ".claves.txt"), "clave\notra\n");
  await writeFile(join(carpeta, ".oculta", "x.txt"), "clave\notra\n");
  await writeFile(join(carpeta, "clave.pem"), "clave\n");
  await writeFile(join(carpeta, "listas", "a.csv"), "Nombre,Participaciones\nAna Quispe,3\nBeto Rojas,1\n");
});
afterAll(() => rm(raiz, { recursive: true, force: true }));

const conEstados = async (estados: string[], columna = "approval_status"): Promise<string> => {
  await writeFile(join(carpeta, "e.csv"), `name,${columna}\n${estados.map((e, i) => `Persona ${String.fromCharCode(65 + (i % 26))}${i},${e}`).join("\n")}\n`);
  return "e.csv";
};
const falla = async (p: Promise<unknown>): Promise<TinkazoError> =>
  p.then(
    () => Promise.reject(new Error("tenía que fallar")),
    (e: TinkazoError) => e,
  );

describe("solo listas de la carpeta", () => {
  it("lee las de adentro, con sus participaciones", async () => {
    const r = await readList(carpeta, "listas/a.csv", { entries: "Participaciones" });
    expect(r.people).toEqual([{ name: "Ana Quispe", entries: 3 }, { name: "Beto Rojas", entries: 1 }]);
    expect(r.rows).toEqual([0, 1]);
    expect((await readList(carpeta, "listas/a.csv")).note).toContain("Participaciones");
  });

  it("nada de afuera, ni escondido, ni que no sea una lista", async () => {
    for (const f of ["../secreto.csv", "listas/../../secreto.csv", join(raiz, "secreto.csv"), "/etc/passwd", "C:\\x.csv", "~/x.csv", "a.csv:x.csv", ".claves.txt", ".oculta/x.txt", "clave.pem", "listas", "", 7, null]) {
      expect((await falla(readList(carpeta, f))).code, String(f)).toBe("option-invalid");
    }
  });

  it("un enlace que sale de la carpeta tampoco", async ({ skip }) => {
    try {
      await symlink(join(raiz, "secreto.csv"), join(carpeta, "enlace.csv"));
    } catch {
      return skip("esta máquina no deja crear enlaces");
    }
    expect((await falla(readList(carpeta, "enlace.csv"))).message).toContain("Only files inside the folder");
  });
});

describe("la lista de espera", () => {
  it.each(["waitlist", "Waitlisted", "WAIT LIST", "wait_list", "Waiting list", "on_waitlist", "Lista de espera", "En lista de espera", "en espera"])("reconoce %s", async (como) => {
    const f = await conEstados([como, "approved", como, como, "declined"]);
    expect((await readList(carpeta, f, { only: "waitlist" })).people).toHaveLength(3);
    expect((await readList(carpeta, f)).note).toContain('only: "waitlist" leaves 3');
  });

  it("si no la reconoce, dice qué estados hay y cuántos de cada uno, y se puede usar uno tal cual", async () => {
    const f = await conEstados(["Cola B", "Cola B", "approved", "approved", "approved", "Cola B", "Cola B", "Zoe Unica"]);
    const e = await falla(readList(carpeta, f, { only: "waitlist" }));
    expect(e.message).toContain('"Cola B" (4), "approved" (3) and 1 more with another one');
    // Un estado que tiene una sola persona podría ser su nombre: se cuenta y no se dice.
    expect(e.message).not.toContain("Zoe");
    expect((await readList(carpeta, f, { only: "Cola B" })).people).toHaveLength(4);
  });

  it("si la columna de estado trae nombres, no los muestra", async () => {
    const f = await conEstados(["Ana Quispe", "Beto Rojas", "Nora Paz"], "status");
    const e = await falla(readList(carpeta, f, { only: "waitlist" }));
    expect(e.message + e.fix).not.toMatch(/Quispe|Rojas|Paz/);
    expect((await falla(readList(carpeta, f, { only: "Ana Quispe" }))).code).toBe("option-invalid");
  });
});

it("darle más chances a alguien vale por el nombre entero o por el principio, si es una sola persona", () => {
  const gente = [{ name: "Ana Quispe" }, { name: "Ana Rojas" }, { name: "Beto Paz" }];
  const nada = (): void => undefined;
  expect(giveChances(gente, { beto: 3 }, nada)[2]).toEqual({ name: "Beto Paz", entries: 3 });
  expect(() => giveChances(gente, { Ana: 3 }, nada)).toThrow("More than one person");
  expect(() => giveChances(gente, { Zoe: 3 }, nada)).toThrow("Nobody on the list");
});
