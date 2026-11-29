import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export const nearbyRadius = 1000;
export const nearbyChannel = 'venue-nearby';
export const nearbyNotificationType = 'venue_nearby_highlight';
const maxAge = 30 * 24 * 60 * 60 * 1000;
const listeners = new Set();
let pending = Promise.resolve();

const storageKey = userId => 'venue:nearby:' + userId;
const itemKey = item => item.kind === 'event' ? 'event:' + item.event_id
  : JSON.stringify(['campaign', item.venue_id, item.title, item.starts_on, item.ends_on]);

export async function readNearbyPreferences(userId) {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  const saved = raw ? JSON.parse(raw) : null;
  return {
    enabled: saved?.enabled === true,
    backgroundEnabled: saved?.backgroundEnabled === true,
    history: Array.isArray(saved?.history) ? saved.history.filter(row => row?.key && Date.now() - row.detectedAt < maxAge) : [],
  };
}

function updateNearby(userId, update) {
  const result = pending.then(async () => {
    const previous = await readNearbyPreferences(userId);
    const next = update(previous);
    if (next !== previous) {
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
      for (const listener of listeners) listener(userId, next);
    }
    return next;
  });
  pending = result.catch(() => {});
  return result;
}

export function subscribeNearby(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveNearbyPreferences(userId, preferences) {
  return updateNearby(userId, current => ({ ...current, ...preferences }));
}

export async function recordNearbyHighlights(userId, matches, { background = false, stillAllowed = () => true } = {}) {
  let fresh = [];
  await updateNearby(userId, current => {
    if (!stillAllowed() || !current.enabled || (background && !current.backgroundEnabled)) return current;
    const seen = new Set(current.history.map(row => row.key));
    fresh = matches.flatMap(({ item, meters }) => {
      const key = itemKey(item);
      if (seen.has(key)) return [];
      seen.add(key);
      const { latitude, longitude, ...publicFields } = item;
      return [{ ...publicFields, key, ...(Number.isFinite(meters) ? { meters: Math.round(meters) } : {}), detectedAt: Date.now() }];
    });
    return fresh.length ? { ...current, history: [...fresh, ...current.history].slice(0, 150) } : current;
  });
  if (!fresh.length || Platform.OS === 'web' || !stillAllowed()) return;
  const permission = await Notifications.getPermissionsAsync();
  const latest = await readNearbyPreferences(userId);
  if (!permission.granted || !latest.enabled || (background && !latest.backgroundEnabled) || !stillAllowed()) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: fresh.length > 1 ? 'Yakınında yeni duyurular var' : fresh[0].kind === 'event' ? 'Yakınında bir etkinlik var' : 'Yakınında bir kampanya var',
      body: fresh.length > 1 ? fresh.length + ' yeni duyuruyu Venue Bildirimler’de gör.' : fresh[0].venue_name + ' · ' + fresh[0].title,
      data: { type: nearbyNotificationType, userId },
    },
    trigger: Platform.OS === 'android' ? { channelId: nearbyChannel } : null,
  });
}
