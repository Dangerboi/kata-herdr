// CI's pass records (.github/ci/leg.sh), run against a scratch repository and a bare one standing in for GitHub.
import {afterEach, beforeEach, test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// leg.sh bounds its calls with GNU timeout, which runners have and Windows and a stock macOS lack.
const timeout = spawnSync('sh', ['-c', 'command -v timeout'], {encoding: 'utf8'}).stdout?.trim();
const skip = process.platform === 'win32' || !timeout;
const script = fileURLToPath(new URL('../.github/ci/leg.sh', import.meta.url));
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const OLD = '2020-01-01T00:00:00Z';
let dir, client, origin, bin, env;

const git = (cwd, args, extra) => execFileSync('git', ['-C', cwd, ...args], {env: {...env, ...extra}, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
// The step outputs go to a file, as on a runner: node's pipes are sockets, which /dev/stdout cannot reopen.
const leg = (args, extra) => {
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const done = spawnSync('sh', ['.github/ci/leg.sh', ...args], {cwd: client, env: {...env, GITHUB_OUTPUT: output, ...extra}, encoding: 'utf8', timeout: 20_000});
  return {...done, stdout: done.stdout + readFileSync(output, 'utf8')};
};
const legsFile = text => writeFileSync(join(client, '.github/ci/legs.json'), text);
const passes = () => git(origin, ['for-each-ref', '--format=%(refname)', 'refs/ci/ok/']).split('\n').filter(Boolean);
const dated = (date, message) => git(origin, ['commit-tree', '-m', message, EMPTY_TREE], {GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date});
const program = (name, body) => {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
};

// Cuts the bound of the calls that hang (a shell case pattern) to a second and leaves the others 20, so a slow machine cuts
// off no call that would answer. Returns what the script asked for.
const shortTimeouts = hanging => {
  const log = join(dir, 'bounds');
  program('timeout', `echo "$1" >>"${log}"\nshift\ncase " $* " in ${hanging}) bound=1 ;; *) bound=20 ;; esac\nexec "${timeout}" "$bound" "$@"`);
  return () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
};

beforeEach(() => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), 'ci-legs-'));
  client = join(dir, 'client');
  origin = join(dir, 'origin.git');
  bin = join(dir, 'bin');
  env = {PATH: `${bin}:${process.env.PATH}`, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
    GITHUB_SERVER_URL: dir, GITHUB_REPOSITORY: 'origin'};
  mkdirSync(bin);
  mkdirSync(join(client, '.github/ci'), {recursive: true});
  execFileSync('git', ['init', '--quiet', '--bare', origin], {env});
  git(origin, ['config', 'uploadpack.allowFilter', 'true']);
  git(origin, ['mktree']);
  git(client, ['init', '--quiet']);
  copyFileSync(script, join(client, '.github/ci/leg.sh'));
  legsFile('["test"]\n');
  git(client, ['add', '.']);
  git(client, ['commit', '--quiet', '-m', 'old'], {GIT_COMMITTER_DATE: OLD, GIT_AUTHOR_DATE: OLD});
  git(client, ['remote', 'add', 'origin', origin]);
  // Waits between retries are counted, not waited.
  program('sleep', `echo "$1" >>"${join(dir, 'sleeps')}"`);
});
afterEach(() => { if (!skip) rmSync(dir, {recursive: true, force: true}); });

test('a pass is an empty commit dated when recorded, so one for an old commit survives prune', {skip}, () => {
  assert.equal(leg(['mark', 'test']).status, 0);
  const [ref] = passes();
  assert.equal(git(origin, ['log', '-1', '--format=%T|%P|%cn', ref]), `${EMPTY_TREE}||github-actions[bot]`);
  assert.ok(Date.now() / 1000 - Number(git(origin, ['log', '-1', '--format=%ct', ref])) < 120);
  git(origin, ['update-ref', 'refs/ci/ok/x/y/old', dated(OLD, 'old pass')]);
  const pruned = leg(['prune']);
  assert.equal(pruned.status, 0, pruned.stderr);
  assert.deepEqual(passes(), [ref]);
  assert.match(leg(['hit', 'test']).stdout, /hit=true/);
});

test('a pass is not found after a source change, nor after a change under .github', {skip}, () => {
  assert.equal(leg(['mark', 'test']).status, 0);
  assert.match(leg(['hit', 'test']).stdout, /hit=true/);
  for (const file of ['source.js', '.github/workflow.yml']) {
    writeFileSync(join(client, file), 'changed');
    git(client, ['add', '.']);
    git(client, ['commit', '--quiet', '-m', file]);
    assert.match(leg(['hit', 'test']).stdout, /hit=false/, file);
    git(client, ['reset', '--quiet', '--hard', 'HEAD~1']);
  }
});

test('prune deletes a pass recorded 31 days ago and keeps one recorded 29 days ago', {skip}, () => {
  for (const days of [29, 31]) git(origin, ['update-ref', `refs/ci/ok/x/y/${days}`, dated(new Date(Date.now() - days * 86_400_000).toISOString(), 'pass')]);
  assert.equal(leg(['prune']).status, 0);
  assert.deepEqual(passes(), ['refs/ci/ok/x/y/29']);
});

test('a connection that stalls answers no pass, and a mark over it warns', {skip}, async () => {
  // Accepts connections (the kernel does, while spawnSync blocks this thread) and never answers.
  const server = createServer();
  await new Promise(listening => server.listen(0, '127.0.0.1', listening));
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    git(client, ['remote', 'set-url', 'origin', `${url}/origin.git`]);
    const stalled = {GITHUB_SERVER_URL: url};
    shortTimeouts('*');
    assert.match(leg(['hit', 'test'], stalled).stdout, /hit=false/);
    const marked = leg(['mark', 'test'], stalled);
    assert.equal(marked.status, 0, marked.stderr);
    assert.match(marked.stdout, /::warning::Could not record/);
  } finally {
    server.close();
  }
});

test('a call that never returns is cut off, so hit answers no pass, mark warns and prune fails', {skip}, () => {
  git(origin, ['update-ref', 'refs/ci/ok/x/y/old', dated(OLD, 'old pass')]);
  const real = execFileSync('sh', ['-c', 'command -v git'], {encoding: 'utf8'}).trim();
  let bounds;
  const hang = calls => {
    bounds = shortTimeouts(calls);
    program('git', `case " $* " in ${calls}) exec /bin/sleep 100 ;; esac\nexec "${real}" "$@"`);
  };
  hang('*" ls-remote "*|*" push "*|*" fetch "*');
  assert.match(leg(['hit', 'test']).stdout, /hit=false/);
  assert.equal(leg(['require']).status, 1);
  const marked = leg(['mark', 'test']);
  assert.equal(marked.status, 0, marked.stderr);
  assert.match(marked.stdout, /::warning::Could not record/);
  assert.deepEqual(bounds(), ['60', '60', '60', '60', '60']);
  // What prune calls up to each hang, and how it ends: each call is cut off, not left to the test's own limit.
  for (const [call, status, asked] of [['*" fetch "*', 124, ['60', '300']], ['*" push "*', 1, ['60', '300', '300', '60']]]) {
    hang(call);
    rmSync(join(dir, 'bounds'));
    assert.equal(leg(['prune']).status, status, call);
    assert.deepEqual(bounds(), asked, call);
  }
});

test('a mark that keeps failing warns and leaves the leg green', {skip}, () => {
  const marked = leg(['mark', 'test'], {GITHUB_REPOSITORY: 'nowhere'});
  assert.equal(marked.status, 0, marked.stderr);
  assert.match(marked.stdout, /::warning::Could not record/);
  assert.equal(readFileSync(join(dir, 'sleeps'), 'utf8').split('\n').filter(Boolean).length, 2);
});

test('a mark that fails once records the pass on the next try', {skip}, () => {
  writeFileSync(join(origin, 'hooks/pre-receive'), `#!/bin/sh\n[ -e "${join(dir, 'refused')}" ] && exit 0\n: >"${join(dir, 'refused')}"\nexit 1\n`);
  chmodSync(join(origin, 'hooks/pre-receive'), 0o755);
  const marked = leg(['mark', 'test']);
  assert.equal(marked.status, 0, marked.stderr);
  assert.doesNotMatch(marked.stdout, /::warning::/);
  assert.equal(passes().length, 1);
});

test('a lookup that fails is not taken for a missing pass', {skip}, () => {
  git(client, ['remote', 'set-url', 'origin', join(dir, 'nowhere')]);
  const required = leg(['require']);
  assert.equal(required.status, 1);
  assert.match(required.stderr, /could not list the pass refs on origin; re-run this job/);
  assert.doesNotMatch(required.stderr, /has no CI pass/);
  const hit = leg(['hit', 'test']);
  assert.equal(hit.status, 0);
  assert.match(hit.stdout, /hit=false/);
});

test('every name of a one-line legs.json is required', {skip}, () => {
  legsFile('["a","b"]');
  assert.equal(leg(['mark', 'b']).status, 0);
  const required = leg(['require']);
  assert.equal(required.status, 1);
  assert.match(required.stderr, /has no CI pass for: a\n/);
  assert.match(required.stderr, /its recording failed/);
  assert.equal(leg(['mark', 'a']).status, 0);
  assert.equal(leg(['require']).status, 0);
});

test('require refuses a legs.json it cannot read or that names no leg', {skip}, () => {
  for (const text of ['[]', '', 'not json', '[{"name": "test"}]', null]) {
    if (text === null) rmSync(join(client, '.github/ci/legs.json'));
    else legsFile(text);
    const required = leg(['require']);
    assert.equal(required.status, 1, `legs.json ${JSON.stringify(text)}: ${required.stdout}`);
    assert.match(required.stderr, /cannot read the leg names/);
  }
});

test('prune keeps a pass recorded again while it runs, and deletes the other old ones', {skip}, () => {
  const old = dated(OLD, 'old pass');
  for (const name of ['again', 'stale']) git(origin, ['update-ref', `refs/ci/ok/x/y/${name}`, old]);
  const fresh = dated(new Date().toISOString(), 'new pass');
  const real = execFileSync('sh', ['-c', 'command -v git'], {encoding: 'utf8'}).trim();
  // Records the first pass again between prune's read and its delete.
  program('git', `for a; do [ "$a" != push ] || "${real}" -C "${origin}" update-ref refs/ci/ok/x/y/again ${fresh}; done\nexec "${real}" "$@"`);
  const pruned = leg(['prune']);
  rmSync(join(bin, 'git'));
  assert.equal(pruned.status, 0, pruned.stderr);
  assert.deepEqual(passes(), ['refs/ci/ok/x/y/again']);
  assert.equal(git(origin, ['rev-parse', 'refs/ci/ok/x/y/again']), fresh);
  assert.match(pruned.stdout, /Deleted 1 of 2 pass refs/);
});

test('prune fails when the remote refuses a deletion', {skip}, () => {
  git(origin, ['update-ref', 'refs/ci/ok/x/y/stale', dated(OLD, 'old pass')]);
  writeFileSync(join(origin, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(origin, 'hooks/pre-receive'), 0o755);
  const pruned = leg(['prune']);
  assert.equal(pruned.status, 1);
  assert.match(pruned.stderr, /could not delete 1 old pass refs/);
  assert.ok(!existsSync(join(dir, 'sleeps')));
});
