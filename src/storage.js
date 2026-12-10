// What is kept between launches: the servers signed in to, this device's id, the settings.
import {useSyncExternalStore} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'jellyfin';
const DEFAULTS = {
  deviceId: '',
  servers: [], // {id, name, url, userId, userName, token}
  currentId: null,
  settings: {
    // playback
    maxBitrate: 0, player: 'auto', directPlay: true, audioChannels: 6, resumeRewind: 0,
    skipBack: 10, skipForward: 30, skipSegments: 'ask', autoplayNext: true,
    // languages ('' = as the server's account settings choose) and subtitles ('' = the TV's caption style)
    audioLanguage: '', subtitleMode: '', subtitleLanguage: '', subtitleSize: 1, subtitleColor: '', subtitleBackground: '',
    // home and display
    showClock: true, watchedIndicators: true, homeResume: true, homeNextUp: true, homeLatest: true,
  },
};
let state = DEFAULTS;
const listeners = new Set();

function newId() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export async function loadState() {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}');
    state = {...DEFAULTS, ...saved, settings: {...DEFAULTS.settings, ...saved.settings}};
  } catch (e) {
    console.warn('storage', e.message);
  }
  if (!state.deviceId) update({deviceId: newId()});
  listeners.forEach(l => l());
}

export const getState = () => state;
export function update(change) {
  state = {...state, ...change};
  listeners.forEach(l => l());
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(e => console.warn('storage', e.message));
}
export const setSetting = (name, value) => update({settings: {...state.settings, [name]: value}});

export function saveServer(server) {
  update({servers: [server, ...state.servers.filter(s => s.id !== server.id)], currentId: server.id});
}

const subscribe = l => { listeners.add(l); return () => listeners.delete(l); };
export const useStore = () => useSyncExternalStore(subscribe, getState);
export const currentServer = () => state.servers.find(s => s.id === state.currentId) ?? null;
