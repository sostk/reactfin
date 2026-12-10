// Settings: playback, languages, subtitles and home, the account, and what the app runs on. All are
// kept on the TV (storage.js); nothing is changed on the server.
import React, {useState} from 'react';
import {BackHandler, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {webOSVersion} from 'react-native-webos-core';
import * as api from '../api';
import {hasDirectPlayer, subtitleLook} from '../playback';
import {currentServer, saveServer, setSetting, update, useStore} from '../storage';
import {hasUdp, macBytes} from '../lan';
import {Header} from '../components/Header';
import {ActionSheet, Button, Icon, Input, Page, T} from '../components/ui';
import {ACCENTS, colors, em, glass, PAD} from '../theme';
import {HOME_ROWS} from './Home';

const seconds = list => list.map(n => [n, `${n} seconds`]);
const ON_OFF = [[true, 'On'], [false, 'Off']];
const ORDER = 'order'; // a row that opens the row order sheet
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
    ['rememberSeries', 'Remember choices per series', 'bookmark', ON_OFF, 'The audio, subtitles and speed chosen in an episode are used for the next ones.'],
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
    ['subtitleBackground', 'Background', 'branding-watermark', [['', 'TV caption setting'], ['none', 'None'], ['light', 'Light box'], ['box', 'Dark box'], ['solid', 'Black box']]],
    ['subtitleEdge', 'Edge', 'format-color-text', [['', 'TV caption setting'], ['off', 'None'], ['shadow', 'Drop shadow'], ['outline', 'Outline']]],
    ['subtitleBold', 'Bold', 'format-bold', ON_OFF],
    ['subtitlePosition', 'Position', 'vertical-align-bottom', [[-30, 'Low'], [0, 'Normal'], [60, 'Raised'], [140, 'High']]],
  ]],
  ['Appearance', [
    ['theme', 'Theme', 'brightness-4', [['dark', 'Dark'], ['black', 'True Black']], 'True Black turns an OLED screen\u2019s pixels off where nothing is shown. Applies when the app is next opened.'],
    ['accentColor', 'Accent colour', 'colorize', ACCENTS.map(([k, name]) => [k, name]), 'Applies when the app is next opened.'],
    ['blurHashes', 'Blurred placeholders', 'blur-on', ON_OFF, 'A picture\u2019s colours show, blurred, while it loads.'],
  ]],
  ['Home', [
    ['homeResume', 'Continue Watching', 'play-arrow', ON_OFF],
    ['homeNextUp', 'Next Up', 'queue-play-next', ON_OFF],
    ['homeLatest', 'Recently Added', 'new-releases', ON_OFF],
    ['homeRecommended', 'Recommendations', 'thumb-up', ON_OFF, 'Rows of films like the ones you watched or liked.'],
    ['homeMerge', 'Next Up in Continue Watching', 'call-merge', ON_OFF, 'One row: what you started, then the next episodes of your shows.'],
    ['homeOrder', 'Row order', 'reorder', ORDER],
    ['watchedIndicators', 'Watched indicators', 'check-circle', ON_OFF],
    ['showClock', 'Clock', 'schedule', ON_OFF],
    ['themeSongs', 'Theme songs', 'music-note', ON_OFF, 'A film\u2019s or show\u2019s theme song plays on its page.'],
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
// a subtitle as the player shows it (at a third of its size and height off the bottom)
function SubtitlePreview({settings}) {
  const {fontSize, paddingBottom, backgroundColor, ...look} = subtitleLook(settings, {direct: true});
  const box = backgroundColor ?? 'transparent';
  return (
    <View style={styles.preview}>
      <View style={styles.previewSky} />
      <View style={{position: 'absolute', left: 0, right: 0, bottom: Math.max(4, paddingBottom * 0.45), alignItems: 'center'}}>
        <T style={[{fontSize: fontSize * 0.55, lineHeight: fontSize * 0.72, color: '#fff', textAlign: 'center', paddingHorizontal: 10, borderRadius: 6,
          backgroundColor: box, textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: {width: 2, height: 2}, textShadowRadius: 3}, look]}>
          {'Where are we going?\nSomewhere the map doesn\u2019t show.'}
        </T>
      </View>
    </View>
  );
}

// the server's MAC address, for Wake-on-LAN
function MacDialog({server, onClose}) {
  const [mac, setMac] = useState(server.mac ?? '');
  const valid = !mac.trim() || macBytes(mac);
  const save = () => {
    if (!valid) return;
    const bytes = macBytes(mac);
    saveServer({...server, mac: bytes ? bytes.map(b => b.toString(16).padStart(2, '0')).join(':') : undefined});
    onClose();
  };
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.dialogBack}>
        <View style={styles.dialog}>
          <T size={1.17} weight={800} color={colors.white} style={{marginBottom: em(0.6)}}>Wake-on-LAN</T>
          <Input label="The server's MAC address" help={valid ? 'When the server can\u2019t be reached, the app wakes it up. Leave empty to turn this off.' : 'Six pairs of hex digits, as 00:11:22:aa:bb:cc'}
            value={mac} onChangeText={setMac} placeholder="00:11:22:aa:bb:cc" returnKeyType="done" onSubmitEditing={save} hasTVPreferredFocus />
          <Button title="Save" onPress={save} />
          <Button title="Cancel" onPress={onClose} style={{marginTop: em(0.5)}} />
        </View>
      </View>
    </Modal>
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
  const [ordering, setOrdering] = useState(false); // the row order sheet is shown
  const [macShown, setMacShown] = useState(false);
  const [moved, setMoved] = useState(null); // the row moved last there (it keeps the focus)
  const order = [...settings.homeOrder, ...HOME_ROWS.map(r => r[0]).filter(k => !settings.homeOrder.includes(k))];
  // OK moves a row up a place; the first one goes to the end
  const moveUp = k => {
    const at = order.indexOf(k), o = order.filter(x => x !== k);
    o.splice(at === 0 ? o.length : at - 1, 0, k);
    setSetting('homeOrder', o);
    setMoved(k);
  };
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
    if (values === ORDER) {
      const top = HOME_ROWS.find(r => r[0] === order[0])?.[1];
      return <Item key={key} icon={icon} title={title} note={note} last={i === list.length - 1} aside={`${top} first`} onPress={() => { setMoved(null); setOrdering(true); }} />;
    }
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
          {groups.map(([title, rows]) => (
            <Group key={title} title={title}>
              {rows.map(row)}
              {title === 'Subtitle appearance' ? <SubtitlePreview settings={settings} /> : null}
            </Group>
          ))}
          <Group title="About">
            <Item icon="info-outline" title="App" aside={`${api.CLIENT} ${api.VERSION}`} />
            <Item icon="dns" title="Server" aside={info.data ? `${info.data.ServerName} · Jellyfin ${info.data.Version}` : '…'} />
            <Item icon="tv" title="TV" aside={tv || '…'} last />
          </Group>
          <Group title="Account">
            <Item icon="storage" title="Select Server" onPress={() => update({currentId: null})} />
            {hasUdp ? <Item icon="power-settings-new" title="Wake-on-LAN" aside={server?.mac ?? 'Off'} onPress={() => setMacShown(true)} /> : null}
            <Item icon="exit-to-app" title="Sign Out" onPress={() => api.signOut()} />
            <Item icon="close" title="Exit" danger last onPress={() => BackHandler.exitApp()} />
          </Group>
        </ScrollView>
      </View>
      <ActionSheet visible={menu !== null} title={menu?.title ?? ''} onClose={() => setMenu(null)}
        items={menu ? menu.values.map(([value, title]) => ({id: String(value), value, title, selected: value === settings[menu.key]})) : []}
        onSelect={i => { setSetting(menu.key, i.value); setMenu(null); }} />
      {macShown && server ? <MacDialog server={server} onClose={() => setMacShown(false)} /> : null}
      <ActionSheet visible={ordering} title="Row order · OK moves a row up" onClose={() => setOrdering(false)}
        items={order.map((k, n) => ({id: k, title: `${n + 1}. ${HOME_ROWS.find(r => r[0] === k)[1]}`, icon: 'swap-vert', selected: k === moved,
          aside: n === 0 ? 'To the end' : null}))}
        onSelect={i => moveUp(i.id)} />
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
  preview: {height: 230, marginTop: 8, borderRadius: 20, overflow: 'hidden', backgroundColor: '#3a4a5c'},
  previewSky: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 110, backgroundColor: '#5d6b4f'},
  dialogBack: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)'},
  dialog: {width: 760, padding: em(1.2), borderRadius: 30, backgroundColor: 'rgba(28,28,30,0.97)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)'},
  icon: {width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)'},
});
