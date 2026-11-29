import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { palette } from './theme';

import BlockedUsersScreen from './BlockedUsersScreen';
import ProfileOrVenueScreen from './ProfileOrVenueScreen';
import DetailsScreen from './DetailsScreen';
import AddVenueScreen from './AddVenueScreen';
import VenueChatScreen from './VenueChatScreen';
import PublicProfileScreen from './PublicProfileScreen';
import MomentPhotoScreen from './MomentPhotoScreen';

const Stack = createStackNavigator();

// Profil sekmesinin kendi iç gezinmesi: Profil/Mekan Paneli -> Mekan Detayı
// (menü/foto yönetimi) -> Yeni Mekan Ekle -> Sohbet.
// Bu bir Tab.Screen'in İÇİNDE olduğu için, buraya girip çıksan bile
// alttaki sekme çubuğu (Ana Sayfa / Profil) her zaman görünür kalır.
export default function ProfileStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.accentPressed,
        headerTitleStyle: { fontWeight: 'bold' },
      }}
    >
      <Stack.Screen name="ProfileMain" component={ProfileOrVenueScreen} options={{ headerShown: false }} />
      <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} options={{ title: 'Engellenen hesaplar' }} />
      <Stack.Screen name="PublicProfile" component={PublicProfileScreen} options={{ title: 'Profil' }} />
      <Stack.Screen name="MomentPhoto" component={MomentPhotoScreen} options={{ title: 'Fotoğraf' }} />
      <Stack.Screen name="Details" component={DetailsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AddVenue" component={AddVenueScreen} options={{ headerShown: true, title: 'Yeni Mekan Ekle' }} />
      <Stack.Screen name="VenueChat" component={VenueChatScreen} options={{ headerShown: true, title: 'Sohbet' }} />
    </Stack.Navigator>
  );
}
