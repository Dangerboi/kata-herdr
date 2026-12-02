// install.sh against a release built by scripts/release.sh into a temporary folder, read through file:// URLs, into a
// throwaway Herdr home: a fresh install, an update over an older copy, and a download that fails its checksum.
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'kata-herdr-install-'));
const dist = join(tmp, 'dist');
// The newest version CHANGELOG.md has a section for, so release.sh accepts it.
const version = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').match(/^## \[(\d+\.\d+\.\d+)\]/m)[1];

before(() => execFileSync(join(root, 'scripts/release.sh'), [`v${version}`, dist], {cwd: root}));
after(() => rmSync(tmp, {recursive: true, force: true}));

function install(home, base = dist) {
  // No herdr-app or tern-kata on this PATH, so the run doesn't depend on the machine.
  return spawnSync('sh', [join(root, 'install.sh')], {encoding: 'utf8',
    env: {PATH: '/usr/bin:/bin', HOME: tmp, HERDR_APP_HOME: home, KATA_HERDR_BASE_URL: `file://${base}`}});
}

test('a fresh install puts the mod, its marker and the layout in the Herdr home', () => {
  const home = join(tmp, 'fresh');
  const r = install(home);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(home, 'mods/kata-herdr/main.js')));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(home, 'mods/kata-herdr/.installed'), 'utf8'))), ['version', 'installed']);
  assert.equal(JSON.parse(readFileSync(join(home, 'mods/kata-herdr/.installed'), 'utf8')).version, version);
  assert.ok(existsSync(join(home, 'layouts/kata-herdr.json')) && existsSync(join(home, 'layouts/kata-herdr.svg')));
  assert.ok(!existsSync(join(home, '.kata-herdr.new')) && !existsSync(join(home, '.kata-herdr.old')), 'no staging folder is left');
  assert.match(r.stderr, /needs tern-kata v\d+\.\d+\.\d+ or newer/);
});

test('an update replaces the whole mod folder and leaves other mods alone', () => {
  const home = join(tmp, 'update');
  mkdirSync(join(home, 'mods/kata-herdr'), {recursive: true});
  mkdirSync(join(home, 'mods/other'), {recursive: true});
  writeFileSync(join(home, 'mods/kata-herdr/stale.js'), 'old');
  writeFileSync(join(home, 'mods/other/main.js'), 'mine');
  const r = install(home);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(home, 'mods/kata-herdr/stale.js')), 'files of the old copy are gone');
  assert.equal(readFileSync(join(home, 'mods/other/main.js'), 'utf8'), 'mine');
});

test('a download that fails its checksum installs nothing', () => {
  const bad = join(tmp, 'bad');
  mkdirSync(bad);
  for (const f of ['kata-herdr.tar.gz', 'version.txt']) writeFileSync(join(bad, f), readFileSync(join(dist, f)));
  writeFileSync(join(bad, 'checksums.txt'), `${'0'.repeat(64)}  kata-herdr.tar.gz\n`);
  const home = join(tmp, 'mismatch');
  const r = install(home, bad);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /checksum mismatch/);
  assert.ok(!existsSync(join(home, 'mods')));
});

test('the release holds the same archive contents for install.sh and install.ps1', () => {
  const list = f => execFileSync(f.endsWith('.zip') ? 'unzip' : 'tar', f.endsWith('.zip') ? ['-Z1', f] : ['-tzf', f], {encoding: 'utf8'})
    .split('\n').filter(l => l && !l.endsWith('/')).sort();
  assert.deepEqual(list(join(dist, 'kata-herdr.zip')), list(join(dist, 'kata-herdr.tar.gz')));
  assert.equal(readFileSync(join(dist, 'version.txt'), 'utf8').trim(), version);
});
