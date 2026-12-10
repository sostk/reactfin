// A film's or show's theme song, played once while its page is shown (as jellyfin-web does), when
// the setting is on. Stops when the page is left or covered (by the player).
import React from 'react';
import {Video} from 'react-native-webos-core';
import {useIsFocused} from '@react-navigation/native';
import {useQuery} from '@tanstack/react-query';
import * as api from '../api';
import {needsRelay, relayHeaders} from '../playback';
import {currentServer, getState, useStore} from '../storage';

export default function ThemeSong({id}) {
  const {settings} = useStore();
  const focused = useIsFocused();
  const songs = useQuery({queryKey: ['themeSongs', id], queryFn: () => api.themeSongs(id), enabled: settings.themeSongs, staleTime: Infinity});
  const song = songs.data?.[0];
  if (!settings.themeSongs || !focused || !song) return null;
  const server = currentServer();
  // the server converts what the TV can't play
  const uri = `${server.url}/Audio/${song.Id}/universal` + api.query({UserId: server.userId, DeviceId: getState().deviceId, ApiKey: server.token,
    Container: 'mp3,aac,m4a|aac,m4b|aac,flac,wav', TranscodingContainer: 'mp3', TranscodingProtocol: 'http', AudioCodec: 'mp3', MaxStreamingBitrate: 320000});
  return <Video source={{uri, headers: needsRelay() ? relayHeaders() : undefined}} style={{position: 'absolute', width: 1, height: 1, opacity: 0}}
    volume={0.6} onError={() => {}} />;
}
