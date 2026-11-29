import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { getFreshLocation } from './deviceLocation';
import { distanceMeters } from './momentApi';
import { supabase } from './supabase';

const radius = 1000;
const maxAge = 30 * 24 * 60 * 60 * 1000;
const interval = 120_000;
const channelId = 'venue-nearby';
const itemKey = item => item.kind === 'event' ? 'event:' + item.event_id
  : JSON.stringify(['campaign', item.venue_id, item.title, item.starts_on, item.ends_on]);

export function nearbyHighlights(items, coords) {
  return items.map(item => ({ item, meters: distanceMeters(coords, item) }))
    .filter(({ meters }) => Number.isFinite(meters) && meters + coords.accuracy <= radius)
    .sort((a, b) => a.meters - b.meters);
}

export default function useNearbyNotifications(userId) {
  const storageKey = 'venue:nearby:' + userId;
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState([]);
  const [settingBusy, setSettingBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef({ enabled: false, history: [] });
  const lock = useRef(false);
  const settingLock = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!active) return;
      const saved = raw ? JSON.parse(raw) : null;
      const rows = Array.isArray(saved?.history)
        ? saved.history.filter(row => row?.key && Date.now() - row.detectedAt < maxAge)
        : [];
      current.current = { enabled: saved?.enabled === true, history: rows };
      setEnabled(current.current.enabled);
      setHistory(rows);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [storageKey]);

  const toggle = useCallback(async value => {
    if (!ready || settingLock.current) return;
    settingLock.current = true;
    setSettingBusy(true);
    setError('');
    try {
      if (value) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) throw new Error('Yakındaki duyurular için cihaz ayarlarından konum izni ver.');
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync(channelId, {
            name: 'Yakındaki duyurular', importance: Notifications.AndroidImportance.DEFAULT,
          });
        }
        if (Platform.OS !== 'web') {
          const notificationPermission = await Notifications.getPermissionsAsync();
          if (!notificationPermission.granted && notificationPermission.canAskAgain) {
            await Notifications.requestPermissionsAsync();
          }
        }
      }
      const saved = { ...current.current, enabled: value };
      current.current = saved;
      setEnabled(value);
      await AsyncStorage.setItem(storageKey, JSON.stringify(saved));
    } catch (failure) {
      setError(failure.message || 'Bildirim ayarı kaydedilemedi.');
    } finally {
      setSettingBusy(false);
      settingLock.current = false;
    }
  }, [ready, storageKey]);

  useEffect(() => {
    if (!ready || !enabled || !userId) return;
    let active = true;
    const running = () => active && current.current.enabled && AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive';

    const scan = async () => {
      if (lock.current || !running()) return;
      lock.current = true;
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted || !running()) return;
        const { data, error: failure } = await supabase.rpc('list_venue_nearby_highlights');
        if (failure || !data?.length || !running()) return;
        const { coords } = await getFreshLocation({ requestPermission: false });
        if (!running()) return;

        const previous = current.current.history.filter(row => Date.now() - row.detectedAt < maxAge);
        const seen = new Set(previous.map(row => row.key));
        const fresh = nearbyHighlights(data, coords).flatMap(({ item, meters }) => {
          const key = itemKey(item);
          if (seen.has(key)) return [];
          seen.add(key);
          const { latitude, longitude, ...publicFields } = item;
          return [{ ...publicFields, key, meters: Math.round(meters), detectedAt: Date.now() }];
        });
        if (!fresh.length) return;

        const saved = { enabled: true, history: [...fresh, ...previous].slice(0, 150) };
        current.current = saved;
        setHistory(saved.history);
        await AsyncStorage.setItem(storageKey, JSON.stringify(saved));

        if (Platform.OS === 'web' || !running()) return;
        const notificationPermission = await Notifications.getPermissionsAsync();
        if (!notificationPermission.granted || !running()) return;
        await Notifications.scheduleNotificationAsync({
          content: {
            title: fresh.length > 1 ? 'Yakınında yeni duyurular var' : fresh[0].kind === 'event' ? 'Yakınında bir etkinlik var' : 'Yakınında bir kampanya var',
            body: fresh.length > 1 ? fresh.length + ' yeni duyuruyu Venue Bildirimler’de gör.' : fresh[0].venue_name + ' · ' + fresh[0].title,
            data: { type: 'venue_nearby_highlight', userId },
          },
          trigger: Platform.OS === 'android' ? { channelId } : null,
        });
      } catch {
        // A stale GPS fix or a missing connection can be retried on the next foreground scan.
      } finally {
        lock.current = false;
      }
    };

    void scan();
    const timer = setInterval(scan, interval);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void scan(); });
    return () => {
      active = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [ready, enabled, storageKey, userId]);

  return { enabled, ready, history, settingBusy, error, toggle };
}
