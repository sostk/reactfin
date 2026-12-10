// The video player (playback/video, TV layout). With the controls hidden: OK pauses, LEFT / RIGHT
// seek, UP / DOWN show the controls. They hide after 3 s; BACK hides them, then leaves.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler, findNodeHandle, Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import DirectVideo from '@react-native-webos/direct-player';
import {useQueryClient} from '@tanstack/react-query';
import {TVFocusGuideView, useTVEventHandler, Video} from 'react-native-webos-core';
import * as api from '../api';
import {Clock} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import {Button, Chip, Icon, IconButton, Message, Spinner, T} from '../components/ui';
import {clock, displayName, endsAt, languageName, timeOfDay} from '../format';
import {hasDirectPlayer, needsRelay, negotiate, relayHeaders, rememberRelay, startTracks, subtitleLook, TICKS} from '../playback';
import {currentServer, getState, rememberSeries, seriesChoices, setSetting, useStore} from '../storage';
import {accent, colors, em, glass, HEIGHT, PAD, WIDTH} from '../theme';
import {QUALITY} from './User';

const HIDE_AFTER = 3000;

// The panel at the right for subtitles, audio, speed and quality: a choice a line, the chosen one
// ticked; focus stays in it until BACK
function SidePanel({title, items, onSelect, footers = [], empty, wide}) {
  const selected = Math.max(0, items.findIndex(i => i.selected));
  return (
    <TVFocusGuideView trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={[styles.panel, wide && {width: 620}]}>
      <T size={0.95} weight={800} color={colors.white} style={{paddingHorizontal: 14, paddingTop: 8, paddingBottom: 14}}>{title}</T>
      {empty ? <T size={0.7} color="rgba(255,255,255,0.5)" style={{paddingHorizontal: 14, paddingBottom: 10}}>{empty}</T> : null}
      <ScrollView style={{maxHeight: 440}}>
        {items.map((it, i) => it.facts ? (
          // a heading and its facts (playback info): focusable only so Up / Down scroll
          <Pressable key={it.id} hasTVPreferredFocus={i === 0} onPress={() => onSelect(it)} style={({focused}) => [styles.facts, focused && {backgroundColor: 'rgba(255,255,255,0.1)'}]}>
            <T size={0.66} weight={800} color={colors.primary} style={{marginBottom: 6, letterSpacing: 1}}>{it.title.toUpperCase()}</T>
            {it.facts.map(([k, v]) => (
              <View key={k} style={{flexDirection: 'row', paddingVertical: 3}}>
                <T size={0.7} color="rgba(255,255,255,0.55)" style={{width: 200}}>{k}</T>
                <T size={0.7} weight={600} color={colors.white} style={{flex: 1}}>{v}</T>
              </View>
            ))}
          </Pressable>
        ) : (
          <Pressable key={it.id} hasTVPreferredFocus={i === selected} onPress={() => onSelect(it)} accessibilityLabel={it.title} accessibilityState={{selected: !!it.selected}}
            style={({focused}) => [styles.choice, focused && {backgroundColor: colors.white}]}>
            {({focused}) => (
              <>
                <View style={{width: 40}}>{it.selected ? <Icon name="check" size={1.05} color={focused ? '#0b0b0c' : colors.primary} /> : null}</View>
                <View style={{flex: 1}}>
                  <T size={0.82} weight={700} numberOfLines={1} color={focused ? '#0b0b0c' : colors.white}>{it.title}</T>
                  {it.aside ? <T size={0.63} numberOfLines={1} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.5)'}>{it.aside}</T> : null}
                </View>
              </>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {footers.map((footer, i) => (
        <Pressable key={footer.title} onPress={footer.onPress} style={({focused}) => [styles.panelFooter, i > 0 && styles.nextFooter, focused && {backgroundColor: colors.white}]}>
          {({focused}) => (
            <>
              <T size={0.74} color={focused ? 'rgba(11,11,12,0.65)' : 'rgba(255,255,255,0.65)'}>{footer.title}</T>
              <T size={0.74} weight={700} color={focused ? '#0b0b0c' : colors.white}>{footer.value}</T>
            </>
          )}
        </Pressable>
      ))}
    </TVFocusGuideView>
  );
}

// a track's name ("English", "Commentary"): the first part of the server's "English - AAC - Stereo - Default"
const trackName = s => (s.DisplayTitle ?? '').split(' - ')[0] || languageName(s);
const layout = s => { const l = s.ChannelLayout ?? (s.Channels ? `${s.Channels} channels` : null); return l && l[0].toUpperCase() + l.slice(1); };
// what kind a subtitle or audio track is, for the panel
const CODECS = {pgssub: 'PGS · picture', hdmv_pgs_subtitle: 'PGS · picture', dvdsub: 'DVD · picture', dvd_subtitle: 'DVD · picture', dvbsub: 'DVB · picture',
  ass: 'ASS · styled', ssa: 'SSA · styled', subrip: 'SRT · text', srt: 'SRT · text', webvtt: 'WebVTT · text', vtt: 'WebVTT · text', mov_text: 'Text'};
const trackKind = s => (s.Type === 'Audio'
  ? [s.Codec?.toUpperCase(), layout(s), s.IsDefault ? 'Default' : null].filter(Boolean).join(' · ')
  : [CODECS[(s.Codec ?? '').toLowerCase()] ?? s.Codec?.toUpperCase(), s.IsForced ? 'Forced' : null, s.IsExternal ? 'File' : null].filter(Boolean).join(' · '));
// 4K HDR, 1080p…: the version playing
function quality(source) {
  const v = source?.MediaStreams?.find(x => x.Type === 'Video');
  if (!v) return null;
  const size = v.Width >= 3800 ? '4K' : v.Height ? `${v.Height >= 1070 ? 1080 : v.Height >= 710 ? 720 : v.Height}p` : null;
  const range = /DOVI/i.test(v.VideoRangeType ?? '') ? 'Dolby Vision' : /HDR|HLG/i.test(v.VideoRangeType ?? '') ? 'HDR' : null;
  return [size, range].filter(Boolean).join(' ');
}
// Playback info: what plays, how, and why it's converted
const kbps = b => (b ? b >= 1e6 ? `${(b / 1e6).toFixed(1)} Mbps` : `${Math.round(b / 1e3)} kbps` : null);
const REASONS = {ContainerNotSupported: 'Container not supported', VideoCodecNotSupported: 'Video codec not supported', AudioCodecNotSupported: 'Audio codec not supported',
  SubtitleCodecNotSupported: 'Subtitles not supported', ContainerBitrateExceedsLimit: 'Bitrate above the limit', VideoBitrateNotSupported: 'Video bitrate above the limit',
  AudioChannelsNotSupported: 'Audio channels not supported', VideoResolutionNotSupported: 'Resolution not supported', VideoRangeTypeNotSupported: 'HDR type not supported',
  VideoLevelNotSupported: 'Video level not supported', VideoProfileNotSupported: 'Video profile not supported', VideoFramerateNotSupported: 'Frame rate not supported'};
function playbackInfo(stream, audioIndex, subtitleIndex, rate) {
  const src = stream.source;
  const all = src.MediaStreams ?? [];
  const v = all.find(x => x.Type === 'Video');
  const a = all.find(x => x.Index === audioIndex) ?? stream.audio[0];
  const t = all.find(x => x.Index === subtitleIndex);
  const reasons = (/[?&]TranscodeReasons=([^&]*)/.exec(src.TranscodingUrl ?? '')?.[1] ?? '').split(/%2C|,/).filter(Boolean);
  const row = (title, facts) => ({id: title, title, facts: facts.filter(f => f[1] != null && f[1] !== '')});
  return [
    row('Playback', [['Method', stream.direct ? 'Direct play' : 'Transcoding'], ['Player', stream.own ? 'App player' : 'TV player'],
      ...(stream.direct ? [] : [['Reason', reasons.map(r => REASONS[r] ?? r).join(', ') || 'Not given']]),
      ['Through the app', stream.relay ? 'Yes' : null], ['Speed', rate !== 1 ? `${rate}×` : null]]),
    row('File', [['Container', src.Container?.toUpperCase()], ['Size', src.Size ? `${(src.Size / 1073741824).toFixed(2)} GB` : null], ['Bitrate', kbps(src.Bitrate)]]),
    ...(v ? [row('Video', [['Codec', [v.Codec?.toUpperCase(), v.Profile].filter(Boolean).join(' ')], ['Resolution', v.Width ? `${v.Width}×${v.Height}` : null],
      ['Frame rate', v.RealFrameRate ? `${Math.round(v.RealFrameRate * 100) / 100} fps` : null], ['Range', [v.VideoRangeType ?? v.VideoRange, v.BitDepth ? `${v.BitDepth}-bit` : null].filter(Boolean).join(' · ')],
      ['Bitrate', kbps(v.BitRate)]])] : []),
    ...(a ? [row('Audio', [['Track', trackName(a)], ['Codec', a.Codec?.toUpperCase()], ['Channels', layout(a)],
      ['Sample rate', a.SampleRate ? `${a.SampleRate / 1000} kHz` : null], ['Bitrate', kbps(a.BitRate)]])] : []),
    row('Subtitles', [['Track', t ? trackName(t) : 'Off'], ['Kind', t ? trackKind(t) : null]]),
  ];
}
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
// subtitle timing, ms: -5 s to +5 s
const OFFSETS = [-5000, -4000, -3000, -2500, -2000, -1500, -1000, -750, -500, -250, -100, 0, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000];
const offsetName = ms => (ms === 0 ? 'In sync' : `${ms > 0 ? '+' : '−'}${(Math.abs(ms) / 1000).toFixed(Math.abs(ms) % 1000 && Math.abs(ms) % 500 ? 2 : 1)} s`);
const SIZES = [[0.75, 'Small'], [1, 'Medium'], [1.3, 'Large'], [1.6, 'Extra large']];

// The picture at a time, from the server's trickplay tiles (rows of small pictures in one image)
function Trickplay({item, sourceId, seconds}) {
  const sets = item.Trickplay?.[sourceId];
  const width = sets ? Object.keys(sets).map(Number).sort((a, b) => a - b).find(w => w >= 240) ?? Math.max(...Object.keys(sets).map(Number)) : null;
  const t = width ? sets[width] : null;
  if (!t) return null;
  const n = Math.min(t.ThumbnailCount - 1, Math.floor((seconds * 1000) / t.Interval));
  const perTile = t.TileWidth * t.TileHeight;
  const within = n % perTile;
  const scale = THUMB / t.Width;
  const server = currentServer();
  const uri = `${server.url}/Videos/${item.Id}/Trickplay/${width}/${Math.floor(n / perTile)}.jpg` + api.query({mediaSourceId: sourceId, ApiKey: server.token});
  return (
    <View style={{width: THUMB, height: Math.round(t.Height * scale), overflow: 'hidden', backgroundColor: '#000'}}>
      <Image source={{uri}} style={{position: 'absolute', width: t.TileWidth * t.Width * scale, height: t.TileHeight * t.Height * scale,
        left: -(within % t.TileWidth) * THUMB, top: -Math.floor(within / t.TileWidth) * t.Height * scale}} />
    </View>
  );
}

// round: glass, white when focused; `big`: the play button, white always; `on`: blue (a choice is made)
function OsdButton({icon, label, onPress, preferred, onFocus, onBlur, big, small, on, innerRef, nextFocusRight, nextFocusLeft}) {
  const size = big ? 100 : small ? 64 : 72;
  return (
    <Pressable ref={innerRef} nextFocusRight={nextFocusRight} nextFocusLeft={nextFocusLeft} onPress={onPress} hasTVPreferredFocus={preferred} onFocus={onFocus} onBlur={onBlur} accessibilityLabel={label} accessibilityRole="button"
      style={({focused}) => [styles.osdButton, {width: size, height: size, borderRadius: size / 2}, big ? {backgroundColor: colors.white} : on ? {backgroundColor: colors.primary} : glass,
        focused && {backgroundColor: colors.white, boxShadow: `0 0 0 4px ${accent(0.65)}`, transform: [{scale: 1.1}]}]}>
      {({focused}) => <Icon name={icon} size={big ? 2.2 : small ? 1.2 : 1.45} color={big || focused ? '#0b0b0c' : on ? colors.onPrimary : colors.white} />}
    </Pressable>
  );
}

export default function Player({navigation, route}) {
  const [ids, setIds] = useState(route.params.ids); // grows when a film turns out to be in parts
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
  const [rate, setRate] = useState(1);
  const [subtitleDelay, setSubtitleDelay] = useState(0); // ms, for this video only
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
  const parts = useRef(new Map()).current; // a part's id -> {n, of, name}: the film's parts play one after another
  const nextId = ids[index + 1];
  const isLive = item?.Type === 'TvChannel';
  const part = item ? parts.get(item.Id) : null;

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
    const {settings: prefs} = getState();
    const relay = options.relay ?? needsRelay();
    const own = options.own ?? (prefs.player !== 'tv' && hasDirectPlayer());
    const direct = options.direct ?? prefs.directPlay;
    now.own = own;
    now.direct = direct;
    try {
      let s = await negotiate(it.Id, {...options, direct, own});
      if (attempt !== now.attempt) return;
      if (options.audioIndex === undefined && options.subtitleIndex === undefined && it.Type !== 'TvChannel') {
        // the settings' languages and subtitle mode; the server again when it has to make the change
        const want = startTracks(s, prefs, seriesChoices(it.SeriesId));
        const burned = n => n >= 0 && !s.subtitles.some(t => t.Index === n && (t.uri || t.inside));
        const serverSubtitle = s.source.DefaultSubtitleStreamIndex ?? -1;
        const audioChange = want.audioIndex !== (s.source.DefaultAudioStreamIndex ?? null) && !s.direct;
        const subtitleChange = want.subtitleIndex !== serverSubtitle && (burned(want.subtitleIndex) || burned(serverSubtitle));
        options = {...options, audioIndex: want.audioIndex ?? undefined, subtitleIndex: want.subtitleIndex};
        if (audioChange || subtitleChange) {
          s = await negotiate(it.Id, {...options, direct, own});
          if (attempt !== now.attempt) return;
        }
      }
      now.options = options;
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
        if (it.PartCount > 1 && !parts.has(it.Id)) {
          const more = await api.additionalParts(it.Id).catch(() => []);
          if (gone) return;
          const of = more.length + 1;
          parts.set(it.Id, {n: 1, of, name: it.Name});
          more.forEach((m, i) => parts.set(m.Id, {n: i + 2, of, name: it.Name}));
          if (more.length) setIds(q => [...q.slice(0, index + 1), ...more.map(m => m.Id), ...q.slice(index + 1)]);
        }
        setItem(it);
        setRate(seriesChoices(it.SeriesId)?.rate ?? 1);
        setSubtitleDelay(0);
        setUpNext(null);
        now.upNextShown = false;
        setSegments([]);
        setStream(null);
        const p = index === 0 ? route.params : {};
        const rewind = p.startTicks > 0 ? getState().settings.resumeRewind * TICKS : 0;
        load(it, {startTicks: Math.max(0, (p.startTicks ?? 0) - rewind), mediaSourceId: p.mediaSourceId, audioIndex: p.audioIndex, subtitleIndex: p.subtitleIndex});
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
    if (item?.Type === 'Episode' && nextId && !parts.has(nextId) && settings.autoplayNext && !now.upNextShown && length >= 600) {
      const at = length >= 3000 ? 40 : length >= 2400 ? 35 : 30;
      if (left <= at && left >= 20 && !osd) {
        now.upNextShown = true;
        api.item(nextId).then(setUpNext, () => {});
      }
    }
  };
  const onEnd = () => {
    now.time = length || now.time;
    if (nextId && (settings.autoplayNext || parts.get(nextId)?.n > 1)) next(); // a film's next part, always
    else navigation.goBack();
  };

  const shown = target ?? time;
  const program = isLive ? item.CurrentProgram : null;
  const chapterAt = t => [...(item?.Chapters ?? [])].reverse().find(c => c.StartPositionTicks <= t * TICKS)?.Name;
  const liveDone = program ? Math.max(0, Math.min(100, (Date.now() - new Date(program.StartDate)) / (new Date(program.EndDate) - new Date(program.StartDate)) * 100)) : 100;
  // an intro, recap, preview or commercial playing now (media segments): a Skip button, skipped
  // by itself, or neither, as the settings say
  const inSegment = segments.find(s => s.Type !== 'Outro' && time * TICKS >= s.StartTicks && time * TICKS < s.EndTicks - 3 * TICKS);
  const segment = settings.skipSegments === 'ask' && !osd && !upNext ? inSegment : null;
  useEffect(() => {
    if (settings.skipSegments !== 'auto' || !inSegment || now.target != null) return;
    now.skipped = now.skipped ?? new Set();
    const key = `${item?.Id}:${inSegment.StartTicks}`;
    if (now.skipped.has(key)) return; // (seeking back into it plays it)
    now.skipped.add(key);
    const t = inSegment.EndTicks / TICKS;
    now.time = t;
    setTime(t);
    video.current?.seek(t);
  }, [inSegment, settings.skipSegments]); // eslint-disable-line react-hooks/exhaustive-deps
  const subtitleStreams = stream?.subtitles ?? [];
  // the first of the buttons at the right: where Right from the middle row goes
  const external = subtitleStreams.filter(s => s.uri);
  const chosen = external.findIndex(s => s.Index === subtitleIndex);
  const inside = subtitleStreams.find(s => s.Index === subtitleIndex && s.inside);
  const ownText = ownTexts.findIndex(t => (t.file ? t.file.uri === external[chosen]?.uri : t.stream === inside?.fileIndex));
  const audioPosition = stream?.audio.findIndex(s => s.Index === audioIndex) ?? -1;

  const chooseAudio = i => {
    setMenu(null);
    if (i.index == null || i.index === audioIndex) return;
    const chosen = stream?.audio.find(a => a.Index === i.index);
    if (chosen?.Language) rememberSeries(item?.SeriesId, {audioLanguage: chosen.Language});
    if (stream.direct) { setAudioIndex(i.index); now.options = {...now.options, audioIndex: i.index}; } else reload({audioIndex: i.index});
  };
  const chooseSubtitle = i => {
    setMenu(null);
    const chosen = subtitleStreams.find(t => t.Index === i.index);
    rememberSeries(item?.SeriesId, chosen ? {subtitleOff: false, forced: !!chosen.IsForced, subtitleLanguage: chosen.Language ?? ''}
      : {subtitleOff: true});
    const burned = n => n >= 0 && !subtitleStreams.some(s => s.Index === n && (s.uri || s.inside));
    if (burned(i.index) || burned(subtitleIndex)) reload({subtitleIndex: i.index});
    else setSubtitleIndex(i.index);
  };
  // subtitles the app draws can be shifted; ones burned into the picture can't
  const shownSubtitle = subtitleStreams.find(t => t.Index === subtitleIndex);
  const canShift = !!shownSubtitle && (!!shownSubtitle.uri || (!!stream?.own && !!shownSubtitle.inside));
  const subtitleSize = SIZES.find(x => x[0] === settings.subtitleSize)?.[1] ?? 'Medium';
  const menus = {
    audio: {title: 'Audio', onSelect: chooseAudio, empty: stream?.audio.length ? null : 'No audio track information', items: stream?.audio.length ? stream.audio.map(s => ({id: String(s.Index), index: s.Index, title: trackName(s), aside: trackKind(s), selected: s.Index === audioIndex}))
      : [{id: 'default', title: 'Default', selected: true}]},
    subtitles: {title: 'Subtitles', onSelect: chooseSubtitle, empty: subtitleStreams.length ? null : 'This video has no subtitles', items: [{id: '-1', index: -1, title: 'Off', selected: !(subtitleIndex >= 0)},
      ...subtitleStreams.map(s => ({id: String(s.Index), index: s.Index, title: trackName(s), aside: trackKind(s), selected: s.Index === subtitleIndex}))],
      footers: [{title: 'Size', value: subtitleSize, onPress: () => { const i = SIZES.findIndex(x => x[0] === settings.subtitleSize); setSetting('subtitleSize', SIZES[(i + 1) % SIZES.length][0]); }},
        ...(subtitleIndex >= 0 && canShift ? [{title: 'Timing', value: offsetName(subtitleDelay), onPress: () => setMenu('timing')}] : [])]},
    timing: {title: 'Subtitle timing', onSelect: i => { setMenu('subtitles'); setSubtitleDelay(i.value); },
      items: OFFSETS.map(v => ({id: String(v), value: v, title: offsetName(v), aside: v === 0 ? null : v > 0 ? 'Shown later' : 'Shown earlier', selected: v === subtitleDelay}))},
    speed: {title: 'Speed', onSelect: i => { setMenu(null); setRate(i.value); rememberSeries(item?.SeriesId, {rate: i.value}); }, items: SPEEDS.map(v => ({id: String(v), value: v, title: v === 1 ? 'Normal' : `${v}×`, selected: v === rate}))},
    info: {title: 'Playback info', wide: true, onSelect: () => setMenu(null), items: stream ? playbackInfo(stream, audioIndex, subtitleIndex, rate) : []},
    quality: {title: 'Quality', items: QUALITY.map(([value, title]) => ({id: String(value), value, title, selected: value === settings.maxBitrate})),
      onSelect: i => { setMenu(null); setSetting('maxBitrate', i.value); reload({direct: settings.directPlay, own: settings.player !== 'tv' && hasDirectPlayer()}); }},
  };

  const textTracks = external.map(s => ({title: languageName(s), language: s.Language ?? '', type: 'text/vtt', uri: s.uri}));
  const subtitleStyle = subtitleLook(settings, {direct: !!stream?.own, raise: osd ? 200 : 0});
  return (
    <View style={styles.root}>
      {stream?.own ? (
        <DirectVideo key={stream.attempt} ref={video} style={StyleSheet.absoluteFill} resizeMode="contain" paused={paused} rate={isLive ? 1 : rate}
          source={{uri: stream.uri, startPosition: Math.round(stream.start * 1000)}}
          selectedAudioTrack={audioPosition >= 0 ? {type: 'index', value: audioPosition} : undefined}
          selectedTextTrack={ownText >= 0 ? {type: 'index', value: ownText} : {type: 'disabled'}} subtitleStyle={subtitleStyle} subtitleDelay={subtitleDelay}
          textTracks={textTracks}
          onLoad={onLoad} onProgress={onProgress} onEnd={onEnd} onError={onError} onBuffer={e => setBuffering(e.isBuffering)} />
      ) : stream ? (
        <Video key={stream.attempt} ref={video} style={StyleSheet.absoluteFill} resizeMode="contain" paused={paused} rate={isLive ? 1 : rate}
          source={{uri: stream.uri, startPosition: Math.round(stream.start * 1000), headers: stream.relay ? relayHeaders() : undefined}} loadTimeout={60000}
          selectedAudioTrack={stream.direct && stream.audio.length > 1 && audioPosition >= 0 ? {type: 'index', value: audioPosition} : undefined}
          textTracks={textTracks}
          selectedTextTrack={chosen >= 0 ? {type: 'index', value: chosen} : {type: 'disabled'}}
          subtitleStyle={{...subtitleStyle, subtitlesFollowVideo: false}} subtitleDelay={subtitleDelay}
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
          <View style={styles.top}>
            <IconButton name="arrow-back" label="Back" onPress={pressed(() => navigation.goBack())} onFocus={() => show()} style={{marginRight: 20}} />
            <View style={{flex: 1}}>
              {isLive ? <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 4}}><Chip text="● LIVE" color={colors.live} /><T size={0.78} weight={700} color="rgba(255,255,255,0.8)">{[item.ChannelNumber, item.Name].filter(Boolean).join(' · ')}</T></View> : null}
              <T size={1.33} weight={800} color={colors.white} numberOfLines={1} style={{letterSpacing: -0.5}}>{isLive ? program?.Name ?? item.Name : item.SeriesName ?? part?.name ?? item.Name}</T>
              <T size={0.78} color="rgba(255,255,255,0.65)" numberOfLines={1}>
                {isLive ? program ? `${timeOfDay(new Date(program.StartDate))} – ${timeOfDay(new Date(program.EndDate))}` : 'No guide information'
                  : [item.Type === 'Episode' ? displayName(item) : item.ProductionYear, part ? `Part ${part.n} of ${part.of}` : null, stream ? (stream.direct ? 'Direct play' : 'Transcoding') : null, quality(stream?.source), rate !== 1 ? `${rate}×` : null].filter(Boolean).join(' · ')}
              </T>
            </View>
            <View pointerEvents="none" style={{alignItems: 'flex-end'}}>
              <Clock size={1.1} />
              {!isLive && length ? <T size={0.78} color="rgba(255,255,255,0.65)">{endsAt((length - shown) / rate)}</T> : null}
            </View>
          </View>
          <View style={styles.bottom}>
            {isLive ? (
              <View style={styles.bar}><View style={{height: '100%', width: `${liveDone}%`, borderRadius: 4, backgroundColor: colors.live}} /></View>
            ) : (
              <Pressable style={styles.slider} nextFocusDown={findNodeHandle(playRef.current) ?? undefined} hasTVPreferredFocus={osd === 'slider'} onFocus={() => { setSlider(true); show(); }} onBlur={() => setSlider(false)} onPress={pressed(toggle)} accessibilityLabel="Position">
                <View style={styles.bar}><View style={{height: '100%', borderRadius: 4, width: length ? `${Math.min(100, (shown / length) * 100)}%` : 0, backgroundColor: colors.primary}} /></View>
                <View style={[styles.thumb, {left: length ? Math.min(1, shown / length) * SLIDER - 14 : -14}, slider && {transform: [{scale: 1.3}], boxShadow: `0 0 0 4px ${accent(0.65)}`}]} />
              </Pressable>
            )}
            {!isLive && (slider || target != null) && length ? (
              <View pointerEvents="none" style={[styles.scrub, {left: Math.max(0, Math.min(SLIDER - THUMB, (shown / length) * SLIDER - THUMB / 2))}]}>
                <Trickplay item={item} sourceId={stream?.source.Id} seconds={shown} />
                <T size={0.67} weight={700} color={colors.white} numberOfLines={1} style={styles.scrubLabel}>{[clock(shown), chapterAt(shown)].filter(Boolean).join(' · ')}</T>
              </View>
            ) : null}
            <View style={styles.times}>
              <T size={0.85} weight={600} color="rgba(255,255,255,0.8)">{isLive ? program ? timeOfDay(new Date(program.StartDate)) : '' : clock(shown)}</T>
              <T size={0.85} weight={600} color="rgba(255,255,255,0.8)">{isLive ? program ? timeOfDay(new Date(program.EndDate)) : '' : length ? `−${clock(Math.max(0, length - shown))}` : ''}</T>
            </View>
            <View style={styles.buttons}>
              {index > 0 ? <OsdButton icon="skip-previous" label="Previous" onFocus={() => show()} onPress={pressed(() => { stopped(); setIndex(i => i - 1); })} /> : null}
              {isLive ? null : <OsdButton icon={[5, 10, 30].includes(settings.skipBack) ? `replay-${settings.skipBack}` : 'replay'} label={`Back ${settings.skipBack} seconds`} onFocus={() => show()} onPress={pressed(() => skip(-settings.skipBack))} />}
              <OsdButton big innerRef={playRef} icon={paused ? 'play-arrow' : 'pause'} label={paused ? 'Play' : 'Pause'} preferred={osd === 'pause'} onFocus={() => show()} onPress={pressed(toggle)} />
              {isLive ? null : <OsdButton icon={[5, 10, 30].includes(settings.skipForward) ? `forward-${settings.skipForward}` : 'fast-forward'} label={`Forward ${settings.skipForward} seconds`} onFocus={() => show()} onPress={pressed(() => skip(settings.skipForward))} />}
              {nextId ? <OsdButton icon="skip-next" label="Next" onFocus={() => show()} onPress={pressed(next)} /> : null}
              {/* (the bar above is nearer than the buttons at the right: Right and Left are told where to go) */}
              <TVFocusGuideView destinations={[toolsRef]} style={{width: 2, height: 80}} />
              <View style={styles.tools}>
                <TVFocusGuideView destinations={[playRef]} style={{width: 2, height: 60}} />
                <OsdButton small innerRef={toolsRef} icon="audiotrack" label="Audio" onFocus={() => show()} onPress={pressed(() => setMenu('audio'))} />
                <OsdButton small on={subtitleIndex >= 0} icon="subtitles" label="Subtitles" onFocus={() => show()} onPress={pressed(() => setMenu('subtitles'))} />
                {isLive ? null : <OsdButton small on={rate !== 1} icon="speed" label="Speed" onFocus={() => show()} onPress={pressed(() => setMenu('speed'))} />}
                <OsdButton small icon="info-outline" label="Playback info" onFocus={() => show()} onPress={pressed(() => setMenu('info'))} />
                <OsdButton small icon="settings" label="Quality" onFocus={() => show()} onPress={pressed(() => setMenu('quality'))} />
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

      {menu && menus[menu] ? <SidePanel key={menu} {...menus[menu]} /> : null}
    </View>
  );
}

const SLIDER = WIDTH - 2 * PAD;
const THUMB = 240; // the picture above the bar while seeking
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#000'},
  error: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, justifyContent: 'center', backgroundColor: colors.bg},
  shade: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, experimental_backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.88) 100%)'},
  top: {position: 'absolute', left: PAD, right: PAD, top: 52, flexDirection: 'row', alignItems: 'center'},
  bottom: {position: 'absolute', left: PAD, right: PAD, bottom: 48},
  slider: {width: SLIDER, height: 40, justifyContent: 'center'},
  bar: {height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)', marginVertical: 16},
  thumb: {position: 'absolute', top: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white},
  times: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  buttons: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8, height: 120},
  tools: {position: 'absolute', right: 0, flexDirection: 'row', alignItems: 'center'},
  osdButton: {alignItems: 'center', justifyContent: 'center', marginHorizontal: 12},
  scrub: {position: 'absolute', bottom: 212, width: THUMB, borderRadius: 16, overflow: 'hidden', backgroundColor: 'rgba(20,20,22,0.92)', boxShadow: '0 0 0 3px #ffffff, 0 20px 40px rgba(0,0,0,0.6)'},
  scrubLabel: {paddingVertical: 8, paddingHorizontal: 10, textAlign: 'center'},
  panel: {position: 'absolute', right: PAD, top: 200, width: 480, padding: 20, borderRadius: 30, backgroundColor: 'rgba(20,20,22,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)'},
  facts: {paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16},
  choice: {flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18},
  nextFooter: {marginTop: 0, borderTopWidth: 0, paddingTop: 12},
  panelFooter: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 16, paddingBottom: 12, paddingHorizontal: 14, borderRadius: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)'},
  skip: {position: 'absolute', right: 96, bottom: 160},
  upNext: {position: 'absolute', right: em(2), bottom: em(2), width: em(30), padding: em(1), borderRadius: 20, backgroundColor: 'rgba(16,16,16,0.88)'},
});
