// Home (hometab.js, homesections.js) and its Favorites tab (favorites.js), under a preview of the
// focused title. What is being watched comes before the libraries.
import React, {createContext, memo, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {Animated, Image, StyleSheet, View} from 'react-native';
import {useQueries, useQuery} from '@tanstack/react-query';
import {useNavigation} from '@react-navigation/native';
import * as api from '../api';
import {CardRow} from '../components/Card';
import {Header} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import Title from '../components/Title';
import {Button, Chip, Message, Page, Progress, Spinner, T} from '../components/ui';
import {displayName, duration} from '../format';
import {resumeTicks} from '../playback';
import {currentServer, useStore} from '../storage';
import {wake} from '../lan';
import {backdrop} from '../images';
import {colors, em, HEIGHT, PAD, WIDTH} from '../theme';
import {useOpen} from '../nav';

// A row moves to the top of the list when it gets the focus: whole rows, never half of one
const Rows_ = createContext(null);
function Row({id, onFocus, ...props}) {
  const rows = useContext(Rows_);
  return (
    <View onLayout={e => rows.place(id, e.nativeEvent.layout.y)}>
      <CardRow {...props} onFocus={it => { rows.focus(id); onFocus({...it, kicker: props.title}); }} />
    </View>
  );
}

// the rows Home can show, in their first order
export const HOME_ROWS = [['resume', 'Continue Watching'], ['next', 'Next Up'], ['views', 'My Media'], ['latest', 'Recently Added'], ['recommended', 'Recommendations']];
const recommendationTitle = r => ({SimilarToRecentlyPlayed: `Because you watched ${r.BaselineItemName}`, SimilarToLikedItem: `Because you like ${r.BaselineItemName}`,
  HasDirectorFromRecentlyPlayed: `Directed by ${r.BaselineItemName}`, HasLikedDirector: `Directed by ${r.BaselineItemName}`,
  HasActorFromRecentlyPlayed: `Starring ${r.BaselineItemName}`, HasLikedActor: `Starring ${r.BaselineItemName}`})[r.RecommendationType] ?? r.BaselineItemName;
const latestShape = type => (['movies', 'tvshows', 'boxsets'].includes(type) ? 'portrait' : type === 'homevideos' ? 'square' : 'backdrop');

function HomeTab({onFocus}) {
  const open = useOpen();
  const {homeResume, homeNextUp, homeLatest, homeRecommended, homeMerge, homeOrder} = useStore().settings;
  const views = useQuery({queryKey: ['home', 'views'], queryFn: api.userViews});
  const resume = useQuery({queryKey: ['home', 'resume'], queryFn: api.resumeItems, enabled: homeResume});
  const next = useQuery({queryKey: ['home', 'nextup'], queryFn: () => api.nextUp(), enabled: homeNextUp});
  const recommended = useQuery({queryKey: ['home', 'recommended'], queryFn: api.recommendations, enabled: homeRecommended});
  const latestViews = (views.data ?? []).filter(v => !['playlists', 'boxsets', 'livetv'].includes(v.CollectionType));
  // (a library's preview picture comes from its new titles, so they are fetched even when not shown)
  const latest = useQueries({queries: latestViews.map(v => ({queryKey: ['home', 'latest', v.Id], queryFn: () => api.latestItems(v.Id)}))});
  if (views.error) return <Unreachable retry={() => { views.refetch(); resume.refetch(); next.refetch(); }} />;
  if (!views.data || (homeResume && resume.isPending) || (homeNextUp && next.isPending)) return <Spinner style={{height: 500}} />;
  if (!views.data.length) return <Message title="Nothing here." text="There are no video libraries on this server for you." />;
  // a library is previewed with the picture of something new in it
  const libraryFocus = v => onFocus({...v, library: true, preview: latest[latestViews.findIndex(l => l.Id === v.Id)]?.data?.find(backdrop)});
  // Continue Watching and Next Up as one row: what was started, then the next episodes of other shows
  const merged = homeMerge && homeResume && homeNextUp;
  const started = new Set((resume.data ?? []).map(r => r.SeriesId).filter(Boolean));
  const watching = merged ? [...(resume.data ?? []), ...(next.data ?? []).filter(n => !started.has(n.SeriesId))] : resume.data;
  const sections = {
    resume: homeResume ? [{id: 'Continue Watching', title: 'Continue Watching', items: watching, shape: 'backdrop'}] : [],
    next: homeNextUp && !merged ? [{id: 'Next Up', title: 'Next Up', items: next.data, shape: 'backdrop'}] : [],
    views: [{id: 'My Media', title: 'My Media', items: views.data, shape: 'backdrop', width: 360, lines: v => [v.Name], onFocus: libraryFocus}],
    latest: homeLatest ? latestViews.map((v, i) => ({id: v.Id, title: `Recently Added in ${v.Name}`, items: latest[i]?.data, shape: latestShape(v.CollectionType)})) : [],
    recommended: homeRecommended ? (recommended.data ?? []).map(r => ({id: `rec-${r.RecommendationType}-${r.BaselineItemName}`, title: recommendationTitle(r), items: r.Items, shape: 'portrait'})) : [],
  };
  const order = [...homeOrder, ...HOME_ROWS.map(r => r[0]).filter(k => !homeOrder.includes(k))];
  const rows = order.flatMap(k => sections[k] ?? []);
  // the first row with something in it takes the focus
  const first = rows.find(r => r.items?.length)?.id;
  return rows.map(({id, onFocus: focus, ...r}) => <Row key={id} id={id} {...r} onPress={open} onFocus={focus ?? onFocus} preferred={id === first} />);
}

// The server doesn't answer. With its MAC address (Settings > Wake-on-LAN) it is woken up, once by
// itself, and asked again every 5 s for a minute.
function Unreachable({retry}) {
  const server = currentServer();
  const [waking, setWaking] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []); // (the server answered: this is gone)
  const wakeUp = useCallback(() => {
    if (!server?.mac) return;
    setWaking(true);
    wake(server.mac);
    let tries = 0;
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      retry();
      if (++tries >= 12) { clearInterval(timer.current); setWaking(false); }
    }, 5000);
  }, [server?.mac, retry]);
  const tried = useRef(false);
  useEffect(() => {
    if (!tried.current && server?.mac) { tried.current = true; wakeUp(); }
  }, [server?.mac, wakeUp]);
  if (waking) return <Message title={`Waking ${server.name}…`} text="It can take a minute for the server to start."><Spinner style={{position: 'relative', height: 120}} /></Message>;
  return (
    <Message title="We're unable to connect to the selected server right now." text="Please ensure it is running and try again.">
      <Button title="Try again" preferred style={{marginTop: em(1), width: 400}} onPress={retry} />
      {server?.mac ? <Button title="Wake the server" icon="power-settings-new" style={{marginTop: em(0.5), width: 400}} onPress={wakeUp} /> : null}
    </Message>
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
function Backdrop({uri, scrolled}) {
  const [layers, setLayers] = useState([]);
  useEffect(() => setLayers(l => (uri ? [...l.filter(u => u !== uri).slice(-1), uri] : [])), [uri]);
  const shown = useCallback(u => setLayers(l => (l.includes(u) ? l.slice(l.indexOf(u)) : l)), []);
  return (
    <Animated.View pointerEvents="none" style={[styles.backdrop, {transform: [{translateY: Animated.multiply(scrolled, -1)}],
      opacity: scrolled.interpolate({inputRange: [0, 450], outputRange: [1, 0], extrapolate: 'clamp'})}]}>
      {layers.map(u => <Layer key={u} uri={u} onShown={shown} />)}
      <View style={[StyleSheet.absoluteFill, styles.fromLeft]} />
      <View style={[StyleSheet.absoluteFill, styles.fromBottom]} />
      <View style={[StyleSheet.absoluteFill, styles.fromTop]} />
    </Animated.View>
  );
}

// What the focus is on: where it is from, its title, a line of facts and the start of its story
function Preview({item}) {
  if (!item) return <View style={styles.preview} />;
  const it = item.preview && item.library ? item.preview : item;
  const genres = (it.Genres ?? []).slice(0, 3).join(', ');
  const left = !it.IsFolder && resumeTicks(it) > 0 && it.RunTimeTicks ? it.RunTimeTicks - resumeTicks(it) : 0;
  const kicker = item.library ? (item.preview ? `New in ${item.Name}` : 'Library') : item.kicker;
  return (
    <View style={styles.preview}>
      <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: em(0.6)}}>
        {kicker ? <Chip text={kicker.toUpperCase()} color={colors.primary} /> : null}
        {left ? <T size={0.86} weight={700} color={colors.white} style={{marginLeft: 6}}>{duration(left)} left</T> : null}
      </View>
      {item.library && !item.preview ? <T size={5} weight={900} color={colors.white} numberOfLines={1} style={{letterSpacing: -4}}>{item.Name}</T> : <Title key={it.Id} item={it} />}
      {it.SeriesName ? <T size={1.3} weight={700} color={colors.white} numberOfLines={1} style={{marginTop: em(0.35)}}>{displayName(it)}</T> : null}
      <View style={styles.facts}>
        <MediaInfo item={it} />
        {genres ? <T numberOfLines={1} color="rgba(255,255,255,0.7)" style={{flexShrink: 1}}>{genres}</T> : null}
      </View>
      {left ? <Progress percent={it.UserData?.PlayedPercentage ?? 0} width={320} style={{marginTop: em(0.6)}} /> : null}
      {it.Overview ? <T numberOfLines={2} style={styles.overview}>{it.Overview.replace(/<[^>]+>/g, ' ')}</T> : null}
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
  const navigation = useNavigation();
  const views = useQuery({queryKey: ['home', 'views'], queryFn: api.userViews});
  const live = useQuery({queryKey: ['live', 'has'], queryFn: api.hasLiveTv});
  const shortcuts = (views.data ?? []).filter(v => ['movies', 'tvshows'].includes(v.CollectionType)).slice(0, 3);
  const tabs = [{name: 'Home'}, ...shortcuts.map(v => ({name: v.Name, view: v})), ...(live.data ? [{name: 'Live TV', live: true}] : []), {name: 'Favorites', favorites: true}];
  const onTab = i => {
    const t = tabs[i];
    if (t.view) navigation.push('Library', {view: t.view});
    else if (t.live) navigation.push('LiveTv');
    else { setTab(t.favorites ? 1 : 0); setItem(null); }
  };
  // The picture and the focused title's details scroll with the rows: shown on the first row, gone
  // past it (a lower row is brought to the top)
  const scroller = useRef(null);
  const scrolled = useRef(new Animated.Value(0)).current;
  const rows = useRef(null);
  if (!rows.current) {
    const at = {};
    rows.current = {
      place: (id, y) => { at[id] = y; },
      focus: id => {
        if (at[id] === undefined) return;
        const top = at[id] <= Math.min(...Object.values(at));
        scroller.current?.scrollTo({y: top ? 0 : at[id], animated: true});
      },
    };
  }
  useEffect(() => scrolled.setValue(0), [tab, scrolled]);
  const uri = item ? backdrop(item.preview ?? item) : null;
  return (
    <Page>
      <Backdrop uri={uri} scrolled={scrolled} />
      <Header home tabs={tabs.map(t => t.name)} selected={tab === 1 ? tabs.length - 1 : 0} onSelect={onTab} />
      <Rows_.Provider value={rows.current}>
        <Animated.ScrollView ref={scroller} key={tab} style={{flex: 1}} contentContainerStyle={{paddingBottom: 600}} scrollEventThrottle={16}
          onScroll={Animated.event([{nativeEvent: {contentOffset: {y: scrolled}}}], {useNativeDriver: false})}>
          <Preview item={item} />
          <Rows tab={tab} onFocus={onFocus} />
        </Animated.ScrollView>
      </Rows_.Provider>
    </Page>
  );
}

const styles = StyleSheet.create({
  backdrop: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT},
  fromLeft: {experimental_backgroundImage: 'linear-gradient(90deg, rgba(11,11,12,0.92) 0%, rgba(11,11,12,0.55) 35%, rgba(11,11,12,0) 65%)'},
  fromBottom: {experimental_backgroundImage: 'linear-gradient(0deg, rgba(11,11,12,1) 0%, rgba(11,11,12,0.8) 32%, rgba(11,11,12,0) 60%)'},
  fromTop: {experimental_backgroundImage: 'linear-gradient(180deg, rgba(11,11,12,0.6) 0%, rgba(11,11,12,0) 18%)'},
  preview: {height: 500, paddingLeft: PAD, width: 1150, justifyContent: 'flex-end', paddingBottom: em(0.9)},
  facts: {flexDirection: 'row', alignItems: 'center', marginTop: em(0.55)},
  overview: {marginTop: em(0.55), lineHeight: em(1.45), color: 'rgba(255,255,255,0.8)', width: 900},
});
