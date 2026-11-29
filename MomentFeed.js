import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ContentActions from './ContentActions';
import { supabase } from './supabase';
import ProfileLink from './ProfileLink';
import MomentComments from './MomentComments';
import { friendlyError, PAGE_SIZE, PHOTO_BUCKET, photoUrl } from './momentApi';

export default function MomentFeed({ venueId = null, userId = null, navigation, refreshKey = 0, layout = 'list', isVenueOwner = false, onRestrictedAction }) {
  const [posts, setPosts] = useState([]);
  const [openedId, setOpenedId] = useState(null);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState({});
  const generation = useRef(0);
  const busy = useRef(new Set());
  const fetching = useRef(false);

  const load = useCallback(async (append = false) => {
    if (append && fetching.current) return;
    const version = append ? generation.current : ++generation.current;
    fetching.current = true;
    setLoading(true); setError('');
    try {
      const { data, error: queryError } = await supabase.rpc('list_venue_moments', {
        p_venue_id: venueId == null ? null : String(venueId), p_user_id: userId,
        p_offset: append ? posts.filter(p => p.kind !== 'account').length : 0, p_limit: PAGE_SIZE,
      });
      if (queryError) throw queryError;
      let official = [];
      if (venueId != null && layout === 'grid') {
        const result = await supabase.from('venue_account_photos').select('id,user_id,storage_path,caption,created_at,pinned_at').eq('venue_id', String(venueId)).order('created_at', { ascending: false }).limit(300);
        if (result.error) throw result.error;
        official = (result.data || []).map(post => ({ ...post, kind: 'account', username: 'Mekân sahibi' }));
      }
      if (version !== generation.current) return;
      setPosts(previous => {
        const visitors = append ? [...previous.filter(p => p.kind !== 'account'), ...(data || []).filter(p => !previous.some(old => old.id === p.id))] : data || [];
        return [...official, ...visitors].sort((a, b) => Number(!!b.pinned_at) - Number(!!a.pinned_at) || new Date(b.created_at) - new Date(a.created_at));
      });
      setMore((data || []).length === PAGE_SIZE);
    } catch (e) {
      if (version === generation.current) setError(friendlyError(e));
    } finally {
      if (version === generation.current) { setLoading(false); fetching.current = false; }
    }
  }, [venueId, userId, posts.length, layout]);

  const loadRef = useRef(load);
  loadRef.current = load;

  // Only filter/publication changes should reload; pagination must not reset the feed.
  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(() => loadRef.current(), 30000);
    return () => { clearInterval(timer); generation.current += 1; fetching.current = false; };
  }, [venueId, userId, refreshKey]));

  const like = async (post) => {
    if (busy.current.has(post.id)) return;
    busy.current.add(post.id); setPending((p) => ({ ...p, [post.id]: true }));
    try {
      const { data, error: likeError } = await supabase.rpc('set_venue_moment_like', {
        p_moment_id: post.id, p_liked: !post.liked_by_me,
      });
      if (likeError) throw likeError;
      setPosts((previous) => previous.map((p) => p.id === post.id ? { ...p, ...data[0] } : p));
    } catch (e) { Alert.alert('Beğeni kaydedilemedi', friendlyError(e)); }
    finally { busy.current.delete(post.id); setPending((p) => ({ ...p, [post.id]: false })); }
  };

  const remove = async (post) => {
    if (busy.current.has(post.id)) return;
    busy.current.add(post.id); setPending((p) => ({ ...p, [post.id]: true }));
    try {
      const { error: deleteError } = await supabase.rpc('delete_venue_moment', { p_moment_id: post.id });
      if (deleteError) throw deleteError;
      setPosts(previous => previous.filter(p => p.id !== post.id));
      // The server queue retries file cleanup if the device loses its connection.
      try { await supabase.storage.from(PHOTO_BUCKET).remove([post.storage_path]); } catch (_) { /* queued on the server */ }
    } catch (e) { Alert.alert('Silinemedi', friendlyError(e)); }
    finally { busy.current.delete(post.id); setPending((p) => ({ ...p, [post.id]: false })); }
  };

  const pin = async post => {
    if (busy.current.has(post.id)) return;
    busy.current.add(post.id);
    try {
      const { error } = await supabase.rpc('set_account_photo_pinned', { p_photo_id: post.id, p_pinned: !post.pinned_at });
      if (error) throw error;
      await load();
    } catch (e) { Alert.alert('Sabitleme yapılamadı', friendlyError(e)); }
    finally { busy.current.delete(post.id); }
  };

  const openProfile = onRestrictedAction || (authorId => {
    if (authorId === userId) return;
    setOpenedId(null);
    navigation.push('PublicProfile', { userId: authorId });
  });
  const renderPost = post => <View key={post.id} style={[s.card, post.kind === 'account' && s.ownerCard]}>
      <View style={s.row}>
        <ProfileLink userId={post.user_id === userId ? null : post.user_id}
          label={post.kind === 'account' ? 'Mekân sahibi' : `@${post.username || 'Gezgin'}`}
          onOpen={openProfile} style={[s.username, post.kind === 'account' && { color: '#2563EB' }]} />
        <Text style={s.date}>{new Date(post.created_at).toLocaleDateString('tr-TR')}</Text>
      </View>
      <TouchableOpacity onPress={() => { if (post.kind !== 'account') { setOpenedId(null); navigation.navigate('MomentPhoto', { path: post.storage_path, contentId: post.id, authorId: post.user_id }); } }} accessibilityRole="button" accessibilityLabel="Fotoğrafı büyüt">
        <Image source={{ uri: post.kind === 'account' ? supabase.storage.from('venue-account').getPublicUrl(post.storage_path).data.publicUrl : photoUrl(post.storage_path) }} style={s.photo} resizeMode="cover" accessibilityLabel={post.caption || 'Mekân fotoğrafı'} />
      </TouchableOpacity>
      <ContentActions kind={post.kind === 'account' ? 'account_photo' : 'moment'} contentId={post.id}
        userId={post.user_id} isMine={post.is_mine} onBlocked={() => {
          setOpenedId(null);
          setPosts(current => current.filter(row => row.user_id !== post.user_id));
          loadRef.current();
        }} />
      {post.venue_name ? <Text style={s.venue}>📍 {post.venue_name}</Text> : null}
      {post.caption ? <Text style={s.caption}>{post.caption}</Text> : null}
      {post.kind === 'account' ? <View><Text style={s.ownerLabel}>{post.pinned_at ? '📌 Sabit · ' : ''}Mekân sahibinin paylaşımı</Text>{isVenueOwner && <TouchableOpacity accessibilityRole="button" onPress={() => pin(post)}><Text style={s.link}>{post.pinned_at ? 'Sabitlemeyi kaldır' : '📌 Sabitle (en fazla 3)'}</Text></TouchableOpacity>}</View> : <>
      <View style={s.row}>
        <TouchableOpacity disabled={pending[post.id]} onPress={onRestrictedAction || (() => like(post))} accessibilityRole="button" accessibilityState={{ selected: post.liked_by_me, disabled: !!pending[post.id] }} accessibilityLabel={post.liked_by_me ? 'Beğeniyi kaldır' : 'Fotoğrafı beğen'}>
          <Text style={s.like}>{post.liked_by_me ? '♥' : '♡'} {post.like_count} beğeni</Text>
        </TouchableOpacity>
        {!onRestrictedAction && post.is_mine ? <TouchableOpacity disabled={pending[post.id]} onPress={() => Alert.alert('Fotoğrafı sil', 'Bu fotoğraf profilinden ve mekanın fotoğraflarından, yorumları ve beğenileriyle birlikte silinsin mi?', [
          { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: () => remove(post) },
        ])}><Text style={s.muted}>Fotoğrafımı sil</Text></TouchableOpacity> : null}
      </View>
      <MomentComments momentId={post.id} onRestrictedAction={onRestrictedAction} onOpenProfile={openProfile} />
      </>}
    </View>;

  const openedPost = posts.find(post => post.id === openedId);
  return <View style={s.feed}>
    <View style={s.row}>
      <Text style={s.heading}>Paylaşılan fotoğraflar</Text>
      <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => load()}><Text style={s.link}>Yenile</Text></TouchableOpacity>
    </View>
    {error ? <View accessibilityRole="alert"><Text style={s.error}>{error}</Text><TouchableOpacity onPress={() => load()}><Text style={s.link}>Tekrar dene</Text></TouchableOpacity></View> : null}
    {!loading && !error && !posts.length ? <Text style={s.muted}>Henüz fotoğraf paylaşılmamış.</Text> : null}
    {layout === 'grid' ? <View style={s.grid}>
      {posts.map(post => <TouchableOpacity key={post.id} style={[s.tile, post.kind === 'account' ? s.ownerTile : s.visitorTile]} onPress={() => setOpenedId(post.id)} accessibilityRole="button" accessibilityLabel={`${post.username || 'Gezgin'} fotoğrafını aç`}>
        <Image source={{ uri: post.kind === 'account' ? supabase.storage.from('venue-account').getPublicUrl(post.storage_path).data.publicUrl : photoUrl(post.storage_path) }} style={s.tilePhoto} resizeMode="cover" />
        {post.pinned_at && <Text style={s.pinBadge}>📌</Text>}
      </TouchableOpacity>)}
    </View> : layout === 'gallery' ? <View onLayout={event => setGalleryWidth(event.nativeEvent.layout.width)}>
      {posts.length > 1 && <Text style={s.muted}>Diğer fotoğraflar için yana kaydır →</Text>}
      {galleryWidth > 0 && <ScrollView horizontal pagingEnabled directionalLockEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {posts.map(post => <View key={post.id} style={{ width: galleryWidth }}>{renderPost(post)}</View>)}
      </ScrollView>}
    </View> : posts.map(renderPost)}
    {openedPost && <Modal visible animationType="slide" onRequestClose={() => setOpenedId(null)}>
      <SafeAreaView style={s.modal}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fotoğraf detayını kapat" onPress={() => setOpenedId(null)} style={s.close}><Text style={s.link}>Kapat ✕</Text></TouchableOpacity>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16 }}>{renderPost(openedPost)}</ScrollView>
      </KeyboardAvoidingView></SafeAreaView>
    </Modal>}
    {loading ? <ActivityIndicator color="#C2185B" style={{ margin: 16 }} /> : null}
    {more && !loading ? <TouchableOpacity style={s.more} onPress={() => load(true)}><Text style={s.link}>Daha fazla göster</Text></TouchableOpacity> : null}
  </View>;
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -1 },
  tile: { width: '33.333333%', padding: 1 }, tilePhoto: { width: '100%', aspectRatio: 1, backgroundColor: '#FFEAF2' },
  ownerCard: { borderColor: '#2563EB', borderWidth: 2 }, ownerTile: { borderColor: '#2563EB', borderWidth: 2 }, visitorTile: { borderColor: '#E78CB2', borderWidth: 2 },
  ownerLabel: { color: '#2563EB', fontWeight: '700', paddingVertical: 8 }, pinBadge: { position: 'absolute', top: 4, right: 4, backgroundColor: '#fff', borderRadius: 10, padding: 3 },
  modal: { flex: 1, backgroundColor: '#FFF9FC' }, close: { alignSelf: 'flex-end', paddingHorizontal: 20, minHeight: 44, justifyContent: 'center' },
  feed: { padding: 16 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
  heading: { color: '#9B1B4D', fontSize: 17, fontWeight: '700', flexShrink: 1 }, link: { color: '#C2185B', fontWeight: '600', paddingVertical: 8 },
  muted: { color: '#777', paddingVertical: 8 }, error: { color: '#B42318', paddingVertical: 10 },
  card: { backgroundColor: '#fff', borderColor: '#F4D0DF', borderWidth: 1, borderRadius: 18, padding: 12, marginBottom: 16 },
  username: { color: '#C2185B', fontWeight: '700', fontSize: 15, maxWidth: 220 }, date: { color: '#888', fontSize: 11 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: '#FFEAF2' }, venue: { color: '#9B1B4D', marginTop: 12, fontSize: 13 },
  caption: { color: '#333', lineHeight: 22, marginVertical: 10 }, like: { color: '#C2185B', fontWeight: '600', paddingVertical: 10 },
  more: { alignItems: 'center', padding: 8 },
});
