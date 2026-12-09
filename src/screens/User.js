// The user's menu: settings, change server, sign out, exit (userprofile's menu)
import React, {useState} from 'react';
import {BackHandler, Pressable, ScrollView, View} from 'react-native';
import * as api from '../api';
import {currentServer, setSetting, update, useStore} from '../storage';
import {Header} from '../components/Header';
import {ActionSheet, Icon, Page, T} from '../components/ui';
import {colors, em} from '../theme';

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

function Item({icon, title, aside, onPress, preferred}) {
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred}
      style={({focused}) => ({flexDirection: 'row', alignItems: 'center', padding: em(0.8), borderRadius: 14, backgroundColor: focused ? colors.focus : 'transparent'})}>
      {({focused}) => (
        <>
          <Icon name={icon} size={1.36} color={focused ? colors.primary : colors.secondary} />
          <T color={focused ? colors.white : colors.text} style={{marginLeft: em(1), flex: 1}}>{title}</T>
          {aside ? <T>{aside}</T> : null}
        </>
      )}
    </Pressable>
  );
}

export default function User() {
  const {settings} = useStore();
  const [menu, setMenu] = useState(null);
  const server = currentServer();
  const heading = title => <T size={1.17} color={colors.text} style={{marginTop: em(0.8), marginBottom: em(0.2), marginLeft: em(0.8)}}>{title}</T>;
  return (
    <Page>
      <ScrollView contentContainerStyle={{paddingBottom: em(3)}}>
        <Header title="Settings" />
        <View style={{width: 1000, alignSelf: 'center'}}>
          {heading(server?.userName)}
          {SETTINGS.map(([key, title, icon, values], i) => (
            <Item key={key} icon={icon} title={title} preferred={i === 0} aside={values.find(v => v[0] === settings[key])?.[1]} onPress={() => setMenu(i)} />
          ))}
          {heading(server?.name)}
          <Item icon="storage" title="Select Server" onPress={() => update({currentId: null})} />
          <Item icon="exit-to-app" title="Sign Out" onPress={() => api.signOut()} />
          <Item icon="close" title="Exit" onPress={() => BackHandler.exitApp()} />
        </View>
      </ScrollView>
      <ActionSheet visible={menu !== null} title={menu !== null ? SETTINGS[menu][1] : ''} onClose={() => setMenu(null)}
        items={menu !== null ? SETTINGS[menu][3].map(([value, title]) => ({id: String(value), value, title, selected: value === settings[SETTINGS[menu][0]]})) : []}
        onSelect={i => { setSetting(SETTINGS[menu][0], i.value); setMenu(null); }} />
    </Page>
  );
}
