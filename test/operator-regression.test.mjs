import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const stub = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (name, context, next) => name === 'gpui-kit' || name === 'gpui-base' ? {url:stub, shortCircuit:true} : next(name, context)});
const {syncState} = await import('../mods/kata-herdr/pages/federation.js');
const {TokenCard} = await import('../mods/kata-herdr/cards/token.js');
const {federationDisplay} = await import('../mods/kata-herdr/lib/operator.js');

test('federation state follows the latest Kata sync outcome', () => {
  const earlier = '2026-01-01T00:00:00Z', later = '2026-01-02T00:00:00Z';
  const rows = federationDisplay({statuses:[
    {project_name:'failed', last_successful_sync_at:earlier, last_error_at:later},
    {project_name:'recovered', last_successful_sync_at:later, last_error_at:earlier},
    {project_name:'never'}, {project_name:'first failure', last_error_at:later},
    {project_name:'equal', last_successful_sync_at:later, last_error_at:later},
    {project_name:'disabled failure', enabled:false, last_error_at:later},
  ]});
  assert.deepEqual(rows.map(syncState), ['error','synced','never synced','error','synced','error']);
});

test('token card passes present lifetimes to Kata for validation', () => {
  const cx = {focus_handle:()=>({focus(){},release(){}}), timer:{after(){}}};
  const card = new TokenCard({issue:{qualified_id:'p#ab12'}}, cx);
  const type = (name, value) => card.texts.get(name).state.set_value(value);
  type('actor','fixture'); type('tokenFile','/tmp/fixture-token');
  for (const lifetime of ['1000ms', '0.1s', 'invalid']) {
    type('expiresIn', lifetime); assert.equal(card.invalid(), null); assert.equal(card.values().expiresIn, lifetime);
  }
  type('expiresIn', ''); assert.match(card.invalid(), /lifetime/);
});
