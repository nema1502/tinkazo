import { describe, expect, it } from "vitest";
import { FICHAS_DE_CONTACTO_POR_MINUTO, FICHAS_DE_FONDO_EN_VUELO_MAX, FICHAS_DE_FONDO_POR_MINUTO, FICHAS_EN_VUELO_MAX, FICHAS_POR_MINUTO, PAUSA_FICHA_MS, TurnoDeFichas } from "./fichas-proveedor";
import type { FichaDelRegalo } from "./pollar";

/** El turno de las fichas del proveedor: la ficha en vuelo de una persona, el tope de fichas en vuelo, la pausa y el relleno. */

const OK: FichaDelRegalo = { ok: true, correo: "ana@example.org" };
const PASAJERA: FichaDelRegalo = { ok: false, falla: "pasajera" };

/** Una ficha que no vuelve hasta que se la suelta. */
function colgada(f: FichaDelRegalo = OK) {
  let soltar: () => void = () => {};
  const promesa = new Promise<FichaDelRegalo>((ok) => {
    soltar = () => ok(f);
  });
  return { promesa, soltar };
}

describe("el turno de las fichas", () => {
  it("la ficha de una persona en vuelo se comparte: una sola llamada", async () => {
    const t = new TurnoDeFichas(() => 0);
    let llamadas = 0;
    const c = colgada();
    const pedir = () => {
      llamadas++;
      return c.promesa;
    };
    const a = t.ficha("ana", pedir);
    const b = t.ficha("ana", pedir);
    expect(a).toBe(b);
    c.soltar();
    expect(await a).toEqual(OK);
    expect(llamadas).toBe(1);
    // Ya volvió: otra vez es otra llamada.
    await t.ficha("ana", async () => OK);
    expect(t.volando).toBe(0);
  });

  it(`a lo sumo ${FICHAS_EN_VUELO_MAX} en vuelo: la siguiente no sale, y al volver una hay lugar`, async () => {
    const t = new TurnoDeFichas(() => 0);
    const cs = ["a", "b", "c"].map((u) => {
      const c = colgada();
      expect(t.ficha(u, () => c.promesa)).not.toBeNull();
      return c;
    });
    expect(t.volando).toBe(3);
    expect(t.ficha("d", async () => OK)).toBeNull();
    cs[0]?.soltar();
    await Promise.resolve();
    await new Promise((ok) => setTimeout(ok, 0));
    expect(t.volando).toBe(2);
    expect(t.ficha("d", async () => OK)).not.toBeNull();
  });

  it("una ficha que el proveedor no pudo dar arma la pausa desde que salió, no desde que volvió; una definitiva, no", async () => {
    let ahora = 1_000;
    const t = new TurnoDeFichas(() => ahora);
    const c = colgada(PASAJERA);
    const p = t.ficha("ana", () => c.promesa);
    ahora += 10_000;
    c.soltar();
    await p;
    expect(t.pausado()).toBe(true);
    expect(t.ficha("beto", async () => OK)).toBeNull();
    ahora = 1_000 + PAUSA_FICHA_MS - 1;
    expect(t.pausado()).toBe(true);
    ahora = 1_000 + PAUSA_FICHA_MS;
    expect(t.pausado()).toBe(false);
    // Una sin correo (definitiva) no pausa nada.
    await t.ficha("carla", async () => ({ ok: false, falla: "definitiva" }));
    expect(t.pausado()).toBe(false);
    // Un 429 (límite) sí, y una que lanza también.
    await t.ficha("dani", async () => ({ ok: false, falla: "limite" }));
    expect(t.pausado()).toBe(true);
    ahora += PAUSA_FICHA_MS;
    await expect(t.ficha("eli", async () => Promise.reject(new Error("x"))) as Promise<FichaDelRegalo>).rejects.toThrow("x");
    expect(t.pausado()).toBe(true);
    expect(t.volando).toBe(0);
  });

  it(`el fondo (relleno y conciliador) ocupa a lo sumo ${FICHAS_DE_FONDO_EN_VUELO_MAX} de los ${FICHAS_EN_VUELO_MAX} lugares: los otros quedan para las altas`, async () => {
    const t = new TurnoDeFichas(() => 0);
    const fondo = colgada();
    expect(t.ficha("relleno-1", () => fondo.promesa, "fondo")).not.toBeNull();
    // Otra de fondo no sale, aunque haya lugar en vuelo.
    expect(t.hayLugar("fondo")).toBe(false);
    expect(t.ficha("relleno-2", async () => OK, "fondo")).toBeNull();
    // Las altas tienen los otros dos.
    const altas = ["a", "b"].map((u) => {
      const c = colgada();
      expect(t.ficha(u, () => c.promesa, "alta"), u).not.toBeNull();
      return c;
    });
    expect(t.volando).toBe(3);
    expect(t.ficha("c", async () => OK, "alta")).toBeNull();
    // Al volver la de fondo, hay lugar para otra de fondo.
    fondo.soltar();
    await new Promise((ok) => setTimeout(ok, 0));
    expect(t.ficha("relleno-2", async () => OK, "fondo")).not.toBeNull();
    for (const c of altas) c.soltar();
  });

  it(`a lo sumo ${FICHAS_POR_MINUTO} por minuto entre todas, y el fondo a lo sumo ${FICHAS_DE_FONDO_POR_MINUTO}: la que deja un lugar sale del minuto y vuelve a haber`, async () => {
    let ahora = 1_000;
    const t = new TurnoDeFichas(() => ahora);
    // Las de fondo, de a una (en vuelo hay lugar para una sola), hasta su tope del minuto.
    for (let i = 0; i < FICHAS_DE_FONDO_POR_MINUTO; i++) {
      ahora += 1_000;
      expect(await t.ficha(`f${i}`, async () => OK, "fondo"), `f${i}`).toEqual(OK);
    }
    const ultimaDeFondo = ahora;
    expect(t.hayLugar("fondo")).toBe(false);
    expect(t.proximoLugar("fondo")).toBe(1_000 + 1_000 + 60_000);
    // Las altas siguen teniendo su parte del minuto.
    for (let i = FICHAS_DE_FONDO_POR_MINUTO; i < FICHAS_POR_MINUTO; i++) {
      ahora += 1_000;
      expect(await t.ficha(`a${i}`, async () => OK, "alta"), `a${i}`).toEqual(OK);
    }
    expect(t.hayLugar("alta")).toBe(false);
    expect(t.ficha("otra", async () => OK, "alta")).toBeNull();
    expect(t.proximoLugar("alta")).toBe(1_000 + 1_000 + 60_000);
    // Cuando la primera sale del minuto hay lugar otra vez, para una alta y también para el fondo (la que salió era suya).
    ahora = 1_000 + 1_000 + 60_000 - 1;
    expect(t.hayLugar("alta")).toBe(false);
    ahora += 1;
    expect(t.hayLugar("alta")).toBe(true);
    expect(t.hayLugar("fondo")).toBe(true);
    expect(await t.ficha("f-otra", async () => OK, "fondo")).toEqual(OK);
    // Con esa, el fondo vuelve a estar lleno hasta que salga la segunda suya.
    expect(t.hayLugar("fondo")).toBe(false);
    expect(t.proximoLugar("fondo")).toBe(ultimaDeFondo - 2_000 + 60_000);
  });

  it("proximoLugar dice el fin de la pausa", async () => {
    let ahora = 5_000;
    const t = new TurnoDeFichas(() => ahora);
    await t.ficha("ana", async () => PASAJERA);
    expect(t.proximoLugar("alta")).toBe(5_000 + PAUSA_FICHA_MS);
    expect(t.proximoLugar("fondo")).toBe(5_000 + PAUSA_FICHA_MS);
    ahora = 5_000 + PAUSA_FICHA_MS;
    expect(t.proximoLugar("fondo")).toBe(ahora);
  });

  it(`quien espera que se guarde su correo va detrás de todos: ${FICHAS_DE_CONTACTO_POR_MINUTO} por minuto, y ni en vuelo ni con su pausa le saca el lugar a nadie`, async () => {
    let ahora = 1_000;
    const t = new TurnoDeFichas(() => ahora), suya = colgada();
    expect(t.ficha("c1", () => suya.promesa, "contacto")).not.toBeNull();
    // En vuelo, de a una. El correo de un canje y las altas tienen los lugares de siempre.
    expect(t.hayLugar("contacto")).toBe(false);
    expect(await t.ficha("canje-1", async () => OK, "fondo")).toEqual(OK);
    const altas = ["a", "b", "c"].map((u) => {
      const c = colgada();
      expect(t.ficha(u, () => c.promesa), u).not.toBeNull();
      return c;
    });
    suya.soltar();
    await new Promise((ok) => setTimeout(ok, 0));
    // Con todos los lugares en vuelo ocupados, espera.
    expect(t.hayLugar("contacto")).toBe(false);
    for (const c of altas) c.soltar();
    await new Promise((ok) => setTimeout(ok, 0));
    // La que el proveedor no da frena solo a las suyas.
    ahora += 1_000;
    expect(await t.ficha("c2", async () => PASAJERA, "contacto")).toEqual(PASAJERA);
    expect(t.pausado()).toBe(false);
    expect([t.hayLugar("alta"), t.hayLugar("fondo"), t.hayLugar("contacto")]).toEqual([true, true, false]);
    // Pasada su pausa sigue llena en el minuto.
    ahora += PAUSA_FICHA_MS;
    expect(t.hayLugar("contacto")).toBe(false);
    expect(t.proximoLugar("contacto")).toBe(1_000 + 60_000);
    expect(await t.ficha("canje-2", async () => OK, "fondo")).toEqual(OK);
    ahora = 1_000 + 60_000;
    expect(t.hayLugar("contacto")).toBe(true);
    // La pausa de los demás también la frena.
    await t.ficha("d", async () => PASAJERA);
    expect(t.proximoLugar("contacto")).toBe(ahora + PAUSA_FICHA_MS);
    expect(t.hayLugar("contacto")).toBe(false);
  });

  it("las suyas del minuto no le sacan ninguna a los regalos, los canjes ni la conciliación, y con el minuto lleno no salen", async () => {
    let ahora = 1_000;
    const t = new TurnoDeFichas(() => ahora);
    for (let i = 0; i < FICHAS_DE_CONTACTO_POR_MINUTO; i++) expect(await t.ficha(`c${i}`, async () => OK, "contacto")).toEqual(OK);
    for (let i = 0; i < FICHAS_DE_FONDO_POR_MINUTO; i++) expect(await t.ficha(`f${i}`, async () => OK, "fondo"), `fondo ${i}`).toEqual(OK);
    expect(t.hayLugar("fondo")).toBe(false);
    for (let i = FICHAS_DE_FONDO_POR_MINUTO; i < FICHAS_POR_MINUTO; i++) expect(await t.ficha(`a${i}`, async () => OK), `alta ${i}`).toEqual(OK);
    expect(t.hayLugar("alta")).toBe(false);
    expect(t.proximoLugar("alta")).toBe(1_000 + 60_000);
    // Con las diez de los demás afuera, la de quien espera no sale.
    const lleno = new TurnoDeFichas(() => ahora);
    for (let i = 0; i < FICHAS_POR_MINUTO; i++) await lleno.ficha(`a${i}`, async () => OK);
    expect(lleno.hayLugar("contacto")).toBe(false);
    ahora += 60_000;
    expect(lleno.hayLugar("contacto")).toBe(true);
  });

  it("proximoLugar dice el fin de la pausa de quien espera que se guarde su correo, que no es la de los demás", async () => {
    const t = new TurnoDeFichas(() => 5_000);
    await t.ficha("c1", async () => PASAJERA, "contacto");
    expect([t.proximoLugar("contacto"), t.proximoLugar("fondo")]).toEqual([5_000 + PAUSA_FICHA_MS, 5_000]);
  });

  it("un solo relleno a la vez", () => {
    const t = new TurnoDeFichas(() => 0);
    expect(t.tomarRelleno()).toBe(true);
    expect(t.tomarRelleno()).toBe(false);
    t.soltarRelleno();
    expect(t.tomarRelleno()).toBe(true);
  });
});
