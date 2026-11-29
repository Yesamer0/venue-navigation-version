import React from 'react';
import { Text } from 'react-native';

export default function ProfileLink({ userId, label, onOpen, style }) {
  const onPress = userId && onOpen ? () => onOpen(userId) : undefined;
  return <Text style={style} numberOfLines={1} onPress={onPress}
    accessibilityRole={onPress ? 'link' : undefined}
    accessibilityLabel={onPress ? `${label} profilini aç` : undefined}>{label}</Text>;
}
