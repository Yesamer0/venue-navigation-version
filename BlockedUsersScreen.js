import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import { palette } from './theme';

export default function BlockedUsersScreen() {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    setError('');
    const { data, error: failure } = await supabase.rpc('list_venue_user_blocks');
    setUsers(data || []);
    if (failure) setError(failure.message);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const unblock = async userId => {
    setRemoving(userId);
    setError('');
    try {
      const { error: failure } = await supabase.rpc('set_venue_user_block', { p_target: userId, p_blocked: false });
      if (failure) throw failure;
      setUsers(current => current.filter(user => user.user_id !== userId));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRemoving(null);
    }
  };

  return <ScrollView style={{ backgroundColor: palette.surface }} contentContainerStyle={{ padding: 20, gap: 12 }}>
    {users === null && <ActivityIndicator color={palette.accent} />}
    {!!error && <>
      <Text accessibilityRole="alert">{error}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={load}><Text style={{ color: palette.accentPressed }}>Yeniden dene</Text></TouchableOpacity>
    </>}
    {!error && users?.length === 0 && <Text>Engellediğin kullanıcı yok.</Text>}
    {users?.map(user => <View key={user.user_id} style={{ backgroundColor: palette.roseTint, padding: 16, borderRadius: 12, gap: 8 }}>
      <Text style={{ fontWeight: '700' }}>@{user.username}</Text>
      <TouchableOpacity accessibilityRole="button" disabled={removing !== null} onPress={() => unblock(user.user_id)}>
        <Text style={{ color: palette.accentPressed, paddingVertical: 6 }}>{removing === user.user_id ? 'Kaldırılıyor…' : 'Engeli kaldır'}</Text>
      </TouchableOpacity>
    </View>)}
  </ScrollView>;
}
