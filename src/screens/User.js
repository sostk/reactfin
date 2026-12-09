// The user's menu: settings, change server, sign out, exit (userprofile's menu)
import React, {useState} from 'react';
import {BackHandler, Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import * as api from '../api';
import {currentServer, setSetting, update, useStore} from '../storage';
import {Header} from '../components/Header';
import {ActionSheet, Icon, Page, T} from '../components/ui';
import {colors, em, glass, PAD} from '../theme';

const seconds = list => list.map(n => [n, `${n} seconds`]);
export const QUALITY = [[0, 'Auto'], [120000000, '120 Mbps'], [80000000, '80 Mbps'], [60000000, '60 Mbps'], [40000000, '40 Mbps'], [20000000, '20 Mbps'],
  [10000000, '10 Mbps'], [8000000, '8 Mbps'], [4000000, '4 Mbps'], [2000000, '2 Mbps'], [1000000, '1 Mbps']];
const SETTINGS = [
  ['maxBitrate', 'Video quality', 'video-library', QUALITY],
  ['skipBack', 'Skip back length', 'fast-rewind', seconds([5, 10, 15, 20, 25, 30])],
  ['skipForward', 'Skip forward length', 'fast-forward', seconds([5, 10, 15, 20, 25, 30, 60])],
  ['autoplayNext', 'Play next episode automatically', 'skip-next', [[true, 'On'], [false, 'Off']]],
  ['subtitleSize', 'Subtitle size', 'closed-caption', [[0.75, 'Small'], [1, 'Normal'], [1.3, 'Large'], [1.6, 'Extra large']]],
];

function Item({icon, title, aside, onPress, preferred, last, danger}) {
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred}
      style={({focused}) => [styles.item, !last && styles.line, focused && styles.focused]}>
      {({focused}) => (
        <>
          <View style={[styles.icon, focused && {backgroundColor: colors.primary}]}><Icon name={icon} size={1.1} color={danger && !focused ? '#ff8a80' : colors.white} /></View>
          <T weight={700} color={focused ? '#0b0b0c' : danger ? '#ff8a80' : colors.white} style={{marginLeft: em(0.8), flex: 1}}>{title}</T>
          {aside ? <T weight={600} color={focused ? 'rgba(11,11,12,0.65)' : 'rgba(255,255,255,0.55)'}>{aside}</T> : null}
          {onPress && aside ? <Icon name="chevron-right" size={1.1} color={focused ? '#0b0b0c' : 'rgba(255,255,255,0.35)'} style={{marginLeft: 8}} /> : null}
        </>
      )}
    </Pressable>
  );
}
const Group = ({title, children}) => (
  <>
    <T size={0.78} weight={800} color="rgba(255,255,255,0.45)" style={styles.groupTitle}>{title.toUpperCase()}</T>
    <View style={styles.group}>{children}</View>
  </>
);

export default function User() {
  const {settings} = useStore();
  const [menu, setMenu] = useState(null);
  const server = currentServer();
  const avatar = server?.userImageTag ? api.userImageUrl(server, {Id: server.userId, PrimaryImageTag: server.userImageTag}, 320) : null;
  const playback = SETTINGS.slice(0, 4), subtitles = SETTINGS.slice(4);
  const row = ([key, title, icon, values], i, list) => (
    <Item key={key} icon={icon} title={title} preferred={key === 'maxBitrate'} last={i === list.length - 1}
      aside={values.find(v => v[0] === settings[key])?.[1]} onPress={() => setMenu(SETTINGS.findIndex(x => x[0] === key))} />
  );
  return (
    <Page>
      <Header title="Settings" />
      <View style={styles.columns}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            {avatar ? <Image source={{uri: avatar}} style={{width: 180, height: 180}} /> : <T size={3.2} weight={900} color={colors.white}>{(server?.userName ?? '?').slice(0, 1).toUpperCase()}</T>}
          </View>
          <T size={1.6} weight={900} color={colors.white} style={{marginTop: em(0.8), letterSpacing: -0.5}}>{server?.userName}</T>
          <T color="rgba(255,255,255,0.55)" numberOfLines={1}>{server?.name}</T>
          <T size={0.78} color="rgba(255,255,255,0.4)" numberOfLines={1} style={{marginTop: 4}}>{server?.url}</T>
        </View>
        <ScrollView style={{flex: 1}} contentContainerStyle={{paddingBottom: em(3)}}>
          <Group title="Playback">{playback.map(row)}</Group>
          <Group title="Subtitles">{subtitles.map(row)}</Group>
          <Group title="Account">
            <Item icon="storage" title="Select Server" onPress={() => update({currentId: null})} />
            <Item icon="exit-to-app" title="Sign Out" onPress={() => api.signOut()} />
            <Item icon="close" title="Exit" danger last onPress={() => BackHandler.exitApp()} />
          </Group>
        </ScrollView>
      </View>
      <ActionSheet visible={menu !== null} title={menu !== null ? SETTINGS[menu][1] : ''} onClose={() => setMenu(null)}
        items={menu !== null ? SETTINGS[menu][3].map(([value, title]) => ({id: String(value), value, title, selected: value === settings[SETTINGS[menu][0]]})) : []}
        onSelect={i => { setSetting(SETTINGS[menu][0], i.value); setMenu(null); }} />
    </Page>
  );
}

const styles = StyleSheet.create({
  columns: {flex: 1, flexDirection: 'row', paddingHorizontal: PAD, paddingTop: em(0.8)},
  profile: {...glass, width: 480, alignSelf: 'flex-start', alignItems: 'center', padding: em(1.5), borderRadius: 32, marginRight: em(2)},
  avatar: {width: 180, height: 180, borderRadius: 90, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary},
  groupTitle: {marginLeft: em(0.6), marginBottom: em(0.4), letterSpacing: 1.5},
  group: {...glass, borderRadius: 28, padding: 8, marginBottom: em(1.2)},
  item: {flexDirection: 'row', alignItems: 'center', paddingVertical: em(0.55), paddingHorizontal: em(0.6), borderRadius: 20},
  line: {borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)'},
  focused: {backgroundColor: colors.white, borderBottomColor: 'transparent'},
  icon: {width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)'},
});
