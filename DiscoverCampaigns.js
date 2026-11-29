import React, { useCallback, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import { formatEventTime } from './VenueEvents';
import { palette } from './theme';

export default function DiscoverCampaigns({ navigation }) {
  const [campaigns, setCampaigns] = useState([]);
  const [loadError, setLoadError] = useState(false);
  const [openError, setOpenError] = useState('');
  const [retry, setRetry] = useState(0);
  const opening = useRef(false);
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(312, Math.round(width * 0.78));

  useFocusEffect(useCallback(() => {
    let active = true;
    let fetching = false;
    setOpenError('');

    const load = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const { data, error } = await supabase.rpc('list_discover_highlights');
        if (error) throw error;
        if (active) {
          setCampaigns(data || []);
          setLoadError(false);
        }
      } catch {
        if (active) setLoadError(true);
      } finally {
        fetching = false;
      }
    };

    void load();
    const timer = setInterval(load, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [retry]));

  const openCampaign = async ({ venue_id: venueId, event_id: eventId }) => {
    if (opening.current) return;
    opening.current = true;
    setOpenError('');
    try {
      const { data, error } = await supabase.from('venues').select('*').eq('id', venueId).is('closed_at', null).maybeSingle();
      if (error) throw error;
      let item = data;
      let publicDemo = false;
      if (!item && eventId) {
        const { data: demo, error: demoError } = await supabase.rpc('get_public_demo_cafe');
        if (demoError) throw demoError;
        if (demo && String(demo.id) === String(venueId)) {
          item = demo;
          publicDemo = true;
        }
      }
      if (!item) throw new Error('Mekân açılamadı.');
      if (navigation.isFocused()) navigation.navigate('Details', eventId
        ? { item, openEventId: eventId, publicDemo }
        : { item, openCampaign: true });
    } catch {
      if (navigation.isFocused()) setOpenError('Mekân açılamadı. Yeniden dokunup deneyebilirsin.');
    } finally {
      opening.current = false;
    }
  };

  if (!campaigns.length && !loadError) return null;
  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">Kampanyalar ve etkinlikler</Text>
    {!!campaigns.length && <ScrollView horizontal directionalLockEnabled showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.cards}>
      {campaigns.map(campaign => <TouchableOpacity key={campaign.event_id || campaign.venue_id} accessibilityRole="button"
        accessibilityLabel={campaign.venue_name + ', ' + campaign.title + (campaign.event_id ? ', etkinliği aç' : ', kampanyayı aç')}
        onPress={() => openCampaign(campaign)} style={[styles.card, { width: cardWidth }]}>
        <View style={styles.imageArea}>
          {!!campaign.image_url && <Image style={styles.image} source={{ uri: campaign.image_url }} />}
          <Text style={styles.status}>{campaign.event_id ? formatEventTime(campaign.starts_at) : campaign.is_active ? 'Yayında' : campaign.starts_on.split('-').reverse().join('.') + ' başlıyor'}</Text>
        </View>
        <View style={styles.copy}>
          <Text style={styles.venue} numberOfLines={1}>{campaign.venue_name}</Text>
          <Text style={styles.title} numberOfLines={2}>{campaign.title}</Text>
          <Text style={styles.description} numberOfLines={2}>{campaign.description}</Text>
        </View>
      </TouchableOpacity>)}
    </ScrollView>}
    {loadError && <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)}>
      <Text style={styles.feedback}>Kampanyalar ve etkinlikler yenilenemedi. Tekrar dene.</Text>
    </TouchableOpacity>}
    {!!openError && <Text accessibilityRole="alert" style={styles.feedback}>{openError}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginBottom: 16, gap: 8 },
  heading: { color: palette.ink, fontSize: 20, fontWeight: '800', paddingHorizontal: 16 },
  cards: { paddingHorizontal: 16, gap: 12 },
  card: { backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' },
  imageArea: { height: 72, backgroundColor: palette.blush, justifyContent: 'flex-end', alignItems: 'flex-start', padding: 8 },
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  status: { color: palette.accentPressed, backgroundColor: palette.surface, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, fontWeight: '700', fontSize: 12 },
  copy: { padding: 12, gap: 4 },
  venue: { color: palette.accentPressed, fontWeight: '600', fontSize: 13 },
  title: { color: palette.ink, fontWeight: '800', fontSize: 16 },
  description: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  feedback: { color: palette.accentPressed, paddingHorizontal: 16, paddingVertical: 6 },
});
