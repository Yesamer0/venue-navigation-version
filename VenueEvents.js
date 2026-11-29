import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import { palette } from './theme';

const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short',
});
export const formatEventTime = value => dateFormat.format(new Date(value));
const statusLabels = { pending: 'Onay bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi' };

const fields = [
  { key: 'title', label: 'Etkinlik adı', maxLength: 80 },
  { key: 'description', label: 'Etkinlik açıklaması', maxLength: 600, multiline: true },
  { key: 'date', label: 'Tarih (GG.AA.YYYY)', maxLength: 10, keyboardType: 'numbers-and-punctuation', placeholder: 'GG.AA.YYYY' },
  { key: 'time', label: 'Saat (SS:DD)', maxLength: 5, keyboardType: 'numbers-and-punctuation', placeholder: 'SS:DD' },
];

function Button({ children, onPress, disabled }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}>
    <Text style={[styles.action, disabled && styles.disabled]}>{children}</Text>
  </TouchableOpacity>;
}

export default function VenueEvents({ venueId, manage = false, isOwner, onRestrictedAction, featuredEvent, onFeaturedLayout }) {
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [confirmCancel, setConfirmCancel] = useState(null);
  const [applicants, setApplicants] = useState(null);
  const lock = useRef(false);
  const revision = useRef(0);

  const load = useCallback(async () => {
    const version = ++revision.current;
    const { data, error: failure } = await supabase.rpc('list_venue_events_with_status', { p_venue_id: venueId, p_manage: manage });
    if (version !== revision.current) return;
    if (failure) throw failure;
    setEvents(data || []);
  }, [venueId, manage]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setError('');
    const refresh = () => load().catch(failure => { if (active) setError(failure.message || 'Etkinlikler yüklenemedi.'); });
    void refresh();
    const timer = manage ? null : setInterval(refresh, 30_000);
    return () => { active = false; revision.current++; if (timer !== null) clearInterval(timer); };
  }, [load, manage]));

  const run = async action => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(failure.message || 'İşlem tamamlanamadı.'); }
    finally { lock.current = false; setBusy(false); }
  };

  const rpc = async (name, args) => {
    const { data, error: failure } = await supabase.rpc(name, args);
    if (failure) throw failure;
    return data;
  };

  const publish = () => run(async () => {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(draft.date?.trim());
    const time = draft.time?.trim() || '';
    if (!match || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Tarihi GG.AA.YYYY, saati SS:DD biçiminde gir.');
    const [, day, month, year] = match;
    const date = [year, month, day].join('-');
    const checkedDate = new Date(date + 'T00:00:00Z');
    if (Number.isNaN(checkedDate.getTime()) || checkedDate.toISOString().slice(0, 10) !== date) throw new Error('Geçerli bir etkinlik tarihi gir.');
    if (!draft.title?.trim() || !draft.description?.trim()) throw new Error('Etkinlik adını ve açıklamasını yaz.');
    await rpc('publish_venue_event', { p_venue_id: venueId, p_title: draft.title.trim(),
      p_description: draft.description.trim(), p_date: date, p_time: time });
    setDraft({});
    setEditing(false);
    await load();
  });

  const cancel = event => run(async () => {
    await rpc('cancel_venue_event', { p_event_id: event.id });
    setConfirmCancel(null);
    setEvents(rows => rows.map(row => row.id === event.id ? { ...row, cancelled: true } : row));
    await load();
  });

  const apply = event => run(async () => {
    await rpc('set_venue_event_application', { p_event_id: event.id, p_apply: !event.applied });
    setEvents(rows => rows.map(row => row.id === event.id
      ? { ...row, applied: !event.applied, application_status: event.applied ? null : 'pending' } : row));
    await load();
  });

  const showApplicants = (eventId, append = false) => run(async () => {
    if (!append && applicants?.eventId === eventId) {
      setApplicants(null);
      return;
    }
    const offset = append ? applicants.offset : 0;
    const rows = await rpc('list_venue_event_applicants_with_status', { p_event_id: eventId, p_offset: offset });
    const previous = append ? applicants.rows : [];
    setApplicants({ eventId, rows: [...previous, ...rows.filter(row => !previous.some(old => old.user_id === row.user_id))],
      offset: offset + rows.length, more: rows.length === 30 });
  });

  const decide = (eventId, userId, status) => run(async () => {
    const result = await rpc('decide_venue_event_application', {
      p_event_id: eventId, p_user_id: userId, p_status: status,
    });
    setApplicants(current => current?.eventId === eventId ? {
      ...current, rows: current.rows.map(row => row.user_id === userId ? { ...row, status: result } : row),
    } : current);
  });

  if (!manage && !events.length && !error) return null;
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>Etkinlikler</Text>
    {manage && <Button disabled={busy} onPress={() => setEditing(value => !value)}>{editing ? 'Formu kapat' : 'Etkinlik oluştur'}</Button>}
    {editing && <View style={styles.card}>
      {fields.map(({ key, label, ...props }) => <View key={key} style={styles.field}>
        <Text style={styles.label}>{label}</Text>
        <TextInput {...props} accessibilityLabel={label} editable={!busy} value={draft[key] || ''}
          onChangeText={value => setDraft(current => ({ ...current, [key]: value }))} style={styles.input} />
      </View>)}
      <Text style={styles.date}>Saat, Türkiye saatine göre kaydedilir.</Text>
      <Button onPress={publish} disabled={busy}>Etkinliği yayımla</Button>
    </View>}
    {!!error && <View>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Button disabled={busy} onPress={() => run(load)}>Etkinlikleri yenile</Button>
    </View>}
    {busy && <ActivityIndicator color={palette.accent} />}
    {events.map(event => <View key={event.id} style={[styles.card, event.id === featuredEvent && styles.featured]}
      onLayout={event.id === featuredEvent ? onFeaturedLayout : undefined}>
      <Text style={styles.title}>{event.title}</Text>
      <Text style={styles.date}>{formatEventTime(event.starts_at)}{event.cancelled ? ' · İptal edildi' : ''}</Text>
      <Text style={styles.description}>{event.description}</Text>
      {manage ? <>
        <Button disabled={busy} onPress={() => showApplicants(event.id)}>{applicants?.eventId === event.id ? 'Başvuruları kapat' : 'Başvuruları gör'}</Button>
        {applicants?.eventId === event.id && <>
          {applicants.rows.length === 0 && <Text style={styles.date}>Henüz başvuru yok.</Text>}
          {applicants.rows.map(person => <View key={person.user_id} style={styles.applicant}>
            <Text style={styles.description}>@{person.username} · {statusLabels[person.status]}</Text>
            {person.status === 'pending' && !event.cancelled && new Date(event.starts_at).getTime() > Date.now() &&
              <View style={styles.actions}>
                <Button disabled={busy} onPress={() => decide(event.id, person.user_id, 'approved')}>Onayla</Button>
                <Button disabled={busy} onPress={() => decide(event.id, person.user_id, 'rejected')}>Reddet</Button>
              </View>}
          </View>)}
          {applicants.more && <Button disabled={busy} onPress={() => showApplicants(event.id, true)}>Daha fazla başvuru</Button>}
        </>}
        {!event.cancelled && new Date(event.starts_at).getTime() > Date.now() &&
          <Button disabled={busy} onPress={() => setConfirmCancel(event.id)}>Etkinliği iptal et</Button>}
        {confirmCancel === event.id && <>
          <Text style={styles.description}>Etkinlik Keşfet’ten kalkacak ve yeni başvuru alınmayacak.</Text>
          <Button disabled={busy} onPress={() => cancel(event)}>İptali onayla</Button>
          <Button disabled={busy} onPress={() => setConfirmCancel(null)}>Vazgeç</Button>
        </>}
      </> : !isOwner && <>
        {event.applied && <Text accessibilityLiveRegion="polite" style={styles.label}>
          {event.application_status === 'approved' ? 'Başvurun onaylandı' :
            event.application_status === 'rejected' ? 'Başvurun reddedildi' : 'Başvurun alındı · Onay bekliyor'}
        </Text>}
        {(event.applied || !event.cancelled) && <Button disabled={busy} onPress={onRestrictedAction || (() => apply(event))}>
          {event.applied ? 'Başvuruyu geri çek' : 'Etkinliğe başvur'}
        </Button>}
      </>}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 10, paddingVertical: 12 },
  card: { gap: 7, borderRadius: 14, padding: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  featured: { backgroundColor: palette.roseTint },
  applicant: { paddingTop: 8, borderTopWidth: 1, borderTopColor: palette.border },
  actions: { flexDirection: 'row', gap: 20 },
  field: { gap: 5 },
  heading: { fontSize: 19, fontWeight: '800', color: palette.ink },
  title: { fontSize: 16, fontWeight: '800', color: palette.ink },
  description: { color: palette.ink, lineHeight: 20 },
  date: { color: palette.muted, fontSize: 13 },
  label: { color: palette.accentPressed, fontWeight: '700' },
  input: { minHeight: 44, padding: 9, borderRadius: 8, borderWidth: 1, borderColor: palette.border, color: palette.ink },
  action: { alignSelf: 'flex-start', paddingVertical: 10, color: palette.accentPressed, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  error: { color: '#B42318' },
});
