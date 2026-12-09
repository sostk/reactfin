// Home (hometab.js, homesections.js) and its Favorites tab (favorites.js), under a preview of the
// focused title. What is being watched comes before the libraries.
import React, {createContext, memo, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {Animated, Image, ScrollView, StyleSheet, View} from 'react-native';
import {useQueries, useQuery} from '@tanstack/react-query';
import * as api from '../api';
import {CardRow} from '../components/Card';
import {Header} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import {Button, Message, Page, Spinner, T} from '../components/ui';
import {displayName} from '../format';
import {backdrop, logo} from '../images';
import {colors, em, PAD} from '../theme';
import {useOpen} from '../nav';

// A row moves to the top of the list when it gets the focus: whole rows, never half of one
const Rows_ = createContext(null);
function Row({id, onFocus, ...props}) {
  const rows = useContext(Rows_);
  return (
    <View onLayout={e => rows.place(id, e.nativeEvent.layout.y)}>
      <CardRow {...props} onFocus={it => { rows.focus(id); onFocus(it); }} />
    </View>
  );
}

const latestShape = type => (['movies', 'tvshows', 'boxsets'].includes(type) ? 'portrait' : type === 'homevideos' ? 'square' : 'backdrop');

function HomeTab({onFocus}) {
  const open = useOpen();
  const views = useQuery({queryKey: ['home', 'views'], queryFn: api.userViews});
  const resume = useQuery({queryKey: ['home', 'resume'], queryFn: api.resumeItems});
  const next = useQuery({queryKey: ['home', 'nextup'], queryFn: () => api.nextUp()});
  const latestViews = (views.data ?? []).filter(v => !['playlists', 'boxsets'].includes(v.CollectionType));
  const latest = useQueries({queries: latestViews.map(v => ({queryKey: ['home', 'latest', v.Id], queryFn: () => api.latestItems(v.Id)}))});
  if (views.error) {
    return (
      <Message title="We're unable to connect to the selected server right now." text="Please ensure it is running and try again.">
        <Button title="Try again" preferred style={{marginTop: em(1), width: 400}} onPress={() => { views.refetch(); resume.refetch(); next.refetch(); }} />
      </Message>
    );
  }
  if (!views.data || resume.isPending || next.isPending) return <Spinner style={{height: 500}} />;
  if (!views.data.length) return <Message title="Nothing here." text="There are no video libraries on this server for you." />;
  // a library is previewed with the picture of something new in it
  const libraryFocus = v => onFocus({...v, library: true, preview: latest[latestViews.findIndex(l => l.Id === v.Id)]?.data?.find(backdrop)});
  const first = resume.data?.length ? 'resume' : next.data?.length ? 'next' : 'views';
  return (
    <>
      <Row id="Continue Watching" title="Continue Watching" items={resume.data} shape="backdrop" onPress={open} onFocus={onFocus} preferred={first === 'resume'} />
      <Row id="Next Up" title="Next Up" items={next.data} shape="backdrop" onPress={open} onFocus={onFocus} preferred={first === 'next'} />
      <Row id="My Media" title="My Media" items={views.data} shape="backdrop" width={360} lines={v => [v.Name]} onPress={open} onFocus={libraryFocus} preferred={first === 'views'} />
      {latestViews.map((v, i) => (
        <Row key={v.Id} id={v.Id} title={`Recently Added in ${v.Name}`} items={latest[i]?.data} shape={latestShape(v.CollectionType)} onPress={open} onFocus={onFocus} />
      ))}
    </>
  );
}

const FAVORITES = [['Movies', 'Movie', 'portrait'], ['Shows', 'Series', 'portrait'], ['Seasons', 'Season', 'portrait'], ['Episodes', 'Episode', 'backdrop'],
  ['Videos', 'Video', 'backdrop'], ['Music Videos', 'MusicVideo', 'backdrop'], ['Collections', 'BoxSet', 'portrait'], ['Playlists', 'Playlist', 'square'], ['People', 'Person', 'portrait']];

function FavoritesTab({onFocus}) {
  const open = useOpen();
  const results = useQueries({queries: FAVORITES.map(([, type]) => ({
    queryKey: ['favorites', type],
    queryFn: async () => (await (type === 'Person'
      ? api.request('/Persons', {params: {userId: api.currentUserId(), isFavorite: true, limit: 20}})
      : api.items({includeItemTypes: type, filters: 'IsFavorite', recursive: true, sortBy: 'SeriesName,SortName', limit: 20, fields: api.PREVIEW_FIELDS}))).Items,
  }))});
  if (results.some(r => r.isPending)) return <Spinner style={{height: 500}} />;
  if (!results.some(r => r.data?.length)) return <Message title="No favorites are currently available." />;
  return FAVORITES.map(([title, type, shape], i) => <Row key={type} id={type} title={title} items={results[i].data} shape={shape} own onPress={open} onFocus={onFocus} />);
}

// the rows don't draw again as the preview changes
const Rows = memo(({tab, onFocus}) => (tab === 0 ? <HomeTab onFocus={onFocus} /> : <FavoritesTab onFocus={onFocus} />));

// The picture behind: a new one fades in over the one before. (From 0.01, not 0: what can't be seen
// isn't drawn, nor loaded.)
function Layer({uri, onShown}) {
  const opacity = useRef(new Animated.Value(0.01)).current;
  return (
    <Animated.Image source={{uri}} resizeMode="cover" style={[StyleSheet.absoluteFill, {opacity}]}
      onLoad={() => Animated.timing(opacity, {toValue: 1, duration: 350, useNativeDriver: false}).start(() => onShown(uri))} />
  );
}
function Backdrop({uri}) {
  const [layers, setLayers] = useState([]);
  useEffect(() => setLayers(l => (uri ? [...l.filter(u => u !== uri).slice(-1), uri] : [])), [uri]);
  const shown = useCallback(u => setLayers(l => (l.includes(u) ? l.slice(l.indexOf(u)) : l)), []);
  return (
    <View pointerEvents="none" style={styles.backdrop}>
      {layers.map(u => <Layer key={u} uri={u} onShown={shown} />)}
      <View style={[StyleSheet.absoluteFill, styles.fromLeft]} />
      <View style={[StyleSheet.absoluteFill, styles.fromBottom]} />
    </View>
  );
}

// The title as its logo, as wide as it is
function Title({item}) {
  const uri = logo(item);
  const [size, setSize] = useState(null);
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    const height = size ? Math.min(LOGO_HEIGHT, LOGO_WIDTH * size.height / size.width) : LOGO_HEIGHT;
    return (
      <View style={{height: LOGO_HEIGHT, justifyContent: 'flex-end'}}>
        <Image source={{uri}} resizeMode="contain" accessibilityLabel={item.SeriesName ?? item.Name} onError={() => setFailed(true)}
          onLoad={e => setSize(e.nativeEvent.source)}
          style={{height, width: size ? height * size.width / size.height : LOGO_WIDTH, opacity: size ? 1 : 0.01}} />
      </View>
    );
  }
  return <T size={2.4} bold color={colors.white} numberOfLines={1}>{item.SeriesName ?? item.Name}</T>;
}

// What the focus is on
function Preview({item}) {
  if (!item) return <View style={styles.preview} />;
  const it = item.preview && item.library ? item.preview : item;
  const genres = (it.Genres ?? []).slice(0, 3).join(' · ');
  return (
    <View style={styles.preview}>
      {item.library ? (
        <>
          <T size={1} bold color={colors.primary} style={styles.kicker}>{item.preview ? `NEW IN ${item.Name.toUpperCase()}` : 'LIBRARY'}</T>
          {item.preview ? null : <T size={2.4} bold color={colors.white} numberOfLines={1}>{item.Name}</T>}
        </>
      ) : null}
      {item.library && !item.preview ? null : <Title key={it.Id} item={it} />}
      {it.SeriesName ? <T size={1.2} color={colors.white} numberOfLines={1} style={{marginTop: em(0.3)}}>{displayName(it)}</T> : null}
      <View style={styles.facts}>
        <MediaInfo item={it} />
        {genres ? <T numberOfLines={1} style={{flexShrink: 1}}>{genres}</T> : null}
      </View>
      {it.Overview ? <T numberOfLines={it.SeriesName ? 2 : 3} style={styles.overview}>{it.Overview.replace(/<[^>]+>/g, ' ')}</T> : null}
    </View>
  );
}

export default function Home() {
  const [tab, setTab] = useState(0);
  const [item, setItem] = useState(null);
  const timer = useRef(null);
  // once the focus rests on a card: not for each one it passes
  const onFocus = useCallback(it => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setItem(it), 250);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const scroller = useRef(null);
  const rows = useRef(null);
  if (!rows.current) {
    const at = {};
    rows.current = {
      place: (id, y) => { at[id] = y; },
      focus: id => at[id] !== undefined && scroller.current?.scrollTo({y: at[id], animated: true}),
    };
  }
  const uri = item ? backdrop(item.preview ?? item) : null;
  return (
    <Page>
      <Backdrop uri={uri} />
      <Header home tabs={['Home', 'Favorites']} selected={tab} onSelect={t => { setTab(t); setItem(null); }} />
      <Preview item={item} />
      <Rows_.Provider value={rows.current}>
        <ScrollView ref={scroller} key={tab} style={{flex: 1}} contentContainerStyle={{paddingBottom: 600}}>
          <Rows tab={tab} onFocus={onFocus} />
        </ScrollView>
      </Rows_.Provider>
    </Page>
  );
}

const LOGO_WIDTH = 640, LOGO_HEIGHT = 150;
const styles = StyleSheet.create({
  backdrop: {position: 'absolute', right: 0, top: 0, width: 1440, height: 810},
  fromLeft: {experimental_backgroundImage: 'linear-gradient(90deg, rgba(16,16,16,1) 0%, rgba(16,16,16,0.6) 35%, rgba(16,16,16,0) 75%)'},
  fromBottom: {experimental_backgroundImage: 'linear-gradient(0deg, rgba(16,16,16,1) 0%, rgba(16,16,16,0.85) 30%, rgba(16,16,16,0) 65%)'},
  preview: {height: 400, paddingLeft: PAD, width: 1100, justifyContent: 'flex-end', paddingBottom: em(0.6)},
  kicker: {letterSpacing: 3, marginBottom: em(0.3)},
  facts: {flexDirection: 'row', alignItems: 'center', marginTop: em(0.5)},
  overview: {marginTop: em(0.5), lineHeight: em(1.45), color: colors.text},
});
