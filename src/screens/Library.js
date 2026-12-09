// A library (moviesrecommended.js, tvrecommended.js, list.js): tabs over a grid of cards, with the
// sort menu, the filter menu and the A-Z picker.
import React, {useCallback, useMemo, useState} from 'react';
import {FlatList, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useInfiniteQuery, useQuery} from '@tanstack/react-query';
import * as api from '../api';
import {Card, CardRow} from '../components/Card';
import {Header} from '../components/Header';
import {ActionSheet, Button, Message, Page, Spinner, T} from '../components/ui';
import {colors, em, HEIGHT, PAD} from '../theme';
import {useOpen} from '../nav';

const PAGE = 60;
const SORTS = [['SortName', 'Name'], ['Random', 'Random'], ['CommunityRating,SortName', 'Community Rating'], ['DateCreated,SortName', 'Date Added'],
  ['DatePlayed,SortName', 'Date Played'], ['OfficialRating,SortName', 'Parental Rating'], ['PlayCount,SortName', 'Play Count'],
  ['PremiereDate,SortName', 'Release Date'], ['Runtime,SortName', 'Runtime']];
const FILTERS = [['', 'All'], ['IsUnplayed', 'Unplayed'], ['IsPlayed', 'Played'], ['IsResumable', 'Resumable'], ['IsFavorite', 'Favorites']];
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

function Grid({header, title, params, shape = 'portrait', own, tools = true, defaultSort = 'SortName', fixed}) {
  const open = useOpen();
  const [sort, setSort] = useState(defaultSort);
  const [descending, setDescending] = useState(false);
  const [filter, setFilter] = useState('');
  const [letter, setLetter] = useState(null);
  const [menu, setMenu] = useState(null);
  const columns = shape === 'backdrop' ? 4 : 7;
  const query = {...params};
  if (!fixed) {
    query.sortBy = query.sortBy ?? sort;
    query.sortOrder = descending ? 'Descending' : 'Ascending';
  }
  if (filter) query.filters = [params.filters, filter].filter(Boolean).join(',');
  if (letter === '#') query.nameLessThan = 'A';
  else if (letter) query.nameStartsWith = letter;
  const list = useInfiniteQuery({
    queryKey: ['items', query],
    queryFn: ({pageParam}) => api.items({...query, startIndex: pageParam, limit: PAGE}),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const n = pages.reduce((sum, p) => sum + p.Items.length, 0);
      return last.Items.length && n < last.TotalRecordCount ? n : undefined;
    },
  });
  const data = useMemo(() => list.data?.pages.flatMap(p => p.Items) ?? [], [list.data]);
  const total = list.data?.pages[0]?.TotalRecordCount ?? 0;
  const renderItem = useCallback(({item, index}) => (
    <View style={{marginBottom: em(0.8)}}>
      <Card item={item} shape={shape} own={own} width={Math.floor((1920 - PAD * 2 - (tools ? 60 : 0)) / columns)} onPress={open} preferred={index === 0} />
    </View>
  ), [shape, own, columns, open, tools]);
  const top = (
    <>
      {header}
      {tools ? (
        <View style={styles.tools}>
          <View style={{flexDirection: 'row', alignItems: 'baseline'}}>
            <T size={2.6} weight={900} color={colors.white} style={{letterSpacing: -2}}>{title}</T>
            <T size={1.2} weight={700} color="rgba(255,255,255,0.4)" style={{marginLeft: em(0.6)}}>{list.isPending ? '' : total}</T>
          </View>
          <View style={{flexDirection: 'row'}}>
            <Button icon="sort" title={`Sort: ${SORTS.find(x => x[0] === sort)?.[1] ?? 'Name'}`} onPress={() => setMenu('sort')} style={{marginLeft: 14}} />
            <Button icon="filter-list" title={filter ? FILTERS.find(x => x[0] === filter)[1] : 'Filter'} onPress={() => setMenu('filter')} style={[{marginLeft: 14}, filter && {backgroundColor: colors.white}]} />
          </View>
        </View>
      ) : null}
    </>
  );
  return (
    <View style={{flex: 1}}>
      <FlatList key={columns} data={data} numColumns={columns} renderItem={renderItem} keyExtractor={(it, i) => `${it.Id}-${i}`}
        ListHeaderComponent={top} style={{height: HEIGHT}} contentContainerStyle={{paddingBottom: em(3)}} columnWrapperStyle={{paddingLeft: PAD - 16}}
        ListEmptyComponent={list.isPending ? <Spinner style={{height: 600}} /> : list.error ? (
          <Message title="The items could not be loaded." text={list.error.message}><Button title="Try again" onPress={() => list.refetch()} /></Message>
        ) : <Message title="Nothing here." />}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()} onEndReachedThreshold={1}
        initialNumToRender={columns * 3} windowSize={5} />
      {tools && !fixed && sort === 'SortName' ? (
        <View style={styles.letters}>
          {LETTERS.map(l => (
            <Pressable key={l} onPress={() => setLetter(letter === l ? null : l)} accessibilityLabel={l}
              style={({focused}) => [styles.letter, l === letter && {backgroundColor: colors.primary}, focused && {backgroundColor: colors.white}]}>
              {({focused}) => <T size={0.68} weight={800} color={focused ? '#0b0b0c' : l === letter ? colors.onPrimary : 'rgba(255,255,255,0.5)'}>{l}</T>}
            </Pressable>
          ))}
        </View>
      ) : null}
      <ActionSheet visible={menu === 'sort'} title="Sort By" onClose={() => setMenu(null)}
        items={[...SORTS.map(([id, title]) => ({id, title, selected: id === sort})),
          {id: 'order', title: descending ? 'Order: Descending' : 'Order: Ascending', icon: 'sort'}]}
        onSelect={i => { if (i.id === 'order') setDescending(d => !d); else setSort(i.id); setMenu(null); }} />
      <ActionSheet visible={menu === 'filter'} title="Filters" onClose={() => setMenu(null)}
        items={FILTERS.map(([id, title]) => ({id: id || 'all', value: id, title, selected: id === filter}))}
        onSelect={i => { setFilter(i.value); setMenu(null); }} />
    </View>
  );
}

function Rows({header, view, kind}) {
  const open = useOpen();
  const type = view.CollectionType === 'tvshows' ? 'Series' : 'Movie';
  const q = useQuery({
    queryKey: ['rows', view.Id, kind],
    queryFn: async () => {
      if (kind === 'Genres') {
        const list = await api.genres({parentId: view.Id, includeItemTypes: type});
        const rows = await Promise.all(list.map(async g => [g.Name, (await api.items({genreIds: g.Id, parentId: view.Id, includeItemTypes: type, recursive: true, sortBy: 'Random', limit: 10})).Items]));
        return rows.map(([title, items]) => ({title, items, shape: 'portrait'}));
      }
      if (kind === 'Upcoming') return [{title: 'Upcoming', items: await api.upcoming(view.Id), shape: 'backdrop'}];
      const resume = api.request('/UserItems/Resume', {params: {userId: api.currentUserId(), parentId: view.Id, includeItemTypes: type === 'Series' ? 'Episode' : 'Movie', limit: 12}});
      const latest = api.latestItems(view.Id);
      if (type === 'Series') {
        const next = api.request('/Shows/NextUp', {params: {userId: api.currentUserId(), parentId: view.Id, limit: 24}});
        return [{title: 'Continue Watching', items: (await resume).Items, shape: 'backdrop'}, {title: 'Latest Episodes', items: await latest, shape: 'backdrop'}, {title: 'Next Up', items: (await next).Items, shape: 'backdrop'}];
      }
      const recommended = await api.request('/Movies/Recommendations', {params: {userId: api.currentUserId(), parentId: view.Id, categoryLimit: 6, itemLimit: 8}});
      const name = r => ({SimilarToRecentlyPlayed: `Because you watched ${r.BaselineItemName}`, SimilarToLikedItem: `Because you like ${r.BaselineItemName}`,
        HasDirectorFromRecentlyPlayed: `Directed by ${r.BaselineItemName}`, HasLikedDirector: `Directed by ${r.BaselineItemName}`,
        HasActorFromRecentlyPlayed: `Starring ${r.BaselineItemName}`, HasLikedActor: `Starring ${r.BaselineItemName}`}[r.RecommendationType] ?? 'Suggestions');
      return [{title: 'Continue Watching', items: (await resume).Items, shape: 'backdrop'}, {title: 'Latest Movies', items: await latest, shape: 'portrait'},
        ...recommended.map(r => ({title: name(r), items: r.Items, shape: 'portrait'}))];
    },
  });
  const rows = (q.data ?? []).filter(r => r.items?.length);
  return (
    <ScrollView contentContainerStyle={{paddingBottom: em(3)}}>
      {header}
      {q.isPending ? <Spinner style={{height: 800}} /> : rows.length ? rows.map((r, i) => <CardRow key={i} {...r} onPress={open} />) : <Message title="Nothing here." />}
    </ScrollView>
  );
}

function tabsFor(view) {
  const parentId = view.Id;
  if (view.CollectionType === 'movies') {
    const movies = {parentId, includeItemTypes: 'Movie', recursive: true};
    return [['Movies', {params: movies}], ['Suggestions', 'rows'], ['Favorites', {params: {...movies, filters: 'IsFavorite'}}],
      ['Collections', {params: {parentId, includeItemTypes: 'BoxSet', recursive: true}}], ['Genres', 'rows']];
  }
  if (view.CollectionType === 'tvshows') {
    return [['Shows', {params: {parentId, includeItemTypes: 'Series', recursive: true}}], ['Suggestions', 'rows'], ['Upcoming', 'rows'], ['Genres', 'rows'],
      ['Episodes', {params: {parentId, includeItemTypes: 'Episode', recursive: true, isMissing: false}, shape: 'backdrop', own: true, defaultSort: 'SeriesSortName,SortName'}]];
  }
  const shape = view.CollectionType === 'playlists' ? 'square' : view.CollectionType === 'boxsets' ? 'portrait' : 'backdrop';
  return [[view.Name, {params: {parentId}, shape, defaultSort: 'IsFolder,SortName'}]];
}

export default function Library({route}) {
  const {view} = route.params;
  const [tab, setTab] = useState(0);
  const tabs = useMemo(() => tabsFor(view), [view]);
  const header = <Header title={view.Name} tabs={tabs.length > 1 ? tabs.map(t => t[0]) : undefined} selected={tab} onSelect={setTab} />;
  const [name, what] = tabs[tab];
  return <Page>{what === 'rows' ? <Rows key={name} header={header} view={view} kind={name} /> : <Grid key={name} header={header} title={tabs.length > 1 ? name : view.Name} {...what} />}</Page>;
}

export function Items({route}) {
  const {title, params, shape} = route.params;
  return <Page><Grid header={<Header title={title} />} title={title} params={params} shape={shape} /></Page>;
}

const styles = StyleSheet.create({
  tools: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: PAD, paddingRight: PAD + 60, marginTop: em(0.3), marginBottom: em(0.5)},
  letters: {position: 'absolute', right: 16, top: 140, bottom: 60, width: 50, justifyContent: 'center', borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.05)'},
  letter: {height: 29, width: 40, marginHorizontal: 5, borderRadius: 15, alignItems: 'center', justifyContent: 'center'},
});
