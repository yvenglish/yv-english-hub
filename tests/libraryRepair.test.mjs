import test from 'node:test';
import assert from 'node:assert/strict';
import { isLegacyLibraryEpisode } from '../src/data/libraryRepair.js';
test('registros anteriores a idiomas são recuperados', () => {
  for (const ep of [{id:'old'}, {course:null}, {course:''}]) assert.equal(isLegacyLibraryEpisode(ep), true);
});
test('idiomas existentes não são alterados', () => {
  for (const course of ['en', 'es', 'other']) assert.equal(isLegacyLibraryEpisode({course}), false);
});
