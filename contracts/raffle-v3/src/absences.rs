//! Las ausencias, en el orden del toque (`docs/protocolo-v3.md` §8.2).
//!
//! ```text
//! dueño[p] = p para cada premio p
//! siguiente = premios
//! para cada a de las ausencias, en orden:
//!     si a < premios y dueño[a] = a:                      dueño[a] = tomar()
//!     si no, si premios ≤ a < siguiente y dueño[p] = a:   dueño[p] = tomar()
//!     si no:                                              BadDeclaration
//! tomar(): si siguiente < K, devuelve siguiente y le suma 1
//!          si no, devuelve «sin dueño»
//! ```
//!
//! Trabaja con posiciones de la tanda, no con nombres. Cada ausencia que vale toma un lugar
//! distinto, así que una lista que vale tiene como mucho `K` ausencias: con una más, la cuenta
//! corta en la primera que sobra.

use soroban_sdk::Vec;

use crate::select::MAX_PLACES;

/// Un premio que se quedó sin dueño porque se acabaron los suplentes.
pub const NO_OWNER: u32 = u32::MAX;

pub struct Resolution {
    /// Para cada premio, la posición de quien se lo lleva, o `NO_OWNER`. El contrato no lo
    /// guarda (las ausencias quedan en los argumentos y en el aviso): lo comparan las pruebas
    /// con los casos.
    #[allow(dead_code)]
    pub owners: [u32; MAX_PLACES],
    /// Cuántos suplentes se llamaron: las posiciones `premios … premios + consumed − 1`.
    pub consumed: u32,
}

/// Recorre las ausencias en orden. Devuelve `None` si alguna no sigue la regla: un suplente
/// que no se llamó, un lugar repetido o un lugar que no existe. `prizes ≥ 1` y
/// `prizes + alternates ≤ 300`, como los guardó el sello de la tanda.
pub fn resolve(prizes: u32, alternates: u32, absent: &Vec<u32>) -> Option<Resolution> {
    let places = prizes + alternates;
    let mut owners = [NO_OWNER; MAX_PLACES];
    for p in 0..prizes {
        owners[p as usize] = p;
    }
    let mut next = prizes;
    for a in absent.iter() {
        let prize = if a < prizes && owners[a as usize] == a {
            a
        } else if prizes <= a && a < next {
            // El premio que hoy cubre el suplente `a`, si todavía lo cubre.
            let mut found = NO_OWNER;
            for p in 0..prizes {
                if owners[p as usize] == a {
                    found = p;
                    break;
                }
            }
            if found == NO_OWNER {
                return None;
            }
            found
        } else {
            return None;
        };
        owners[prize as usize] = if next < places {
            next += 1;
            next - 1
        } else {
            NO_OWNER
        };
    }
    Some(Resolution {
        owners,
        consumed: next - prizes,
    })
}
