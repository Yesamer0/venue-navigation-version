import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from './supabase';
import { useAuth } from './AuthProvider';
import { palette } from './theme';

export const reportReasons = {
  spam: 'Spam veya reklam',
  abuse: 'Taciz veya uygunsuz içerik',
  other: 'Diğer',
};

export default function ContentActions({ kind, contentId, userId, isMine, onBlocked }) {
  const { session } = useAuth();
  const viewer = session?.user?.id;
  const [choosingReason, setChoosingReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const locked = useRef(false);
  if (!viewer || isMine || viewer === userId || (!contentId && !userId)) return null;

  const submit = async reason => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const { error } = await supabase.rpc('report_venue_content', {
        p_kind: kind, p_content_id: String(contentId), p_reason: reason,
      });
      if (error) throw error;
      setChoosingReason(false);
      setFeedback('Şikâyetin yöneticiye iletildi.');
    } catch (error) {
      setFeedback(error.message || 'Şikâyet gönderilemedi. Yeniden dene.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const confirmBlock = () => Alert.alert('Kullanıcıyı engelle', 'Bu hesabın normal mesajları, yorumları ve fotoğraf paylaşımları sana gösterilmez. Profilinden engeli kaldırabilirsin.', [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Engelle', style: 'destructive', onPress: async () => {
      if (locked.current) return;
      locked.current = true;
      setBusy(true);
      try {
        const { error } = await supabase.rpc('set_venue_user_block', { p_target: userId, p_blocked: true });
        if (error) throw error;
        onBlocked?.();
      } catch (error) {
        setFeedback(error.message || 'Kullanıcı engellenemedi.');
      } finally {
        locked.current = false;
        setBusy(false);
      }
    } },
  ]);

  return <View>
    <View style={styles.row}>
      {contentId != null && <TouchableOpacity accessibilityRole="button" disabled={busy}
        accessibilityState={{ expanded: choosingReason }}
        onPress={() => { setChoosingReason(value => !value); setFeedback(''); }}>
        <Text style={styles.action}>{choosingReason ? 'Vazgeç' : 'Şikâyet et'}</Text>
      </TouchableOpacity>}
      {!!userId && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={confirmBlock}>
        <Text style={styles.action}>Engelle</Text>
      </TouchableOpacity>}
    </View>
    {choosingReason && Object.entries(reportReasons).map(([reason, label]) =>
      <TouchableOpacity key={reason} accessibilityRole="button" disabled={busy} onPress={() => submit(reason)}>
        <Text style={styles.action}>{label}</Text>
      </TouchableOpacity>
    )}
    {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  action: { color: palette.accentPressed, fontWeight: '600', paddingVertical: 10 },
  feedback: { color: palette.ink, paddingVertical: 6 },
});
