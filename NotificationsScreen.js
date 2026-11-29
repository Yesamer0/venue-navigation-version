import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import { photoUrl } from './momentApi';
import { palette } from './theme';

const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short',
});

export default function NotificationsScreen({ navigation, nearby }) {
  const [likes, setLikes] = useState([]);
  const [eventDecisions, setEventDecisions] = useState([]);
  const [decisionError, setDecisionError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openError, setOpenError] = useState('');
  const [retry, setRetry] = useState(0);
  const opening = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    let busy = false;
    setOpenError('');
    const refresh = async () => {
      if (busy) return;
      busy = true;
      try {
        const [likesResult, decisionsResult] = await Promise.allSettled([
          supabase.rpc('list_venue_like_notifications'),
          supabase.rpc('list_venue_event_decision_notifications'),
        ]);
        if (!active) return;
        const likeFailed = likesResult.status === 'rejected' || !!likesResult.value.error;
        const decisionFailed = decisionsResult.status === 'rejected' || !!decisionsResult.value.error;
        setLoadError(likeFailed);
        setDecisionError(decisionFailed);
        if (!likeFailed) setLikes(likesResult.value.data || []);
        if (!decisionFailed) setEventDecisions(decisionsResult.value.data || []);
      } catch {
        if (active) { setLoadError(true); setDecisionError(true); }
      } finally {
        busy = false;
        if (active) setLoading(false);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 15_000);
    return () => { active = false; clearInterval(timer); };
  }, [retry]));

  const openNearby = async item => {
    if (opening.current) return;
    opening.current = true;
    setOpenError('');
    try {
      const { data, error } = await supabase.from('venues').select('*').eq('id', item.venue_id)
        .is('closed_at', null).maybeSingle();
      if (error || !data) throw new Error('Mekân açılamadı.');
      if (navigation.isFocused()) navigation.navigate('HomeTab', {
        screen: 'Details',
        params: item.event_id ? { item: data, openEventId: item.event_id } : { item: data, openCampaign: true },
      });
    } catch {
      if (navigation.isFocused()) setOpenError('Mekân açılamadı. Yeniden dene.');
    } finally {
      opening.current = false;
    }
  };

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.title} accessibilityRole="header">Bildirimler</Text>
    <View style={styles.setting}>
      <View style={styles.copy}>
        <Text style={styles.heading}>Yakındaki duyurular</Text>
        <Text style={styles.detail}>Uygulama açıkken 1 km içindeki etkinlik ve kampanyaları göster.</Text>
      </View>
      <Switch accessibilityLabel="Yakındaki etkinlik ve kampanya bildirimleri"
        value={nearby.enabled} onValueChange={nearby.toggle} disabled={!nearby.ready || nearby.settingBusy}
        trackColor={{ true: palette.accent }} />
    </View>
    {nearby.enabled && <View style={styles.setting}>
      <View style={styles.copy}>
        <Text style={styles.heading}>Arka planda da bildir</Text>
        <Text style={styles.detail}>{nearby.supportsBackground
          ? 'Bir mekânın yakın çevresine girdiğinde duyuru gelebilir. Her Zaman konum izni gerekir.'
          : 'Bu ayar kurulu Venue iPhone sürümünde kullanılabilir.'}</Text>
      </View>
      <Switch accessibilityLabel="Arka planda yakınlık bildirimi"
        value={nearby.backgroundEnabled} onValueChange={nearby.toggleBackground}
        disabled={!nearby.ready || nearby.settingBusy || !nearby.supportsBackground} trackColor={{ true: palette.accent }} />
    </View>}
    {!!nearby.error && <Text accessibilityRole="alert" style={styles.error}>{nearby.error}</Text>}
    {!!openError && <Text accessibilityRole="alert" style={styles.error}>{openError}</Text>}

    <Text style={styles.heading} accessibilityRole="header">Etkinlik başvuruları</Text>
    {loading && <ActivityIndicator color={palette.accent} />}
    {decisionError && <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)}>
      <Text style={styles.error}>Başvuru bildirimleri yüklenemedi. Tekrar dene.</Text>
    </TouchableOpacity>}
    {!loading && !decisionError && eventDecisions.length === 0 &&
      <Text style={styles.detail}>Henüz sonuçlanan başvuru yok.</Text>}
    {eventDecisions.map(item => <TouchableOpacity key={item.id} style={styles.row}
      accessibilityRole="button" onPress={() => openNearby(item)}>
      <View style={styles.copy}>
        <Text style={styles.itemTitle}>{item.title} · {item.status === 'approved' ? 'Başvurun onaylandı' : 'Başvurun reddedildi'}</Text>
        <Text style={styles.detail}>{dateFormat.format(new Date(item.created_at))}</Text>
      </View>
    </TouchableOpacity>)}

    <Text style={styles.heading} accessibilityRole="header">Fotoğraf beğenileri</Text>
    {loadError && <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)}>
      <Text style={styles.error}>Beğeniler yüklenemedi. Tekrar dene.</Text>
    </TouchableOpacity>}
    {!loading && !loadError && likes.length === 0 && <Text style={styles.detail}>Henüz yeni bir beğeni yok.</Text>}
    {likes.map(like => <View key={like.moment_id + ':' + like.actor_id} style={styles.row}>
      <TouchableOpacity accessibilityRole="link" accessibilityLabel={like.username + ' profilini aç'}
        style={styles.copy} onPress={() => navigation.navigate('ProfileTab', { screen: 'PublicProfile', initial: false, params: { userId: like.actor_id } })}>
        <Text style={styles.itemTitle}>@{like.username} fotoğrafını beğendi</Text>
        <Text style={styles.detail}>{dateFormat.format(new Date(like.liked_at))}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Beğenilen fotoğrafı aç"
        onPress={() => navigation.navigate('ProfileTab', { screen: 'MomentPhoto', initial: false, params: { path: like.storage_path } })}>
        <Image style={styles.thumbnail} source={{ uri: photoUrl(like.storage_path) }} />
      </TouchableOpacity>
    </View>)}

    <Text style={styles.heading} accessibilityRole="header">Yakınında</Text>
    {nearby.history.length === 0 && <Text style={styles.detail}>Henüz yakındaki bir duyuru görünmüyor.</Text>}
    {nearby.history.map(item => <TouchableOpacity key={item.key} style={styles.row} accessibilityRole="button" onPress={() => openNearby(item)}>
      <View style={styles.copy}>
        <Text style={styles.itemTitle}>{item.kind === 'event' ? 'Etkinlik' : 'Kampanya'} · {item.title}</Text>
        <Text style={styles.detail}>{item.venue_name}{Number.isFinite(item.meters) ? ' · ' + item.meters + ' m' : ''}</Text>
      </View>
    </TouchableOpacity>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palette.canvas },
  content: { padding: 16, gap: 12 },
  title: { color: palette.ink, fontSize: 25, fontWeight: '800' },
  heading: { color: palette.ink, fontSize: 17, fontWeight: '800' },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.roseTint, borderRadius: 14, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 14, padding: 12 },
  copy: { flex: 1, gap: 4 },
  detail: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  itemTitle: { color: palette.accentPressed, fontWeight: '700' },
  error: { color: '#B42318' },
  thumbnail: { width: 48, height: 48, borderRadius: 8, backgroundColor: palette.blush },
});
