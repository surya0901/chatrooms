import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, cleanRoom, cleanText, LIMITS } from '../server/validate.js';

test('names are trimmed and whitespace is collapsed', () => {
  assert.equal(cleanName('  Sam \t Lee  '), 'Sam Lee');
});

test('names reject empty, oversized and non-string input', () => {
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('x'.repeat(LIMITS.name + 1)), null);
  assert.equal(cleanName({ toString: () => 'Sam' }), null);
});

test('zero-width characters cannot be used to fake a taken name', () => {
  assert.equal(cleanName('Sam\u200b'), 'Sam');
});

test('rooms become slugs', () => {
  assert.equal(cleanRoom('  Study Group #2! '), 'study-group-2');
  assert.equal(cleanRoom('!!!'), null);
});

test('messages keep their line breaks', () => {
  assert.equal(cleanText('one\ntwo  \n'), 'one\ntwo');
});

test('messages reject empty and oversized text', () => {
  assert.equal(cleanText('\n \n'), null);
  assert.equal(cleanText('x'.repeat(LIMITS.text + 1)), null);
});
