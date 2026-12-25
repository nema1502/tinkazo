/**
 * Los seis casilleros del código, en la ventana de entrar (#854): un solo campo, invisible, encima de los seis dibujos, así el teclado del
 * celular ofrece el código que llegó y pegar anda. Por cada número se asoma una cabeza de la gente.
 */
export const LARGO_DEL_CODIGO = 6;
/** Qué cabeza de `/gente/grupo.webp` se asoma en cada casillero. */
const CABEZAS = [0, 1, 2, 3, 4, 8];

/** Lo que se pegó o se escribió, en limpio: solo los números, los primeros seis. */
export const enLimpio = (texto: string): string => texto.replace(/\D/g, "").slice(0, LARGO_DEL_CODIGO);

export interface Casilleros {
  readonly e: HTMLElement;
  readonly campo: HTMLInputElement;
  vaciar(): void;
  /** Los seis en coral. Al escribir se limpia. */
  mal(): void;
  /** El código ya no sirve: ningún casillero espera un número. */
  apagar(): void;
}

export function crearCasilleros(o: { alEscribir: () => void; alCompletar: (codigo: string) => void }): Casilleros {
  const e = document.createElement("div");
  e.className = "ent-numeros";
  const campo = document.createElement("input");
  campo.inputMode = "numeric";
  campo.autocomplete = "one-time-code";
  campo.className = "ent-codigo";
  const casilleros = CABEZAS.map((k) => {
    const c = document.createElement("div");
    c.className = "ent-cas";
    c.setAttribute("aria-hidden", "true");
    c.innerHTML = '<i class="ent-cabeza"></i><b></b>';
    (c.firstElementChild as HTMLElement).style.setProperty("--k", String(k));
    return c;
  });
  e.append(campo, ...casilleros);
  let completo = "";
  const pintar = (): void => {
    const v = enLimpio(campo.value);
    if (campo.value !== v) campo.value = v;
    casilleros.forEach((c, i) => {
      (c.lastElementChild as HTMLElement).textContent = v[i] ?? "";
      c.classList.toggle("ent-con", i < v.length);
      c.classList.toggle("ent-toca", i === v.length);
    });
    e.classList.remove("ent-mal");
  };
  campo.addEventListener("input", () => {
    pintar();
    o.alEscribir();
    if (campo.value.length < LARGO_DEL_CODIGO) completo = "";
    else if (campo.value !== completo) o.alCompletar((completo = campo.value));
  });
  pintar();
  return {
    e,
    campo,
    vaciar: () => {
      campo.value = completo = "";
      pintar();
    },
    mal: () => {
      e.classList.add("ent-mal");
      completo = "";
      // El próximo número empieza de nuevo, sin borrar de a uno.
      campo.select();
    },
    apagar: () => {
      campo.value = completo = "";
      pintar();
      for (const c of casilleros) c.classList.remove("ent-toca");
    },
  };
}
