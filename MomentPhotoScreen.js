import React from 'react';
import { Image, View } from 'react-native';
import ContentActions from './ContentActions';
import { photoUrl } from './momentApi';

export default function MomentPhotoScreen({ route, navigation }) {
  return <View style={{ flex: 1, backgroundColor: '#111' }}>
    <Image source={{ uri: photoUrl(route.params.path) }} resizeMode="contain" style={{ width: '100%', flex: 1 }} accessibilityLabel="Paylaşılan fotoğraf" />
    {!!route.params.contentId && <View style={{ backgroundColor: '#FFF8FB', paddingHorizontal: 16 }}>
      <ContentActions kind="moment" contentId={route.params.contentId} userId={route.params.authorId}
        onBlocked={() => navigation.goBack()} />
    </View>}
  </View>;
}
