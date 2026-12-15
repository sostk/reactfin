// Jellyfin's HTTP API (https://api.jellyfin.org), for the signed-in server.
import {currentServer, getState, saveServer, update} from './storage';
import pkg from '../package.json';

export const CLIENT = 'React Fin';
export const VERSION = pkg.version; // (a release's tag sets it, with webos/appinfo.json's)
const TIMEOUT = 20000;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function authorization(token) {
  const parts = [`Client="${CLIENT}"`, 'Device="LG TV"', `DeviceId="${getState().deviceId}"`, `Version="${VERSION}"`];
  if (token) parts.push(`Token="${token}"`);
  return `MediaBrowser ${parts.join(', ')}`;
}

export function query(params = {}) {
  const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : v)}`).join('&');
  return q ? `?${q}` : '';
}

export async function request(path, {method = 'GET', params, body, server = currentServer(), timeout = TIMEOUT} = {}) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const r = await fetch(`${server.url}${path}${query(params)}`, {
      method,
      signal: abort.signal,
      headers: {
        Accept: 'application/json',
        Authorization: authorization(server.token),
        ...(body !== undefined && {'Content-Type': 'application/json'}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      // the session was ended on the server: sign in again
      if (r.status === 401 && server.token && server.id === getState().currentId) signOutLocally();
      throw new ApiError(r.status, `HTTP ${r.status}`);
    }
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  } finally {
    clearTimeout(timer);
  }
}

const me = () => currentServer()?.userId;

// ---- servers and signing in

function candidates(input) {
  const host = input.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(host)) return [host];
  const hasPort = /:\d+(\/|$)/.test(host);
  return hasPort ? [`http://${host}`, `https://${host}`] : [`https://${host}`, `http://${host}:8096`, `http://${host}`];
}

export async function findServer(input) {
  for (const url of candidates(input)) {
    try {
      const info = await request('/System/Info/Public', {server: {url}, timeout: 8000});
      if (info?.Id) return {id: info.Id, name: info.ServerName || url, url};
    } catch (e) {
      console.log('server', url, e.message);
    }
  }
  return null;
}

export const publicUsers = server => request('/Users/Public', {server});
export const publicInfo = () => request('/System/Info/Public');
export const cultures = () => request('/Localization/Cultures');
export const branding = server => request('/Branding/Configuration', {server});
export const quickConnectEnabled = server => request('/QuickConnect/Enabled', {server}).catch(() => false);
export const quickConnectStart = server => request('/QuickConnect/Initiate', {server, method: 'POST'});
export const quickConnectState = (server, secret) => request('/QuickConnect/Connect', {server, params: {secret}});

function signedIn(server, r) {
  saveServer({id: server.id, name: server.name, url: server.url, userId: r.User.Id, userName: r.User.Name,
    userImageTag: r.User.PrimaryImageTag, token: r.AccessToken,
    relay: getState().servers.find(s => s.id === server.id)?.relay});
}
export async function signIn(server, name, password) {
  const bare = {id: server.id, name: server.name, url: server.url};
  signedIn(server, await request('/Users/AuthenticateByName', {server: bare, method: 'POST', body: {Username: name, Pw: password}}));
}
export async function signInQuickConnect(server, secret) {
  const bare = {id: server.id, name: server.name, url: server.url};
  signedIn(server, await request('/Users/AuthenticateWithQuickConnect', {server: bare, method: 'POST', body: {Secret: secret}}));
}
function signOutLocally() {
  const {servers, currentId} = getState();
  update({servers: servers.map(s => (s.id === currentId ? {...s, token: null} : s))});
}
export async function signOut() {
  await request('/Sessions/Logout', {method: 'POST', timeout: 5000}).catch(() => {});
  signOutLocally();
}

// ---- images. The TV's Image draws JPEG and PNG only: never let the server pick WebP.

export function imageUrl(itemId, type, tag, {width, height, format = 'Jpg', quality = 90, index, server = currentServer()} = {}) {
  if (!itemId || !server) return null;
  return `${server.url}/Items/${itemId}/Images/${type}${index != null ? `/${index}` : ''}`
    + query({fillWidth: width, fillHeight: height, quality, tag, format});
}
export function userImageUrl(server, user, size = 300) {
  if (!user.PrimaryImageTag) return null;
  return `${server.url}/UserImage${query({userId: user.Id, tag: user.PrimaryImageTag, fillWidth: size, fillHeight: size, format: 'Jpg', quality: 90})}`;
}

// ---- the library

const CARD_FIELDS = ['PrimaryImageAspectRatio', 'MediaSourceCount'];
export const PREVIEW_FIELDS = [...CARD_FIELDS, 'Overview', 'Genres']; // home's preview of the focused title
const CARD_IMAGES = ['Primary', 'Backdrop', 'Thumb', 'Logo'];
const card = {imageTypeLimit: 1, enableImageTypes: CARD_IMAGES};

// video libraries (music, books, photos and live TV are not in this app yet)
const VIEW_TYPES = ['movies', 'tvshows', 'boxsets', 'playlists', 'homevideos', 'musicvideos', 'folders', undefined, null];

export const userViews = async () => {
  const r = await request('/UserViews', {params: {userId: me()}});
  return r.Items.filter(v => VIEW_TYPES.includes(v.CollectionType) && v.Type !== 'Channel');
};
export const resumeItems = async () => (await request('/UserItems/Resume', {params: {
  userId: me(), limit: 12, fields: PREVIEW_FIELDS, mediaTypes: 'Video', enableTotalRecordCount: false, ...card}})).Items;
export const nextUp = async seriesId => (await request('/Shows/NextUp', {params: {
  userId: me(), seriesId, limit: seriesId ? 1 : 24, fields: PREVIEW_FIELDS, enableTotalRecordCount: false,
  enableResumable: seriesId ? undefined : false, ...card}})).Items;
// "Because you watched …" and the like: a few rows of films
export const recommendations = () => request('/Movies/Recommendations', {params: {userId: me(), categoryLimit: 3, itemLimit: 16, fields: PREVIEW_FIELDS, ...card}});
export const latestItems = parentId => request('/Items/Latest', {params: {userId: me(), parentId, limit: 16, fields: PREVIEW_FIELDS, ...card}});

export const items = params => request('/Items', {params: {userId: me(), fields: CARD_FIELDS, ...card, ...params}});
export const item = id => request(`/Items/${id}`, {params: {userId: me()}});
// theme songs: the item's own, else its show's
export const themeSongs = async id => (await request(`/Items/${id}/ThemeSongs`, {params: {userId: me(), inheritFromParent: true}})).Items ?? [];
// a film in several files (cd1, cd2): the files after the first
export const additionalParts = async id => (await request(`/Videos/${id}/AdditionalParts`, {params: {userId: me()}})).Items ?? [];
export const similarItems = async id => (await request(`/Items/${id}/Similar`, {params: {userId: me(), limit: 12, fields: CARD_FIELDS}})).Items;
export const seasons = async id => (await request(`/Shows/${id}/Seasons`, {params: {userId: me(), fields: ['ItemCounts', ...CARD_FIELDS]}})).Items;
export const episodes = async (seriesId, params) => (await request(`/Shows/${seriesId}/Episodes`, {params: {
  userId: me(), fields: ['Overview', ...CARD_FIELDS], ...params}})).Items;
export const genres = async params => (await request('/Genres', {params: {userId: me(), sortBy: 'SortName', ...params}})).Items;
export const upcoming = async parentId => (await request('/Shows/Upcoming', {params: {userId: me(), parentId, limit: 48, fields: CARD_FIELDS, ...card}})).Items;
export const localTrailers = id => request(`/Items/${id}/LocalTrailers`, {params: {userId: me()}});
export const specialFeatures = id => request(`/Items/${id}/SpecialFeatures`, {params: {userId: me()}});

export const setPlayed = (id, played) => request(`/UserPlayedItems/${id}`, {method: played ? 'POST' : 'DELETE', params: {userId: me()}});
export const setFavorite = (id, favorite) => request(`/UserFavoriteItems/${id}`, {method: favorite ? 'POST' : 'DELETE', params: {userId: me()}});

// ---- playback

export const playbackInfo = (id, body) => request(`/Items/${id}/PlaybackInfo`, {method: 'POST', params: {userId: me()}, body: {UserId: me(), ...body}, timeout: 60000});
// ---- live TV
export async function hasLiveTv() {
  try {
    return (await request('/LiveTv/Channels', {params: {userId: me(), limit: 1, enableImages: false, enableTotalRecordCount: true}})).TotalRecordCount > 0;
  } catch {
    return false;
  }
}
export const liveChannels = params => request('/LiveTv/Channels', {params: {userId: me(), enableImages: true, enableImageTypes: 'Primary', imageTypeLimit: 1,
  addCurrentProgram: true, enableUserData: true, fields: ['PrimaryImageAspectRatio', 'Overview'], ...params}});
export const liveChannel = id => request(`/LiveTv/Channels/${id}`, {params: {userId: me()}});
// what the channels show between two times
export const programs = (channelIds, from, to) => request('/LiveTv/Programs', {params: {userId: me(), channelIds: channelIds.join(','),
  minEndDate: from.toISOString(), maxStartDate: to.toISOString(), sortBy: 'StartDate', enableImages: true, imageTypeLimit: 1,
  enableImageTypes: ['Primary', 'Backdrop', 'Thumb'], fields: ['Overview'], enableTotalRecordCount: false}});
export const recordings = params => request('/LiveTv/Recordings', {params: {userId: me(), enableImages: true, imageTypeLimit: 1,
  enableImageTypes: ['Primary', 'Backdrop', 'Thumb'], fields: ['PrimaryImageAspectRatio', 'Overview'], ...params}});

export const reportStart = body => request('/Sessions/Playing', {method: 'POST', body});
export const reportProgress = body => request('/Sessions/Playing/Progress', {method: 'POST', body});
export const reportStopped = body => request('/Sessions/Playing/Stopped', {method: 'POST', body});
// a live stream the server opened for the TV (a tuner): given back
export const closeLiveStream = liveStreamId => request('/LiveStreams/Close', {method: 'POST', params: {liveStreamId}});
export const stopEncoding = playSessionId => request('/Videos/ActiveEncodings', {method: 'DELETE', params: {deviceId: getState().deviceId, playSessionId}});
export const mediaSegments = async id => (await request(`/MediaSegments/${id}`, {params: {includeSegmentTypes: ['Intro', 'Outro', 'Recap', 'Preview']}}).catch(() => null))?.Items ?? [];
export const currentUserId = me;
