// The video player (playback/video, TV layout). With the controls hidden: OK pauses, LEFT / RIGHT
// seek, UP / DOWN show the controls. They hide after 3 s; BACK hides them, then leaves.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler, Pressable, StyleSheet, View} from 'react-native';
import DirectVideo from '@react-native-webos/direct-player';
import {useQueryClient} from '@tanstack/react-query';
import {TVFocusGuideView, useTVEventHandler, Video} from 'react-native-webos-core';
import * as api from '../api';
import {Clock} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import {ActionSheet, Button, Chip, Icon, Message, Spinner, T} from '../components/ui';
import {clock, displayName, endsAt, languageName, timeOfDay} from '../format';
import {hasDirectPlayer, needsRelay, negotiate, relayHeaders, rememberRelay, TICKS} from '../playback';
import {setSetting, useStore} from '../storage';
import {colors, em, glass, HEIGHT, PAD, WIDTH} from '../theme';
import {QUALITY} from './User';

const HIDE_AFTER = 3000;

// round: glass, white when focused; `big`: the play button, white always; `on`: blue (a choice is made)
function OsdButton({icon, label, onPress, preferred, onFocus, onBlur, big, small, on, innerRef, nextFocusRight, nextFocusLeft}) {
  const size = big ? 104 : small ? 68 : 80;
  return (
    <Pressable ref={innerRef} nextFocusRight={nextFocusRight} nextFocusLeft={nextFocusLeft} onPress={onPress} hasTVPreferredFocus={preferred} onFocus={onFocus} onBlur={onBlur} accessibilityLabel={label} accessibilityRole="button"
      style={({focused}) => [styles.osdButton, {width: size, height: size, borderRadius: size / 2}, big ? {backgroundColor: colors.white} : on ? {backgroundColor: colors.primary} : glass,
        focused && {backgroundColor: colors.white, boxShadow: '0 0 0 4px rgba(0,164,220,0.65)', transform: [{scale: 1.1}]}]}>
      {({focused}) => <Icon name={icon} size={big ? 2.3 : small ? 1.3 : 1.6} color={big || focused ? '#0b0b0c' : on ? colors.onPrimary : colors.white} />}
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
  const playRef = useRef(null), toolsRef = useRef(null);
  const now = useRef({time: 0, paused: false, attempt: 0, reported: 0}).current;
  const timers = useRef({}).current;
  const live = useRef({});
  const nextId = ids[index + 1];
  const isLive = item?.Type === 'TvChannel';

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
    CanSeek: live.current.item?.Type !== 'TvChannel',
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
        let it = await api.item(ids[index]);
        // a channel: with what it shows now
        if (it.Type === 'TvChannel') it = {...it, ...(await api.liveChannel(it.Id).catch(() => ({})))};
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
      case 'rewind': if (!isLive) { skip(-settings.skipBack); show('slider'); } break;
      case 'fastForward': if (!isLive) { skip(settings.skipForward); show('slider'); } break;
      case 'next': if (nextId) next(); break;
      case 'left': case 'right':
        if (upNext) break;
        if (isLive) { if (hidden) show('pause'); break; }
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
  const program = isLive ? item.CurrentProgram : null;
  const liveDone = program ? Math.max(0, Math.min(100, (Date.now() - new Date(program.StartDate)) / (new Date(program.EndDate) - new Date(program.StartDate)) * 100)) : 100;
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
          <View pointerEvents="none" style={styles.shade} />
          <View pointerEvents="none" style={styles.top}>
            <View style={{flex: 1}}>
              {isLive ? <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 6}}><Chip text="● LIVE" color={colors.live} /><T weight={700} color="rgba(255,255,255,0.8)">{[item.ChannelNumber, item.Name].filter(Boolean).join(' · ')}</T></View> : null}
              <T size={1.5} weight={800} color={colors.white} numberOfLines={1}>{isLive ? program?.Name ?? item.Name : item.SeriesName ?? item.Name}</T>
              <T size={0.9} color="rgba(255,255,255,0.65)" numberOfLines={1}>
                {isLive ? program ? `${timeOfDay(new Date(program.StartDate))} – ${timeOfDay(new Date(program.EndDate))}` : 'No guide information'
                  : [item.Type === 'Episode' ? displayName(item) : item.ProductionYear, stream?.direct ? 'Direct play' : 'Transcoding'].filter(Boolean).join(' · ')}
              </T>
            </View>
            <View style={{alignItems: 'flex-end'}}>
              <Clock />
              {!isLive && length ? <T size={0.9} color="rgba(255,255,255,0.65)">{endsAt(length - shown)}</T> : null}
            </View>
          </View>
          <View style={styles.bottom}>
            {isLive ? (
              <View style={styles.bar}><View style={{height: '100%', width: `${liveDone}%`, borderRadius: 4, backgroundColor: colors.live}} /></View>
            ) : (
              <Pressable style={styles.slider} hasTVPreferredFocus={osd === 'slider'} onFocus={() => { setSlider(true); show(); }} onBlur={() => setSlider(false)} onPress={pressed(toggle)} accessibilityLabel="Position">
                <View style={styles.bar}><View style={{height: '100%', borderRadius: 4, width: length ? `${Math.min(100, (shown / length) * 100)}%` : 0, backgroundColor: colors.primary}} /></View>
                <View style={[styles.thumb, {left: length ? Math.min(1, shown / length) * SLIDER - 14 : -14}, slider && {transform: [{scale: 1.35}], boxShadow: '0 0 0 4px rgba(0,164,220,0.65)'}]} />
              </Pressable>
            )}
            <View style={styles.times}>
              <T weight={600} color="rgba(255,255,255,0.8)">{isLive ? program ? timeOfDay(new Date(program.StartDate)) : '' : clock(shown)}</T>
              <T weight={600} color="rgba(255,255,255,0.8)">{isLive ? program ? timeOfDay(new Date(program.EndDate)) : '' : length ? `−${clock(Math.max(0, length - shown))}` : ''}</T>
            </View>
            <View style={styles.buttons}>
              {index > 0 ? <OsdButton icon="skip-previous" label="Previous" onFocus={() => show()} onPress={pressed(() => { stopped(); setIndex(i => i - 1); })} /> : null}
              {isLive ? null : <OsdButton icon="fast-rewind" label="Rewind" onFocus={() => show()} onPress={pressed(() => skip(-settings.skipBack))} />}
              <OsdButton big innerRef={playRef} icon={paused ? 'play-arrow' : 'pause'} label={paused ? 'Play' : 'Pause'} preferred={osd === 'pause'} onFocus={() => show()} onPress={pressed(toggle)} />
              {isLive ? null : <OsdButton icon="fast-forward" label="Fast forward" onFocus={() => show()} onPress={pressed(() => skip(settings.skipForward))} />}
              {nextId ? <OsdButton icon="skip-next" label="Next" onFocus={() => show()} onPress={pressed(next)} /> : null}
              {/* (the bar above is nearer than the buttons at the right: Right and Left are told where to go) */}
              <TVFocusGuideView destinations={[toolsRef]} style={{width: 2, height: 80}} />
              <View style={styles.tools}>
                <TVFocusGuideView destinations={[playRef]} style={{width: 2, height: 60}} />
                {stream?.audio.length > 1 ? <OsdButton small icon="audiotrack" label="Audio" onFocus={() => show()} onPress={pressed(() => setMenu('audio'))} /> : null}
                {subtitleStreams.length ? <OsdButton small on={subtitleIndex >= 0} icon="closed-caption" label="Subtitles" onFocus={() => show()} onPress={pressed(() => setMenu('subtitles'))} /> : null}
                <OsdButton small innerRef={toolsRef} icon="settings" label="Settings" onFocus={() => show()} onPress={pressed(() => setMenu('quality'))} />
              </View>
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

const SLIDER = WIDTH - 2 * PAD;
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#000'},
  error: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, justifyContent: 'center', backgroundColor: colors.bg},
  shade: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, experimental_backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.88) 100%)'},
  top: {position: 'absolute', left: PAD, right: PAD, top: 52, flexDirection: 'row', alignItems: 'flex-start'},
  bottom: {position: 'absolute', left: PAD, right: PAD, bottom: 48},
  slider: {width: SLIDER, height: 40, justifyContent: 'center'},
  bar: {height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)', marginVertical: 16},
  thumb: {position: 'absolute', top: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white},
  times: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  buttons: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8, height: 120},
  tools: {position: 'absolute', right: 0, flexDirection: 'row', alignItems: 'center'},
  osdButton: {alignItems: 'center', justifyContent: 'center', marginHorizontal: 12},
  skip: {position: 'absolute', right: 96, bottom: 160},
  upNext: {position: 'absolute', right: em(2), bottom: em(2), width: em(30), padding: em(1), borderRadius: 20, backgroundColor: 'rgba(16,16,16,0.88)'},
});
