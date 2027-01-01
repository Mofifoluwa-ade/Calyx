// SPDX-License-Identifier: MIT
// Included in the pinned backend's witness_builder.rs. Only reorder rows
// and columns. Keep the public prefix and the two commitment blocks intact.
{
    use std::collections::BTreeSet;
    let n = remapped_r1cs.num_constraints();
    let m = remapped_r1cs.num_witnesses();
    let prefix = acir_public_inputs_count + 1;
    assert_eq!((n, m, w1_size, prefix), (31478, 32177, 16100, 21));
    let mats = [&remapped_r1cs.a, &remapped_r1cs.b, &remapped_r1cs.c];
    let mut copies = Vec::new();
    for anchor in 0..n {
        // One 13-entry row in each repeated section of this circuit.
        if mats.iter().map(|mat| mat.iter_row(anchor).count()).sum::<usize>() != 13 {
            continue;
        }
        let start = anchor - 89;
        let mut columns = [BTreeSet::new(), BTreeSet::new()];
        for row in start..start + 468 {
            for mat in mats {
                for (c, _) in mat.iter_row(row) {
                    if c == 0 { continue; }
                    assert!((prefix..m).contains(&c));
                    columns[usize::from(c >= w1_size)].insert(c);
                }
            }
        }
        copies.push((start, columns));
    }
    copies.sort_by_key(|(start, cols)| (cols[0].len(), *start));
    assert_eq!(copies.len(), 59);
    let mut rows = vec![usize::MAX; n];
    let mut cols = vec![usize::MAX; m];
    for i in 0..prefix { cols[i] = i; }
    for (i, (start, columns)) in copies.iter().enumerate() {
        let slot = i + 1;
        let lengths = (columns[0].len(), columns[1].len());
        assert_eq!(lengths, if i < 34 { (242, 244) } else { (244, 242) });
        for j in 0..468 {
            assert_eq!(rows[start+j], usize::MAX);
            rows[start+j] = slot * 512 + j;
        }
        for (block, set) in columns.iter().enumerate() {
            let base = if block == 0 { 0 } else { w1_size };
            for (j, &c) in set.iter().enumerate() {
                assert_eq!(cols[c], usize::MAX);
                cols[c] = base + slot * 256 + j;
            }
        }
    }
    // Consecutive multi-output builders must remain consecutive. Reserve
    // their ranges before placing the remaining singletons.
    let mut ranges = Vec::new();
    for builder in remapped_w1_builders.iter().chain(&remapped_w2_builders) {
        let writes = DependencyInfo::extract_writes(builder);
        if writes.len() > 1 && writes.windows(2).all(|p| p[0]+1 == p[1]) {
            ranges.push((writes[0], writes.len()));
        }
    }
    ranges.sort_by_key(|&(start, len)| (std::cmp::Reverse(len), start));
    fn finish(map: &mut [usize], base: usize, ranges: &[(usize, usize)]) {
        let mut taken = vec![false; map.len()];
        for &dest in map.iter().filter(|&&v| v != usize::MAX) {
            assert!(!taken[dest-base]);
            taken[dest-base] = true;
        }
        for &(start, len) in ranges {
            if start < base || start >= base + map.len() { continue; }
            let output = &mut map[start-base..start-base+len];
            if output.iter().any(|&v| v != usize::MAX) {
                assert!(output.iter().all(|&v| v != usize::MAX));
                assert!(output.windows(2).all(|p| p[0]+1 == p[1]));
                continue;
            }
            let at = taken.windows(len).position(|w| !w.contains(&true)).expect("no contiguous slot");
            for j in 0..len {
                taken[at+j] = true;
                output[j] = base + at + j;
            }
        }
        let mut free = (0..map.len()).filter(|&i| !taken[i]);
        for v in map.iter_mut().filter(|v| **v == usize::MAX) {
            *v = base + free.next().unwrap();
        }
        assert!(free.next().is_none());
    }
    finish(&mut rows, 0, &[]);
    finish(&mut cols[..w1_size], 0, &ranges);
    finish(&mut cols[w1_size..], w1_size, &ranges);
    cols.extend(m..m + remapped_r1cs.num_virtual);
    let cr = WitnessIndexRemapper {
        old_to_new: cols.into_iter().enumerate().collect(), w1_size, num_real: m
    };
    remapped_w1_builders = remapped_w1_builders.iter().map(|b| cr.remap_builder(b)).collect();
    remapped_w2_builders = remapped_w2_builders.iter().map(|b| cr.remap_builder(b)).collect();
    remapped_r1cs = cr.remap_r1cs(remapped_r1cs);
    remapped_witness_map = cr.remap_acir_witness_map(remapped_witness_map);
    relayout::apply_rows(&mut remapped_r1cs, &rows);
}
