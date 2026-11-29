const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(filename, modules) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, { exports, require: name => modules[name] || {} });
  return exports;
}

const disk = new Map();
const asyncStorage = {
  getItem: async key => disk.get(key) || null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => { disk.delete(key); },
};
const location = {
  GeofencingEventType: { Enter: 1, Exit: 2 },
  getBackgroundPermissionsAsync: async () => ({ granted: true }),
  hasStartedGeofencingAsync: async () => registered,
  startGeofencingAsync: async (_, regions) => { registered = true; registeredRegions = regions; },
  stopGeofencingAsync: async () => { registered = false; },
};
const notifications = {
  getPermissionsAsync: async () => ({ granted: true }),
  scheduleNotificationAsync: async notification => { sent.push(notification); },
};
const venue = { id: 'real-venue', latitude: 37, longitude: 28 };
const item = { kind: 'event', event_id: 'event', venue_id: venue.id, venue_name: 'Cafe', title: 'Workshop' };
const sent = [];
let registered = false;
let registeredRegions;
let runTask;
let sessionUser = 'member';
let fetches = 0;
const query = {
  select: () => query, is: () => query, not: () => query, order: () => query,
  limit: async () => ({ data: [venue] }),
};
const supabase = {
  from: () => query,
  auth: { getSession: async () => ({ data: { session: { user: { id: sessionUser } } } }) },
  rpc: async (_, params) => {
    assert.equal(params.p_venue_id, venue.id);
    fetches++;
    return { data: [item] };
  },
};
const platform = { Platform: { OS: 'ios' } };
const store = load('nearbyNotificationStore.js', {
  'react-native': platform, '@react-native-async-storage/async-storage': asyncStorage,
  'expo-notifications': notifications,
});
const background = load('nearbyBackground.js', {
  'react-native': platform, '@react-native-async-storage/async-storage': asyncStorage,
  'expo-location': location, 'expo-task-manager': { defineTask: (_, callback) => { runTask = callback; } },
  'expo-constants': { executionEnvironment: 'standalone' }, './supabase': { supabase },
  './momentApi': load('momentApi.js', {}), './nearbyNotificationStore': store,
});

(async () => {
  const coords = { latitude: 37, longitude: 28 };
  const others = Array.from({ length: 24 }, (_, i) => ({ id: 'venue-' + i, latitude: 37.01 + i * 0.01, longitude: 28 }));
  const selected = background.selectNearbyRegions([...others, venue, { id: 'bad', latitude: 0, longitude: 0 }], coords);
  assert.equal(selected.length, 20);
  assert.equal(selected[0].identifier, venue.id);
  assert.equal(selected[0].radius, 1000);

  await store.saveNearbyPreferences('member', { enabled: true, backgroundEnabled: true });
  await background.syncNearbyRegions('member', coords);
  assert.equal(registeredRegions[0].identifier, venue.id);

  await runTask({ data: { eventType: 2, region: { identifier: venue.id } } });
  await runTask({ data: { eventType: 1, region: { identifier: 'unregistered-venue' } } });
  assert.equal(fetches, 0);
  const enter = { data: { eventType: 1, region: { identifier: venue.id } } };
  await runTask(enter);
  await store.recordNearbyHighlights('member', [{ item, meters: 80 }]);
  await runTask(enter);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].content.data.userId, 'member');
  assert.equal((await store.readNearbyPreferences('member')).history.length, 1);

  sessionUser = 'different-member';
  await runTask(enter);
  assert.equal(fetches, 2);
  await background.stopNearbyBackground('member');
  assert.equal(registered, false);
  await runTask(enter);
  assert.equal(sent.length, 1);
  console.log('PASS: 20-region cap, entry-only delivery, deduplication, account isolation and logout cleanup');
})().catch(error => { console.error(error); process.exitCode = 1; });
