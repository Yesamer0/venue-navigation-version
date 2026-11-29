import { palette } from './theme';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image // EKLENDİ: Fotoğrafları göstermek için
} from 'react-native';
import { supabase } from './supabase';
import { signOutVenue } from './authService';
import DeleteAccountSection from './DeleteAccountSection';
import MomentFeed from './MomentFeed';
import { decodePhoto } from './momentApi';
import { prepareVenuePhoto } from './prepareVenuePhoto';
import { avatarBucket, avatarPath, getTravelerAvatar } from './travelerAvatar';

export default function ProfileScreen({ navigation }) {
  const [username, setUsername] = useState('Kullanıcı');
  const [profileUserId, setProfileUserId] = useState(null);
  const [avatarUri, setAvatarUri] = useState(null);
  const [avatarReady, setAvatarReady] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarLock = useRef(false);
  // --- Favori Mekanlar ---
  const [favoriteVenues, setFavoriteVenues] = useState([]);
  const [loadingFavorites, setLoadingFavorites] = useState(true);
  const [favoritesError, setFavoritesError] = useState(false);
  const [favoritesRetry, setFavoritesRetry] = useState(0);
  
  useEffect(() => {
  supabase.auth.getUser().then(({ data }) => {
    if (data?.user) {
      setProfileUserId(data.user.id);
      const currentUsername =
        data.user.user_metadata?.username ||
        data.user.email.split('@')[0];

      setUsername(currentUsername);
      getTravelerAvatar(data.user.id)
        .then(setAvatarUri).catch(() => {}).finally(() => setAvatarReady(true));

    }
  }).catch(err => console.log(err));
}, []);

  useFocusEffect(useCallback(() => {
    if (!profileUserId) return;
    let active = true;
    setLoadingFavorites(true);
    setFavoritesError(false);
    const loadFavorites = async () => {
      try {
        const { data, error } = await supabase.from('favorites')
          .select('venue_id, venues(*)').eq('user_id', profileUserId)
          .order('created_at', { ascending: false });
        if (error) throw error;
        const rows = data || [];
        let demo = null;
        if (rows.some(row => !row.venues)) {
          const result = await supabase.rpc('get_public_demo_cafe');
          if (result.error) throw result.error;
          demo = result.data;
        }
        if (active) setFavoriteVenues(rows.flatMap(row => {
          if (row.venues && !row.venues.closed_at) return [{ item: row.venues }];
          if (demo && demo.id === row.venue_id) return [{ item: demo, publicDemo: true }];
          return [];
        }));
      } catch {
        if (active) setFavoritesError(true);
      } finally {
        if (active) setLoadingFavorites(false);
      }
    };
    void loadFavorites();
    return () => { active = false; };
  }, [profileUserId, favoritesRetry]));

  const handleSignOut = async () => {
    try { await signOutVenue(); }
    catch (failure) { alert(failure.message); }
  };

  const changeAvatar = async (remove = false) => {
    if (!profileUserId || !avatarReady || avatarLock.current) return;
    avatarLock.current = true;
    setAvatarBusy(true);
    const bucket = supabase.storage.from(avatarBucket);
    const path = avatarPath(profileUserId);
    try {
      if (remove) {
        const { error } = await bucket.remove([path]);
        if (error) throw error;
        setAvatarUri(null);
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1, exif: false,
      });
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;
      const prepared = await prepareVenuePhoto(asset);
      const { buffer, contentType } = decodePhoto(prepared.base64);
      const { error } = await bucket.upload(path, buffer, { contentType, upsert: true, cacheControl: '0' });
      if (error) throw error;
      setAvatarUri(prepared.uri);
    } catch {
      Alert.alert('Profil fotoğrafı güncellenemedi', 'Bağlantını kontrol edip yeniden dene.');
    } finally {
      avatarLock.current = false;
      setAvatarBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
      style={styles.container}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
      {/* Üst Kısım: Profil Kartı */}
      <View style={styles.headerContainer}>
        <View style={styles.avatarCircle}>
          {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatarImage} /> : <Text style={styles.avatarLetter}>
            {username ? username.charAt(0).toUpperCase() : 'V'}
          </Text>}
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.usernameText}>@{username}</Text>
          <Text style={styles.userTitleText}>Gezgin / Kaşif</Text>
        </View>
        <TouchableOpacity style={styles.miniSignOutButton} onPress={handleSignOut}>
          <Text style={styles.miniSignOutText}>Çıkış</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.avatarActions}>
        <TouchableOpacity accessibilityRole="button" disabled={!avatarReady || avatarBusy} onPress={() => changeAvatar()}>
          <Text style={styles.avatarAction}>{avatarUri ? 'Fotoğrafı değiştir' : 'Profil fotoğrafı ekle'}</Text>
        </TouchableOpacity>
        {avatarUri && <TouchableOpacity accessibilityRole="button" disabled={avatarBusy}
          onPress={() => changeAvatar(true)}>
          <Text style={styles.avatarAction}>Fotoğrafı kaldır</Text>
        </TouchableOpacity>}
        {avatarBusy && <ActivityIndicator color={palette.accent} />}
      </View>

      {/* Favori Mekanlar */}
<View style={styles.favoritesContainer}>

  <Text style={styles.favoritesTitle}>
    ❤️ Favori Mekanlarım
  </Text>

  {loadingFavorites ? (

    <ActivityIndicator
      size="small"
      color="#FF69B4"
      style={{ marginVertical: 15 }}
    />

  ) : favoritesError ? (
    <TouchableOpacity accessibilityRole="button" onPress={() => setFavoritesRetry(value => value + 1)}>
      <Text style={styles.avatarAction}>Favoriler yüklenemedi. Tekrar dene.</Text>
    </TouchableOpacity>
  ) : favoriteVenues.length === 0 ? (

    <Text style={styles.emptyFavoritesText}>
      Henüz favori mekanın yok.
    </Text>

  ) : (

    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      {favoriteVenues.map(({ item: venue, publicDemo }) => (

        <TouchableOpacity
          key={venue.id}
          style={styles.favoriteCard}
          onPress={() =>
            navigation.navigate('Details', { item: venue, publicDemo })
          }
        >

          <Image
            source={{ uri: venue.image_url }}
            style={styles.favoriteImage}
          />

          <View style={styles.favoriteInfo}>

            <Text
              style={styles.favoriteName}
              numberOfLines={1}
            >
              {venue.name}
            </Text>

            <Text
              style={styles.favoriteLocation}
              numberOfLines={1}
            >
              📍 {venue.location}
            </Text>

          </View>

        </TouchableOpacity>

      ))}
    </ScrollView>

  )}

</View>



      {/* Mekânda paylaşılan fotoğraflar kalıcı olarak profilde de görünür. */}
      {profileUserId ? <View>
        <Text style={{ marginHorizontal: 16, color: '#777', marginTop: 16 }}>Yeni fotoğraf paylaşmak için bulunduğun mekânın sayfasını aç.</Text>
        <MomentFeed userId={profileUserId} navigation={navigation} />
      </View> : null}

      <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('BlockedUsers')}
        style={{ padding: 18 }}>
        <Text style={{ color: '#9B1B4D', fontWeight: '700' }}>Engellenen hesaplar</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('Privacy')} style={{ padding: 18 }}>
        <Text style={{ color: '#9B1B4D', fontWeight: '700' }}>Gizlilik ve veri kullanımı</Text>
      </TouchableOpacity>
      <DeleteAccountSection />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.canvas,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    marginHorizontal: 15,
    borderRadius: 16,
    marginTop: 15,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: palette.accent,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    fontSize: 24,
    color: '#fff',
    fontWeight: 'bold',
  },
  avatarImage: { width: 60, height: 60, borderRadius: 30 },
  avatarActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: 16 },
  avatarAction: { color: palette.accentPressed, fontWeight: '700', paddingVertical: 10 },
  profileInfo: {
    flex: 1,
    marginLeft: 15,
  },
  usernameText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  userTitleText: {
    fontSize: 13,
    color: '#888',
    marginTop: 2,
  },
  miniSignOutButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: palette.accent,
  },
  miniSignOutText: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  shareContainer: {
    backgroundColor: '#fff',
    marginHorizontal: 15,
    marginTop: 15,
    borderRadius: 16,
    padding: 15,
  },
  shareInput: {
    minHeight: 50,
    fontSize: 15,
    color: '#333',
    textAlignVertical: 'top',
  },
  locationInput: {
    height: 40,
    borderBottomWidth: 1,
    borderBottomColor: palette.canvas,
    fontSize: 13,
    color: '#555',
    marginTop: 5,
    marginBottom: 10,
    paddingHorizontal: 5,
  },
  previewImageContainer: {
    position: 'relative',
    marginTop: 5,
    marginBottom: 10,
  },
  previewImage: {
    width: '100%',
    height: 150,
    borderRadius: 10,
  },
  removeImageButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeImageText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  suggestionsContainer: {
    marginTop: 5,
    marginBottom: 5,
    paddingVertical: 5,
  },
  suggestionsTitle: {
    fontSize: 11,
    color: '#999',
    marginBottom: 4,
    fontWeight: '500',
  },
  suggestionBadge: {
    backgroundColor: palette.canvas,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 15,
    marginRight: 8,
    borderWidth: 1,
    borderColor: palette.border,
  },
  suggestionText: {
    color: '#DB7093',
    fontSize: 12,
    fontWeight: '500',
  },
  shareActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
  },
  photoButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  photoButtonText: {
    color: '#DB7093',
    fontSize: 14,
    fontWeight: '600',
  },
  shareButton: {
    backgroundColor: palette.accent,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  shareButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#DB7093',
    marginLeft: 20,
    marginTop: 20,
    marginBottom: 10,
  },
  feedList: {
    paddingHorizontal: 15,
    paddingBottom: 20,
  },
  postCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
  },
  postHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  postUser: {
    fontWeight: 'bold',
    color: palette.accent,
    fontSize: 14,
  },
  postTime: {
    color: '#aaa',
    fontSize: 12,
  },
  postText: {
    color: '#333',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  postImage: {
    width: '100%',
    height: 180,
    borderRadius: 10,
    marginBottom: 8,
  },
  locationBadge: {
    backgroundColor: palette.canvas,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    marginTop: 4,
  },
  locationText: {
    color: '#DB7093',
    fontSize: 12,
    fontWeight: '500',
  },

  favoritesContainer: {
  backgroundColor: '#fff',
  marginHorizontal: 15,
  marginTop: 15,
  borderRadius: 16,
  padding: 15,
},

favoritesTitle: {
  fontSize: 16,
  fontWeight: 'bold',
  color: '#DB7093',
  marginBottom: 12,
},

emptyFavoritesText: {
  fontSize: 13,
  color: '#aaa',
  paddingVertical: 10,
},

favoriteCard: {
  width: 145,
  backgroundColor: palette.canvas,
  borderRadius: 12,
  marginRight: 10,
  overflow: 'hidden',
  borderWidth: 1,
  borderColor: palette.border,
},

favoriteImage: {
  width: '100%',
  height: 90,
},

favoriteInfo: {
  padding: 9,
},

favoriteName: {
  fontSize: 14,
  fontWeight: 'bold',
  color: '#333',
},

favoriteLocation: {
  fontSize: 11,
  color: '#DB7093',
  marginTop: 4,
},
});
