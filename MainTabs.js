import React, { useEffect } from 'react';
import { Platform, SafeAreaView, Text } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuth } from './AuthProvider';
import NotificationsScreen from './NotificationsScreen';
import BusinessApplicationsScreen from './BusinessApplicationsScreen';
import { nearbyNotificationType } from './nearbyNotificationStore';
import useNearbyNotifications from './useNearbyNotifications';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { palette } from './theme';

import HomeStack from './HomeStack';
import ProfileStack from './ProfileStack';

const Tab = createBottomTabNavigator();

// Alt sekme menüsü: Ana Sayfa ve Profil arasında geçiş.
// Profil sekmesi, kullanıcının rolüne göre (mekan sahibi / normal kullanıcı)
// otomatik olarak doğru ekranı gösterir (bkz. ProfileOrVenueScreen.js).
export default function MainTabs({ navigation }) {
  const { session, profile } = useAuth();
  const userId = session?.user?.id;
  const nearby = useNearbyNotifications(userId);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    const handleResponse = response => {
      const data = response?.notification.request.content.data;
      if (active && data?.type === nearbyNotificationType && data.userId === userId) {
        navigation.navigate('Main', { screen: 'NotificationsTab' });
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      }
    };
    const listener = Notifications.addNotificationResponseReceivedListener(handleResponse);
    void Notifications.getLastNotificationResponseAsync().then(handleResponse).catch(() => {});
    return () => { active = false; listener.remove(); };
  }, [navigation, userId]);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.muted,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          paddingTop: 4,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStack}
        options={{
          tabBarLabel: 'Keşfet',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size ? size - 4 : 20, color }}>🏠</Text>
          ),
        }}
      />
      <Tab.Screen name="NotificationsTab" options={{
        tabBarLabel: 'Bildirimler',
        tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size ? size - 4 : 20, color }}>🔔</Text>,
      }}>
        {props => <SafeAreaView style={{ flex: 1, backgroundColor: palette.canvas }}>
          <NotificationsScreen {...props} nearby={nearby} />
        </SafeAreaView>}
      </Tab.Screen>
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        options={{
          tabBarLabel: 'Profil',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size ? size - 4 : 20, color }}>👤</Text>
          ),
        }}
      />
      {profile?.isApplicationsAdmin && <Tab.Screen name="ApplicationsTab"
        component={BusinessApplicationsScreen}
        options={{
          tabBarLabel: 'Başvurular',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size ? size - 4 : 20, color }}>📋</Text>
          ),
        }}
      />}
    </Tab.Navigator>
  );
}
