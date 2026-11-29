import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import ContentActions from './ContentActions';
import { supabase } from './supabase';
import ProfileLink from './ProfileLink';
import { palette } from './theme';
import { getFreshLocation } from './deviceLocation';
import { refreshPresenceTracking } from './presenceTracking';

const PROXIMITY_METERS = 100;
const HISTORY_HOURS = 3;
const ANON_ADJECTIVES = ['Gizemli', 'Sessiz', 'Meraklı', 'Neşeli', 'Uykulu', 'Hızlı', 'Tembel', 'Cesur'];
const ANON_NOUNS = ['Kedi', 'Baykuş', 'Tilki', 'Panda', 'Yunus', 'Kaplan', 'Tavşan', 'Kartal'];

function generateAnonName() {
  const adj = ANON_ADJECTIVES[Math.floor(Math.random() * ANON_ADJECTIVES.length)];
  const noun = ANON_NOUNS[Math.floor(Math.random() * ANON_NOUNS.length)];
  const num = Math.floor(Math.random() * 90) + 10;
  return `Anonim ${adj} ${noun}${num}`;
}

// İki koordinat arası mesafeyi metre cinsinden hesaplar (Haversine formülü).
// 100 metre gibi küçük bir eşik için basit Pisagor yaklaşımı yeterince hassas değil, bu yüzden gerçek formülü kullanıyoruz.
function distanceInMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Dünya yarıçapı (metre)
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function VenueChatScreen({ route, navigation }) {
  const { item } = route.params;

  const [currentUser, setCurrentUser] = useState(null); // { id, username }
  const [checkingLocation, setCheckingLocation] = useState(true);
  const [isNearVenue, setIsNearVenue] = useState(false);
  const [locationError, setLocationError] = useState(null);
  const [distance, setDistance] = useState(null);

  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [messageLoadFailed, setMessageLoadFailed] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sendAnonymous, setSendAnonymous] = useState(false);
  const [anonName, setAnonName] = useState(generateAnonName());
  const [isSending, setIsSending] = useState(false);

  const flatListRef = useRef(null);
  const messageRequest = useRef(0);
  useEffect(() => {
    void checkLocation();
  }, [item.id]);

  const checkLocation = async () => {
    setCheckingLocation(true);
    setLocationError(null);
    setIsNearVenue(false);

    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Sohbete katılmak için giriş yapmalısın.');
      setCurrentUser({ id: user.id });
      if (item.latitude == null || item.longitude == null) throw new Error('Bu mekânın konum bilgisi eksik.');

      const { coords } = await getFreshLocation();
      const dist = distanceInMeters(coords.latitude, coords.longitude, Number(item.latitude), Number(item.longitude));
      setDistance(Math.round(dist));
      if (dist > PROXIMITY_METERS) return;

      const { error } = await supabase.rpc('check_in_venue', {
        p_venue_id: item.id, p_latitude: coords.latitude, p_longitude: coords.longitude, p_accuracy: coords.accuracy,
      });
      if (error) throw error;
      refreshPresenceTracking();
      setIsNearVenue(true);
    } catch (error) {
      setLocationError(error.message || 'Konum alınamadı.');
    } finally {
      setCheckingLocation(false);
    }
  };

  const fetchMessages = async (showLoading = true) => {
    const request = ++messageRequest.current;
    if (showLoading) setLoadingMessages(true);
    try {
      const { data: presence, error: presenceError } = await supabase.from('venue_presence')
        .select('venue_id').eq('venue_id', item.id).eq('gps_checked', true)
        .gte('last_seen_at', new Date(Date.now() - 10 * 60 * 1000).toISOString()).maybeSingle();
      if (presenceError) throw presenceError;
      if (request !== messageRequest.current) return;
      if (!presence) {
        setMessages([]);
        setIsNearVenue(false);
        return;
      }
      const { data, error } = await supabase.rpc('list_venue_chat_messages', {
        p_venue_id: String(item.id),
      });
      if (error) throw error;
      if (request !== messageRequest.current) return;
      setMessages(data || []);
      setMessageLoadFailed(false);
    } catch {
      if (request === messageRequest.current) setMessageLoadFailed(true);
    } finally {
      if (request === messageRequest.current) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    if (!isNearVenue || !currentUser?.id) return;
    fetchMessages();
    const timer = setInterval(() => fetchMessages(false), 4000);
    return () => {
      clearInterval(timer);
      messageRequest.current++;
    };
  }, [isNearVenue, currentUser?.id, item.id]);

  const handleSend = async () => {
  const text = messageText.trim();

  if (!text || isSending) return;

  if (!currentUser) {
    alert('Mesaj gönderebilmek için giriş yapmalısın.');
    return;
  }

  if (!isNearVenue) {
    alert('Mesaj göndermek için mekanda bulunmalısın.');
    return;
  }

  setIsSending(true);

  try {
    const { data: messageId, error } = await supabase.rpc('send_venue_chat_message', {
      p_venue_id: String(item.id),
      p_message: text,
      p_is_anonymous: sendAnonymous,
      p_alias: sendAnonymous ? anonName : null,
    });

    if (error) {
      alert('Mesaj Hatası: ' + error.message);
      return;
    }

    setMessageText('');
    fetchMessages(false);

    // Request a push notification
    try {
      const { error: notificationError } =
        await supabase.functions.invoke(
          'notify-venue-message',
          {
            body: {
              message_id: messageId,
            },
          }
        );

      if (notificationError) {
        console.log(
          'Notification error:',
          notificationError.message
        );
      }
    } catch (notificationError) {
      console.log(
        'Notification request failed:',
        notificationError
      );
    }
  } catch (err) {
    console.log('Message send error:', err);
    alert('Bir bağlantı sorunu oluştu.');
  } finally {
    setIsSending(false);
  }
};


  // --- Konum kontrol ekranı ---
  if (checkingLocation) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.canvas, padding: 20 }}>
        <ActivityIndicator size="large" color="#FF69B4" />
        <Text style={{ marginTop: 15, color: '#666' }}>Konumun kontrol ediliyor...</Text>
      </View>
    );
  }

  if (locationError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.canvas, padding: 30 }}>
        <Text style={{ fontSize: 40, marginBottom: 15 }}>📍</Text>
        <Text style={{ textAlign: 'center', color: '#666', marginBottom: 20 }}>{locationError}</Text>
        <TouchableOpacity
          style={{ backgroundColor: palette.accent, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 }}
          onPress={() => checkLocation()}
        >
          <Text style={{ color: '#fff', fontWeight: 'bold' }}>Tekrar Dene</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!isNearVenue) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.canvas, padding: 30 }}>
        <Text style={{ fontSize: 40, marginBottom: 15 }}>🚫</Text>
        <Text style={{ fontSize: 17, fontWeight: 'bold', color: '#333', marginBottom: 8, textAlign: 'center' }}>
          Bu sohbete katılamazsın
        </Text>
        <Text style={{ textAlign: 'center', color: '#666', marginBottom: 6 }}>
          {item.name} sohbetine sadece mekanda bulunanlar katılabilir.
        </Text>
        {distance != null && (
          <Text style={{ textAlign: 'center', color: '#999', fontSize: 13, marginBottom: 20 }}>
            Şu an mekana yaklaşık {distance} metre uzaktasın (izin verilen: {PROXIMITY_METERS}m).
          </Text>
        )}
        <TouchableOpacity
          style={{ backgroundColor: palette.accent, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 }}
          onPress={() => checkLocation()}
        >
          <Text style={{ color: '#fff', fontWeight: 'bold' }}>Konumu Yeniden Kontrol Et</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // --- Sohbet ekranı (konum doğrulandı) ---
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: palette.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={80}
    >
      <View style={{ paddingHorizontal: 15, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F3D9E4', backgroundColor: palette.blush }}>
        <Text style={{ fontWeight: 'bold', color: '#333', fontSize: 15 }}>{item.name} — Anlık Sohbet 💬</Text>
        <Text style={{ color: '#999', fontSize: 11 }}>Sadece şu an mekanda olanlar görebilir ve yazabilir · son {HISTORY_HOURS} saat</Text>
      </View>

      {messageLoadFailed && (
        <TouchableOpacity accessibilityRole="button" onPress={() => fetchMessages()}
          style={{ margin: 12, padding: 12, borderRadius: 12, backgroundColor: palette.blush }}>
          <Text style={{ color: palette.accentPressed, fontWeight: '700' }}>Mesajlar yüklenemedi. Yeniden dene.</Text>
        </TouchableOpacity>
      )}
      {loadingMessages && messages.length === 0 ? (
        <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <ActivityIndicator color={palette.accent} />
          <Text style={{ color: palette.muted }}>Mesajlar yükleniyor…</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={messages}
          keyExtractor={(msg) => msg.id}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 15, paddingBottom: 20 }}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={messageLoadFailed ? null :
            <Text style={{ textAlign: 'center', color: palette.muted, marginTop: 30 }}>
              Henüz kimse yazmamış, ilk mesajı sen at! 👋
            </Text>
          }
          renderItem={({ item: msg }) => {
  const isMine = msg.is_mine;

  const messageTime = msg.created_at
    ? new Date(msg.created_at).toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <View
      style={{
        alignSelf: isMine ? 'flex-end' : 'flex-start',
        backgroundColor: isMine ? palette.roseTint : palette.surface,
        borderRadius: 17, borderWidth: 1, borderColor: palette.border,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 8,
        maxWidth: '78%',
      }}
    >
      {!isMine && (
        <ProfileLink userId={msg.is_anonymous ? null : msg.author_id} label={msg.display_name}
          onOpen={userId => navigation.push('PublicProfile', { userId })}
          style={{ fontSize: 11, fontWeight: 'bold', color: msg.is_anonymous ? '#999' : '#9B1B4D', marginBottom: 2 }} />
      )}

      <Text
        style={{
          color: palette.ink,
          fontSize: 14,
        }}
      >
        {msg.message}
      </Text>

      <Text
        style={{
          color: palette.muted,
          fontSize: 10,
          textAlign: 'right',
          marginTop: 4,
        }}
      >
        {messageTime}
      </Text>
      <ContentActions kind="message" contentId={msg.id} isMine={isMine}
        userId={msg.is_anonymous ? null : msg.author_id} onBlocked={() => {
          setMessages(current => current.filter(message => message.author_id !== msg.author_id));
          fetchMessages(false);
        }} />
    </View>
  );
}}
        />
      )}

      {/* Mesaj Yazma Alanı */}
      <View style={{ borderTopWidth: 1, borderTopColor: palette.border, backgroundColor: palette.surface, padding: 12 }}>
        <TouchableOpacity
          onPress={() => setSendAnonymous(!sendAnonymous)}
          style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}
        >
          <View
            style={{
              width: 18, height: 18, borderRadius: 4, borderWidth: 2,
              borderColor: '#FF69B4', marginRight: 8,
              backgroundColor: sendAnonymous ? '#FF69B4' : 'transparent',
            }}
          />
          <Text style={{ fontSize: 12, color: '#666' }}>
            {sendAnonymous ? `Anonim olarak gönderiliyor (${anonName})` : 'Anonim olarak gönder'}
          </Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            style={{
              flex: 1, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border,
              borderRadius: 20, paddingHorizontal: 15, paddingVertical: 10, fontSize: 14,
            }}
            accessibilityLabel="Mesaj"
            placeholder="Mesajını yaz…"
            value={messageText}
          maxLength={4000}
            onChangeText={setMessageText}
            multiline
          />
          <TouchableOpacity
            style={{
              backgroundColor: palette.accent, width: 46, height: 46, borderRadius: 23,
              justifyContent: 'center', alignItems: 'center', opacity: isSending ? 0.6 : 1,
            }}
            accessibilityRole="button"
            accessibilityLabel="Mesajı gönder"
            onPress={handleSend}
            disabled={isSending}
          >
            {isSending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 16 }}>➤</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}