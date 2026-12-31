import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VideoItem } from '../types';
import { selectLikedQueue } from './personalQueue';
import { applySearchSignal, createFreshProfile } from './recommendationEngine';

const item = (id: string, title: string, isMusic = false): VideoItem => ({
  id, title, isMusic, channel: 'SonicDash test', thumbnail: '',
  durationSec: 100, durationText: '1:40', views: 0, viewsText: '', uploaded: '',
});

test('REPRODUCIR only queues current likes, preserving music and video choices', () => {
  const song = item('song0000001', 'Jazz quartet', true);
  const video = item('video000001', 'Ocean documentary');
  const removedLike = item('video000002', 'Piano jazz');
  const profile = applySearchSignal(createFreshProfile(7), 'jazz');
  profile.watchedIds = [song.id];
  profile.dislikedIds = [video.id]; // older signal, superseded by the current like
  const queue = selectLikedQueue([song, video, removedLike, song], profile, [removedLike.id]);
  assert.equal(queue.length, 2);
  assert.ok(queue.includes(song) && queue.includes(video));
  assert.deepEqual(selectLikedQueue([], profile, []), []);
});
