import { supabase } from './supabase';

export const avatarBucket = 'traveler-avatars';
export const avatarPath = userId => `${userId}/avatar.jpg`;

export async function getTravelerAvatar(userId) {
  const { data } = await supabase.storage.from(avatarBucket).createSignedUrl(avatarPath(userId), 300);
  return data?.signedUrl ?? null;
}
