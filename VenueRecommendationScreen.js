import React, { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from './supabase';
import { palette } from './theme';
import { VENUE_CATEGORIES } from './venueCategories';

const filterGroups = [
  { key: 'category', label: 'Mekân türü', options: VENUE_CATEGORIES.map(value => ({ value, label: value })) },
  { key: 'priceLevel', label: 'Bütçe', options: ['₺', '₺₺', '₺₺₺'].map(value => ({ value, label: value })) },
  { key: 'outdoor', label: 'Açık alan', options: [{ value: true, label: 'Var' }, { value: false, label: 'Yok' }] },
  { key: 'wifi', label: 'Wi-Fi', options: [{ value: true, label: 'Var' }, { value: false, label: 'Yok' }] },
];

const example = 'Sakin ama renkli bir yere gitmek istiyorum.';

export default function VenueRecommendationScreen({ navigation }) {
  const [preference, setPreference] = useState('');
  const [filters, setFilters] = useState({});
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  const text = preference.trim();
  const hasFilters = Object.values(filters).some(value => value !== undefined);
  const canRecommend = (hasFilters && !text) || text.length >= 5;

  const changeFilter = (key, value) => {
    setFilters(current => ({ ...current, [key]: current[key] === value ? undefined : value }));
    setResults(null);
    setError('');
  };

  const changePreference = value => {
    setPreference(value);
    setResults(null);
    setError('');
  };

  const recommend = async () => {
    if (pending.current || !canRecommend) return;
    pending.current = true;
    setLoading(true);
    setResults(null);
    setError('');
    try {
      const { data, error: failure } = await supabase.functions.invoke('recommend-venues', {
        body: { preference: text, filters },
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
    <Text style={styles.description}>Filtreleri seçebilir, istediğin ortamı yazabilir veya ikisini birlikte kullanabilirsin.</Text>
    <TextInput accessibilityLabel="Mekân tercihin" value={preference} onChangeText={changePreference}
      editable={!loading} maxLength={500} multiline placeholder={example} style={styles.input} />
    <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => changePreference(example)}>
      <Text style={styles.example}>Örnek cümleyi kullan</Text>
    </TouchableOpacity>
    {filterGroups.map(({ key, label, options }) => <View key={key} style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <View style={styles.chips}>
        {options.map(option => {
          const selected = filters[key] === option.value;
          return <TouchableOpacity key={String(option.value)} accessibilityRole="button"
            accessibilityLabel={label + ' ' + option.label} accessibilityState={{ selected, disabled: loading }}
            disabled={loading} onPress={() => changeFilter(key, option.value)}
            style={[styles.chip, selected && styles.selectedChip]}>
            <Text style={selected ? styles.buttonText : styles.filterLabel}>{option.label}</Text>
          </TouchableOpacity>;
        })}
      </View>
    </View>)}
    {hasFilters && <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => {
      setFilters({});
      setResults(null);
      setError('');
    }}><Text style={styles.example}>Filtreleri temizle</Text></TouchableOpacity>}
    <TouchableOpacity accessibilityRole="button" disabled={loading || !canRecommend}
      onPress={recommend} style={[styles.button, (loading || !canRecommend) && styles.disabled]}>
      {loading ? <ActivityIndicator color="#fff" accessibilityLabel="Öneriler hazırlanıyor" />
        : <Text style={styles.buttonText}>Mekân öner</Text>}
    </TouchableOpacity>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {results?.length === 0 && <Text accessibilityLiveRegion="polite" style={styles.description}>
      Tercihlerine uyan mekân bulunamadı. Filtreleri veya yazdığın tarifi değiştirip yeniden deneyebilirsin.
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
  filterGroup: { gap: 8 },
  filterLabel: { color: palette.ink, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 20, backgroundColor: palette.roseTint, paddingHorizontal: 14, paddingVertical: 11, minHeight: 44, justifyContent: 'center' },
  selectedChip: { backgroundColor: palette.accentPressed },
  button: { backgroundColor: palette.accentPressed, borderRadius: 24, alignItems: 'center', padding: 14 },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.55 },
  error: { color: '#B42318' },
  card: { backgroundColor: palette.roseTint, padding: 16, borderRadius: 14, gap: 5 },
  venue: { color: palette.accentPressed, fontWeight: '700', fontSize: 17 },
});
