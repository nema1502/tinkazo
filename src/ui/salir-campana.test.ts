// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CLAVE_EVENTOS_ORG,
  CLAVE_INTENTOS_ORG,
  CLAVE_ORG,
  guardarIntentoDeArchivo,
  guardarOrg,
  guardarTokenDeEvento,
  intentoDeArchivo,
  leerOrg,
  tokenDeEvento,
  type SalaDeCampana,
} from "../sala/campana-org";
import { ofrecerBorrarLaCampana } from "./salir-campana";

/**
 * Salir en una compu prestada (#845): si la compu guarda la campaña de la cuenta que salió, se pregunta si borrarla. Borrar saca el
 * token de su sala en las dos redes y los de sus salas viejas. Dejarla, o cerrar la pregunta, no toca nada. Lo de otra cuenta que esta
 * compu tenía apartado no se pierde. Sin campaña guardada no aparece nada.
 */

const ANA = Keypair.random().publicKey();
const BETO = Keypair.random().publicKey();
const DIA = 86_400_000;

const sala = (id: string, token: string, evento: string, red: "mainnet" | "testnet"): SalaDeCampana => ({
  id,
  token: token.repeat(22),
  clave: "C".repeat(22),
  vence: Date.now() + DIA,
  servicio: "https://s.tinkazo.app",
  evento,
  red,
});

const pregunta = (): HTMLElement | null => document.querySelector<HTMLElement>(".salir-campana");
const boton = (texto: string): HTMLButtonElement => {
  const b = [...document.querySelectorAll<HTMLButtonElement>(".salir-campana button")].find((x) => x.textContent === texto);
  if (!b) throw new Error(`falta el botón ${texto}`);
  return b;
};
const loGuardado = (): string => `${localStorage.getItem(CLAVE_ORG)}|${localStorage.getItem(CLAVE_EVENTOS_ORG)}|${localStorage.getItem(CLAVE_INTENTOS_ORG)}`;

/** Beto armó una campaña en esta compu, y después Ana armó la suya: la de Beto quedó apartada. Ana tiene además una en Prueba. */
function lasDos(): void {
  guardarOrg(localStorage, { sala: sala("Beto0001", "B", "evento-beto", "mainnet"), cuenta: BETO, fase: "abierta" });
  guardarTokenDeEvento(localStorage, { evento: "evento-beto", token: "B".repeat(22), cuenta: BETO });
  guardarOrg(localStorage, { sala: sala("AnaSa001", "A", "evento-ana", "mainnet"), cuenta: ANA, fase: "abierta" });
  guardarTokenDeEvento(localStorage, { evento: "evento-ana", token: "A".repeat(22), cuenta: ANA });
  guardarOrg(localStorage, { sala: sala("AnaSa002", "P", "evento-ana-prueba", "testnet"), cuenta: ANA, fase: "lista" });
  guardarTokenDeEvento(localStorage, { evento: "evento-vieja", token: "V".repeat(22), cuenta: ANA });
  // El intento con que cada una pidió una sala: si la respuesta se perdió, la sala lo tomó como token.
  guardarIntentoDeArchivo(localStorage, { evento: "evento-nueva", firma: "F", intento: "I".repeat(22), cuenta: ANA });
  guardarIntentoDeArchivo(localStorage, { evento: "evento-beto", firma: "F", intento: "J".repeat(22), cuenta: BETO });
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '<div id="cuenta-aviso"></div>';
});

describe("Salir con una campaña guardada en esta compu", () => {
  it("pregunta, y Borrarla deja la compu sin el token de esa cuenta en las dos redes", () => {
    lasDos();
    expect(ofrecerBorrarLaCampana(ANA)).toBe(true);
    expect(pregunta()?.getAttribute("role")).toBe("dialog");
    expect(pregunta()?.textContent).toContain("Si la borrás, desde acá ya no vas a poder manejarla.");
    boton("Borrarla de esta compu").click();
    expect(pregunta()).toBeNull();
    expect(leerOrg(localStorage, Date.now(), "mainnet", ANA)).toBeNull();
    expect(leerOrg(localStorage, Date.now(), "testnet", ANA)).toBeNull();
    expect(tokenDeEvento(localStorage, "evento-ana", ANA)).toBeNull();
    expect(tokenDeEvento(localStorage, "evento-vieja", ANA)).toBeNull();
    expect(loGuardado()).not.toContain("A".repeat(22));
    expect(loGuardado()).not.toContain("P".repeat(22));
    expect(intentoDeArchivo(localStorage, "evento-nueva", "F", ANA)).toBeNull();
    expect(loGuardado()).not.toContain("I".repeat(22));
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("La campaña se borró de esta compu.");
  });

  it("la campaña que otra cuenta tenía apartada en esta compu queda, con su token", () => {
    lasDos();
    ofrecerBorrarLaCampana(ANA);
    boton("Borrarla de esta compu").click();
    expect(leerOrg(localStorage, Date.now(), "mainnet", BETO)?.sala.token).toBe("B".repeat(22));
    expect(tokenDeEvento(localStorage, "evento-beto", BETO)).toBe("B".repeat(22));
    expect(intentoDeArchivo(localStorage, "evento-beto", "F", BETO)).toBe("J".repeat(22));
  });

  it("con solo el intento de una sala que pidió esa cuenta, también pregunta y lo borra", () => {
    guardarIntentoDeArchivo(localStorage, { evento: "evento-nueva", firma: "F", intento: "I".repeat(22), cuenta: ANA });
    expect(ofrecerBorrarLaCampana(ANA)).toBe(true);
    boton("Borrarla de esta compu").click();
    expect(localStorage.getItem(CLAVE_INTENTOS_ORG)).toBeNull();
  });

  it("Dejarla guardada no toca nada", () => {
    lasDos();
    const antes = loGuardado();
    ofrecerBorrarLaCampana(ANA);
    boton("Dejarla guardada").click();
    expect(pregunta()).toBeNull();
    expect(loGuardado()).toBe(antes);
    expect(leerOrg(localStorage, Date.now(), "mainnet", ANA)?.sala.token).toBe("A".repeat(22));
  });

  it("cerrar la pregunta con Escape la deja guardada", () => {
    lasDos();
    const antes = loGuardado();
    ofrecerBorrarLaCampana(ANA);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(pregunta()).toBeNull();
    expect(loGuardado()).toBe(antes);
  });

  it("una sala de antes, que no nombra a nadie, la ve quien sale y también se borra con sus tokens", () => {
    guardarOrg(localStorage, { sala: sala("Vieja001", "W", "evento-sin-cuenta", "mainnet"), cuenta: null, fase: "abierta" });
    guardarTokenDeEvento(localStorage, { evento: "evento-sin-cuenta", token: "W".repeat(22) });
    expect(ofrecerBorrarLaCampana(ANA)).toBe(true);
    boton("Borrarla de esta compu").click();
    expect(loGuardado()).not.toContain("W".repeat(22));
  });
});

describe("Salir sin una campaña de esa cuenta", () => {
  it("con la compu vacía no pregunta nada", () => {
    expect(ofrecerBorrarLaCampana(ANA)).toBe(false);
    expect(pregunta()).toBeNull();
    expect(loGuardado()).toBe("null|null|null");
  });

  it("con solo la campaña de otra cuenta no pregunta nada y la deja", () => {
    guardarOrg(localStorage, { sala: sala("Beto0001", "B", "evento-beto", "mainnet"), cuenta: BETO, fase: "abierta" });
    guardarTokenDeEvento(localStorage, { evento: "evento-beto", token: "B".repeat(22), cuenta: BETO });
    const antes = loGuardado();
    expect(ofrecerBorrarLaCampana(ANA)).toBe(false);
    expect(pregunta()).toBeNull();
    expect(loGuardado()).toBe(antes);
  });
});
