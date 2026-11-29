import React, { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { supabase } from './supabase';
import { palette } from './theme';

const example = 'Sakin ama renkli bir yere gitmek istiyorum.';

export default function VenueRecommendationScreen({ navigation }) {
  const [preference, setPreference] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  const recommend = async () => {
    if (pending.current || preference.trim().length < 5) return;
    pending.current = true;
    setLoading(true);
    setResults(null);
    setError('');
    try {
      const { data, error: failure } = await supabase.functions.invoke('recommend-venues', {
        body: { preference: preference.trim() },
      });
      if (failure) {
        const body = await failure.context?.json?.().catch(() => null);
        throw new Error(body?.error || 'Öneriler alınamadı. Biraz sonra yeniden dene.');
      }
      setResults(data.recommendations);
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  const openVenue = async id => {
    setError('');
    const { data, error: failure } = await supabase.from('venues').select('*')
      .eq('id', id).is('closed_at', null).maybeSingle();
    if (failure || !data) {
      setError('Mekân şu anda açılamıyor.');
      return;
    }
    navigation.push('Details', { item: data });
  };

  return <ScrollView keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.heading}>Nasıl bir yere gitmek istersin?</Text>
    <Text style={styles.description}>Ortamı, bütçeni ve varsa istediğin semti yaz. Venue, kayıtlı mekânlar arasından öneri bulsun.</Text>
    <TextInput accessibilityLabel="Mekân tercihin" value={preference} onChangeText={setPreference}
      editable={!loading} maxLength={500} multiline placeholder={example} style={styles.input} />
    <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => setPreference(example)}>
      <Text style={styles.example}>Örnek cümleyi kullan</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" disabled={loading || preference.trim().length < 5}
      onPress={recommend} style={[styles.button, (loading || preference.trim().length < 5) && styles.disabled]}>
      {loading ? <ActivityIndicator color="#fff" accessibilityLabel="Öneriler hazırlanıyor" />
        : <Text style={styles.buttonText}>Mekân öner</Text>}
    </TouchableOpacity>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {results?.length === 0 && <Text accessibilityLiveRegion="polite" style={styles.description}>
      Bu tarife uyan bir mekân bulunamadı. Tercihini değiştirip yeniden deneyebilirsin.
    </Text>}
    {results?.map(({ id, name, reason }) => <TouchableOpacity key={id} accessibilityRole="button"
      accessibilityLabel={name + ' mekân detayını aç'} style={styles.card} onPress={() => openVenue(id)}>
      <Text style={styles.venue}>{name} ›</Text>
      <Text style={styles.description}>{reason}</Text>
    </TouchableOpacity>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.surface },
  content: { padding: 20, gap: 14 },
  heading: { color: palette.ink, fontWeight: '800', fontSize: 25 },
  description: { color: palette.muted, lineHeight: 21 },
  input: { backgroundColor: palette.roseTint, borderRadius: 14, minHeight: 112, padding: 14, color: palette.ink, textAlignVertical: 'top' },
  example: { color: palette.accentPressed, paddingVertical: 6 },
  button: { backgroundColor: palette.accentPressed, borderRadius: 24, alignItems: 'center', padding: 14 },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.55 },
  error: { color: '#B42318' },
  card: { backgroundColor: palette.roseTint, padding: 16, borderRadius: 14, gap: 5 },
  venue: { color: palette.accentPressed, fontWeight: '700', fontSize: 17 },
});
