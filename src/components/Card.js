// A card (cardBuilder.js) and a horizontal row of them. The picture fills a rounded card; the
// focused one gets the focus ring and grows a little; its name brightens.
import React, {memo} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {blurhashUri} from '../blurhash';
import {cardBlurHash, cardImage} from '../images';
import {cardLines} from '../format';
import {useStore} from '../storage';
import {cardBackgrounds, colors, em, FOCUS, PAD} from '../theme';
import {Icon, Progress, T} from './ui';

const GAP = 16; // either side of a card
// seven posters or four pictures across
export const SHAPES = {portrait: {width: 252, ratio: 1.5}, square: {width: 252, ratio: 1}, backdrop: {width: 444, ratio: 0.5625}};
export function cardSize(shape, width = SHAPES[shape].width) {
  const w = width - 2 * GAP;
  return {width, imageWidth: w, imageHeight: Math.round(w * SHAPES[shape].ratio)};
}
const ICONS = {Movie: 'movie', Series: 'tv', Episode: 'tv', Season: 'tv', Person: 'person', Actor: 'person', Director: 'person', Writer: 'person', Producer: 'person', GuestStar: 'person', Composer: 'person', Creator: 'person', BoxSet: 'collections', Playlist: 'queue-music',
  CollectionFolder: 'folder', Genre: 'theaters', Studio: 'theaters', TvChannel: 'live-tv'};
const hash = s => [...(s ?? '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

function Indicators({item}) {
  const show = useStore().settings.watchedIndicators;
  const u = item.UserData;
  if (!u || !show) return null;
  if (u.Played) return <View style={styles.indicator}><Icon name="check" size={1} color={colors.onPrimary} /></View>;
  if (u.UnplayedItemCount > 0 && item.Type !== 'BoxSet') {
    return <View style={[styles.indicator, {paddingHorizontal: 9}]}><T size={0.74} weight={800} color={colors.onPrimary}>{u.UnplayedItemCount > 99 ? '99+' : u.UnplayedItemCount}</T></View>;
  }
  return null;
}

export const Card = memo(function Card({item, shape = 'portrait', width, own, lines, onPress, onFocus, preferred, round, uri: given}) {
  const size = cardSize(shape, width);
  const uri = given !== undefined ? given : cardImage(item, shape, size.imageWidth, size.imageHeight, own);
  const blurHashes = useStore().settings.blurHashes;
  const placeholder = uri && given === undefined && blurHashes ? blurhashUri(cardBlurHash(item, shape, own)) : null;
  const [first, second] = lines ?? cardLines(item);
  const percent = item.IsFolder ? 0 : item.UserData?.PlayedPercentage; // (as Jellyfin: not on shows)
  const radius = round ? size.imageWidth / 2 : shape === 'backdrop' ? 20 : 18; // round: people's faces, on square cards
  return (
    <Pressable onPress={() => onPress(item)} onFocus={onFocus ? () => onFocus(item) : undefined} hasTVPreferredFocus={preferred}
      accessibilityLabel={[first, second].filter(Boolean).join(', ')} style={{width: size.width, paddingHorizontal: GAP}}>
      {({focused}) => (
        <>
          <View style={[styles.picture, {width: size.imageWidth, height: size.imageHeight, borderRadius: radius},
            !uri && {backgroundColor: cardBackgrounds[hash(item.Name) % cardBackgrounds.length]}, focused && FOCUS]}>
            <View style={[StyleSheet.absoluteFill, {borderRadius: radius, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'}]}>
              {placeholder ? <Image source={{uri: placeholder}} style={StyleSheet.absoluteFill} resizeMode="stretch" /> : null}
              {uri ? <Image source={{uri}} style={{width: size.imageWidth, height: size.imageHeight}} resizeMode="cover" /> : <Icon name={ICONS[item.Type] ?? 'folder'} size={3.5} color="rgba(255,255,255,0.8)" />}
              {percent > 0 && percent < 100 ? <View style={styles.shade} /> : null}
            </View>
            <Indicators item={item} />
            {percent > 0 && percent < 100 ? <Progress percent={percent} style={styles.track} /> : null}
          </View>
          <T numberOfLines={1} size={0.84} weight={700} color={focused ? colors.white : 'rgba(255,255,255,0.78)'} style={[styles.line, {marginTop: 14}, focused && styles.below]}>{first}</T>
          {second !== undefined ? <T numberOfLines={1} size={0.72} color="rgba(255,255,255,0.5)" style={[styles.line, focused && styles.below]}>{second || ' '}</T> : null}
        </>
      )}
    </Pressable>
  );
});

export function Section({title, children, style}) {
  return (
    <View style={[{marginTop: em(0.6)}, style]}>
      {title ? <T size={1.1} weight={800} color={colors.white} style={styles.title}>{title}</T> : null}
      {children}
    </View>
  );
}

export function CardRow({title, count, items, shape, own, lines, onPress, onFocus, preferred, style, width, round, inset = PAD}) {
  if (!items?.length) return null;
  return (
    <View style={[{marginTop: em(0.5)}, style]}>
      <View style={[styles.heading, {marginLeft: inset}]}>
        <T size={1.1} weight={800} color={colors.white}>{title}</T>
        {count ? <T size={0.82} weight={700} color="rgba(255,255,255,0.4)" style={{marginLeft: 14}}>{count}</T> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal: inset - GAP, paddingTop: 16, paddingBottom: 12}}>
        {items.map((it, i) => (
          <Card key={`${it.Id}-${i}`} item={it} shape={shape} own={own} width={width} round={round} lines={lines?.(it)} onPress={onPress} onFocus={onFocus} preferred={preferred && i === 0} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // (moved, not re-laid out: a focused card's height stays, and nothing below it shifts)
  below: {transform: [{translateY: 8}]},
  picture: {backgroundColor: colors.card},
  shade: {position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', experimental_backgroundImage: 'linear-gradient(0deg, rgba(0,0,0,0.55), rgba(0,0,0,0))'},
  line: {paddingHorizontal: 2},
  title: {marginLeft: PAD, marginBottom: 0},
  heading: {flexDirection: 'row', alignItems: 'baseline'},
  indicator: {position: 'absolute', top: 10, right: 10, minWidth: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center'},
  track: {position: 'absolute', left: 14, right: 14, bottom: 12},
});
