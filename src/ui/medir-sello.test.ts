import { expect, it } from "vitest";
import { medirSello } from "./medir-sello";

it("del toque a la respuesta solo deja camino, franja, duración y duda", () => {
  for (const [ms, franja] of [[20000, "hasta-20s"], [20001, "mas-de-20s"]] as const) {
    let ahora = 50;
    const medir = medirSello(false, () => ahora);
    ahora += ms;
    medir.desbloqueado();
    ahora += 3240;
    expect(medir.fin(false, true, false)).toEqual({ camino: "huella", desbloqueo: franja, desenlaceMs: 3240, confirmado: false, duda: true });
  }
});

it("no atribuye un desbloqueo al permiso ni a la consulta de un intento anterior", () => {
  const medir = medirSello(true, () => 10);
  medir.desbloqueado();
  expect(medir.fin(false, false, false)).toEqual({ camino: "permiso", desenlaceMs: 0, confirmado: false, duda: false });
  expect(medirSello(false, () => 10).fin(true, false, false)).toEqual({ camino: "consulta", desenlaceMs: 0, confirmado: false, duda: false });
  expect(medirSello(false, () => 10).fin(false, false, false)).toEqual({ camino: "huella", confirmado: false, duda: false });
});
