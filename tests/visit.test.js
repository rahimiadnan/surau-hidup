import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { hostname: 'rahimiadnan.github.io', search: '' };
const { visitSource } = await import('../js/store.js');

test('visit source detection', () => {
  assert.equal(visitSource('?utm_source=FB_Group', ''), 'fb_group');
  assert.equal(visitSource('?fbclid=abc', ''), 'facebook');
  assert.equal(visitSource('', 'https://l.facebook.com/l.php?u=x'), 'facebook');
  assert.equal(visitSource('', 'https://web.whatsapp.com/'), 'whatsapp');
  assert.equal(visitSource('', 'https://www.google.com/'), 'google');
  assert.equal(visitSource('', 'https://rahimiadnan.github.io/surau-hidup/'), 'direct');
  assert.equal(visitSource('', ''), 'direct');
  assert.equal(visitSource('', 'https://forum.lowyat.net/x'), 'forum.lowyat.net');
});
