// Live TV (livetv.js, guide.js): the guide, the channels and the recordings, under a preview of
// what the focus is on. A server without guide data opens on the channels.
import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FlatList, Image, Pressable, StyleSheet, View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useIsFocused, useNavigation} from '@react-navigation/native';
import {Video} from 'react-native-webos-core';
import * as api from '../api';
import {Card} from '../components/Card';
import {Header} from '../components/Header';
import {Chip, Message, Page, Progress, Spinner, T} from '../components/ui';
import {timeOfDay} from '../format';
import {cardImage} from '../images';
import {colors, em, glass, PAD, WIDTH} from '../theme';
import {useOpen} from '../nav';
import {needsRelay, negotiate, relayHeaders} from '../playback';

const HOURS = 2.5; // shown in the guide
const CHANNEL = 300; // the guide's channel column
const ROW = 96;
const SPAN = WIDTH - 2 * PAD - CHANNEL - 20;
const PX = SPAN / (HOURS * 60); // a minute
const LIST = 1060; // the channel list; the preview at its right
const PANEL = WIDTH - 2 * PAD - LIST - 48;
const LINE = 104; // a channel in the list
const PREVIEW_AFTER = 2000; // ms of focus on a channel before its preview plays

const logo = (ch, height = 120) => (ch?.ImageTags?.Primary ? api.imageUrl(ch.Id, 'Primary', ch.ImageTags.Primary, {height, format: 'Png'}) : null);
const date = s => new Date(s);
const halfHour = d => new Date(Math.floor(d.getTime() / 1800000) * 1800000);
const onNow = (p, now = Date.now()) => p && date(p.StartDate).getTime() <= now && date(p.EndDate).getTime() > now;
const span = p => `${timeOfDay(date(p.StartDate))} – ${timeOfDay(date(p.EndDate))}`;

function Logo({channel, size = 64}) {
  const uri = logo(channel);
  const initials = (channel.Name ?? '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return (
    <View style={[styles.logo, {width: size, height: size, borderRadius: size / 4}]}>
      {uri ? <Image source={{uri}} resizeMode="contain" style={{width: size - 12, height: size - 12}} />
        : <T size={size / 80} weight={900} color={colors.white}>{initials}</T>}
    </View>
  );
}

// What the focus is on: the channel, and what it shows then
function Preview({channel, program}) {
  if (!channel) return <View style={styles.preview} />;
  const live = onNow(program);
  const picture = program ? cardImage(program, 'backdrop', 1200, 675) : null;
  const left = live ? Math.round((date(program.EndDate) - Date.now()) / 60000) : 0;
  const done = live ? (Date.now() - date(program.StartDate)) / (date(program.EndDate) - date(program.StartDate)) * 100 : 0;
  return (
    <View style={styles.preview}>
      {picture ? (
        <View pointerEvents="none" style={styles.picture}>
          <Image source={{uri: picture}} resizeMode="cover" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, styles.pictureShade]} />
        </View>
      ) : null}
      <View style={{flexDirection: 'row', alignItems: 'center'}}>
        {live || !program ? <Chip text="● LIVE" color={colors.live} /> : <Chip text={`LATER · ${timeOfDay(date(program.StartDate))}`} />}
        <T size={0.86} weight={700} color="rgba(255,255,255,0.85)">{[channel.ChannelNumber ?? channel.Number, channel.Name].filter(Boolean).join(' · ')}</T>
      </View>
      <T size={3.1} weight={900} color={colors.white} numberOfLines={1} style={{marginTop: em(0.45), letterSpacing: -2.5, width: 1100}}>{program?.Name ?? channel.Name}</T>
      {program ? (
        <View style={{flexDirection: 'row', alignItems: 'center', marginTop: em(0.5)}}>
          <T size={0.86} color="rgba(255,255,255,0.75)">{span(program)}</T>
          {live ? <Progress percent={done} width={220} style={{marginHorizontal: em(0.6)}} /> : null}
          {live ? <T size={0.86} color="rgba(255,255,255,0.75)">{left} min left</T> : null}
        </View>
      ) : <T size={0.86} color="rgba(255,255,255,0.6)" style={{marginTop: em(0.5)}}>No guide information</T>}
      {program?.Overview ? <T numberOfLines={2} color="rgba(255,255,255,0.75)" style={{marginTop: em(0.5), width: 950, lineHeight: em(1.4)}}>{program.Overview}</T> : null}
    </View>
  );
}

function Block({left, width, title, sub, live, onFocus, onPress, preferred}) {
  return (
    <Pressable onFocus={onFocus} onPress={onPress} hasTVPreferredFocus={preferred} accessibilityLabel={`${title}, ${sub}`}
      style={({focused}) => [styles.block, {left, width}, live && styles.liveBlock, focused && styles.blockFocused]}>
      {({focused}) => (
        <>
          <T numberOfLines={1} size={0.78} weight={700} color={focused ? '#0b0b0c' : colors.white}>{title}</T>
          <T numberOfLines={1} size={0.63} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.5)'}>{sub}</T>
        </>
      )}
    </Pressable>
  );
}

const GuideRow = memo(function GuideRow({channel, programs, start, onFocus, onPlay, preferred}) {
  const from = start.getTime();
  const blocks = (programs ?? []).map(p => {
    const a = Math.max(0, (date(p.StartDate) - from) / 60000) * PX;
    const b = Math.min(HOURS * 60, (date(p.EndDate) - from) / 60000) * PX;
    return {p, left: a, width: b - a - 8};
  }).filter(b => b.width > 24);
  const play = () => onPlay(channel);
  return (
    <View style={styles.row}>
      <View style={styles.channel}>
        <Logo channel={channel} />
        <View style={{marginLeft: 16, flex: 1}}>
          {channel.ChannelNumber ? <T size={0.63} weight={700} color="rgba(255,255,255,0.45)">{channel.ChannelNumber}</T> : null}
          <T size={0.78} weight={700} color={colors.white} numberOfLines={1}>{channel.Name}</T>
        </View>
      </View>
      <View style={styles.track}>
        {blocks.length ? blocks.map(({p, left, width}, i) => (
          <Block key={p.Id} left={left} width={width} title={p.Name} sub={onNow(p) ? `${span(p)} · on now` : span(p)} live={onNow(p)}
            preferred={preferred && i === 0} onFocus={() => onFocus(channel, p)} onPress={play} />
        )) : <Block left={0} width={SPAN - 8} title={channel.CurrentProgram?.Name ?? channel.Name} sub="No guide information" live
          preferred={preferred} onFocus={() => onFocus(channel, channel.CurrentProgram)} onPress={play} />}
      </View>
    </View>
  );
});

function Guide({channels, programs, start, onFocus, onPlay}) {
  const byChannel = useMemo(() => {
    const m = {};
    for (const p of programs ?? []) (m[p.ChannelId] ??= []).push(p);
    return m;
  }, [programs]);
  const nowX = (Date.now() - start.getTime()) / 60000 * PX;
  const marks = [0, 1, 2, 3, 4].map(i => new Date(start.getTime() + i * 1800000)).filter((d, i) => i * 30 < HOURS * 60);
  return (
    <View style={{flex: 1}}>
      <View style={styles.times}>
        {marks.map(d => <T key={d.getTime()} size={0.7} weight={700} color="rgba(255,255,255,0.55)" style={{position: 'absolute', left: (d - start) / 60000 * PX}}>{timeOfDay(d)}</T>)}
      </View>
      <View style={{flex: 1}}>
        <View pointerEvents="none" style={[styles.now, {left: PAD + CHANNEL + 20 + nowX}]} />
        <FlatList data={channels} keyExtractor={c => c.Id} getItemLayout={(_, i) => ({length: ROW, offset: ROW * i, index: i})}
          renderItem={({item, index}) => <GuideRow channel={item} programs={byChannel[item.Id]} start={start} onFocus={onFocus} onPlay={onPlay} preferred={index === 0} />}
          initialNumToRender={8} windowSize={5} contentContainerStyle={{paddingBottom: 300}} />
      </View>
    </View>
  );
}

// a channel in the list: logo, number and name, what is on and how far along it is
const ChannelRow = memo(function ChannelRow({channel, onFocus, onPress, preferred}) {
  const now = channel.CurrentProgram;
  const done = now ? Math.max(0, Math.min(100, (Date.now() - date(now.StartDate)) / (date(now.EndDate) - date(now.StartDate)) * 100)) : 0;
  return (
    <Pressable onFocus={() => onFocus(channel)} onPress={() => onPress(channel)} hasTVPreferredFocus={preferred} accessibilityLabel={channel.Name}
      style={({focused}) => [styles.channelRow, focused && styles.channelFocused]}>
      {({focused}) => (
        <>
          <T size={0.86} weight={800} color={focused ? 'rgba(11,11,12,0.5)' : 'rgba(255,255,255,0.4)'} style={{width: 76}}>{channel.ChannelNumber ?? ''}</T>
          <Logo channel={channel} size={68} />
          <View style={{flex: 1, marginLeft: 20}}>
            <T size={0.95} weight={800} numberOfLines={1} color={focused ? '#0b0b0c' : colors.white}>{channel.Name}</T>
            <T size={0.75} numberOfLines={1} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.55)'}>{now ? now.Name : 'No guide information'}</T>
          </View>
          {now ? (
            <View style={{width: 180, alignItems: 'flex-end'}}>
              <T size={0.68} weight={700} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.5)'}>{span(now)}</T>
              <View style={[styles.rowBar, focused && {backgroundColor: 'rgba(11,11,12,0.15)'}]}><View style={{width: `${done}%`, height: '100%', borderRadius: 3, backgroundColor: colors.live}} /></View>
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
});

// The picture of the focused channel, once the focus has rested on it; what it shows below
function ChannelPreview({channel, play, active}) {
  const [stream, setStream] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const id = active && play ? play.Id : null;
  useEffect(() => {
    setStream(null);
    setFailed(false);
    setLoaded(false);
    if (!id) return undefined;
    let gone = false, opened = null;
    const give = s => { // the tuner and the conversion are given back when the preview ends
      if (s?.source.LiveStreamId) api.closeLiveStream(s.source.LiveStreamId).catch(() => {});
      if (s?.method === 'Transcode') api.stopEncoding(s.playSessionId).catch(() => {});
    };
    negotiate(id, {own: false}).then(s => {
      if (gone) { give(s); return; }
      opened = s;
      setStream(s);
    }, () => !gone && setFailed(true));
    return () => { gone = true; give(opened); };
  }, [id]);
  const now = channel?.CurrentProgram;
  const done = now ? Math.max(0, Math.min(100, (Date.now() - date(now.StartDate)) / (date(now.EndDate) - date(now.StartDate)) * 100)) : 0;
  if (!channel) return <View style={styles.panel} />;
  return (
    <View style={styles.panel}>
      <View style={styles.screen}>
        {stream ? (
          <Video key={stream.playSessionId ?? stream.uri} source={{uri: stream.uri, headers: needsRelay() ? relayHeaders() : undefined}} style={StyleSheet.absoluteFill}
            resizeMode="contain" loadTimeout={30000} onLoad={() => setLoaded(true)} onError={() => { setStream(null); setFailed(true); }} />
        ) : null}
        {!loaded ? (
          <View style={[StyleSheet.absoluteFill, styles.screenCover]}>
            <Logo channel={channel} size={120} />
            <T size={0.75} weight={700} color="rgba(255,255,255,0.5)" style={{marginTop: 16}}>
              {failed ? 'No preview' : id === channel.Id ? 'Tuning…' : 'Preview in a moment'}
            </T>
          </View>
        ) : null}
        <View style={styles.badge}><Chip text="● LIVE" color={colors.live} /></View>
      </View>
      <T size={0.82} weight={700} color="rgba(255,255,255,0.6)" style={{marginTop: em(0.8)}}>{[channel.ChannelNumber, channel.Name].filter(Boolean).join(' · ')}</T>
      <T size={1.6} weight={900} numberOfLines={2} color={colors.white} style={{marginTop: 4, letterSpacing: -0.8}}>{now?.Name ?? channel.Name}</T>
      {now ? (
        <View style={{flexDirection: 'row', alignItems: 'center', marginTop: em(0.4)}}>
          <T size={0.8} color="rgba(255,255,255,0.7)">{span(now)}</T>
          <Progress percent={done} width={180} style={{marginLeft: em(0.6)}} />
        </View>
      ) : <T size={0.8} color="rgba(255,255,255,0.5)" style={{marginTop: em(0.4)}}>No guide information</T>}
      {now?.Overview ? <T size={0.82} numberOfLines={3} color="rgba(255,255,255,0.7)" style={{marginTop: em(0.5), lineHeight: em(1.3)}}>{now.Overview}</T> : null}
      <T size={0.72} weight={700} color="rgba(255,255,255,0.4)" style={{marginTop: em(0.8)}}>OK to watch full screen</T>
    </View>
  );
}

function Channels({channels, onPlay}) {
  const active = useIsFocused(); // (no preview while the player is open over this)
  const [focused, setFocused] = useState(null);
  const [play, setPlay] = useState(null);
  const timer = useRef(null);
  const onFocus = useCallback(channel => {
    setFocused(channel);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPlay(channel), PREVIEW_AFTER);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <View style={styles.channels}>
      <FlatList data={channels} keyExtractor={c => c.Id} style={{width: LIST, flexGrow: 0}} getItemLayout={(_, i) => ({length: LINE, offset: LINE * i, index: i})}
        contentContainerStyle={{paddingTop: 8, paddingBottom: 400}} initialNumToRender={10} windowSize={5}
        renderItem={({item, index}) => <ChannelRow channel={item} onFocus={onFocus} onPress={onPlay} preferred={index === 0} />} />
      <ChannelPreview channel={focused} play={play?.Id === focused?.Id ? play : null} active={active} />
    </View>
  );
}

export default function LiveTv() {
  const navigation = useNavigation();
  const open = useOpen();
  // (from the half hour at least 20 minutes back: what is on now is not cut down to a sliver)
  const [start] = useState(() => halfHour(new Date(Date.now() - 20 * 60000)));
  const channels = useQuery({queryKey: ['live', 'channels'], queryFn: async () => (await api.liveChannels({limit: 300})).Items});
  const ids = (channels.data ?? []).map(c => c.Id);
  const programs = useQuery({queryKey: ['live', 'programs', start.getTime(), ids.length], enabled: ids.length > 0,
    queryFn: async () => (await api.programs(ids, start, new Date(start.getTime() + HOURS * 3600000))).Items});
  const recordings = useQuery({queryKey: ['live', 'recordings'], queryFn: async () => (await api.recordings({limit: 60})).Items, retry: 0});
  const hasGuide = (programs.data?.length ?? 0) > 0;
  const tabs = [...(hasGuide ? ['Guide'] : []), 'Channels', ...(recordings.data?.length ? ['Recordings'] : [])];
  const [tab, setTab] = useState(0);
  const [focused, setFocused] = useState({});
  const timer = useRef(null);
  const onFocus = useCallback((channel, program) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFocused({channel, program}), 150);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onPlay = useCallback(channel => navigation.navigate('Player', {ids: [channel.Id]}), [navigation]);
  const ready = channels.data && (programs.isFetched || !ids.length);
  const name = tabs[Math.min(tab, tabs.length - 1)];
  let body;
  if (channels.error) body = <Message title="Live TV could not be loaded." text={channels.error.message} />;
  else if (!ready) body = <Spinner style={{height: 600}} />;
  else if (!channels.data.length) body = <Message title="No channels." text="This server has no live TV channels for you." />;
  else if (name === 'Guide') body = <Guide channels={channels.data} programs={programs.data} start={start} onFocus={onFocus} onPlay={onPlay} />;
  else if (name === 'Channels') {
    body = <Channels channels={channels.data} onPlay={onPlay} />;
  } else {
    body = (
      <FlatList key="recordings" data={recordings.data} numColumns={4} keyExtractor={r => r.Id} contentContainerStyle={{paddingHorizontal: PAD - 16, paddingTop: 16, paddingBottom: 300}}
        renderItem={({item, index}) => <Card item={item} shape="backdrop" width={Math.floor((WIDTH - 2 * PAD + 32) / 4)} onPress={open} preferred={index === 0} />} />
    );
  }
  return (
    <Page>
      <Header title="Live TV" tabs={ready && channels.data?.length ? tabs : undefined} selected={tab} onSelect={t => { setTab(t); setFocused({}); }} />
      {name === 'Guide' ? <Preview channel={focused.channel} program={focused.program} /> : null}
      {body}
    </Page>
  );
}

const styles = StyleSheet.create({
  preview: {height: 330, paddingLeft: PAD, justifyContent: 'flex-end', paddingBottom: em(0.9)},
  picture: {position: 'absolute', right: 0, top: -120, width: 1200, height: 560},
  pictureShade: {experimental_backgroundImage: 'linear-gradient(90deg, rgba(11,11,12,1) 0%, rgba(11,11,12,0.5) 35%, rgba(11,11,12,0) 70%), linear-gradient(0deg, rgba(11,11,12,1) 0%, rgba(11,11,12,0) 55%)'},
  logo: {...glass, alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  times: {height: 34, marginLeft: PAD + CHANNEL + 20},
  row: {flexDirection: 'row', alignItems: 'center', height: ROW, paddingLeft: PAD},
  channel: {width: CHANNEL, flexDirection: 'row', alignItems: 'center'},
  track: {width: SPAN, height: 84, marginLeft: 20},
  block: {position: 'absolute', top: 0, height: 84, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)'},
  liveBlock: {backgroundColor: 'rgba(255,255,255,0.12)'},
  blockFocused: {zIndex: 2, backgroundColor: colors.white, boxShadow: '0 0 0 4px rgba(0,164,220,0.6)'},
  now: {position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1, backgroundColor: 'rgba(0,164,220,0.7)'},
  channels: {flex: 1, flexDirection: 'row', paddingHorizontal: PAD, paddingTop: em(0.4)},
  channelRow: {height: LINE - 8, marginBottom: 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.04)'},
  channelFocused: {backgroundColor: colors.white, boxShadow: '0 0 0 4px rgba(0,164,220,0.55), 0 16px 40px rgba(0,0,0,0.5)'},
  rowBar: {width: 140, height: 6, borderRadius: 3, marginTop: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)'},
  panel: {width: PANEL, marginLeft: 48, paddingTop: 8},
  screen: {width: PANEL, height: Math.round(PANEL * 9 / 16), borderRadius: 24, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)'},
  screenCover: {alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(24,24,27,1)'},
  badge: {position: 'absolute', left: 16, top: 16},
});
