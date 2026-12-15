# Tinkazo
Sistema de pantalla. Los colores oscuros siguen el sistema salvo que se fuerce el tema. La imagen de ingreso y las variantes de impresión no son tokens de dibujo.

## Color
Papel y tarjeta para fondos, ink para texto, ink2 y muted para niveles secundarios, field y line para campos. Acentos planos con on-accent salvo purple con on-purple. Para texto de color usar el sufijo ink. Prefijo cmp para la campaña.

| Token | Claro | Oscuro | Fuente |
|---|---|---|---|
| `--paper` | `#fff6e9` | `#171126` | `src/styles.css` |
| `--card` | `#ffffff` | `#221a33` | `src/styles.css` |
| `--ink` | `#191919` | `#f6efe2` | `src/styles.css` |
| `--ink2` | `#4b4437` | `#cfc6b4` | `src/styles.css` |
| `--muted` | `#6b655b` | `#97909f` | `src/styles.css` |
| `--field` | `#f6f4f0` | `#2b2240` | `src/styles.css` |
| `--line` | `#e2ddd4` | `#40355a` | `src/styles.css` |
| `--magenta` | `#e93d9c` | `#ff5cb3` | `src/styles.css` |
| `--orange` | `#ff7a1a` | `#ff8b3d` | `src/styles.css` |
| `--teal` | `#00a896` | `#17c3b2` | `src/styles.css` |
| `--yellow` | `#ffc629` | `#ffd24d` | `src/styles.css` |
| `--purple` | `#6c4ce0` | `#9b7bff` | `src/styles.css` |
| `--on-accent` | `#191919` | `#191919` | `src/styles.css` |
| `--on-purple` | `#ffffff` | `#191919` | `src/styles.css` |
| `--magenta-ink` | `#c9247f` | `var(--magenta)` | `src/styles.css` |
| `--teal-ink` | `#00776a` | `var(--teal)` | `src/styles.css` |
| `--purple-ink` | `#5b3ad0` | `var(--purple)` | `src/styles.css` |
| `--cmp-rojo` | `#e93d9c` | `#ff5cb3` | `src/campana/campana.css` |
| `--cmp-naranja` | `#ff7a1a` | `#ff8b3d` | `src/campana/campana.css` |
| `--cmp-amarillo` | `#ffc629` | `#ffd24d` | `src/campana/campana.css` |
| `--cmp-verde` | `#00a896` | `#17c3b2` | `src/campana/campana.css` |
| `--cmp-azul` | `#2b8cbe` | `#62c4ff` | `src/campana/campana.css` |
| `--cmp-morado` | `#9b7bff` | `#9b7bff` | `src/campana/campana.css` |

## Tipografía
`system-ui, -apple-system, "Segoe UI", sans-serif`, interlínea 1.5. Secundaria y principal de herramienta o sala (`src/styles.css`).

| Token | Claro | Oscuro | Fuente |
|---|---|---|---|
| `--letra-sec` | `16px` | `16px` | `src/styles.css` |
| `--letra-prin` | `22px` | `22px` | `src/styles.css` |
| `--letra-sala-sec` | `max(16px, 2.7vh)` | `max(16px, 2.7vh)` | `src/styles.css` |
| `--letra-sala-prin` | `max(22px, 4.5vh)` | `max(22px, 4.5vh)` | `src/styles.css` |

## Bordes
Grosor de contorno.

| Token | Claro | Oscuro | Fuente |
|---|---|---|---|
| `--bw` | `3px` | `3px` | `src/styles.css` |

## Sombras
Desplazamiento duro, pequeño en botones.

| Token | Claro | Oscuro | Fuente |
|---|---|---|---|
| `--sh` | `6px 6px 0 var(--ink)` | `6px 6px 0 var(--ink)` | `src/styles.css` |
| `--sh-sm` | `3px 3px 0 var(--ink)` | `3px 3px 0 var(--ink)` | `src/styles.css` |

## Espacio y radios
`src/kit-organizador.css`: controles con separación de 16px, relleno de 12px 16px y radio de 8px. Índice de 10px de radio. Foco magenta de 3px separado 4px.

## Movimiento
`src/styles.css`: botón 0.08s en sombra y transformación, marca 0.2s ease, giro 180ms cubic-bezier(.2, .8, .3, 1). Puntos de cortina separados por 0.15s. Con movimiento reducido la llama de marca queda quieta.

## Componentes
`src/styles.css`: principal magenta con letra de 22px a 800, relleno 12px 24px. Secundario de tarjeta con borde de 2px, letra de 16px a 700, relleno 10px 18px. Ambos con sombra pequeña.
