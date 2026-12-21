//! Conjuntos de líneas de la lista: quienes ganaron (`W`) y quienes se retiraron (`Re`), de
//! `docs/protocolo-v3.md` §7.1.
//!
//! En el estado van empaquetados, cada línea en 4 bytes big-endian y de menor a mayor, en un
//! solo `Bytes`. El contrato los lee de una vez a su memoria (§7.4): una sola copia, sin una
//! consulta por línea. Ninguno pasa de `MAX_OUT` líneas, porque cada sello exige
//! `|W ∪ Re| + K ≤ 1.024` antes de guardarlos.

use soroban_sdk::{Bytes, Env};

/// Líneas afuera de un evento, contando los lugares de la tanda que se sella (§2).
pub const MAX_OUT: usize = 1_024;

/// Un conjunto de líneas sin repetir, de menor a mayor, en la memoria del contrato.
pub struct Lines {
    len: usize,
    items: [u32; MAX_OUT],
}

impl Lines {
    pub fn empty() -> Lines {
        Lines {
            len: 0,
            items: [0; MAX_OUT],
        }
    }

    pub fn len(&self) -> usize {
        self.len
    }

    pub fn as_slice(&self) -> &[u32] {
        &self.items[..self.len]
    }

    /// Lee un conjunto empaquetado del estado. Lo escribió `pack`, así que tiene un largo
    /// múltiplo de 4 y como mucho `MAX_OUT` líneas.
    pub fn unpack(packed: &Bytes) -> Lines {
        let mut raw = [0u8; 4 * MAX_OUT];
        let size = packed.len() as usize;
        packed.copy_into_slice(&mut raw[..size]);
        let mut out = Lines::empty();
        out.len = size / 4;
        for i in 0..out.len {
            out.items[i] =
                u32::from_be_bytes([raw[4 * i], raw[4 * i + 1], raw[4 * i + 2], raw[4 * i + 3]]);
        }
        out
    }

    /// Lo empaqueta para el estado: 4 bytes big-endian por línea, de menor a mayor.
    pub fn pack(&self, env: &Env) -> Bytes {
        let mut raw = [0u8; 4 * MAX_OUT];
        for i in 0..self.len {
            raw[4 * i..4 * i + 4].copy_from_slice(&self.items[i].to_be_bytes());
        }
        Bytes::from_slice(env, &raw[..4 * self.len])
    }

    /// Arma el conjunto con líneas que ya se sabe que no se repiten, en cualquier orden.
    /// Devuelve `None` si son más de `MAX_OUT`.
    pub fn from_distinct(lines: &[u32]) -> Option<Lines> {
        if lines.len() > MAX_OUT {
            return None;
        }
        let mut out = Lines::empty();
        out.items[..lines.len()].copy_from_slice(lines);
        out.len = lines.len();
        out.items[..out.len].sort_unstable();
        Some(out)
    }

    pub fn contains(&self, line: u32) -> bool {
        self.as_slice().binary_search(&line).is_ok()
    }

    /// `a ∪ b`. Devuelve `None` si la unión pasa de `MAX_OUT` líneas.
    pub fn union(a: &Lines, b: &Lines) -> Option<Lines> {
        let mut out = Lines::empty();
        let (x, y) = (a.as_slice(), b.as_slice());
        let (mut i, mut j) = (0, 0);
        while i < x.len() || j < y.len() {
            let next = if j == y.len() || (i < x.len() && x[i] < y[j]) {
                i += 1;
                x[i - 1]
            } else if i == x.len() || y[j] < x[i] {
                j += 1;
                y[j - 1]
            } else {
                i += 1;
                j += 1;
                x[i - 1]
            };
            if out.len == MAX_OUT {
                return None;
            }
            out.items[out.len] = next;
            out.len += 1;
        }
        Some(out)
    }

    /// `|a ∪ b|`, sin armar la unión.
    pub fn union_len(a: &Lines, b: &Lines) -> usize {
        let (x, y) = (a.as_slice(), b.as_slice());
        let (mut i, mut j, mut n) = (0, 0, 0);
        while i < x.len() && j < y.len() {
            if x[i] < y[j] {
                i += 1;
            } else if y[j] < x[i] {
                j += 1;
            } else {
                i += 1;
                j += 1;
            }
            n += 1;
        }
        n + (x.len() - i) + (y.len() - j)
    }
}
