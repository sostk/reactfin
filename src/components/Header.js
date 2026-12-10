// The bar at the top of a page: the logo, or back, home and the title; tabs, as white pills;
// search, the user's picture and the clock. On TV it scrolls with the page.
import React, {useEffect, useRef, useState} from 'react';
import {TVFocusGuideView} from 'react-native-webos-core';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {currentServer, useStore} from '../storage';
import {userImageUrl} from '../api';
import {timeOfDay} from '../format';
import {colors, em, PAD} from '../theme';
import {Icon, IconButton, T} from './ui';

export function Clock({size = 1}) {
  if (!useStore().settings.showClock) return null;
  return <Time size={size} />;
}
function Time({size}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return <T size={size} weight={700} color={colors.white} style={{marginLeft: em(0.6)}}>{timeOfDay(now)}</T>;
}

// The current tab is a white pill; the focused one is blue
export function Tabs({tabs, selected, onSelect, preferred, small, chosen}) {
  return (
    <View style={styles.tabs}>
      {tabs.map((name, i) => (
        <Pressable key={name} ref={i === selected ? chosen : undefined} onPress={() => onSelect(i)} hasTVPreferredFocus={preferred === i} accessibilityRole="tab"
          accessibilityState={{selected: i === selected}}
          style={({focused}) => [styles.tab, small && styles.small, i === selected && {backgroundColor: small ? 'rgba(255,255,255,0.16)' : colors.white}, focused && {backgroundColor: colors.primary, transform: [{scale: 1.06}]}]}>
          {({focused}) => (
            <T size={small ? 0.82 : 0.9} weight={i === selected || focused ? 700 : 600}
              color={focused ? colors.onPrimary : i === selected && !small ? '#0b0b0c' : i === selected ? colors.white : 'rgba(255,255,255,0.72)'}>{name}</T>
          )}
        </Pressable>
      ))}
    </View>
  );
}

export function Header({title, home, tabs, selected, onSelect}) {
  const navigation = useNavigation();
  const server = currentServer();
  const chosen = useRef(null);
  const avatar = server?.userImageTag ? userImageUrl(server, {Id: server.userId, PrimaryImageTag: server.userImageTag}, 112) : null;
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        {home ? (
          <>
            <Image source={require('../assets/icon-transparent.png')} style={{width: 46, height: 46}} resizeMode="contain" />
            <T size={1.04} weight={800} color={colors.white} style={{marginLeft: 14, letterSpacing: -0.5}}>react fin</T>
          </>
        ) : (
          <>
            <IconButton name="arrow-back" label="Back" onPress={() => navigation.goBack()} style={{marginLeft: 0}} />
            <IconButton name="home" label="Home" onPress={() => navigation.popToTop()} />
            <T size={1.1} weight={700} color={colors.white} numberOfLines={1} style={{marginLeft: em(0.4), flexShrink: 1}}>{title}</T>
          </>
        )}
      </View>
      {tabs ? <Tabs tabs={tabs} selected={selected} onSelect={onSelect} chosen={chosen} /> : null}
      <View style={[styles.side, {justifyContent: 'flex-end'}]}>
        <IconButton name="search" label="Search" onPress={() => navigation.navigate('Search')} />
        <Pressable onPress={() => navigation.navigate('User')} accessibilityLabel="User" accessibilityRole="button"
          style={({focused}) => [styles.avatar, focused && {borderColor: colors.white, transform: [{scale: 1.08}]}]}>
          {avatar ? <Image source={{uri: avatar}} style={{width: 52, height: 52, borderRadius: 26}} /> : <Icon name="person" size={1.2} color={colors.white} />}
        </Pressable>
        <Clock />
      </View>
      {/* Up from the page goes to the selected tab, not to whatever button is nearest */}
      {tabs ? <TVFocusGuideView destinations={[chosen]} style={styles.toTabs} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toTabs: {position: 'absolute', left: 0, right: 0, bottom: -2, height: 2},
  header: {flexDirection: 'row', alignItems: 'center', height: 120, paddingHorizontal: PAD},
  side: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  tabs: {flexDirection: 'row', alignItems: 'center'},
  tab: {paddingHorizontal: em(0.95), paddingVertical: em(0.36), borderRadius: 40, marginHorizontal: 4},
  small: {paddingHorizontal: em(0.85), paddingVertical: em(0.3)},
  avatar: {width: 60, height: 60, borderRadius: 30, marginHorizontal: 8, borderWidth: 3, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(32,32,35,0.82)', overflow: 'hidden'},
});
