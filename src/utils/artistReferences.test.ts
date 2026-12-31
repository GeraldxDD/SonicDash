import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialVideoHeight, sameArtist } from './artistReferences';
import type { VideoItem } from '../types';

const track = (id: string, channel: string) => ({ id, channel } as VideoItem);
test('keeps just the artist, excludes current item and deduplicates artist results', () => {
  assert.deepEqual(sameArtist(track('a', 'Beyoncé'), [
    track('a','Beyoncé'), track('b','Beyonce - Topic'), track('b','Beyoncé'), track('c','Someone Else'),
  ]).map((item) => item.id), ['b']);
});
test('starts with lighter video on data saver, cellular, and slow connections', () => {
  assert.equal(initialVideoHeight({ saveData: true }), 360);
  assert.equal(initialVideoHeight({ type: 'cellular', effectiveType: '4g' }), 360);
  assert.equal(initialVideoHeight({ downlink: 0.9 }), 360);
  assert.equal(initialVideoHeight({ type: 'wifi', downlink: 12 }), 720);
});
