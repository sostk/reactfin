// The bar at the top of a page (libraryMenu.js): back, home and the title; tabs; search, user, clock.
// On TV it scrolls with the page.
import React, {useEffect, useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {currentServer} from '../storage';
import {userImageUrl} from '../api';
import {timeOfDay} from '../format';
import {colors, em, PAD} from '../theme';
import {Icon, IconButton, T} from './ui';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return <T color={colors.white} style={{marginLeft: em(0.5)}}>{timeOfDay(now)}</T>;
}


export function Tabs({tabs, selected, onSelect, preferred}) {
  return (
    <View style={styles.tabs}>
      {tabs.map((name, i) => (
        <Pressable key={name} onPress={() => onSelect(i)} hasTVPreferredFocus={preferred === i} accessibilityRole="tab"
          accessibilityState={{selected: i === selected}} style={({focused}) => [styles.tab, i === selected && {backgroundColor: colors.focus}, focused && {backgroundColor: colors.primary}]}>
          {({focused}) => <T bold color={focused ? colors.onPrimary : i === selected ? colors.white : colors.secondary}>{name}</T>}
        </Pressable>
      ))}
    </View>
  );
}

export function Header({title, home, tabs, selected, onSelect}) {
  const navigation = useNavigation();
  const server = currentServer();
  const avatar = server?.userImageTag ? userImageUrl(server, {Id: server.userId, PrimaryImageTag: server.userImageTag}, 96) : null;
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        {home ? (
          <Image source={require('../assets/icon-transparent.png')} style={{width: em(1.9), height: em(1.9), marginLeft: PAD - em(0.8) - 12}} resizeMode="contain" />
        ) : (
          <>
            <IconButton name="arrow-back" label="Back" onPress={() => navigation.goBack()} />
            <IconButton name="home" label="Home" onPress={() => navigation.popToTop()} />
            <T size={1.17} color={colors.white} numberOfLines={1} style={{marginLeft: em(0.5), flexShrink: 1}}>{title}</T>
          </>
        )}
      </View>
      {tabs ? <Tabs tabs={tabs} selected={selected} onSelect={onSelect} /> : null}
      <View style={[styles.side, {justifyContent: 'flex-end'}]}>
        <IconButton name="search" label="Search" onPress={() => navigation.navigate('Search')} />
        <IconButton name="person" label="User" onPress={() => navigation.navigate('User')}>
          {({focused}) => (avatar
            ? <Image source={{uri: avatar}} style={{width: em(1.67), height: em(1.67), borderRadius: em(0.84)}} />
            : <Icon name="person" color={focused ? colors.onPrimary : colors.secondary} />)}
        </IconButton>
        <Clock />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {flexDirection: 'row', alignItems: 'center', height: em(4.3), paddingHorizontal: em(0.8) + 12},
  side: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  tabs: {flexDirection: 'row', alignItems: 'center'},
  tab: {paddingHorizontal: em(1), paddingVertical: em(0.4), borderRadius: 40, marginHorizontal: 6},
});
