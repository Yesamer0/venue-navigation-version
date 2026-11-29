import React, { useCallback, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, TextInput, ActivityIndicator, Alert, Modal, Platform, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import ProfileLink from './ProfileLink';
import ContentActions from './ContentActions';
import { supabase } from './supabase';
import { decodePhoto, friendlyError } from './momentApi';
import { prepareVenuePhoto } from './prepareVenuePhoto';

export default function VenueAccountPhotos({ venue, isOwner, legacyPhotos = [], onDeleteLegacy, onBlockAuthor, onOpenProfile, active = true }) {
  const [photos, setPhotos] = useState([]);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [selected, setSelected] = useState(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(null);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('venue_account_photos').select('*').eq('venue_id', String(venue.id)).order('pinned_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(300);
    if (e) setError('Fotoğraflar yüklenemedi. Yeniden dene.');
    else { setPhotos(data || []); setError(''); }
  }, [venue.id]);
  useFocusEffect(useCallback(() => { if (active) load(); }, [load, active]));
  const pick = async (camera = false) => {
    if (lock.current || !isOwner) return;
    lock.current = true; setBusy(true);
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          throw new Error('Fotoğraf çekmek için Ayarlar’dan kamera izni ver.');
        }
      }
      const options = { mediaTypes: ['images'], quality: 1, exif: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.assets?.[0];
      if (!result.canceled && asset) {
        setSelected(await prepareVenuePhoto(asset));
      }
    } catch (e) { Alert.alert('Fotoğraf seçilemedi', friendlyError(e)); }
    finally { lock.current = false; setBusy(false); }
  };
  const choosePhotoSource = () => {
    if (lock.current || selected || !isOwner) return;
    if (Platform.OS === 'web') {
      pick();
      return;
    }
    Alert.alert('Fotoğraf paylaş', 'Fotoğrafı nereden eklemek istersin?', [
      { text: 'Kamera', onPress: () => pick(true) },
      { text: 'Galeriden seç', onPress: () => pick() },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  };
  const publish = async () => {
    if (lock.current || !selected || !isOwner) return;
    lock.current = true; setBusy(true);
    try {
      const photo = decodePhoto(selected.base64);
      let path = selected.uploadPath;
      if (!path) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Yeniden giriş yapmalısın.');
        path = `${user.id}/${venue.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${photo.extension}`;
        const { error: e } = await supabase.storage.from('venue-account').upload(path, photo.buffer, { contentType: photo.contentType });
        if (e) throw e;
        setSelected({ ...selected, uploadPath: path });
      }
      const { error: e } = await supabase.rpc('publish_venue_account_photo', { p_venue_id: String(venue.id), p_path: path, p_caption: caption.trim() });
      if (e) throw e;
      setSelected(null); setCaption(''); await load();
    } catch (e) { Alert.alert('Paylaşılamadı', e.message); }
    finally { lock.current = false; setBusy(false); }
  };
  const pin = async (photo) => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      const { error: e } = await supabase.rpc('set_account_photo_pinned', { p_photo_id: photo.id, p_pinned: !photo.pinned_at });
      if (e) throw e;
      await load();
    } catch (e) { Alert.alert('Sabitleme yapılamadı', e.message); }
    finally { lock.current = false; setBusy(false); }
  };
  const remove = (photo) => Alert.alert('Fotoğraf silinsin mi?', 'Bu fotoğraf mekandan ve paylaşanın profilinden kaldırılacak.', [
    { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: async () => {
      if (lock.current) return;
      lock.current = true; setBusy(true);
      try {
        const { error: e } = await supabase.from('venue_account_photos').delete().eq('id', photo.id);
        if (e) throw e;
        const { error: storageError } = await supabase.storage.from('venue-account').remove([photo.storage_path]);
        await load();
        if (storageError) Alert.alert('Fotoğraf kaldırıldı', 'Dosya temizliği tamamlanamadı.');
      } catch (e) { Alert.alert('Silinemedi', e.message); }
      finally { lock.current = false; setBusy(false); }
    } },
  ]);
  const all = [...photos.map(p => ({ ...p, image_url: supabase.storage.from('venue-account').getPublicUrl(p.storage_path).data.publicUrl })), ...legacyPhotos.map(p => ({ ...p, legacy: true }))].sort((a, b) => Number(!!b.pinned_at) - Number(!!a.pinned_at) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const authorId = photo => photo?.user_id || (photo?.legacy ? venue.owner_id : null);
  const authorLabel = photo => photo?.username ? `@${photo.username.replace(/^@/, '')}` : 'Mekân sahibi';
  return <View style={{ paddingHorizontal: 20 }}>
    <Text style={{ fontSize: 19, fontWeight: '700', marginBottom: 12 }}>Mekanın Fotoğrafları</Text>
    <TouchableOpacity onPress={load} accessibilityLabel="Fotoğrafları yenile"><Text style={{ color: '#9B1B4D', paddingVertical: 8 }}>Yenile</Text></TouchableOpacity>
    {isOwner && <Text style={{ color: '#777', marginVertical: 8 }}>Kendi fotoğraflarından en fazla 3 tanesini sabitleyebilirsin. Gezgin fotoğraflarını yalnızca paylaşan gezgin silebilir.</Text>}
    {isOwner && <TouchableOpacity disabled={busy || !!selected} onPress={choosePhotoSource}><Text style={{ color: '#AD285D', paddingVertical: 12 }}>+ Fotoğraf paylaş</Text></TouchableOpacity>}
    {selected && <View>
      <Image source={{ uri: selected.uri }} style={{ width: '100%', height: 220, borderRadius: 12 }} />
      <TextInput accessibilityLabel="Fotoğraf açıklaması" placeholder="Bir açıklama yaz…" maxLength={500} value={caption} onChangeText={setCaption} editable={!busy} style={{ padding: 12 }} />
      <TouchableOpacity disabled={busy} onPress={publish}><Text style={{ padding: 12, color: '#AD285D' }}>Paylaş</Text></TouchableOpacity>
      <TouchableOpacity disabled={busy} onPress={() => { setSelected(null); setCaption(''); }}><Text style={{ padding: 12 }}>Vazgeç</Text></TouchableOpacity>
    </View>}
    {busy && <ActivityIndicator color="#DB7093" />}
    {!!error && <TouchableOpacity onPress={load}><Text>{error}</Text></TouchableOpacity>}
    {!all.length && !error && <Text style={{ color: '#888', paddingVertical: 24 }}>Mekan henüz fotoğraf paylaşmadı.</Text>}
    <View onLayout={event => setGalleryWidth(event.nativeEvent.layout.width)}>
      {all.length > 1 && <Text style={{ color: '#777', marginBottom: 8 }}>Diğer fotoğraflar için yana kaydır →</Text>}
      {galleryWidth > 0 && <ScrollView horizontal pagingEnabled directionalLockEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false}>
      {all.map(photo => <View key={`${photo.legacy ? 'legacy' : 'new'}-${photo.id}`} style={{ width: galleryWidth, padding: 4, borderWidth: 2, borderColor: '#2563EB', borderRadius: 14 }}>
        <TouchableOpacity accessibilityLabel={photo.caption || 'Mekan fotoğrafını aç'} onPress={() => setOpened(photo)}><Image source={{ uri: photo.image_url }} style={{ width: '100%', aspectRatio: 1 }} />
        </TouchableOpacity>
        <ProfileLink userId={authorId(photo)} label={authorLabel(photo)} onOpen={onOpenProfile}
          style={{ color: '#9B1B4D', fontSize: 12, fontWeight: '600', paddingVertical: 8 }} />
        {isOwner && !photo.legacy && <TouchableOpacity disabled={busy} onPress={() => pin(photo)} style={{ paddingVertical: 8 }}><Text style={{ color: '#9B1B4D', fontSize: 12 }}>{photo.pinned_at ? '📌 Sabitlemeyi kaldır' : 'Sabitle'}</Text></TouchableOpacity>}
        {!isOwner && photo.pinned_at && <Text style={{ color: '#9B1B4D', fontSize: 12 }}>📌 Sabit</Text>}
        {isOwner && <TouchableOpacity disabled={busy} accessibilityLabel="Fotoğrafı sil" onPress={() => photo.legacy ? onDeleteLegacy(photo.id) : remove(photo)} style={{ position: 'absolute', right: 6, top: 6, backgroundColor: '#222', padding: 7, borderRadius: 16 }}><Text style={{ color: '#fff' }}>✕</Text></TouchableOpacity>}
      </View>)}
      </ScrollView>}
    </View>
    <Modal visible={!!opened} transparent animationType="fade" onRequestClose={() => setOpened(null)}>
      <View style={{ flex: 1, backgroundColor: '#111', justifyContent: 'center', padding: 20 }}>
        <TouchableOpacity accessibilityLabel="Fotoğrafı kapat" onPress={() => setOpened(null)}><Text style={{ color: '#fff', padding: 20 }}>Kapat ✕</Text></TouchableOpacity>
        {opened && <Image source={{ uri: opened.image_url }} style={{ width: '100%', height: '65%' }} resizeMode="contain" />}
        {opened && <ProfileLink userId={authorId(opened)} label={authorLabel(opened)} onOpen={userId => {
          setOpened(null);
          onOpenProfile(userId);
        }} style={{ color: '#fff', fontWeight: '700', padding: 12 }} />}
        <Text style={{ color: '#fff', padding: 12 }}>{opened?.caption}</Text>
        {opened && <View style={{ backgroundColor: '#FFF8FB', paddingHorizontal: 12, borderRadius: 12 }}>
          <ContentActions kind={opened.legacy ? 'venue_photo' : 'account_photo'} contentId={opened.id}
            userId={authorId(opened)} onBlocked={() => {
              setOpened(null);
              onBlockAuthor?.();
              load();
            }} />
        </View>}
      </View>
    </Modal>
  </View>;
}
