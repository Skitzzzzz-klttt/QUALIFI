import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAtlas } from '../dev/atlas-preflight.mjs';
import { retryConnection } from '../dev/connection-retry.mjs';

test('retry startup on network faults only, with a hard stop after three attempts', async () => {
  const skip = () => {};
  let calls = 0;
  const fail = name => () => { calls++; throw Object.assign(new Error('failed'),{name}); };
  await assert.rejects(retryConnection(fail('MongoNetworkError'),skip,skip));
  assert.equal(calls,3);
  await assert.rejects(retryConnection(fail('MongoServerError'),skip,skip));
  assert.equal(calls,4);
});

test('Atlas preflight checks advertised hosts and tolerates an unavailable member', async () => {
  const lookup = async name => {
    assert.equal(name,'_mongodb._tcp.cluster.example.org');
    return [{name:'first'}, {name:'second'}];
  };
  await checkAtlas('cluster.example.org',lookup,async host => {
    if (host.name === 'first') throw new Error('offline');
  });
  await assert.rejects(checkAtlas('cluster.example.org',lookup,async () => {
    throw new Error('TLS unavailable');
  }),AggregateError);
});

test('failed Atlas DNS resolution cannot start authentication', async () => {
  await assert.rejects(checkAtlas('cluster.example.org',async () => {
    throw new Error('DNS unavailable');
  },assert.fail),/DNS unavailable/);
});

test('a temporary TLS failure can recover before password entry', async () => {
  let calls = 0;
  await checkAtlas('cluster.example.org',async () => [{name:'first'}],async () => {
    if (++calls === 1) throw new Error('offline');
  },2);
  assert.equal(calls,2);
});
