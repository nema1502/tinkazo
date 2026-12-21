//! La cuenta con gente afuera (`docs/protocolo-v3.md` §7.2).
//!
//! Se numera de nuevo solo a quienes pueden salir, `m = n − |afuera|`, y se elige con la cuenta
//! de la v2 (`docs/protocolo.md` §5, la de `contracts/raffle/src/select.rs`) sobre `m`:
//!
//! ```text
//! ctr = 0
//! mientras faltan lugares:
//!     h = sha256(semilla ‖ huella ‖ be32(ctr))
//!     p = be64(h[0..8]) mod m
//!     si p no salió: agregarlo
//!     ctr += 1
//! ```
//!
//! Cada posición `p` vuelve a su línea con `afuera` de menor a mayor: `idx = p`, y por cada
//! línea afuera `f ≤ idx`, `idx += 1` (`line_of_position`). El contrato cuenta lo mismo con una
//! búsqueda binaria (`line_of`). Sin nadie afuera es la v2, palabra por palabra. Los reintentos
//! solo pasan por repetidos de la misma tanda: dependen de cuántos pueden salir frente a los
//! lugares, no de cuántos están afuera. Con tantos que pueden salir como lugares son el peor
//! caso, unas `K · H(K)` vueltas (con 300, unas 1.900), y eso es lo que mide `peor_caso`.

use soroban_sdk::{Bytes, BytesN, Env, Vec};

/// Premios más suplentes de una tanda: el tope de la v2.
pub const MAX_PLACES: usize = 300;

/// Las posiciones entre quienes pueden salir, en el orden en que salen. Quien llama asegura
/// `1 ≤ places ≤ 300` y `places ≤ eligible` (`NotEnoughEligible` en el sello), así que la cuenta
/// termina: cada posición nueva aparece con probabilidad de al menos `1/m`.
pub fn walk(
    env: &Env,
    randomness: &BytesN<32>,
    commitment: &BytesN<32>,
    eligible: u32,
    places: u32,
    out: &mut [u32; MAX_PLACES],
) {
    let mut pre = [0u8; 68];
    pre[..32].copy_from_slice(&randomness.to_array());
    pre[32..64].copy_from_slice(&commitment.to_array());
    let mut found: usize = 0;
    let mut ctr: u32 = 0;
    while found < places as usize {
        pre[64..].copy_from_slice(&ctr.to_be_bytes());
        let h: [u8; 32] = env
            .crypto()
            .sha256(&Bytes::from_array(env, &pre))
            .to_array();
        let mut eight = [0u8; 8];
        eight.copy_from_slice(&h[..8]);
        let p = (u64::from_be_bytes(eight) % eligible as u64) as u32;
        if !out[..found].contains(&p) {
            out[found] = p;
            found += 1;
        }
        ctr += 1;
    }
}

/// La línea de la posición `p` entre quienes pueden salir, tal como la escribe §7.2: `idx = p`,
/// y por cada línea afuera `f`, de menor a mayor, si `f ≤ idx`, `idx += 1`. `out` va de menor a
/// mayor. Es la definición: el contrato usa `line_of`, que da lo mismo en menos pasos.
#[cfg(test)]
pub fn line_of_position(p: u32, out: &[u32]) -> u32 {
    let mut idx = p;
    for &f in out {
        if f <= idx {
            idx += 1;
        } else {
            break;
        }
    }
    idx
}

/// `line_of_position` con una búsqueda binaria. El recorrido de §7.2 suma uno por cada línea
/// afuera de un prefijo: el de las `f = out[j]` con `out[j] ≤ p + j`, es decir `out[j] − j ≤ p`.
/// Como `out` va de menor a mayor y sin repetir, `out[j] − j` nunca baja, así que ese prefijo
/// son todas las `j` con `out[j] − j ≤ p`, y se cuentan partiendo a la mitad. La línea es `p`
/// más esa cantidad. Con 1.024 afuera son 11 pasos en vez de 1.024; las pruebas comparan las
/// dos cuentas.
pub fn line_of(p: u32, out: &[u32]) -> u32 {
    let (mut lo, mut hi) = (0usize, out.len());
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        // `out[mid] ≥ mid`: son líneas distintas desde 0.
        if out[mid] - mid as u32 <= p {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    p + lo as u32
}

/// Elige `places` lugares de una lista de `count` líneas con las de `out` afuera. Devuelve las
/// líneas: primero los premios, después los suplentes.
pub fn select(
    env: &Env,
    randomness: &BytesN<32>,
    commitment: &BytesN<32>,
    count: u32,
    out: &[u32],
    places: u32,
) -> Vec<u32> {
    let eligible = count - out.len() as u32;
    let mut positions = [0u32; MAX_PLACES];
    walk(
        env,
        randomness,
        commitment,
        eligible,
        places,
        &mut positions,
    );
    let mut selected = Vec::new(env);
    for &p in &positions[..places as usize] {
        selected.push_back(line_of(p, out));
    }
    selected
}
