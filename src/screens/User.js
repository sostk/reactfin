// Settings: playback, languages, subtitles and home, the account, and what the app runs on. All are
// kept on the TV (storage.js); nothing is changed on the server.
import React, {useState} from 'react';
import {BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {webOSVersion} from 'react-native-webos-core';
import * as api from '../api';
import {hasDirectPlayer} from '../playback';
import {currentServer, setSetting, update, useStore} from '../storage';
import {Header} from '../components/Header';
import {ActionSheet, Icon, Page, T} from '../components/ui';
import {colors, em, glass, PAD} from '../theme';

const seconds = list => list.map(n => [n, `${n} seconds`]);
const ON_OFF = [[true, 'On'], [false, 'Off']];
export const QUALITY = [[0, 'Auto'], [120000000, '120 Mbps'], [80000000, '80 Mbps'], [60000000, '60 Mbps'], [40000000, '40 Mbps'], [20000000, '20 Mbps'],
  [10000000, '10 Mbps'], [8000000, '8 Mbps'], [4000000, '4 Mbps'], [2000000, '2 Mbps'], [1000000, '1 Mbps']];

// [setting, title, icon, values ([value, title]), about]; a list of On/Off is switched by a press
const GROUPS = languages => [
  ['Playback', [
    ['maxBitrate', 'Video quality', 'video-library', QUALITY],
    hasDirectPlayer() ? ['player', 'Video player', 'smart-display', [['auto', 'Direct player'], ['tv', 'TV player']],
      'The direct player plays more files without converting them; the TV player is the TV’s own.'] : null,
    ['directPlay', 'Direct play', 'play-circle-outline', ON_OFF, 'Off: the server always converts the video.'],
    ['audioChannels', 'Audio output', 'surround-sound', [[6, 'Surround'], [2, 'Stereo']], 'Stereo: the server mixes surround sound down.'],
    ['resumeRewind', 'Rewind when resuming', 'history', [[0, 'Off'], ...seconds([5, 10, 15, 30])]],
    ['skipBack', 'Skip back length', 'fast-rewind', seconds([5, 10, 15, 20, 25, 30])],
    ['skipForward', 'Skip forward length', 'fast-forward', seconds([5, 10, 15, 20, 25, 30, 60])],
    ['skipSegments', 'Intros and recaps', 'redo', [['ask', 'Show a Skip button'], ['auto', 'Skip automatically'], ['never', 'Play them']]],
    ['autoplayNext', 'Play next episode automatically', 'skip-next', ON_OFF],
  ]],
  ['Languages', [
    ['audioLanguage', 'Audio language', 'record-voice-over', [['', 'As in my account'], ...languages]],
    ['subtitleMode', 'Subtitles', 'subtitles', [['', 'As in my account'], ['always', 'Always'], ['forced', 'Only forced'], ['off', 'None']],
      'Only forced: the subtitles for what isn’t spoken in the audio’s language.'],
    ['subtitleLanguage', 'Subtitle language', 'translate', [['', 'As in my account'], ...languages]],
  ]],
  ['Subtitle appearance', [
    ['subtitleSize', 'Size', 'format-size', [[0.75, 'Small'], [1, 'Medium'], [1.3, 'Large'], [1.6, 'Extra large']]],
    ['subtitleColor', 'Colour', 'palette', [['', 'TV caption setting'], ['#ffffff', 'White'], ['#ffe14d', 'Yellow'], ['#7fe8ff', 'Cyan'], ['#9cff8a', 'Green']]],
    ['subtitleBackground', 'Background', 'branding-watermark', [['', 'TV caption setting'], ['none', 'None'], ['box', 'Dark box']]],
  ]],
  ['Home', [
    ['homeResume', 'Continue Watching', 'play-arrow', ON_OFF],
    ['homeNextUp', 'Next Up', 'queue-play-next', ON_OFF],
    ['homeLatest', 'Recently Added', 'new-releases', ON_OFF],
    ['watchedIndicators', 'Watched indicators', 'check-circle', ON_OFF],
    ['showClock', 'Clock', 'schedule', ON_OFF],
  ]],
].map(([title, rows]) => [title, rows.filter(Boolean)]);

// an On/Off setting's state
function Switch({on, focused}) {
  const track = on ? colors.primary : focused ? 'rgba(11,11,12,0.25)' : 'rgba(255,255,255,0.2)';
  return (
    <View style={[styles.switch, {backgroundColor: track}]}>
      <View style={[styles.knob, on && {transform: [{translateX: 28}]}]} />
    </View>
  );
}

function Item({icon, title, aside, note, onPress, preferred, last, danger, on}) {
  const body = focused => (
    <>
      <View style={[styles.icon, focused && {backgroundColor: colors.primary}]}><Icon name={icon} size={1.1} color={danger && !focused ? '#ff8a80' : colors.white} /></View>
      <View style={{marginLeft: em(0.8), flex: 1}}>
        <T weight={700} color={focused ? '#0b0b0c' : danger ? '#ff8a80' : colors.white}>{title}</T>
        {note && focused ? <T size={0.8} color="rgba(11,11,12,0.65)" numberOfLines={2}>{note}</T> : null}
      </View>
      {on != null ? <Switch on={on} focused={focused} /> : null}
      {on == null && aside != null ? <T weight={600} color={focused ? 'rgba(11,11,12,0.65)' : 'rgba(255,255,255,0.55)'} numberOfLines={1} style={{maxWidth: 520, marginLeft: em(1)}}>{aside}</T> : null}
      {onPress && on == null && aside != null ? <Icon name="chevron-right" size={1.1} color={focused ? '#0b0b0c' : 'rgba(255,255,255,0.35)'} style={{marginLeft: 8}} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.item, !last && styles.line]}>{body(false)}</View>;
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred} accessibilityLabel={aside != null ? `${title}: ${aside}` : title}
      style={({focused}) => [styles.item, !last && styles.line, focused && styles.focused]}>
      {({focused}) => body(focused)}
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
  const [menu, setMenu] = useState(null); // the setting whose values are shown
  const server = currentServer();
  const cultures = useQuery({queryKey: ['cultures'], queryFn: api.cultures, staleTime: Infinity});
  const info = useQuery({queryKey: ['publicInfo', server?.id], queryFn: api.publicInfo});
  // the languages (ISO 639-1 ones: not language groups), each once, by name
  const seen = new Set();
  const languages = (cultures.data ?? [])
    .filter(c => c.ThreeLetterISOLanguageName && c.TwoLetterISOLanguageName && !seen.has(c.ThreeLetterISOLanguageName) && seen.add(c.ThreeLetterISOLanguageName))
    .map(c => [c.ThreeLetterISOLanguageName, c.DisplayName]).sort((a, b) => a[1].localeCompare(b[1]));
  const groups = GROUPS(languages);
  const avatar = server?.userImageTag ? api.userImageUrl(server, {Id: server.userId, PrimaryImageTag: server.userImageTag}, 320) : null;
  const valueTitle = (values, value) => values.find(v => v[0] === value)?.[1] ?? (value ? String(value) : values[0]?.[1]);
  const row = ([key, title, icon, values, note], i, list) => {
    const toggle = values === ON_OFF;
    return (
      <Item key={key} icon={icon} title={title} note={note} preferred={key === 'maxBitrate'} last={i === list.length - 1}
        aside={valueTitle(values, settings[key])} on={toggle ? !!settings[key] : undefined} onPress={() => (toggle ? setSetting(key, !settings[key]) : setMenu({key, title, values}))} />
    );
  };
  const tv = [Platform.constants?.model, webOSVersion ? `webOS ${webOSVersion}` : null].filter(Boolean).join(' · ');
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
          {groups.map(([title, rows]) => <Group key={title} title={title}>{rows.map(row)}</Group>)}
          <Group title="About">
            <Item icon="info-outline" title="App" aside={`${api.CLIENT} ${api.VERSION}`} />
            <Item icon="dns" title="Server" aside={info.data ? `${info.data.ServerName} · Jellyfin ${info.data.Version}` : '…'} />
            <Item icon="tv" title="TV" aside={tv || '…'} last />
          </Group>
          <Group title="Account">
            <Item icon="storage" title="Select Server" onPress={() => update({currentId: null})} />
            <Item icon="exit-to-app" title="Sign Out" onPress={() => api.signOut()} />
            <Item icon="close" title="Exit" danger last onPress={() => BackHandler.exitApp()} />
          </Group>
        </ScrollView>
      </View>
      <ActionSheet visible={menu !== null} title={menu?.title ?? ''} onClose={() => setMenu(null)}
        items={menu ? menu.values.map(([value, title]) => ({id: String(value), value, title, selected: value === settings[menu.key]})) : []}
        onSelect={i => { setSetting(menu.key, i.value); setMenu(null); }} />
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
  switch: {width: 64, height: 36, borderRadius: 18, padding: 4, marginLeft: em(1)},
  knob: {width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white},
  icon: {width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)'},
});
