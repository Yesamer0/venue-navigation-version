import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { getFreshLocation } from './deviceLocation';
import { distanceMeters } from './momentApi';
import { supabase } from './supabase';
import {
  nearbyChannel, nearbyRadius, readNearbyPreferences, recordNearbyHighlights, saveNearbyPreferences, subscribeNearby,
} from './nearbyNotificationStore';
import { stopNearbyBackground, supportsNearbyBackground, syncNearbyRegions } from './nearbyBackground';

const interval = 120_000;

export function nearbyHighlights(items, coords) {
  return items.map(item => ({ item, meters: distanceMeters(coords, item) }))
    .filter(({ meters }) => Number.isFinite(meters) && meters + coords.accuracy <= nearbyRadius)
    .sort((a, b) => a.meters - b.meters);
}

export default function useNearbyNotifications(userId) {
  const [preferences, setPreferences] = useState({ enabled: false, backgroundEnabled: false, history: [] });
  const [ready, setReady] = useState(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const settingLock = useRef(false);
  const { enabled, backgroundEnabled, history } = preferences;

  useEffect(() => {
    let active = true;
    const refresh = () => readNearbyPreferences(userId).then(value => {
      if (active) setPreferences(value);
    }).catch(() => {});
    const unsubscribe = subscribeNearby((updatedId, value) => {
      if (active && updatedId === userId) setPreferences(value);
    });
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    void refresh().finally(() => { if (active) setReady(true); });
    return () => { active = false; unsubscribe(); listener.remove(); };
  }, [userId]);

  const changeSetting = useCallback(async (value, background) => {
    if (!ready || settingLock.current) return;
    settingLock.current = true;
    setSettingBusy(true);
    setError('');
    try {
      if (value) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) throw new Error('Yakındaki duyurular için cihaz ayarlarından konum izni ver.');
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync(nearbyChannel, {
            name: 'Yakındaki duyurular', importance: Notifications.AndroidImportance.DEFAULT,
          });
        }
        if (Platform.OS !== 'web') {
          const existing = await Notifications.getPermissionsAsync();
          const notification = existing.granted || !existing.canAskAgain ? existing : await Notifications.requestPermissionsAsync();
          if (background && !notification.granted) throw new Error('Arka plan duyuruları için cihaz ayarlarından bildirim izni ver.');
        }
        if (background) {
          if (!supportsNearbyBackground) throw new Error('Arka plan duyuruları için kurulu Venue iPhone sürümü gerekiyor.');
          const backgroundPermission = await Location.requestBackgroundPermissionsAsync();
          if (!backgroundPermission.granted) throw new Error('Cihaz ayarlarında Venue için konum iznini Her Zaman olarak değiştir.');
        }
      }
      await saveNearbyPreferences(userId, background
        ? { backgroundEnabled: value }
        : value ? { enabled: true } : { enabled: false, backgroundEnabled: false });
      if (!value) {
        await stopNearbyBackground(userId);
      } else if (background) {
        const { coords } = await getFreshLocation({ requestPermission: false });
        await syncNearbyRegions(userId, coords);
      }
    } catch (failure) {
      if (background && value) {
        await saveNearbyPreferences(userId, { backgroundEnabled: false }).catch(() => {});
        await stopNearbyBackground(userId).catch(() => {});
      }
      setError(failure.message || 'Bildirim ayarı kaydedilemedi.');
    } finally {
      setSettingBusy(false);
      settingLock.current = false;
    }
  }, [ready, userId]);

  useEffect(() => {
    if (!ready || !enabled || !userId) return;
    let active = true;
    const running = () => active && AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

    const scan = async () => {
      if (lock.current || !running()) return;
      lock.current = true;
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) {
          if (active && backgroundEnabled) await stopNearbyBackground(userId);
          return;
        }
        if (!running()) return;
        const { data, error: failure } = await supabase.rpc('list_venue_nearby_highlights');
        if ((!backgroundEnabled && (failure || !data?.length)) || !running()) return;
        const { coords } = await getFreshLocation({ requestPermission: false });
        if (!running()) return;

        if (!failure && data?.length) {
          await recordNearbyHighlights(userId, nearbyHighlights(data, coords), { stillAllowed: running });
        }
        if (backgroundEnabled && running()) await syncNearbyRegions(userId, coords);
      } catch {
        // An unavailable location or network can be retried on the next foreground check.
      } finally {
        lock.current = false;
      }
    };

    void scan();
    const timer = setInterval(scan, interval);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void scan(); });
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [ready, enabled, backgroundEnabled, userId]);

  return {
    enabled, backgroundEnabled, supportsBackground: supportsNearbyBackground,
    ready, history, settingBusy, error,
    toggle: value => changeSetting(value, false),
    toggleBackground: value => changeSetting(value, true),
  };
}
