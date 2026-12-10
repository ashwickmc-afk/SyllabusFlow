import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, resolveHash, type RouteDefinition } from '../src/router';

const ROUTES: RouteDefinition[] = [
  { path: '/', title: 'Dashboard' },
  { path: '/today', title: 'Today' },
  { path: '/subjects/:id', title: 'Subject' },
  { path: '/settings', title: 'Settings' }
];

test('parses hash paths, trailing slashes and query strings', () => {
  assert.deepEqual(parseHash('').path, '/');
  assert.equal(parseHash('#').path, '/');
  assert.equal(parseHash('#/').path, '/');
  assert.equal(parseHash('#/today/').path, '/today');
  assert.equal(parseHash('today').path, '/today');

  const withQuery = parseHash('#/subjects/abc?tab=topics&tag=a&tag=b');
  assert.equal(withQuery.path, '/subjects/abc');
  assert.equal(withQuery.query.get('tab'), 'topics');
  assert.deepEqual(withQuery.query.getAll('tag'), ['a', 'b']);
});

test('matches static and parameterised routes', () => {
  const home = resolveHash('#/', ROUTES);
  assert.equal(home.match?.route.title, 'Dashboard');
  assert.deepEqual(home.match?.params, {});

  const today = resolveHash('#/today', ROUTES);
  assert.equal(today.match?.route.title, 'Today');

  const subject = resolveHash('#/subjects/sub%20123?tab=topics', ROUTES);
  assert.equal(subject.match?.route.title, 'Subject');
  assert.equal(subject.match?.params.id, 'sub 123');
  assert.equal(subject.query.get('tab'), 'topics');
});

test('returns null for unknown routes and malformed escapes', () => {
  assert.equal(resolveHash('#/nope', ROUTES).match, null);
  assert.equal(resolveHash('#/subjects/a/b', ROUTES).match, null);
  assert.equal(resolveHash('#/subjects/%E0%A4%A', ROUTES).match, null);
  assert.equal(resolveHash('#/today/extra', ROUTES).match, null);
});
