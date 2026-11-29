import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from './supabase';
import { reportReasons } from './ContentActions';
import { photoUrl } from './momentApi';
import { palette } from './theme';

const kinds = { message: 'Sohbet mesajı', comment: 'Fotoğraf yorumu', review: 'Mekân yorumu',
  moment: 'Gezgin fotoğrafı', account_photo: 'İşletme fotoğrafı', venue_photo: 'Galeri fotoğrafı' };
const labels = { pending: 'Bekliyor', reviewed: 'İncelendi', dismissed: 'Reddedildi' };

function reportImage(report) {
  if (!report.image_ref) return null;
  if (report.kind === 'moment') return photoUrl(report.image_ref);
  if (report.kind === 'account_photo') return supabase.storage.from('venue-account').getPublicUrl(report.image_ref).data.publicUrl;
  return /^https:\/\//i.test(report.image_ref) ? report.image_ref : null;
}

export default function ContentReportsScreen({ onBack }) {
  const [pending, setPending] = useState(true);
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);

  const load = async (offset = 0) => {
    const { data, error: failure } = await supabase.rpc('list_venue_content_reports', { p_pending: pending, p_offset: offset });
    if (failure) throw failure;
    setRows(current => offset ? [...current, ...data.filter(row => !current.some(old => old.id === row.id))] : data);
    setMore(data.length === 30);
  };

  const run = async action => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(failure.message || 'İşlem tamamlanamadı.'); }
    finally { lock.current = false; setBusy(false); }
  };

  useEffect(() => { run(() => load()); }, [pending]);

  const decide = (id, status) => run(async () => {
    const { error: failure } = await supabase.rpc('review_venue_content_report', { p_id: id, p_status: status });
    if (failure) throw failure;
    setRows(current => current.filter(row => row.id !== id));
    await load();
  });

  const tab = (value, label) => <TouchableOpacity accessibilityRole="tab" accessibilityState={{ selected: pending === value }}
    disabled={busy} onPress={() => { if (pending !== value) { setRows([]); setMore(false); setPending(value); } }}>
    <Text style={[styles.action, pending === value && styles.selected]}>{label}</Text>
  </TouchableOpacity>;

  return <SafeAreaView style={styles.page}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>İçerik şikâyetleri</Text>
      <View style={styles.row}>
        <TouchableOpacity accessibilityRole="button" onPress={onBack}><Text style={styles.action}>Başvurulara dön</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => run(() => load())}><Text style={styles.action}>Yenile</Text></TouchableOpacity>
      </View>
      <View style={styles.row}>{tab(true, 'Bekleyenler')}{tab(false, 'Sonuçlananlar')}</View>
      {busy && <ActivityIndicator color={palette.accent} />}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!busy && !error && rows.length === 0 && <Text>Bu bölümde şikâyet yok.</Text>}
      {rows.map(report => {
        const uri = reportImage(report);
        return <View key={report.id} style={styles.card}>
          <Text style={styles.heading}>{kinds[report.kind]} · {labels[report.status]}</Text>
          <Text>{reportReasons[report.reason]}</Text>
          <Text>{[report.venue_name, new Date(report.created_at).toLocaleString('tr-TR')].filter(Boolean).join(' · ')}</Text>
          {!!report.excerpt && <Text>{report.excerpt}</Text>}
          {!!uri && <Image accessibilityLabel="Şikâyet edilen fotoğraf" source={{ uri }} style={styles.image} resizeMode="contain" />}
          {report.status === 'pending' && <View style={styles.row}>
            <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => decide(report.id, 'reviewed')}><Text style={styles.action}>İncelendi olarak işaretle</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => decide(report.id, 'dismissed')}><Text style={styles.action}>Şikâyeti reddet</Text></TouchableOpacity>
          </View>}
        </View>;
      })}
      {more && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => run(() => load(rows.length))}><Text style={styles.action}>Daha fazla yükle</Text></TouchableOpacity>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.surface },
  content: { padding: 20, gap: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  title: { fontWeight: '800', fontSize: 25, color: palette.ink },
  heading: { fontWeight: '700', color: palette.ink },
  action: { color: palette.accentPressed, fontWeight: '600', paddingVertical: 10 },
  selected: { textDecorationLine: 'underline' },
  card: { backgroundColor: palette.roseTint, borderRadius: 14, padding: 14, gap: 6 },
  image: { width: '100%', height: 220 },
  error: { color: '#B42318' },
});
