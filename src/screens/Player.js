// The video player (playback/video, TV layout). With the controls hidden: OK pauses, LEFT / RIGHT
// seek, UP / DOWN show the controls. They hide after 3 s; BACK hides them, then leaves.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler, Pressable, StyleSheet, View} from 'react-native';
import DirectVideo from '@react-native-webos/direct-player';
import {useQueryClient} from '@tanstack/react-query';
import {useTVEventHandler, Video} from 'react-native-webos-core';
import * as api from '../api';
import MediaInfo from '../components/MediaInfo';
import {ActionSheet, Button, Icon, Message, Spinner, T} from '../components/ui';
import {clock, displayName, endsAt, languageName} from '../format';
import {hasDirectPlayer, needsRelay, negotiate, relayHeaders, rememberRelay, TICKS} from '../playback';
import {setSetting, useStore} from '../storage';
import {colors, em, HEIGHT, PAD, WIDTH} from '../theme';
import {QUALITY} from './User';

const HIDE_AFTER = 3000;

function OsdButton({icon, label, onPress, preferred, onFocus, onBlur}) {
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred} onFocus={onFocus} onBlur={onBlur} accessibilityLabel={label} accessibilityRole="button"
      style={({focused}) => [styles.osdButton, focused && {transform: [{scale: 1.3}]}]}>
      {({focused}) => <Icon name={icon} size={1.67} color={focused ? colors.primary : colors.white} />}
    </Pressable>
  );
}

export default function Player({navigation, route}) {
  const {ids} = route.params;
  const {settings} = useStore();
  const client = useQueryClient();
  const [index, setIndex] = useState(0);
  const [item, setItem] = useState(null);
  const [stream, setStream] = useState(null); // negotiate()'s answer, with its start
  const [error, setError] = useState(null);
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [osd, setOsd] = useState(null); // null: hidden; else what gets the focus ('pause', 'slider')
  const [slider, setSlider] = useState(false); // has focus
  const [target, setTarget] = useState(null); // where a seek in progress goes
  const [menu, setMenu] = useState(null);
  const [audioIndex, setAudioIndex] = useState(null);
  const [subtitleIndex, setSubtitleIndex] = useState(null);
  const [upNext, setUpNext] = useState(null);
  const [ownTexts, setOwnTexts] = useState([]); // the text tracks the direct player found in the file
  const [segments, setSegments] = useState([]);
  const video = useRef(null);
  const now = useRef({time: 0, paused: false, attempt: 0, reported: 0}).current;
  const timers = useRef({}).current;
  const live = useRef({});
  const nextId = ids[index + 1];

  // ---- telling the server

  const state = () => ({
    ItemId: live.current.item?.Id,
    MediaSourceId: live.current.stream?.source.Id,
    PlaySessionId: live.current.stream?.playSessionId,
    PlayMethod: live.current.stream?.method,
    LiveStreamId: live.current.stream?.source.LiveStreamId,
    AudioStreamIndex: live.current.audioIndex ?? undefined,
    SubtitleStreamIndex: live.current.subtitleIndex ?? undefined,
    PositionTicks: Math.round(now.time * TICKS),
    IsPaused: now.paused,
    CanSeek: true,
    RepeatMode: 'RepeatNone',
  });
  const quiet = p => p.catch(e => console.log('report', e.message));
  const progress = () => { if (now.started) { now.reported = Date.now(); quiet(api.reportProgress({...state(), EventName: 'timeupdate'})); } };
  const stopped = useCallback(() => {
    if (!now.started) return Promise.resolve();
    now.started = false;
    const body = state();
    const s = live.current.stream;
    return quiet(api.reportStopped(body)).then(() => { if (s?.method === 'Transcode') quiet(api.stopEncoding(s.playSessionId)); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  live.current = {item, stream, audioIndex, subtitleIndex};

  // ---- loading

  const load = useCallback(async (it, options) => {
    now.attempt += 1;
    const attempt = now.attempt;
    setBuffering(true);
    setError(null);
    const relay = options.relay ?? needsRelay();
    const own = options.own ?? hasDirectPlayer();
    now.own = own;
    now.direct = options.direct !== false;
    now.options = options;
    try {
      const s = await negotiate(it.Id, {...options, own});
      if (attempt !== now.attempt) return;
      console.log('player', s.method, s.own ? 'direct player' : 'TV player', relay ? 'relayed' : '', s.source.Container, s.uri.replace(/ApiKey=[^&]+/i, 'ApiKey=…'));
      setAudioIndex(options.audioIndex ?? s.source.DefaultAudioStreamIndex ?? null);
      setSubtitleIndex(options.subtitleIndex ?? s.source.DefaultSubtitleStreamIndex ?? -1);
      now.time = (options.startTicks ?? 0) / TICKS;
      setTime(now.time);
      setLength((s.source.RunTimeTicks ?? it.RunTimeTicks ?? 0) / TICKS);
      setOwnTexts([]);
      setStream({...s, start: now.time, relay, attempt});
    } catch (e) {
      if (attempt === now.attempt) setError(e.message === 'NoCompatibleStream' ? 'This client isn’t compatible with the media and the server isn’t sending a compatible media format.' : e.message);
    }
  }, [now]);

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const it = await api.item(ids[index]);
        if (gone) return;
        setItem(it);
        setUpNext(null);
        now.upNextShown = false;
        setSegments([]);
        setStream(null);
        const p = index === 0 ? route.params : {};
        load(it, {startTicks: p.startTicks ?? 0, mediaSourceId: p.mediaSourceId, audioIndex: p.audioIndex, subtitleIndex: p.subtitleIndex});
        api.mediaSegments(it.Id).then(s => !gone && setSegments(s));
      } catch (e) {
        if (!gone) setError(e.message);
      }
    })();
    return () => { gone = true; };
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    now.attempt += 1;
    Object.values(timers).forEach(clearTimeout);
    stopped().then(() => {
      client.invalidateQueries({queryKey: ['home']});
      client.invalidateQueries({queryKey: ['item']});
      client.invalidateQueries({queryKey: ['items']});
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the same item again from here, with other tracks or quality
  const reload = options => {
    stopped();
    load(item, {mediaSourceId: stream?.source.Id, audioIndex: audioIndex ?? undefined, subtitleIndex: subtitleIndex ?? undefined,
      direct: now.direct, own: now.own, relay: stream?.relay, ...options, startTicks: Math.round(now.time * TICKS)});
  };
  const onError = e => {
    console.log('player error', JSON.stringify(e).slice(0, 300));
    // the TV reports one failure several times; loading again already?
    if (stream.attempt !== now.attempt) return;
    // by the TV's player; through the app's runtime (see playback.js), then converted by the server, as jellyfin-web does
    if (stream.own) { reload({own: false}); return; }
    if (!stream.relay) { reload({relay: true}); return; }
    if (now.direct) { reload({direct: false}); return; }
    setError(e?.error?.errorText ?? 'The video can’t be played.');
  };

  const next = useCallback(() => {
    if (!nextId) { navigation.goBack(); return; }
    stopped();
    setIndex(i => i + 1);
  }, [nextId, navigation, stopped]);

  // ---- controls

  const hide = useCallback(() => { setOsd(null); setSlider(false); }, []);
  const show = useCallback(focus => {
    setOsd(o => o ?? focus ?? 'pause');
    clearTimeout(timers.hide);
    timers.hide = setTimeout(hide, HIDE_AFTER);
  }, [hide, timers]);
  useEffect(() => { // no hiding while a menu is open
    if (menu) clearTimeout(timers.hide);
    else if (osd) show();
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const p = !now.paused;
    now.paused = p;
    setPaused(p);
    progress();
  };
  // a seek goes out once the keys rest
  const seekTo = seconds => {
    const t = Math.max(0, length ? Math.min(length - 2, seconds) : seconds);
    now.target = t;
    setTarget(t);
    clearTimeout(timers.seek);
    timers.seek = setTimeout(() => {
      now.time = t;
      now.target = null;
      setTime(t);
      setTarget(null);
      video.current?.seek(t);
      progress();
    }, 500);
  };
  const skip = seconds => seekTo((now.target ?? now.time) + seconds);

  useTVEventHandler(e => {
    if (e.eventKeyAction !== 0 || menu || error || !item) return;
    const hidden = osd === null && !upNext;
    switch (e.eventType) {
      case 'select':
        if (hidden && !segment) { now.shownAt = Date.now(); toggle(); show('pause'); } else if (osd) show();
        break;
      case 'playPause': toggle(); show('pause'); break;
      case 'play': if (now.paused) toggle(); show('pause'); break;
      case 'pause': if (!now.paused) toggle(); show('pause'); break;
      case 'stop': navigation.goBack(); break;
      case 'rewind': skip(-settings.skipBack); show('slider'); break;
      case 'fastForward': skip(settings.skipForward); show('slider'); break;
      case 'next': if (nextId) next(); break;
      case 'left': case 'right':
        if (upNext) break;
        if (hidden || slider) skip(e.eventType === 'left' ? -settings.skipBack : settings.skipForward);
        show('slider');
        break;
      case 'up': case 'down': if (!upNext) show('pause'); break;
      default:
    }
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menu) { setMenu(null); return true; }
      if (osd && !error) { hide(); return true; }
      if (upNext) { setUpNext(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [menu, osd, upNext, error, hide]);
  // the OK that brought the controls up is also a press on the button that took the focus
  const pressed = action => () => { if (Date.now() - (now.shownAt ?? 0) < 500) return; show(); action(); };

  // ---- the player's events

  const onLoad = e => {
    if (stream.own) setOwnTexts(e.textTracks);
    setBuffering(false);
    now.started = true;
    if (stream.relay && !stream.own) rememberRelay();
    quiet(api.reportStart(state()));
  };
  const onProgress = e => {
    if (now.target != null) return;
    now.time = e.currentTime;
    setTime(e.currentTime);
    if (Date.now() - now.reported > 10000) progress();
    // Up Next: jellyfin-web's showComingUpNextIfNeeded
    const left = length - e.currentTime;
    if (item?.Type === 'Episode' && nextId && settings.autoplayNext && !now.upNextShown && length >= 600) {
      const at = length >= 3000 ? 40 : length >= 2400 ? 35 : 30;
      if (left <= at && left >= 20 && !osd) {
        now.upNextShown = true;
        api.item(nextId).then(setUpNext, () => {});
      }
    }
  };
  const onEnd = () => {
    now.time = length || now.time;
    if (settings.autoplayNext && nextId) next();
    else navigation.goBack();
  };

  const shown = target ?? time;
  const segment = !osd && !upNext ? segments.find(s => s.Type !== 'Outro' && time * TICKS >= s.StartTicks && time * TICKS < s.EndTicks - 3 * TICKS) : null;
  const subtitleStreams = stream?.subtitles ?? [];
  const external = subtitleStreams.filter(s => s.uri);
  const chosen = external.findIndex(s => s.Index === subtitleIndex);
  const inside = subtitleStreams.find(s => s.Index === subtitleIndex && s.inside);
  const ownText = ownTexts.findIndex(t => (t.file ? t.file.uri === external[chosen]?.uri : t.stream === inside?.fileIndex));
  const audioPosition = stream?.audio.findIndex(s => s.Index === audioIndex) ?? -1;

  const chooseAudio = i => {
    setMenu(null);
    if (stream.direct) { setAudioIndex(i.index); now.options = {...now.options, audioIndex: i.index}; } else reload({audioIndex: i.index});
  };
  const chooseSubtitle = i => {
    setMenu(null);
    const burned = n => n >= 0 && !subtitleStreams.some(s => s.Index === n && (s.uri || s.inside));
    if (burned(i.index) || burned(subtitleIndex)) reload({subtitleIndex: i.index});
    else setSubtitleIndex(i.index);
  };
  const menus = {
    audio: {title: 'Audio', onSelect: chooseAudio, items: (stream?.audio ?? []).map(s => ({id: String(s.Index), index: s.Index, title: languageName(s), selected: s.Index === audioIndex}))},
    subtitles: {title: 'Subtitles', onSelect: chooseSubtitle, items: [{id: '-1', index: -1, title: 'Off', selected: !(subtitleIndex >= 0)},
      ...subtitleStreams.map(s => ({id: String(s.Index), index: s.Index, title: languageName(s), selected: s.Index === subtitleIndex}))]},
    quality: {title: 'Quality', items: QUALITY.map(([value, title]) => ({id: String(value), value, title, selected: value === settings.maxBitrate})),
      onSelect: i => { setMenu(null); setSetting('maxBitrate', i.value); reload({direct: true, own: hasDirectPlayer()}); }},
  };

  const textTracks = external.map(s => ({title: languageName(s), language: s.Language ?? '', type: 'text/vtt', uri: s.uri}));
  const subtitleStyle = {fontSize: Math.round(48 * settings.subtitleSize), paddingBottom: osd ? 260 : 60};
  return (
    <View style={styles.root}>
      {stream?.own ? (
        <DirectVideo key={stream.attempt} ref={video} style={StyleSheet.absoluteFill} resizeMode="contain" paused={paused}
          source={{uri: stream.uri, startPosition: Math.round(stream.start * 1000)}}
          selectedAudioTrack={audioPosition >= 0 ? {type: 'index', value: audioPosition} : undefined}
          selectedTextTrack={ownText >= 0 ? {type: 'index', value: ownText} : {type: 'disabled'}} subtitleStyle={subtitleStyle}
          textTracks={textTracks}
          onLoad={onLoad} onProgress={onProgress} onEnd={onEnd} onError={onError} onBuffer={e => setBuffering(e.isBuffering)} />
      ) : stream ? (
        <Video key={stream.attempt} ref={video} style={StyleSheet.absoluteFill} resizeMode="contain" paused={paused}
          source={{uri: stream.uri, startPosition: Math.round(stream.start * 1000), headers: stream.relay ? relayHeaders() : undefined}} loadTimeout={60000}
          selectedAudioTrack={stream.direct && stream.audio.length > 1 && audioPosition >= 0 ? {type: 'index', value: audioPosition} : undefined}
          textTracks={textTracks}
          selectedTextTrack={chosen >= 0 ? {type: 'index', value: chosen} : {type: 'disabled'}}
          subtitleStyle={{...subtitleStyle, subtitlesFollowVideo: false}}
          onLoad={onLoad} onProgress={onProgress} onEnd={onEnd} onError={onError} onBuffer={e => setBuffering(e.isBuffering)} />
      ) : null}
      {buffering && !error ? <Spinner /> : null}

      {error ? (
        <View style={styles.error}>
          <Message title="Playback Error" text={error}><Button title="Got It" preferred style={{marginTop: em(1), width: 320}} onPress={() => navigation.goBack()} /></Message>
        </View>
      ) : null}

      {osd && item && !error ? (
        <>
          <View pointerEvents="none" style={styles.topShade}>
            <T size={1.17} color="#eee" numberOfLines={1} style={{marginLeft: PAD, marginTop: em(1)}}>{item.SeriesName ?? item.Name}</T>
          </View>
          <View style={styles.bottomShade}>
            <T size={1.17} color={colors.white} numberOfLines={1}>{item.Type === 'Episode' ? displayName(item) : item.Name}</T>
            <MediaInfo item={item} ends={false} style={{marginTop: 4, marginBottom: em(0.3)}} />
            <View style={{flexDirection: 'row', alignItems: 'center'}}>
              <T color={colors.white} style={styles.clock}>{clock(shown)}</T>
              <Pressable style={styles.slider} hasTVPreferredFocus={osd === 'slider'} onFocus={() => { setSlider(true); show(); }} onBlur={() => setSlider(false)} onPress={pressed(toggle)} accessibilityLabel="Position">
                <View style={styles.bar}><View style={{height: '100%', width: length ? `${Math.min(100, (shown / length) * 100)}%` : 0, backgroundColor: colors.primary}} /></View>
                <View style={[styles.thumb, {left: length ? Math.min(1, shown / length) * (SLIDER - 30) : 0}, slider && {transform: [{scale: 1.3}]}]} />
              </Pressable>
              <T color={colors.white} style={[styles.clock, {textAlign: 'right'}]}>{clock(length)}</T>
            </View>
            <View style={styles.buttons}>
              {index > 0 ? <OsdButton icon="skip-previous" label="Previous" onFocus={() => show()} onPress={pressed(() => { stopped(); setIndex(i => i - 1); })} /> : null}
              <OsdButton icon="fast-rewind" label="Rewind" onFocus={() => show()} onPress={pressed(() => skip(-settings.skipBack))} />
              <OsdButton icon={paused ? 'play-arrow' : 'pause'} label={paused ? 'Play' : 'Pause'} preferred={osd === 'pause'} onFocus={() => show()} onPress={pressed(toggle)} />
              <OsdButton icon="fast-forward" label="Fast forward" onFocus={() => show()} onPress={pressed(() => skip(settings.skipForward))} />
              {nextId ? <OsdButton icon="skip-next" label="Next" onFocus={() => show()} onPress={pressed(next)} /> : null}
              <T style={{flex: 1, marginLeft: em(1)}}>{length ? endsAt(length - shown) : ''}</T>
              {subtitleStreams.length ? <OsdButton icon="closed-caption" label="Subtitles" onFocus={() => show()} onPress={pressed(() => setMenu('subtitles'))} /> : null}
              {stream?.audio.length > 1 ? <OsdButton icon="audiotrack" label="Audio" onFocus={() => show()} onPress={pressed(() => setMenu('audio'))} /> : null}
              <OsdButton icon="settings" label="Settings" onFocus={() => show()} onPress={pressed(() => setMenu('quality'))} />
            </View>
          </View>
        </>
      ) : null}

      {segment && !error ? (
        <View style={styles.skip}><Button title={`Skip ${segment.Type}`} preferred onPress={() => { const t = segment.EndTicks / TICKS; now.time = t; setTime(t); video.current?.seek(t); }} /></View>
      ) : null}

      {upNext && !osd && !error ? (
        <View style={styles.upNext}>
          <T size={1.5} color={colors.white}>Next Episode Playing in <T size={1.5} color={colors.primary}>{Math.max(0, Math.round(length - time))} Seconds</T></T>
          <T size={1.17} color={colors.white} numberOfLines={1} style={{marginVertical: em(0.3)}}>{upNext.SeriesName} - {displayName(upNext)}</T>
          <MediaInfo item={upNext} ends={false} />
          <View style={{flexDirection: 'row', justifyContent: 'flex-end', marginTop: em(0.8)}}>
            <Button title="Start Now" preferred onPress={next} style={{marginRight: em(0.6)}} />
            <Button title="Hide" onPress={() => setUpNext(null)} />
          </View>
        </View>
      ) : null}

      <ActionSheet visible={!!menu} {...(menus[menu] ?? {items: []})} onClose={() => setMenu(null)} />
    </View>
  );
}

const SLIDER = WIDTH - 2 * em(1.5) - 2 * 130 - 2 * em(0.4);
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#000'},
  error: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, justifyContent: 'center', backgroundColor: colors.bg},
  topShade: {position: 'absolute', left: 0, top: 0, right: 0, height: em(7.5), experimental_backgroundImage: 'linear-gradient(180deg, rgba(16,16,16,0.75) 0%, rgba(16,16,16,0) 100%)'},
  bottomShade: {position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: em(6), paddingBottom: em(1.5), paddingHorizontal: em(1.5),
    experimental_backgroundImage: 'linear-gradient(0deg, rgba(16,16,16,0.85) 0%, rgba(16,16,16,0) 100%)'},
  clock: {width: 130},
  slider: {width: SLIDER, height: em(1.5), marginHorizontal: em(0.4), justifyContent: 'center'},
  bar: {height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.3)', marginHorizontal: 15},
  thumb: {position: 'absolute', top: (em(1.5) - 30) / 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary},
  buttons: {flexDirection: 'row', alignItems: 'center', marginTop: em(0.25)},
  osdButton: {padding: em(0.5), marginHorizontal: em(0.29)},
  skip: {position: 'absolute', right: 96, bottom: 160},
  upNext: {position: 'absolute', right: em(2), bottom: em(2), width: em(30), padding: em(1), borderRadius: 20, backgroundColor: 'rgba(16,16,16,0.88)'},
});
