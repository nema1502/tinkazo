//! Que la elección sea pareja (`docs/protocolo-v3.md` §7.2 y §7.5), contada con la misma cuenta que
//! usa el contrato (`select::select`), sobre semillas distintas: el SHA-256 de un contador.
//!
//! Para cada lista se cuenta cuántas veces sale cada línea en cada lugar y se compara con lo que
//! daría el azar, de dos maneras:
//!
//! - **chi cuadrado** por lugar, y otro sobre cuántas veces sale cada línea en cualquier lugar,
//! - **línea por línea:** qué tan raro sería contar tantas o tan pocas (la cola de Poisson, que
//!   nunca subestima la de una binomial tan lejos de su centro). Ve un defecto de una sola línea en
//!   una lista de 2.000, que en el chi cuadrado se pierde.
//!
//! Cada resultado es una probabilidad `p`. Con miles de pruebas alguna sale chica por azar, así que
//! el umbral se divide por la cantidad de pruebas (Bonferroni): si la elección es pareja, la batería
//! entera falla una de cada mil veces. Las semillas son fijas, así que siempre da lo mismo.
//!
//! La versión corta corre siempre. La larga, a pedido y optimizada:
//!
//! ```text
//! CARGO_PROFILE_TEST_OPT_LEVEL=3 cargo test --locked parejo_larga -- --ignored --nocapture
//! ```
//!
//! Los números de §7.5 son los de `TINKAZO_SORTEOS=10000000`, diez millones por lista: unos quince
//! minutos con cuatro procesadores.
extern crate std;

use crate::{
    draw_hash,
    select::{self, line_of},
};
use soroban_sdk::{Bytes, BytesN, Env};
use std::{format, string::String, vec, vec::Vec};

/// Lo que se le perdona al azar en toda la batería, antes de repartirlo entre sus pruebas.
const ALPHA: f64 = 0.001;

// ------------------------------------------------------------------ la elección

/// La cuenta del contrato, o una con un defecto a propósito que las pruebas tienen que encontrar.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Rule {
    Contract,
    /// La copia de las pruebas sin ningún defecto, que da lo mismo que el contrato.
    Copy,
    /// El módulo con uno de más: la posición que sobra cae en la primera.
    OneMore,
    /// El módulo con uno de menos: la última línea no sale nunca.
    SkipsTheLast,
}

/// Una lista de `count` líneas con las de `out` afuera, y `places` lugares.
#[derive(Clone)]
struct Case {
    count: u32,
    out: Vec<u32>,
    places: u32,
    /// Cada caso tiene sus propias semillas, que ningún otro usa.
    stream: u64,
    name: String,
}

impl Case {
    fn eligible(&self) -> u32 {
        self.count - self.out.len() as u32
    }

    fn seed(&self, env: &Env, i: u64) -> BytesN<32> {
        seed(env, (self.stream << 40) + i)
    }
}

fn sha(env: &Env, parts: &[&[u8]]) -> BytesN<32> {
    env.crypto()
        .sha256(&Bytes::from_slice(env, &parts.concat()))
        .into()
}

/// La semilla número `i`: el SHA-256 del contador.
fn seed(env: &Env, i: u64) -> BytesN<32> {
    sha(env, &[&i.to_be_bytes()])
}

/// La huella de la lista: una cualquiera, distinta para cada cantidad.
fn commitment(env: &Env, count: u32) -> BytesN<32> {
    sha(env, &[b"lista", &count.to_be_bytes()])
}

fn choose(env: &Env, rule: Rule, seed: &BytesN<32>, c: &Case) -> Vec<u32> {
    let commitment = commitment(env, c.count);
    if rule == Rule::Contract {
        return select::select(env, seed, &commitment, c.count, &c.out, c.places)
            .iter()
            .collect();
    }
    let m = c.eligible() as u64;
    let mut lines = Vec::new();
    let mut ctr: u32 = 0;
    while lines.len() < c.places as usize {
        let h = sha(
            env,
            &[&seed.to_array(), &commitment.to_array(), &ctr.to_be_bytes()],
        )
        .to_array();
        let h = u64::from_be_bytes(h[..8].try_into().unwrap());
        let p = match rule {
            Rule::OneMore => h % (m + 1) % m,
            Rule::SkipsTheLast => h % (m - 1),
            _ => h % m,
        };
        let line = line_of(p as u32, &c.out);
        if !lines.contains(&line) {
            lines.push(line);
        }
        ctr += 1;
    }
    lines
}

/// Corre `body` sobre las semillas de `0` a `draws − 1`, repartidas entre los procesadores, y junta
/// los conteos de cada uno. Cada mil semillas estrena un entorno, para que no crezca su memoria.
fn count_all(draws: u64, cells: usize, body: impl Fn(&Env, u64, &mut [u64]) + Sync) -> Vec<u64> {
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get() as u64);
    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|t| {
                let body = &body;
                scope.spawn(move || {
                    let mut counts = vec![0u64; cells];
                    let (from, to) = (draws * t / threads, draws * (t + 1) / threads);
                    let mut i = from;
                    while i < to {
                        let env = Env::default();
                        env.cost_estimate().budget().reset_unlimited();
                        for _ in 0..1_000.min(to - i) {
                            body(&env, i, &mut counts);
                            i += 1;
                        }
                    }
                    counts
                })
            })
            .collect();
        let mut total = vec![0u64; cells];
        for w in workers {
            for (a, b) in total.iter_mut().zip(w.join().unwrap()) {
                *a += b;
            }
        }
        total
    })
}

// ------------------------------------------------------------------ la estadística

fn ln_gamma(x: f64) -> f64 {
    // Stirling, corrido hasta donde es exacto.
    let (mut x, mut shift) = (x, 0.0);
    while x < 10.0 {
        shift += x.ln();
        x += 1.0;
    }
    let i = 1.0 / (x * x);
    let tail = (1.0 / 12.0 - i * (1.0 / 360.0 - i * (1.0 / 1_260.0 - i / 1_680.0))) / x;
    (x - 0.5) * x.ln() - x + 0.5 * (2.0 * std::f64::consts::PI).ln() + tail - shift
}

/// La gama incompleta regularizada: `(P(a, x), Q(a, x))`, con `P + Q = 1`. La que es chica sale
/// directo, sin restar.
fn gamma_pq(a: f64, x: f64) -> (f64, f64) {
    if x <= 0.0 {
        return (0.0, 1.0);
    }
    let front = (a * x.ln() - x - ln_gamma(a)).exp();
    if x < a + 1.0 {
        let (mut term, mut sum, mut n) = (1.0 / a, 1.0 / a, a);
        while term > sum * 1e-15 {
            n += 1.0;
            term *= x / n;
            sum += term;
        }
        let p = (front * sum).min(1.0);
        (p, 1.0 - p)
    } else {
        // Fracción continua de Lentz.
        let tiny = 1e-300;
        let mut b = x + 1.0 - a;
        let mut c = 1.0 / tiny;
        let mut d = 1.0 / b;
        let mut h = d;
        for i in 1..100_000 {
            let an = -(i as f64) * (i as f64 - a);
            b += 2.0;
            d = 1.0 / nonzero(an * d + b, tiny);
            c = nonzero(b + an / c, tiny);
            h *= d * c;
            if (d * c - 1.0).abs() < 1e-15 {
                break;
            }
        }
        let q = (front * h).min(1.0);
        (1.0 - q, q)
    }
}

fn nonzero(x: f64, tiny: f64) -> f64 {
    if x.abs() < tiny {
        tiny
    } else {
        x
    }
}

/// Qué tan raro es un chi cuadrado de `x` o más con `df` grados de libertad.
fn chi_square_p(x: f64, df: usize) -> f64 {
    gamma_pq(df as f64 / 2.0, x / 2.0).1
}

/// Qué tan raro es contar `k`, o algo todavía más lejos, donde se esperan `mean` (a los dos lados).
fn cell_p(k: u64, mean: f64) -> f64 {
    let tail = if k as f64 > mean {
        gamma_pq(k as f64, mean).0
    } else {
        gamma_pq(k as f64 + 1.0, mean).1
    };
    (2.0 * tail).min(1.0)
}

/// Las pruebas de una batería, con el resultado de cada una.
#[derive(Default)]
struct Battery {
    results: Vec<(f64, String)>,
}

impl Battery {
    /// Un chi cuadrado de `counts` contra lo que se espera en cada celda.
    fn chi_square(&mut self, counts: &[u64], expected: &[f64], scale: f64, what: String) {
        assert_eq!(counts.len(), expected.len());
        let smallest = expected.iter().cloned().fold(f64::MAX, f64::min);
        assert!(smallest >= 5.0, "{what}: hacen falta más semillas");
        let x: f64 = counts
            .iter()
            .zip(expected)
            .map(|(&k, &e)| (k as f64 - e).powi(2) / e)
            .sum();
        self.results
            .push((chi_square_p(x * scale, counts.len() - 1), what));
    }

    /// Cada celda por separado.
    fn cells(&mut self, counts: &[u64], mean: f64, what: &str) {
        for (i, &k) in counts.iter().enumerate() {
            self.results
                .push((cell_p(k, mean), format!("{what}, celda {i}")));
        }
    }

    fn worst(&self) -> &(f64, String) {
        self.results
            .iter()
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .unwrap()
    }

    fn threshold(&self) -> f64 {
        ALPHA / self.results.len() as f64
    }

    fn is_even(&self) -> bool {
        self.worst().0 > self.threshold()
    }

    fn summary(&self) -> String {
        let n = self.results.len();
        let (p, what) = self.worst();
        format!(
            "{n} pruebas, la peor con p = {p:.2e} ({what}), umbral {:.2e}",
            self.threshold()
        )
    }
}

/// Cuenta `draws` sorteos de un caso y los suma a la batería. Dice cuántas elecciones contó.
fn check_case(battery: &mut Battery, c: &Case, draws: u64, rule: Rule) -> u64 {
    let (n, k, m) = (c.count as usize, c.places as usize, c.eligible());
    let raw = count_all(draws, n * k, |env, i, counts| {
        for (place, line) in choose(env, rule, &c.seed(env, i), c).iter().enumerate() {
            counts[place * n + *line as usize] += 1;
        }
    });
    // Quien está afuera no sale nunca, en ningún lugar.
    let can = |line: usize| c.out.binary_search(&(line as u32)).is_err();
    let mut any = vec![0u64; m as usize];
    let mean = draws as f64 / m as f64;
    for place in 0..k {
        let row = &raw[place * n..(place + 1) * n];
        assert!((0..n).all(|line| can(line) || row[line] == 0));
        let counts: Vec<u64> = (0..n).filter(|&l| can(l)).map(|l| row[l]).collect();
        let what = format!("{}, lugar {place}", c.name);
        battery.chi_square(&counts, &vec![mean; m as usize], 1.0, what.clone());
        battery.cells(&counts, mean, &what);
        for (a, b) in any.iter_mut().zip(&counts) {
            *a += b;
        }
    }
    if k > 1 && (k as u32) < m {
        // Cuántas veces sale cada línea en cualquier lugar. Como nadie sale dos veces en la misma
        // tanda, los conteos varían menos: se corrige con (m − 1) / (m − K).
        let mean = mean * k as f64;
        let scale = (m - 1) as f64 / (m - k as u32) as f64;
        let what = format!("{}, cualquier lugar", c.name);
        battery.chi_square(&any, &vec![mean; m as usize], scale, what.clone());
        battery.cells(&any, mean, &what);
    }
    draws * k as u64
}

/// Las listas: `counts` personas, con 1, 3 y 10 lugares, sin nadie afuera y con un tercio afuera al
/// principio, al final y salteado.
fn cases(counts: &[u32], places: &[u32]) -> Vec<Case> {
    let mut out = Vec::new();
    for &count in counts {
        let third = count / 3;
        let ways: [(&str, Vec<u32>); 4] = [
            ("nadie afuera", Vec::new()),
            ("afuera los primeros", (0..third).collect()),
            ("afuera los últimos", (count - third..count).collect()),
            (
                "afuera uno cada tres",
                (0..third).map(|i| 3 * i + 1).collect(),
            ),
        ];
        for (i, (way, lines)) in ways.into_iter().enumerate() {
            if i > 0 && third == 0 {
                continue;
            }
            for &k in places {
                let c = Case {
                    count,
                    out: lines.clone(),
                    places: k,
                    stream: 1 + out.len() as u64,
                    name: format!("{count} personas, {way}, lugares: {k}"),
                };
                if c.eligible() >= k.max(2) {
                    out.push(c);
                }
            }
        }
    }
    out
}

/// Dos tandas seguidas de la misma lista, con otro número: lo que salió en la primera no dice nada
/// de la segunda. `same_seed` es el defecto a propósito: las dos con el mismo número.
fn check_next_batch(battery: &mut Battery, draws: u64, same_seed: bool) {
    let second = |i: u64| 2 * i + u64::from(!same_seed);
    // Quién gana en una y en la otra: las 18 × 18 parejas salen igual.
    let c = Case {
        count: 18,
        out: Vec::new(),
        places: 1,
        stream: 0,
        name: String::new(),
    };
    let pairs = count_all(draws, 18 * 18, |env, i, counts| {
        let a = choose(env, Rule::Contract, &seed(env, 2 * i), &c)[0];
        let b = choose(env, Rule::Contract, &seed(env, second(i)), &c)[0];
        counts[(a * 18 + b) as usize] += 1;
    });
    let mean = draws as f64 / (18.0 * 18.0);
    battery.chi_square(
        &pairs,
        &vec![mean; 18 * 18],
        1.0,
        "la misma lista dos veces".into(),
    );

    // Con quien ganó afuera de la siguiente: las 18 × 17 parejas de personas distintas.
    let pairs = count_all(draws, 18 * 17, |env, i, counts| {
        let a = choose(env, Rule::Contract, &seed(env, 2 * i), &c)[0];
        let next = Case {
            out: vec![a],
            ..c.clone()
        };
        let b = choose(env, Rule::Contract, &seed(env, second(i)), &next)[0];
        assert_ne!(a, b);
        counts[(a * 17 + b - u32::from(b > a)) as usize] += 1;
    });
    let mean = draws as f64 / (18.0 * 17.0);
    battery.chi_square(
        &pairs,
        &vec![mean; 18 * 17],
        1.0,
        "quien ganó, afuera de la siguiente".into(),
    );

    // Cuántas personas se repiten entre los 10 lugares de una y los 10 de la otra, de 69: lo que
    // da la hipergeométrica. De 5 en adelante van juntas.
    let c = Case {
        count: 69,
        places: 10,
        ..c
    };
    let overlaps = count_all(draws, 6, |env, i, counts| {
        let a = choose(env, Rule::Contract, &seed(env, 2 * i), &c);
        let b = choose(env, Rule::Contract, &seed(env, second(i)), &c);
        let both = b.iter().filter(|x| a.contains(x)).count();
        counts[both.min(5)] += 1;
    });
    let mut expected: Vec<f64> = (0..5)
        .map(|j| draws as f64 * binomial(10, j) * binomial(59, 10 - j) / binomial(69, 10))
        .collect();
    expected.push(draws as f64 - expected.iter().sum::<f64>());
    battery.chi_square(
        &overlaps,
        &expected,
        1.0,
        "cuántas personas se repiten".into(),
    );
}

/// La misma lista con el mismo número en dos eventos: lo que salió en uno no dice nada del otro, y
/// las 18 × 18 parejas de ganadores salen igual. `same_event` es el defecto a propósito: elegir con
/// la misma huella en los dos.
fn check_two_events(battery: &mut Battery, draws: u64, same_event: bool) {
    let pairs = count_all(draws, 18 * 18, |env, i, counts| {
        let list = commitment(env, 18);
        let winner = |event: u64| {
            let id = sha(env, &[b"evento", &event.to_be_bytes()]);
            let hash = draw_hash(env, &id, 1, &list);
            select::select(env, &seed(env, i), &hash, 18, &[], 1).get_unchecked(0)
        };
        let (a, b) = (winner(2 * i), winner(2 * i + u64::from(!same_event)));
        counts[(a * 18 + b) as usize] += 1;
    });
    let mean = draws as f64 / (18.0 * 18.0);
    battery.chi_square(
        &pairs,
        &vec![mean; 18 * 18],
        1.0,
        "la misma lista en dos eventos".into(),
    );
}

fn binomial(n: u64, k: u64) -> f64 {
    (0..k).map(|i| (n - i) as f64 / (i + 1) as f64).product()
}

// ------------------------------------------------------------------ las pruebas

/// La versión corta, la de siempre: listas de 2 a 300.
#[test]
fn parejo_corta() {
    let mut battery = Battery::default();
    let mut chosen = 0;
    let mut all = cases(&[2, 3, 7, 18, 69], &[1, 3]);
    all.extend(cases(&[300], &[1]));
    for c in &all {
        let draws = 1_000.max(5 * c.eligible() as u64);
        chosen += check_case(&mut battery, c, draws, Rule::Contract);
    }
    check_next_batch(&mut battery, 2_000, false);
    check_two_events(&mut battery, 2_000, false);
    std::println!("{chosen} elecciones: {}", battery.summary());
    assert!(battery.is_even(), "{}", battery.summary());
}

/// Las mismas pruebas encuentran los defectos a propósito, y es por el defecto: sin él, la copia
/// que los lleva elige lo mismo que el contrato.
#[test]
fn parejo_corta_encuentra_los_defectos() {
    let all = cases(&[7, 18, 69], &[1, 3]);
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    for c in &all {
        for i in 0..100 {
            let seed = c.seed(&env, i);
            assert_eq!(
                choose(&env, Rule::Copy, &seed, c),
                choose(&env, Rule::Contract, &seed, c)
            );
        }
    }
    for c in all.iter().filter(|c| c.places == 1) {
        for rule in [Rule::OneMore, Rule::SkipsTheLast] {
            let mut battery = Battery::default();
            check_case(&mut battery, c, 3_000, rule);
            assert!(!battery.is_even(), "{rule:?} pasó: {}", battery.summary());
        }
    }
    let mut battery = Battery::default();
    check_next_batch(&mut battery, 2_000, true);
    assert!(!battery.is_even(), "{}", battery.summary());
}

/// La versión larga: todas las listas, con un millón de sorteos cada una, o los que diga
/// `TINKAZO_SORTEOS`. Los defectos a propósito se buscan en todas.
#[test]
#[ignore = "tarda varios minutos: se corre a pedido y optimizada"]
fn parejo_larga() {
    let draws: u64 = std::env::var("TINKAZO_SORTEOS").map_or(1_000_000, |s| s.parse().unwrap());
    let all = cases(&[2, 3, 7, 18, 69, 300, 2_000], &[1, 3, 10]);
    let mut battery = Battery::default();
    let mut chosen = 0;
    for c in &all {
        let mut one = Battery::default();
        chosen += check_case(&mut one, c, draws, Rule::Contract);
        std::println!("{}: {}", c.name, one.summary());
        battery.results.append(&mut one.results);
    }
    check_next_batch(&mut battery, draws, false);
    check_two_events(&mut battery, draws, false);
    let low = battery.results.iter().filter(|r| r.0 < 0.05).count();
    std::println!(
        "\n{} listas, {} sorteos, {chosen} elecciones: {}. Con p menor que 0,05: {:.2} %",
        all.len(),
        draws * all.len() as u64,
        battery.summary(),
        100.0 * low as f64 / battery.results.len() as f64
    );
    assert!(battery.is_even(), "{}", battery.summary());

    for c in &all {
        for rule in [Rule::OneMore, Rule::SkipsTheLast] {
            // Con tantos lugares como personas, sin la última no se llega a llenar la tanda.
            if rule == Rule::SkipsTheLast && c.places == c.eligible() {
                continue;
            }
            let mut battery = Battery::default();
            check_case(&mut battery, c, 150 * c.eligible() as u64, rule);
            assert!(!battery.is_even(), "{rule:?} pasó: {}", battery.summary());
        }
    }
    std::println!(
        "Los dos defectos a propósito fallan en las {} listas",
        all.len()
    );
}

/// No importa quién esté afuera antes: la posición `p` es siempre la persona número `p` de quienes
/// pueden salir, en el orden de la lista. Con conjuntos al azar de todos los tamaños.
#[test]
fn quien_esta_afuera_no_corre_a_nadie_de_lugar() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    for i in 0..600u64 {
        let raw = seed(&env, i).to_array();
        let count = 2 + u32::from(raw[0]);
        // Cada línea queda afuera o no según un bit de la semilla.
        let is_out = |line: u32| raw[(line / 8 % 32) as usize] >> (line % 8) & 1 == 1;
        let out: Vec<u32> = (0..count).filter(|&l| is_out(l)).collect();
        let can: Vec<u32> = (0..count).filter(|&l| !is_out(l)).collect();
        let lines: Vec<u32> = (0..can.len() as u32).map(|p| line_of(p, &out)).collect();
        assert_eq!(lines, can);
    }
}

/// El sesgo del módulo. `h` va de 0 a 2^64 − 1 y se toma `h mod m`. Con `2^64 = q · m + r`, las
/// primeras `r` posiciones tienen `q + 1` valores de `h` y las otras `q`: la diferencia entre la que
/// más chance tiene y la que menos es una parte en `q`.
///
/// - Con 2.000 personas: `q = 9.223.372.036.854.775` y `r = 1.616`. Una parte en 9.223 billones.
/// - Con el máximo, 4.294.967.295: `q = 4.294.967.297` y `r = 1`. Una parte en 4.294 millones.
#[test]
fn el_sesgo_del_modulo() {
    let split = |m: u32| ((1u128 << 64) / m as u128, (1u128 << 64) % m as u128);
    assert_eq!(split(2_000), (9_223_372_036_854_775, 1_616));
    assert_eq!(split(u32::MAX), (4_294_967_297, 1));
    // `q` baja cuando `m` sube, así que ninguna lista pasa del sesgo del máximo. Y una lista que
    // es una potencia de 2 no tiene ninguno.
    assert!([2, 3, 7, 18, 69, 300, 2_000]
        .iter()
        .all(|&m| split(m).0 > split(u32::MAX).0));
    assert_eq!(split(1_024).1, 0);
}

/// La estadística, contra valores conocidos.
#[test]
fn la_estadistica_da_lo_de_las_tablas() {
    let near = |a: f64, b: f64| assert!((a / b - 1.0).abs() < 2e-3, "{a} y no {b}");
    near(chi_square_p(3.841_459, 1), 0.05);
    near(chi_square_p(18.307_04, 10), 0.05);
    near(chi_square_p(29.588_30, 10), 0.001);
    near(chi_square_p(1_074.679, 1_000), 0.05);
    near(gamma_pq(10.0, 5.0).0, 0.031_828);
    // P(X ≤ 0) y P(X ≤ 2) con media 5.
    near(gamma_pq(1.0, 5.0).1, 0.006_737_947);
    near(gamma_pq(3.0, 5.0).1, 0.124_652);
}
