// The line under a title: year, length, age rating, stars, when it ends (mediainfo.js)
import React from 'react';
import {View} from 'react-native';
import {airDate, duration, endsAt, years} from '../format';
import {resumeTicks, TICKS} from '../playback';
import {colors, em} from '../theme';
import {Icon, T} from './ui';

export default function MediaInfo({item, ends = true, style}) {
  const parts = [];
  const text = (key, value) => value && parts.push(<T key={key} style={{marginRight: em(1)}}>{value}</T>);
  if (item.Type === 'BoxSet' || item.Type === 'Playlist') text('count', item.ChildCount ? `${item.ChildCount} items` : '');
  text('date', item.Type === 'Episode' ? airDate(item) : item.Type === 'Season' || item.Type === 'Person' ? '' : years(item));
  if (item.RunTimeTicks && item.Type !== 'Series') text('length', duration(item.RunTimeTicks));
  if (item.OfficialRating && item.Type !== 'Season' && item.Type !== 'Episode') {
    parts.push(
      <View key="rating" style={{borderWidth: 1, borderColor: colors.secondary, paddingHorizontal: em(0.35), marginRight: em(1)}}>
        <T size={0.9}>{item.OfficialRating}</T>
      </View>);
  }
  if (item.CommunityRating) {
    parts.push(
      <View key="stars" style={{flexDirection: 'row', alignItems: 'center', marginRight: em(1)}}>
        <Icon name="star" size={1.2} color={colors.star} />
        <T style={{marginLeft: 4}}>{item.CommunityRating.toFixed(1)}</T>
      </View>);
  }
  if (item.CriticRating) text('critic', `${Math.round(item.CriticRating)}%`);
  if (ends && item.RunTimeTicks && item.MediaType === 'Video') text('ends', endsAt((item.RunTimeTicks - resumeTicks(item)) / TICKS));
  if (!parts.length) return null;
  return <View style={[{flexDirection: 'row', alignItems: 'center'}, style]}>{parts}</View>;
}
