import type { VideoItem } from '../types';
import { rankAndDiversifyFeed, type RecommendationProfile } from './recommendationEngine';

export function selectLikedQueue(
  likes: VideoItem[],
  profile: RecommendationProfile,
  dislikedIds: string[],
): VideoItem[] {
  // The current library is the source of truth. The taste profile only orders
  // those favorites; older negative signals cannot hide a newly liked item.
  return rankAndDiversifyFeed(likes, { ...profile, watchedIds: [], dislikedIds }).slice(0, 16);
}
