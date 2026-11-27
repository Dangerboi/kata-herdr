// The fixture scripts spawn Kata only when every route belongs to the disposable environment.
import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {join, dirname, basename} from 'node:path';
export function assertFixture() {
  try {
    const root = realpathSync(process.env.FIXTURE_ROOT || '');
    assert.equal(dirname(root), realpathSync('/tmp'));
    assert.match(basename(root), /^kata-herdr\.[A-Za-z0-9]+$/);
    for (const [key, dir] of Object.entries({HOME:'home', KATA_HOME:'kata', HERDR_APP_HOME:'app', XDG_CONFIG_HOME:'config', XDG_STATE_HOME:'state', XDG_DATA_HOME:'data', XDG_CACHE_HOME:'cache'})) {
      assert.equal(realpathSync(process.env[key] || ''), join(root, dir));
    }
    assert.equal(realpathSync(process.cwd()), join(root, 'repo'));
    assert.equal(realpathSync(process.env.FIXTURE_REPO || ''), join(root, 'repo'));
    assert.equal(process.env.KATA_AUTHOR, 'fixture@example.invalid');
    assert.ok(process.env.FIXTURE_ISSUE);
    assert.ok(!process.env.KATA_SERVER && !process.env.KATA_DSN);
  } catch {
    throw new Error('Fixture scripts require the isolated scripts/fixture.sh environment');
  }
}
