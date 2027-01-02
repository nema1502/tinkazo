import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { altaDe, campanaAbierta, montarMundo, personaDePrueba, type MundoDeSala, type PersonaDePrueba, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Quitar a alguien de una campaña tiene vuelta mientras la lista está abierta: quien organiza ve a quiénes quitó, deja volver a
 * una, y esa persona se anota otra vez desde su celular. Con el Worker de la sala entero en Node, por sus rutas de verdad.
 */
const AHORA = Date.UTC(2026, 11, 16, 15, 0, 0);
const NOMBRE = "N".repeat(60);
const deVerdad = DatabaseSync.prototype.prepare;

let mundo: MundoDeSala;
let sala: SalaDeCampana;
let ana: PersonaDePrueba;
let beto: PersonaDePrueba;

const auth = (token = sala.token): Record<string, string> => ({ Authorization: `Bearer ${token}` });
const ruta = (resto: string): string => `/v1/sala/${sala.id}/campana${resto}`;
const cuerpoDe = async (r: Response): Promise<Record<string, unknown>> => (await r.json()) as Record<string, unknown>;
const sql = (consulta: string, ...p: (string | number)[]) => mundo.ejecutar(`sala:${sala.id}`, consulta, ...p);
const total = async (): Promise<unknown> => (await cuerpoDe(await mundo.pedir(ruta("/estado"), { cabeceras: auth() }))).total;
const numeroDe = (p: PersonaDePrueba): number => Number(sql("SELECT n FROM equipos WHERE cuenta = ?", p.cuenta)[0]?.n);
const quitar = (n: number, motivo = "evento"): Promise<Response> => mundo.pedir(ruta("/quitar"), { cuerpo: { n, motivo }, cabeceras: auth() });
const quitadas = (cabeceras = auth()): Promise<Response> => mundo.pedir(ruta("/quitadas"), { cabeceras });
const dejarVolver = (cuenta: unknown, cabeceras = auth()): Promise<Response> => mundo.pedir(ruta("/volver"), { cuerpo: { cuenta }, cabeceras });
const yo = async (p: PersonaDePrueba): Promise<Record<string, unknown>> =>
  cuerpoDe(await mundo.pedir(ruta("/yo"), { cuerpo: { cuenta: p.cuenta, llave: p.llave } }));
const fase = (cuerpo: Record<string, unknown>): Promise<Response> => mundo.pedir(ruta("/fase"), { metodo: "PUT", cuerpo, cabeceras: auth() });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  mundo = await montarMundo();
  sala = await campanaAbierta(mundo, AHORA);
  ana = personaDePrueba(mundo, 1);
  beto = personaDePrueba(mundo, 2);
  expect((await altaDe(mundo, sala.id, ana, { cuerpo: { d: NOMBRE } })).status).toBe(201);
  expect((await altaDe(mundo, sala.id, beto)).status).toBe(201);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("dejar que vuelva a entrar quien se quitó", () => {
  it("quitar, dejar volver y volver a entrar: la lista la cuenta una sola vez, con otro número", async () => {
    const antes = numeroDe(ana);
    expect((await quitar(antes)).status).toBe(204);
    expect(await total()).toBe(1);
    expect(await cuerpoDe(await altaDe(mundo, sala.id, ana))).toEqual({ error: "quitada" });

    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    // Dejar volver no la anota: lo hace ella desde su celular.
    expect(await total()).toBe(1);
    expect(await yo(ana)).toMatchObject({ anotada: false });
    expect(await yo(ana)).not.toHaveProperty("quitada");

    const vuelta = await altaDe(mundo, sala.id, ana);
    expect(vuelta.status).toBe(201);
    expect(await cuerpoDe(vuelta)).toEqual({ cuenta: ana.cuenta });
    expect(await total()).toBe(2);
    expect(numeroDe(ana)).toBeGreaterThan(antes);
    expect(await yo(ana)).toMatchObject({ anotada: true });
    // Repetir el alta no la suma otra vez.
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(200);
    expect(await total()).toBe(2);
    expect(sql("SELECT COUNT(*) AS c FROM personas")).toEqual([{ c: 2 }]);
  });

  it("entra enseguida aunque su celular haya insistido recién: lo que la sala recordaba de su sesión no la frena", async () => {
    await quitar(numeroDe(ana));
    for (let i = 0; i < 3; i++) expect((await altaDe(mundo, sala.id, ana)).status).toBe(409);
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
  });

  it("la pantalla recibe a quien volvió como a cualquier alta", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    const pantalla = mundo.agregarSocket(sala.id, true);
    await altaDe(mundo, sala.id, ana);
    const mensajes = pantalla.mensajes.map((x) => JSON.parse(x) as Record<string, unknown>);
    expect(mensajes).toEqual([expect.objectContaining({ t: "equipo", cuenta: ana.cuenta, n: numeroDe(ana) })]);
  });

  it("se puede quitar de nuevo a quien volvió, y otra vez dejarla volver", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      expect((await quitar(numeroDe(ana), "repetida")).status).toBe(204);
      expect((await cuerpoDe(await quitadas())).quitadas).toHaveLength(1);
      expect((await dejarVolver(ana.cuenta)).status).toBe(204);
      expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
    }
    expect(await total()).toBe(2);
  });

  it("las cuentas por motivo del estado público bajan al dejarla volver", async () => {
    await quitar(numeroDe(ana), "repetida");
    await quitar(numeroDe(beto), "otro");
    await dejarVolver(ana.cuenta);
    const estado = await cuerpoDe(await mundo.pedir(ruta("/estado"), { cabeceras: auth() }));
    expect(estado.quitadas).toEqual({ repetida: 0, evento: 0, pidio: 0, otro: 1 });
  });

  it("quien volvió no cuenta dos veces por dónde entró ni como activación nueva del día", async () => {
    const vias = async (): Promise<unknown> => (await cuerpoDe(await mundo.pedir(ruta("/estado"), { cabeceras: auth() }))).vias;
    const activaciones = (): unknown => sql("SELECT n FROM campana_activaciones");
    const antes = [await vias(), activaciones()];
    expect(antes).toEqual([{ google: 2, sinDato: 0 }, [{ n: 2 }]]);
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
    expect([await vias(), activaciones()]).toEqual(antes);
  });

  it("dejar volver dos veces, o a alguien que no se quitó, da no-esta y no cambia nada", async () => {
    await quitar(numeroDe(ana));
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    const otra = await dejarVolver(ana.cuenta);
    expect([otra.status, await cuerpoDe(otra)]).toEqual([404, { error: "no-esta" }]);
    expect((await dejarVolver(beto.cuenta)).status).toBe(404);
    expect(await total()).toBe(1);
  });
});

describe("su celular se entera de que volvió", () => {
  it("le dice volvio hasta que se anota de nuevo, y a la página de antes primero que salió y después que no está", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    expect(await yo(ana)).toMatchObject({ anotada: false, volvio: true, quitada: "otro" });
    for (let i = 0; i < 3; i++) {
      const r = await yo(ana);
      expect(r).toMatchObject({ anotada: false, volvio: true });
      expect(r).not.toHaveProperty("quitada");
    }
    // Mucho después puede ser otra pestaña del mismo celular: empieza de nuevo.
    vi.setSystemTime(AHORA + 60_000);
    expect(await yo(ana)).toMatchObject({ volvio: true, quitada: "otro" });
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
    const r = await yo(ana);
    expect(r).toMatchObject({ anotada: true });
    expect(r).not.toHaveProperty("volvio");
    expect(sql("SELECT COUNT(*) AS c FROM campana_celulares")).toEqual([{ c: 0 }]);
  });

  it("no se lo dice a nadie más: ni a otra cuenta con esa llave, ni a otra llave con su cuenta", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    for (const otra of [{ ...ana, cuenta: beto.cuenta }, { ...ana, llave: "otra".padEnd(22, "x") }, beto]) expect(await yo(otra)).not.toHaveProperty("volvio");
  });

  it("si se anota desde otro celular, al primero ya no se lo dice", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    expect((await altaDe(mundo, sala.id, { ...ana, llave: "otra".padEnd(22, "x") })).status).toBe(201);
    expect(await yo(ana)).not.toHaveProperty("volvio");
  });

  it.each(["cerrada a mano", "pasada la hora"])("con la lista %s ya no puede anotarse: le dice que salió, sin el motivo de antes, y sigue diciéndoselo", async (como) => {
    await quitar(numeroDe(ana), "repetida");
    await dejarVolver(ana.cuenta);
    if (como === "cerrada a mano") expect((await fase({ fase: "cerrada" })).status).toBe(204);
    else vi.setSystemTime(Number(sql("SELECT v FROM sala WHERE k = 'cierra'")[0]?.v));
    for (let i = 0; i < 3; i++) {
      const r = await yo(ana);
      expect(r).toMatchObject({ anotada: false, quitada: "otro" });
      expect(r).not.toHaveProperty("volvio");
    }
    expect(await yo(beto)).toMatchObject({ anotada: true });
  });

  it("en una campaña de cuentas, un celular que anotó a dos le sigue diciendo volvio a la que dejaron volver", async () => {
    const otra = { ...personaDePrueba(mundo, 7), llave: ana.llave };
    expect((await altaDe(mundo, sala.id, otra)).status).toBe(201);
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    expect(await yo(ana)).toMatchObject({ anotada: false, volvio: true });
    expect(await yo(otra)).toMatchObject({ anotada: true });
  });
});

describe("quién puede y hasta cuándo", () => {
  it("sin el permiso de quien organiza no se ve a nadie ni se deja volver a nadie", async () => {
    await quitar(numeroDe(ana));
    const otra = await campanaAbierta(mundo, AHORA, { evento: "otra-feria" });
    for (const cabeceras of [{}, auth("T".repeat(22)), auth(otra.token)]) {
      const lista = await quitadas(cabeceras as Record<string, string>);
      expect([lista.status, await cuerpoDe(lista)]).toEqual([403, { error: "token" }]);
      const vuelta = await dejarVolver(ana.cuenta, cabeceras as Record<string, string>);
      expect([vuelta.status, await cuerpoDe(vuelta)]).toEqual([403, { error: "token" }]);
    }
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(409);
  });

  it("con la lista cerrada la sala dice que no, y al volver a abrirla se puede", async () => {
    await quitar(numeroDe(ana));
    expect((await fase({ fase: "cerrada" })).status).toBe(204);
    const r = await dejarVolver(ana.cuenta);
    expect([r.status, await cuerpoDe(r)]).toEqual([409, { error: "cerrada" }]);
    expect(sql("SELECT COUNT(*) AS c FROM campana_quitadas")).toEqual([{ c: 1 }]);
    expect((await fase({ fase: "abierta" })).status).toBe(204);
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
  });

  // Su marca ya no está, pero con la lista cerrada tampoco se puede anotar: decir que está hecho la mandaría a escanear el QR.
  it("repetir un pedido que sí se hizo, ya con la lista cerrada, sigue diciendo que cerró", async () => {
    await quitar(numeroDe(ana));
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    expect((await fase({ fase: "cerrada" })).status).toBe(204);
    const r = await dejarVolver(ana.cuenta);
    expect([r.status, await cuerpoDe(r)]).toEqual([409, { error: "cerrada" }]);
    expect(await cuerpoDe(await altaDe(mundo, sala.id, ana))).toEqual({ error: "cerrada" });
  });

  it("pasada la hora de cierre tampoco, aunque nadie haya cerrado la lista", async () => {
    await quitar(numeroDe(ana));
    vi.setSystemTime(AHORA + 3_600_000);
    const r = await dejarVolver(ana.cuenta);
    expect([r.status, await cuerpoDe(r)]).toEqual([409, { error: "cerrada" }]);
  });

  it("con la lista sellada o sorteada nunca", async () => {
    await quitar(numeroDe(ana));
    for (const f of ["sellada", "sorteada"]) {
      sql("UPDATE sala SET v = ? WHERE k = 'fase'", f);
      expect((await dejarVolver(ana.cuenta)).status, f).toBe(409);
    }
    expect(sql("SELECT COUNT(*) AS c FROM campana_quitadas")).toEqual([{ c: 1 }]);
  });

  it("un pedido mal armado da forma, y una sala que no existe no-existe", async () => {
    for (const cuenta of [undefined, 1, "", "cualquiera", `p1:${"z".repeat(80)}`]) expect((await dejarVolver(cuenta)).status, String(cuenta)).toBe(400);
    sala = { ...sala, id: "ZZZZ9999" };
    expect((await dejarVolver(ana.cuenta)).status).toBe(404);
    expect((await quitadas()).status).toBe(404);
  });
});

describe("con la lista llena", () => {
  it("dice llena y la deja quitada, y cuando se libera un lugar la deja volver", async () => {
    await quitar(numeroDe(ana));
    sql("INSERT INTO sala (k, v) VALUES ('aforo', '1')");
    const r = await dejarVolver(ana.cuenta);
    expect([r.status, await cuerpoDe(r)]).toEqual([429, { error: "llena" }]);
    expect((await cuerpoDe(await quitadas())).quitadas).toHaveLength(1);
    await quitar(numeroDe(beto));
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
    // Cerrada manda sobre llena, y a quien no se quitó la lista llena no le cambia la respuesta.
    expect((await dejarVolver(ana.cuenta)).status).toBe(404);
    expect((await fase({ fase: "cerrada" })).status).toBe(204);
    expect(await cuerpoDe(await dejarVolver(beto.cuenta))).toEqual({ error: "cerrada" });
  });
});

describe("el alta con el evento lleno de gente", () => {
  // La sala es de un solo hilo y todas las altas pasan por ella: la vuelta de quitar no les suma armar tablas. La de las
  // activaciones del día es de antes y la asegura su propia cuenta.
  it("anotarse, por primera vez o al volver, no crea ninguna tabla de la vuelta", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    const pedidas: string[] = [];
    const preparar = vi.spyOn(DatabaseSync.prototype, "prepare").mockImplementation(function (this: DatabaseSync, consulta: string) {
      pedidas.push(consulta);
      return deVerdad.call(this, consulta);
    });
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
    expect((await altaDe(mundo, sala.id, personaDePrueba(mundo, 3))).status).toBe(201);
    preparar.mockRestore();
    expect(pedidas.filter((c) => c.startsWith("INSERT INTO equipos"))).toHaveLength(2);
    expect(pedidas.filter((c) => /^\s*(?:CREATE|ALTER|DROP)/iu.test(c) && !c.includes("campana_activaciones"))).toEqual([]);
  });
});

describe("la lista de personas quitadas", () => {
  it("trae a cada una con su número, su nombre cifrado y el motivo, la última arriba, y nunca la huella de nadie", async () => {
    const [nAna, nBeto] = [numeroDe(ana), numeroDe(beto)];
    await quitar(nAna, "evento");
    await quitar(nBeto, "pidio");
    const r = await quitadas();
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await cuerpoDe(r)).toEqual({
      quitadas: [
        { cuenta: beto.cuenta, motivo: "pidio", n: nBeto, d: "A".repeat(60) },
        { cuenta: ana.cuenta, motivo: "evento", n: nAna, d: NOMBRE },
      ],
    });
  });

  it("al dejar volver a una, su nombre cifrado se borra", async () => {
    await quitar(numeroDe(ana));
    await dejarVolver(ana.cuenta);
    expect(await cuerpoDe(await quitadas())).toEqual({ quitadas: [] });
    expect(sql("SELECT COUNT(*) AS c FROM campana_quitadas_nombres")).toEqual([{ c: 0 }]);
  });

  it("una sala de antes, sin las tablas nuevas, lista a quien ya se había quitado y la deja volver", async () => {
    await quitar(numeroDe(ana), "repetida");
    sql("DROP TABLE campana_quitadas_nombres");
    expect(await cuerpoDe(await quitadas())).toEqual({ quitadas: [{ cuenta: ana.cuenta, motivo: "repetida" }] });
    sql("DROP TABLE campana_quitadas_nombres");
    expect((await quitar(numeroDe(beto))).status).toBe(204);
    sql("DROP TABLE campana_quitadas_nombres");
    expect((await dejarVolver(ana.cuenta)).status).toBe(204);
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
  });
});
