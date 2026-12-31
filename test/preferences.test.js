import assert from 'node:assert/strict';
import test from 'node:test';
import { rememberPlay, smartSelection } from '../src/preferences.js';

test('el modo inteligente aprende solo de música buscada y prioriza lo repetido', () => {
  const a = { id: 'music:a', kind: 'audio', title: 'Fiesta' };
  const b = { id: 'music:b', kind: 'audio', title: 'Noche' };
  const c = { id: 'video:c', kind: 'video' };
  let history = rememberPlay([], a, '  Fiésta  ');
  history = rememberPlay(history, a, 'fiesta');
  history = rememberPlay(history, b, 'noche');
  history = rememberPlay(history, c, 'c');
  history = rememberPlay(history, { ...a, id: 'local:blob' }, 'local');
  history = rememberPlay(history, b, '');
  assert.equal(history.length, 2);
  assert.equal(history.find((entry) => entry.track.id === a.id).query, 'fiesta');
  assert.deepEqual(smartSelection(history).map(({ id }) => id), ['music:a', 'music:b']);
  assert.deepEqual(smartSelection(history, a.id).map(({ id }) => id), ['music:b']);
});
