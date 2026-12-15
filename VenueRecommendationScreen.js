import React, { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { supabase } from './supabase';
import { palette } from './theme';

const examples = [
  { label: 'Sakin ve renkli', prompt: 'Sakin ama renkli bir yere gitmek istiyorum.' },
  { label: 'Ders çalışmak', prompt: 'Kötekli’de ders çalışabileceğim Wi-Fi olan bir kafe arıyorum.' },
  { label: '150 TL’ye kahve', prompt: 'Kahve içeceğim, bir kahveye en fazla 150 TL verebilirim.' },
];

export default function VenueRecommendationScreen({ navigation }) {
  const [preference, setPreference] = useState('');
  const [results, setResults] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  const recommend = async () => {
    if (pending.current || preference.trim().length < 5) return;
    pending.current = true;
    setLoading(true);
    setResults(null);
    setMessage('');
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
      setMessage(data.message || '');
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
      editable={!loading} maxLength={500} multiline placeholder={examples[0].prompt} style={styles.input} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.exampleRow}>
      {examples.map(({ label, prompt }) => <TouchableOpacity key={label} accessibilityRole="button"
        accessibilityLabel={prompt} disabled={loading} style={styles.exampleButton} onPress={() => setPreference(prompt)}>
        <Text style={styles.example}>{label}</Text>
      </TouchableOpacity>)}
    </ScrollView>
    <TouchableOpacity accessibilityRole="button" disabled={loading || preference.trim().length < 5}
      onPress={recommend} style={[styles.button, (loading || preference.trim().length < 5) && styles.disabled]}>
      {loading ? <ActivityIndicator color="#fff" accessibilityLabel="Öneriler hazırlanıyor" />
        : <Text style={styles.buttonText}>Mekân öner</Text>}
    </TouchableOpacity>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {results?.length === 0 && <Text accessibilityLiveRegion="polite" style={styles.description}>
      {message || 'Bu tarife uyan bir mekân bulunamadı. Tercihini değiştirip yeniden deneyebilirsin.'}
    </Text>}
    {results?.map(({ id, name, reason, category, location, partial, unconfirmed, rating, reviewCount }) => <TouchableOpacity key={id} accessibilityRole="button"
      accessibilityLabel={name + ' mekân detayını aç'} style={styles.card} onPress={() => openVenue(id)}>
      <Text style={styles.venue}>{name} ›</Text>
      {!!location && <Text style={styles.description}>{[category, location].filter(Boolean).join(' · ')}</Text>}
      <Text style={styles.description}>{reason}</Text>
      {!!reviewCount && <Text style={styles.description}>{'★ ' + rating + ' · ' + reviewCount + ' değerlendirme'}</Text>}
      {partial && !!unconfirmed?.length && <Text style={styles.partial}>Kısmi eşleşme · {unconfirmed.join(', ')} doğrulanamadı.</Text>}
    </TouchableOpacity>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.surface },
  content: { padding: 20, gap: 14 },
  heading: { color: palette.ink, fontWeight: '800', fontSize: 25 },
  description: { color: palette.muted, lineHeight: 21 },
  input: { backgroundColor: palette.roseTint, borderRadius: 14, minHeight: 112, padding: 14, color: palette.ink, textAlignVertical: 'top' },
  exampleRow: { alignItems: 'center', gap: 4 },
  exampleButton: { minHeight: 30, paddingHorizontal: 8, borderRadius: 9, backgroundColor: palette.blush, justifyContent: 'center' },
  example: { color: palette.accentPressed, fontSize: 11, fontWeight: '700' },
  button: { backgroundColor: palette.accentPressed, borderRadius: 24, alignItems: 'center', padding: 14 },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.55 },
  error: { color: '#B42318' },
  card: { backgroundColor: palette.roseTint, padding: 16, borderRadius: 14, gap: 5 },
  partial: { color: palette.accentPressed, fontSize: 13, lineHeight: 19, marginTop: 3 },
  venue: { color: palette.accentPressed, fontWeight: '700', fontSize: 17 },
});
