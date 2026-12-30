"""Fetch the pinned EVM backend into an isolated, empty build directory."""
import hashlib
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tarfile

sources = {
    'research': ('hisoka-io/howl-research', 'f4122d2d7a7af3e5b0eb4f204768ccb4ebc98445',
                 'dd1bbbf27299aeab2ee5bd1ca00a3e291d947912c0acf38a8cd85f9ddaf7331d'),
    'provekit': ('worldfnd/provekit', '5ecf4c7987b35b33e9abd0f807b8e31804bbbc8f',
                 '4cb56e08248ad01be8017df3df34770577d78893cc0214b142de58494190de6d'),
    'whir': ('worldfnd/whir', 'd2b16529d0a4fad4f53d088281e9062898d35f5b',
             'f736e5caa471a8e6af2eec67e363ce39278f04b876fd8cb8e74fbf9188bd92a6'),
}

def install_layout(root):
    compiler = root / 'provekit/provekit/r1cs-compiler/src/noir_proof_scheme.rs'
    witness = root / 'provekit/provekit/backend/bn254/src/witness/witness_builder.rs'
    shutil.copyfile(Path(__file__).with_name('layout.rs'), witness.with_name('calyx_layout.rs'))
    gate = 'if std::env::var("CALYX_SPARSE_R1CS").as_deref() == Ok("1") {'
    for path, start, end, body in [
        (compiler, '// Gaussian elimination optimization pass', 'let has_public_inputs = !acir_public_inputs_indices_set.is_empty();', None),
        (witness, "// Debug validation: ensure every remapped builder's reads have a", None, 'include!("calyx_layout.rs");'),
    ]:
        source = path.read_text()
        if source.count(start) != 1:
            raise ValueError('Unexpected pinned compiler source')
        i = source.index(start)
        if end:
            j = source.index(end, i)
            section = gate.replace('==', '!=') + '\n        ' + source[i:j] + '}\n        '
        else:
            j = i
            section = gate + '\n            ' + body + '\n        }\n        '
        path.write_text(source[:i] + section + source[j:])

def bootstrap(root):
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if any(root.iterdir()):
        raise ValueError('Choose an empty directory for the EVM toolchain')
    for name, (repo, commit, digest) in sources.items():
        archive = root / (name + '.tar.gz')
        subprocess.run(['curl', '-fsSL', f'https://codeload.github.com/{repo}/tar.gz/{commit}',
                        '-o', archive], check=True)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Unexpected {name} source archive')
        with tarfile.open(archive) as tar:
            for item in tar:
                if not item.isfile():
                    continue
                path = Path(item.name.split('/', 1)[1])
                if path.is_absolute() or '..' in path.parts:
                    raise ValueError('Unsafe source path')
                if name == 'research' and path.parts[0] != 'howl-whir-evm':
                    continue
                dest = root / name / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(tar.extractfile(item).read())
    for patch in ['provekit-5ecf4c7.diff', 'whir-d2b1652.diff']:
        subprocess.run(['git', 'apply', '--unidiff-zero', '--whitespace=nowarn',
                        root / 'research/howl-whir-evm/patches' / patch],
                       cwd=root / patch.split('-')[0], check=True)
    # Pad both witness blocks to the shape supported by the Solidity
    # generator. At log size 14 the rounds use different sample counts.
    config = root / 'provekit/provekit/common/src/whir_r1cs.rs'
    before = 'pub const MIN_WHIR_NUM_VARIABLES: usize = 13;'
    source = config.read_text()
    if source.count(before) != 1:
        raise ValueError('Unexpected witness padding configuration')
    config.write_text(source.replace(before, before.replace('13;', '15;')))
    install_layout(root)
    # Follow the backend's pinned nightly. Its SIMD and NTT crates need
    # experimental features that are disabled on stable Rust.
    subprocess.run(['cargo', '+nightly-2026-03-04', 'build', '--locked', '--release', '-p', 'provekit-cli', '-j', '3'],
                   cwd=root / 'provekit', check=True, env=dict(os.environ, SKIP_DOTENV='1',
                   CARGO_PROFILE_RELEASE_OPT_LEVEL='1', CARGO_PROFILE_RELEASE_LTO='false',
                   CARGO_PROFILE_RELEASE_CODEGEN_UNITS='32', CARGO_PROFILE_RELEASE_DEBUG='0'))

if __name__ == '__main__':
    bootstrap(Path(sys.argv[1]).resolve())
