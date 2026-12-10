// How an item is played: what the TV can play (the device profile the server decides by), the
// stream's URL, and the queue. As jellyfin-web's browserDeviceProfile.js and playbackmanager.js.
import {directVideoSupport} from '@react-native-webos/direct-player';
import {webOSVersion} from 'react-native-webos-core';
import * as api from './api';
import {currentServer, getState, saveServer} from './storage';

export const TICKS = 10000000; // per second
const DEFAULT_BITRATE = 140000000;

// The direct player reads the file itself and makes sound the TV doesn't take into sound it does.
export const hasDirectPlayer = () => directVideoSupport().supported;
const DIRECT_AUDIO = 'aac,ac3,eac3,mp3,mp2,flac,opus,vorbis,truehd,mlp,dca,dts,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le,pcm_bluray';

export function deviceProfile(own) {
  const version = parseFloat(webOSVersion ?? '6');
  const bitrate = getState().settings.maxBitrate || DEFAULT_BITRATE;
  const channels = getState().settings.audioChannels === 2 ? 2 : 6; // stereo: the server mixes surround down
  const hevc = version >= 3 ? ',hevc' : '';
  const av1 = version >= 5 ? ',av1' : '';
  const vp9 = version >= 3.5 ? ',vp9' : '';
  const dts = version < 5 || version >= 8; // as jellyfin-web: LG left DTS out of webOS 5 to 22 (7.x)
  const audio = `aac,mp3,ac3,eac3,mp2,pcm_s16le${dts ? ',dca,dts' : ''}`;
  return {
    Name: 'webOS native',
    MaxStreamingBitrate: bitrate,
    MaxStaticBitrate: bitrate,
    DirectPlayProfiles: own ? [
      {Type: 'Video', Container: 'mkv,webm,mp4,m4v,mov,ts,mpegts,m2ts', VideoCodec: `h264${hevc}${av1}${vp9}`, AudioCodec: DIRECT_AUDIO},
    ] : [
      {Type: 'Video', Container: 'mp4,m4v,mov', VideoCodec: `h264${hevc}${av1}${vp9},mpeg4`, AudioCodec: 'aac,mp3,ac3,eac3'},
      {Type: 'Video', Container: 'mkv', VideoCodec: `h264${hevc}${av1}${vp9}`, AudioCodec: audio},
      {Type: 'Video', Container: 'ts,mpegts,m2ts', VideoCodec: `h264${hevc},mpeg2video`, AudioCodec: 'aac,mp3,ac3,eac3,mp2'},
    ],
    TranscodingProfiles: [
      {Type: 'Video', Context: 'Streaming', Protocol: 'hls', Container: 'ts', VideoCodec: `h264${hevc}`, AudioCodec: 'aac,ac3,eac3,mp3',
        MaxAudioChannels: String(channels), MinSegments: 1, BreakOnNonKeyFrames: false},
    ],
    ContainerProfiles: [],
    CodecProfiles: [
      {Type: 'Video', Codec: 'h264', Conditions: [
        {Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'high|main|baseline|constrained baseline', IsRequired: false},
        {Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '52', IsRequired: false},
        {Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false}]},
      {Type: 'Video', Codec: 'hevc', Conditions: [
        {Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false},
        {Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '183', IsRequired: false}]},
      {Type: 'VideoAudio', Conditions: [{Condition: 'LessThanEqual', Property: 'AudioChannels', Value: channels === 2 ? '2' : '8', IsRequired: false}]},
    ],
    // The direct player shows the subtitles inside a file. Else text ones come as WebVTT files, and
    // picture ones are burned in by the server.
    SubtitleProfiles: [...(own ? ['pgssub', 'dvdsub', 'dvbsub', 'ass', 'ssa', 'subrip', 'srt', 'mov_text', 'webvtt'].map(Format => ({Format, Method: 'Embed'})) : []),
      {Format: 'vtt', Method: 'External'}],
  };
}

const absolute = url => (/^https?:/i.test(url) ? url : `${currentServer().url}${url}`);

// Asks the server how to play the item: {uri, direct, own, source, playSessionId, audio, subtitles}.
// own: by the direct player; what the server converts is left to the TV's.
export async function negotiate(id, {startTicks = 0, mediaSourceId, audioIndex, subtitleIndex, direct = true, own = false}) {
  const r = await api.playbackInfo(id, {
    StartTimeTicks: startTicks,
    MediaSourceId: mediaSourceId,
    AudioStreamIndex: audioIndex,
    SubtitleStreamIndex: subtitleIndex,
    MaxStreamingBitrate: getState().settings.maxBitrate || DEFAULT_BITRATE,
    EnableDirectPlay: direct,
    EnableDirectStream: direct,
    AllowVideoStreamCopy: true,
    AllowAudioStreamCopy: true,
    AutoOpenLiveStream: true,
    DeviceProfile: deviceProfile(own && direct),
  });
  if (r.ErrorCode) throw new Error(r.ErrorCode);
  const source = r.MediaSources?.[0];
  if (!source) throw new Error('NoCompatibleStream');
  const server = currentServer();
  let uri;
  const playDirect = direct && source.SupportsDirectPlay;
  if (playDirect) {
    const containers = (source.Container ?? 'mp4').split(',');
    // (an MP4 can be listed as any of its family: "mov,mp4,m4a", or "mov")
    const container = containers.includes('mp4') || containers[0] === 'mov' ? 'mp4' : containers[0];
    uri = `${server.url}/Videos/${id}/stream.${container}` + api.query({Static: true, mediaSourceId: source.Id,
      deviceId: getState().deviceId, ApiKey: server.token, Tag: source.ETag, LiveStreamId: source.LiveStreamId});
  } else if (source.TranscodingUrl) {
    uri = absolute(source.TranscodingUrl);
  } else {
    throw new Error('NoCompatibleStream');
  }
  const streams = source.MediaStreams ?? [];
  return {
    uri,
    direct: playDirect,
    own: own && playDirect,
    source,
    playSessionId: r.PlaySessionId,
    method: playDirect ? 'DirectPlay' : 'Transcode',
    audio: streams.filter(s => s.Type === 'Audio'),
    subtitles: streams.filter(s => s.Type === 'Subtitle').map(s => ({
      ...s,
      uri: s.DeliveryMethod === 'External' && s.DeliveryUrl ? absolute(s.DeliveryUrl) : null,
      inside: own && playDirect && s.DeliveryMethod === 'Embed',
      // its number in the file: the server's counts the separate files too, and puts them first
      fileIndex: s.Index - streams.filter(x => x.IsExternal && x.Index < s.Index).length,
    })),
  };
}

// The tracks to start with, from the settings' languages and subtitle mode (as Jellyfin's own
// SubtitleMode: Default, Always, OnlyForced, None), or the server's choice where they leave it.
// Languages are ISO 639-2 codes; files use either form of the dozen with two (fre/fra, ger/deu, ...).
const SAME = {fre: 'fra', ger: 'deu', chi: 'zho', dut: 'nld', cze: 'ces', gre: 'ell', per: 'fas', rum: 'ron', slo: 'slk',
  alb: 'sqi', arm: 'hye', baq: 'eus', bur: 'mya', geo: 'kat', ice: 'isl', mac: 'mkd', mao: 'mri', may: 'msa', tib: 'bod', wel: 'cym'};
const lang = code => { const c = (code ?? '').toLowerCase(); return SAME[c] ?? c; };
export const sameLanguage = (a, b) => !!a && !!b && lang(a) === lang(b);

export function startTracks(s, settings, series) {
  // a series' remembered choices go before the settings
  const audioLanguage = series?.audioLanguage || settings.audioLanguage;
  const subtitleMode = series ? (series.subtitleOff ? 'off' : series.forced ? 'forced' : series.subtitleLanguage ? 'always' : settings.subtitleMode) : settings.subtitleMode;
  const subtitleLanguage = series?.subtitleLanguage || settings.subtitleLanguage;
  let audioIndex = s.source.DefaultAudioStreamIndex ?? null;
  const preferredAudio = audioLanguage && (s.audio.find(a => sameLanguage(a.Language, audioLanguage) && a.IsDefault) ??
    s.audio.find(a => sameLanguage(a.Language, audioLanguage)));
  if (preferredAudio) audioIndex = preferredAudio.Index;
  const audio = s.audio.find(a => a.Index === audioIndex);
  let subtitleIndex = s.source.DefaultSubtitleStreamIndex ?? -1;
  const inLanguage = list => (subtitleLanguage ? list.filter(t => sameLanguage(t.Language, subtitleLanguage)) : list);
  if (subtitleMode === 'off') {
    subtitleIndex = -1;
  } else if (subtitleMode === 'always') {
    const choice = inLanguage(s.subtitles.filter(t => !t.IsForced))[0] ?? inLanguage(s.subtitles)[0];
    if (choice) subtitleIndex = choice.Index;
    else if (subtitleIndex < 0 && !subtitleLanguage && s.subtitles[0]) subtitleIndex = s.subtitles[0].Index;
  } else if (subtitleMode === 'forced') {
    const forced = s.subtitles.filter(t => t.IsForced);
    const choice = forced.find(t => sameLanguage(t.Language, audio?.Language)) ?? inLanguage(forced)[0];
    subtitleIndex = choice ? choice.Index : -1;
  } else if (subtitleLanguage && !(subtitleIndex >= 0)) {
    // the server's mode, in the chosen language: only when the audio is in another one
    const choice = audio && !sameLanguage(audio.Language, subtitleLanguage) ? inLanguage(s.subtitles)[0] : null;
    if (choice) subtitleIndex = choice.Index;
  }
  return {audioIndex, subtitleIndex};
}

// The items to play for pressing Play on this one, and where in the first to start
export async function playQueue(it, {resume = true, shuffle = false} = {}) {
  let list;
  if (it.Type === 'Series') {
    const next = resume && !shuffle ? (await api.nextUp(it.Id))[0] : null;
    list = next
      ? await api.episodes(it.Id, {startItemId: next.Id, limit: 100, isMissing: false})
      : await api.episodes(it.Id, {limit: shuffle ? 300 : 100, isMissing: false, sortBy: shuffle ? 'Random' : undefined});
  } else if (it.Type === 'Season') {
    list = await api.episodes(it.SeriesId, {seasonId: it.Id, isMissing: false});
    const first = resume ? list.findIndex(e => !e.UserData?.Played) : 0;
    if (first > 0) list = list.slice(first);
  } else if (it.Type === 'Episode' && it.SeriesId) {
    list = await api.episodes(it.SeriesId, {startItemId: it.Id, limit: 100, isMissing: false}).catch(() => [it]);
  } else if (it.IsFolder) {
    list = (await api.items({parentId: it.Id, recursive: true, mediaTypes: 'Video', isFolder: false, limit: 300,
      sortBy: shuffle ? 'Random' : undefined})).Items;
  } else {
    list = [it];
  }
  if (!list.length) list = it.IsFolder ? [] : [it];
  if (shuffle) list = list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
  return list;
}

// Some servers sit behind a filter that refuses the TV's own player by its User-Agent
// ("GStreamer souphttpsrc (compatible; LG NetCast.TV-2013)": demo.jellyfin.org does). The app's
// runtime can fetch the media instead, under the app's name; it does when a source has headers.
// Remembered with the server: the refused first try takes a second or two.
export const needsRelay = () => currentServer()?.relay === true;
export function rememberRelay() {
  if (!needsRelay()) saveServer({...currentServer(), relay: true});
}
export const relayHeaders = () => ({Authorization: api.authorization(currentServer().token)});

export const resumeTicks = it => it.UserData?.PlaybackPositionTicks ?? 0;

// How subtitles look, from the settings: a <Video> subtitleStyle. A setting left '' keeps the TV's
// caption style. `direct`: for the direct player, which draws a plain text (no outline: a glow).
// `raise`: px more off the bottom (the controls are shown).
const BACKGROUNDS = {none: 'transparent', light: 'rgba(0,0,0,0.4)', box: 'rgba(0,0,0,0.75)', solid: '#000'};
export function subtitleLook(settings, {direct = false, raise = 0} = {}) {
  const {subtitleSize = 1, subtitleColor, subtitleBackground, subtitleEdge, subtitleBold, subtitlePosition = 0} = settings;
  const style = {fontSize: Math.round(48 * subtitleSize), paddingBottom: 60 + subtitlePosition + raise};
  if (subtitleColor) style.color = subtitleColor;
  if (subtitleBold) style.fontWeight = 'bold';
  if (BACKGROUNDS[subtitleBackground]) style.backgroundColor = BACKGROUNDS[subtitleBackground];
  const edge = subtitleEdge || (subtitleBackground ? (subtitleBackground === 'none' ? 'shadow' : 'off') : '');
  if (edge === 'off') style.textShadowColor = 'transparent';
  else if (edge === 'shadow') Object.assign(style, {textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: {width: 3, height: 3}, textShadowRadius: 4});
  else if (edge === 'outline') {
    if (direct) Object.assign(style, {textShadowColor: '#000', textShadowOffset: {width: 0, height: 0}, textShadowRadius: 3});
    else style.edge = {type: 'uniform', color: '#000'};
  }
  return style;
}
