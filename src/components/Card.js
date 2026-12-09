// A card (cardBuilder.js, card.scss) and a horizontal row of them. Focused, its picture gets
// Jellyfin's blue border (what its TV layout shows on webOS).
import React, {memo} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {cardImage} from '../images';
import {cardLines} from '../format';
import {cardBackgrounds, colors, em, PAD} from '../theme';
import {Icon, T} from './ui';

const MARGIN = 10, BORDER = 5;
// seven posters or four pictures across
export const SHAPES = {portrait: {width: 256, ratio: 1.5}, square: {width: 256, ratio: 1}, backdrop: {width: 440, ratio: 0.5625}};
export function cardSize(shape, width = SHAPES[shape].width) {
  const w = width - 2 * (MARGIN + BORDER);
  return {width, imageWidth: w, imageHeight: Math.round(w * SHAPES[shape].ratio)};
}
const ICONS = {Movie: 'movie', Series: 'tv', Episode: 'tv', Season: 'tv', Person: 'person', Actor: 'person', Director: 'person', Writer: 'person', Producer: 'person', GuestStar: 'person', Composer: 'person', Creator: 'person', BoxSet: 'collections', Playlist: 'queue-music',
  CollectionFolder: 'folder', Genre: 'theaters', Studio: 'theaters'};
const hash = s => [...(s ?? '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

function Indicators({item}) {
  const u = item.UserData;
  if (!u) return null;
  if (u.Played) return <View style={styles.indicator}><Icon name="check" size={1.1} color={colors.onPrimary} /></View>;
  if (u.UnplayedItemCount > 0 && item.Type !== 'BoxSet') {
    return <View style={[styles.indicator, {paddingHorizontal: 8}]}><T size={0.8} bold color={colors.onPrimary}>{u.UnplayedItemCount > 99 ? '99+' : u.UnplayedItemCount}</T></View>;
  }
  return null;
}

export const Card = memo(function Card({item, shape = 'portrait', width, own, lines, onPress, onFocus, preferred, uri: given}) {
  const size = cardSize(shape, width);
  const uri = given !== undefined ? given : cardImage(item, shape, size.imageWidth, size.imageHeight, own);
  const [first, second] = lines ?? cardLines(item);
  const percent = item.IsFolder ? 0 : item.UserData?.PlayedPercentage; // (as Jellyfin: not on shows)
  return (
    <Pressable onPress={() => onPress(item)} onFocus={onFocus ? () => onFocus(item) : undefined} hasTVPreferredFocus={preferred}
      accessibilityLabel={[first, second].filter(Boolean).join(', ')} style={{width: size.width, paddingHorizontal: MARGIN}}>
      {({focused}) => (
        <>
          <View style={[styles.frame, focused && {borderColor: colors.primary, transform: [{scale: 1.04}]}]}>
            <View style={[styles.picture, {width: size.imageWidth, height: size.imageHeight},
              !uri && {backgroundColor: cardBackgrounds[hash(item.Name) % cardBackgrounds.length]}]}>
              {uri ? <Image source={{uri}} style={{width: size.imageWidth, height: size.imageHeight}} resizeMode="cover" /> : <Icon name={ICONS[item.Type] ?? 'folder'} size={4} color="rgba(255,255,255,0.8)" />}
              <Indicators item={item} />
              {percent > 0 && percent < 100 ? (
                <View style={styles.track}><View style={{height: '100%', width: `${percent}%`, backgroundColor: colors.primary}} /></View>
              ) : null}
            </View>
          </View>
          <T numberOfLines={1} size={0.9} color={focused ? colors.white : colors.text} style={styles.line}>{first}</T>
          {second !== undefined ? <T numberOfLines={1} size={0.78} style={styles.line}>{second || ' '}</T> : null}
        </>
      )}
    </Pressable>
  );
});

export function Section({title, children, style}) {
  return (
    <View style={[{marginTop: em(0.6)}, style]}>
      {title ? <T size={1.5} color={colors.text} style={styles.title}>{title}</T> : null}
      {children}
    </View>
  );
}

export function CardRow({title, items, shape, own, lines, onPress, onFocus, preferred, style, width, inset = PAD}) {
  if (!items?.length) return null;
  return (
    <View style={[{marginTop: em(0.6)}, style]}>
      <T size={1.2} bold color={colors.text} style={[styles.title, {marginLeft: inset}]}>{title}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal: inset - MARGIN - BORDER, paddingVertical: 10}}>
        {items.map((it, i) => (
          <Card key={`${it.Id}-${i}`} item={it} shape={shape} own={own} width={width} lines={lines?.(it)} onPress={onPress} onFocus={onFocus} preferred={preferred && i === 0} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {borderWidth: BORDER, borderColor: 'transparent', borderRadius: 17, marginBottom: 8},
  picture: {borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center'},
  line: {paddingHorizontal: BORDER, paddingVertical: 1},
  title: {marginLeft: PAD, marginBottom: 0},
  indicator: {position: 'absolute', top: 6, right: 6, minWidth: em(1.6), height: em(1.6), borderRadius: em(0.8), backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center'},
  track: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, backgroundColor: 'rgba(0,0,0,0.6)'},
});
