use crate::params::{C, M, PRE, S};

fn fifth(x: Field) -> Field {
    let x2 = x * x;
    x2 * x2 * x
}

// Optimized circomlibjs permutation. Its dense matrices use column indexing.
fn mix(a: [Field; 9], matrix: [Field; 81]) -> [Field; 9] {
    let mut result = [0; 9];
    for i in 0..9 {
        for j in 0..9 {
            result[i] += a[j] * matrix[j * 9 + i];
        }
    }
    result
}

pub fn hash(data: [Field; 8]) -> Field {
    let mut a = [0; 9];
    a[0] = C[0];
    for i in 0..8 {
        a[i + 1] = data[i] + C[i + 1];
    }
    for r in 0..4 {
        for j in 0..9 {
            a[j] = fifth(a[j]) + C[9 * (r + 1) + j];
        }
        a = mix(a, if r == 3 { PRE } else { M });
    }
    for r in 0..63 {
        let x = fifth(a[0]) + C[45 + r];
        let mut y = x * S[17 * r];
        for j in 1..9 {
            y += a[j] * S[17 * r + j];
            a[j] += x * S[17 * r + 8 + j];
        }
        a[0] = y;
    }
    for r in 0..3 {
        for j in 0..9 {
            a[j] = fifth(a[j]) + C[108 + 9 * r + j];
        }
        a = mix(a, M);
    }
    let mut result = 0;
    for j in 0..9 {
        result += fifth(a[j]) * M[j * 9];
    }
    result
}

#[test]
fn reference() {
    assert(hash([1, 2, 3, 4, 5, 6, 7, 8]) == 18604317144381847857886385684060986177838410221561136253933256952257712543953);
}
