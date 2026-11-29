import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { distanceMeters } from './momentApi';
import { supabase } from './supabase';
import { nearbyRadius, readNearbyPreferences, recordNearbyHighlights } from './nearbyNotificationStore';

const taskName = 'venue-nearby-geofencing';
const registrationKey = 'venue:nearby-region-registration';
let registrationQueue = Promise.resolve();
let registrationRevision = 0;

export const supportsNearbyBackground = Platform.OS === 'ios' && Constants.executionEnvironment !== 'storeClient';

export function selectNearbyRegions(venues, coords) {
  return venues
    .filter(venue => Number.isFinite(venue.latitude) && Number.isFinite(venue.longitude) &&
      Math.abs(venue.latitude) <= 90 && Math.abs(venue.longitude) <= 180 && (venue.latitude !== 0 || venue.longitude !== 0))
    .map(venue => ({ venue, distance: distanceMeters(coords, venue) }))
    .sort((a, b) => a.distance - b.distance || String(a.venue.id).localeCompare(String(b.venue.id)))
    .slice(0, 20)
    .map(({ venue }) => ({
      identifier: String(venue.id), latitude: venue.latitude, longitude: venue.longitude,
      radius: nearbyRadius, notifyOnEnter: true, notifyOnExit: false,
    }));
}

async function readRegistration() {
  const raw = await AsyncStorage.getItem(registrationKey);
  return raw ? JSON.parse(raw) : null;
}

function inRegistrationQueue(operation) {
  const next = registrationQueue.then(operation);
  registrationQueue = next.catch(() => {});
  return next;
}

async function stopRegisteredRegions() {
  await AsyncStorage.removeItem(registrationKey);
  if (await Location.hasStartedGeofencingAsync(taskName)) await Location.stopGeofencingAsync(taskName);
}

export function stopNearbyBackground(userId) {
  if (!supportsNearbyBackground) return Promise.resolve();
  registrationRevision++;
  return inRegistrationQueue(async () => {
    const previous = await readRegistration();
    if (!userId || !previous || previous.userId === userId) await stopRegisteredRegions();
  });
}

export async function syncNearbyRegions(userId, coords) {
  if (!supportsNearbyBackground) return;
  const version = registrationRevision;
  const permission = await Location.getBackgroundPermissionsAsync();
  if (!permission.granted) {
    await stopNearbyBackground(userId);
    return;
  }
  const preferences = await readNearbyPreferences(userId);
  if (!preferences.enabled || !preferences.backgroundEnabled) return;

  const { data, error } = await supabase.from('venues').select('id,latitude,longitude')
    .is('closed_at', null).not('latitude', 'is', null).not('longitude', 'is', null)
    .not('name', 'ilike', 'deneme').not('owner_id', 'is', null).order('id').limit(500);
  if (error) throw error;
  const regions = selectNearbyRegions(data || [], coords);
  const signature = JSON.stringify([...regions].sort((a, b) => a.identifier.localeCompare(b.identifier)));

  await inRegistrationQueue(async () => {
    if (version !== registrationRevision) return;
    const latest = await readNearbyPreferences(userId);
    const { data: { session } } = await supabase.auth.getSession();
    if (!latest.enabled || !latest.backgroundEnabled || session?.user?.id !== userId) return;
    if (!regions.length) {
      await stopRegisteredRegions();
      return;
    }
    const previous = await readRegistration();
    if (previous?.userId === userId && previous.signature === signature && await Location.hasStartedGeofencingAsync(taskName)) return;
    const next = { userId, signature, venueIds: regions.map(region => region.identifier) };
    await AsyncStorage.setItem(registrationKey, JSON.stringify(next));
    try {
      await Location.startGeofencingAsync(taskName, regions);
    } catch (error) {
      if (previous?.userId === userId) await AsyncStorage.setItem(registrationKey, JSON.stringify(previous));
      else await AsyncStorage.removeItem(registrationKey);
      throw error;
    }
  });
}

if (supportsNearbyBackground) {
  TaskManager.defineTask(taskName, async ({ data, error }) => {
    if (error || data?.eventType !== Location.GeofencingEventType.Enter) return;
    const venueId = data.region?.identifier;
    try {
      const registration = await readRegistration();
      if (!registration?.venueIds.includes(venueId)) return;
      const { userId } = registration;
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.id !== userId) return;
      const { data: items, error: failure } = await supabase.rpc('list_venue_region_highlights', { p_venue_id: venueId });
      if (failure || !items?.length) return;
      const latest = await readRegistration();
      if (latest?.userId !== userId || !latest.venueIds.includes(venueId)) return;
      await recordNearbyHighlights(userId, items.map(item => ({ item })), { background: true });
    } catch {
      // A future geofence event or the next foreground refresh can retry.
    }
  });
}
