/**
 * Los estilos del botón. Van como hoja armada desde el código (`adoptedStyleSheets`) y no en una etiqueta `<style>`: así una página con
 * una política estricta no tiene que permitir nada más.
 *
 * De la página se toman la letra, su tamaño y el color, y de ahí sale todo: los bordes y los dibujos son del color del texto, así que en
 * una página oscura quedan claros sin preguntar por el tema. Lo demás que se hereda (mayúsculas, separación) se corta en `.box`. `all` no
 * corta la dirección del texto: sin decirla, en una página en árabe estas frases salían con los puntos adelante.
 *
 * El tamaño es el de la letra de alrededor, nunca menos de 16 y sin techo: así crece con la página de quien la agranda.
 *
 * Un nombre largo se corta donde haga falta. Comprobalo, solo si de verdad no entra: con `anywhere`, al lado de un texto largo
 * la página lo apretaba hasta dejarlo de a una letra. Y el relleno del botón no va en porcentaje, que no cuenta en el ancho mínimo.
 */
export const STYLES = `
:host{display:block}
:host([hidden]),[hidden]{display:none!important}
.box{all:initial;display:block;direction:ltr;unicode-bidi:isolate;visibility:inherit;pointer-events:inherit;color:var(--tinkazo-check-color,inherit);font-family:var(--tinkazo-check-font,inherit);font-size:max(16px,1em);line-height:1.5;overflow-wrap:anywhere}
button,.open{all:unset;box-sizing:border-box;max-width:100%;display:inline-flex;align-items:center;justify-content:center;gap:.5em;min-height:44px;padding:.4em min(1.1em,3vw);border:2px solid var(--tinkazo-check-accent,currentColor);border-radius:2em;font-weight:700;cursor:pointer}
button>span{min-width:0;overflow-wrap:break-word}
@media(hover:hover){button:hover,.open:hover{background:color-mix(in srgb,currentColor 12%,transparent)}}
:focus-visible{outline:3px solid currentColor;outline-offset:3px}
svg{flex:none;width:1.5em;height:1.5em;fill:none;stroke:var(--tinkazo-check-accent,currentColor);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
#panel{box-sizing:border-box;max-width:32em;margin-top:.75em;padding:min(1em,5%);border:1px solid;border-color:color-mix(in srgb,currentColor 40%,transparent);border-radius:1em;background:var(--tinkazo-check-background,transparent)}
p,ul,ol{margin:0;padding:0}
ul{list-style:none}
ul>li{display:flex;gap:min(.7em,4%);padding:.5em 0}
li>div{min-width:0;flex:1}
b{display:block}
ol{padding-inline-start:1.6em;font-weight:700}
.verdict{margin-top:.5em;padding-top:.9em;border-top:1px solid;border-color:color-mix(in srgb,currentColor 40%,transparent)}
ul[hidden]+.verdict{margin:0;padding:0;border:0}
.verdict b{font-size:1.2em;line-height:1.3}
.actions{display:flex;flex-wrap:wrap;gap:.6em;margin-top:1em}
footer{margin-top:1em;font-size:.875em}
`;
