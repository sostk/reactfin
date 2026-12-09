// An item's page (itemDetails/index.js, TV layout): poster at the left; name, info, buttons,
// overview at the right; then seasons or episodes, cast and similar items.
import React, {useCallback, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import * as api from '../api';
import {Card, CardRow} from '../components/Card';
import {Header} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import {ActionSheet, Button, Icon, Message, Page, Spinner, T} from '../components/ui';
import {clock, displayName, duration, languageName} from '../format';
import {backdrop, cardImage} from '../images';
import {resumeTicks, TICKS} from '../playback';
import {cardBackgrounds, colors, em, PAD} from '../theme';
import {useOpen, usePlay} from '../nav';

const POSTER = 420;
const LEFT = PAD + POSTER + 60;

// `text`: the main button, with its name; the others show theirs beside the row while focused
function DetailButton({icon, label, text, onPress, preferred, color, onLabel}) {
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred} accessibilityLabel={label} onFocus={() => onLabel(text ? '' : label)} onBlur={() => onLabel('')} accessibilityRole="button"
      style={({focused}) => [styles.button, text && styles.mainButton, focused && {backgroundColor: colors.primary}]}>
      {({focused}) => (
        <>
          <Icon name={icon} size={1.5} color={focused || text ? colors.onPrimary : color ?? colors.text} />
          {text ? <T bold color={colors.onPrimary} style={{marginLeft: 8}}>{text}</T> : null}
        </>
      )}
    </Pressable>
  );
}

function Select({label, value, items, onSelect}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: em(0.4)}}>
      <T style={{width: 150}}>{label}</T>
      <Pressable onPress={() => setOpen(true)} style={({focused}) => [styles.select, focused && {backgroundColor: colors.primary}]}>
        {({focused}) => <T numberOfLines={1} color={focused ? colors.onPrimary : colors.text}>{value}</T>}
      </Pressable>
      <ActionSheet visible={open} title={label} items={items} onClose={() => setOpen(false)} onSelect={i => { setOpen(false); onSelect(i); }} />
    </View>
  );
}

function EpisodeRow({item, onPress, preferred}) {
  const uri = cardImage(item, 'backdrop', 300, 169, true);
  const percent = item.UserData?.PlayedPercentage;
  return (
    <Pressable onPress={() => onPress(item)} hasTVPreferredFocus={preferred} style={({focused}) => [styles.episode, focused && {backgroundColor: 'rgba(255,255,255,0.12)'}]}>
      {({focused}) => (
        <>
          <View style={[styles.episodePicture, focused && {borderColor: colors.primary}]}>
            {uri ? <Image source={{uri}} style={{width: 300, height: 169}} resizeMode="cover" /> : <Icon name="tv" size={3} />}
            {percent > 0 && percent < 100 ? <View style={styles.track}><View style={{height: '100%', width: `${percent}%`, backgroundColor: colors.primary}} /></View> : null}
          </View>
          <View style={{flex: 1, marginLeft: em(0.75)}}>
            <T color={colors.white} numberOfLines={1}>{displayName(item, false)}</T>
            <View style={{flexDirection: 'row'}}>
              <MediaInfo item={item} ends={false} style={{marginVertical: 4}} />
            </View>
            <T size={0.82} numberOfLines={2}>{item.Overview ?? ''}</T>
          </View>
          <View style={{width: em(2), alignItems: 'center'}}>{item.UserData?.Played ? <Icon name="check" color={colors.primary} /> : null}</View>
        </>
      )}
    </Pressable>
  );
}

function usePage(id) {
  return useQuery({
    queryKey: ['item', id],
    queryFn: async () => {
      const it = await api.item(id);
      const none = () => [];
      const [seasonList, episodeList, next, children, similar, more, works] = await Promise.all([
        it.Type === 'Series' ? api.seasons(id).catch(none) : [],
        it.Type === 'Season' ? api.episodes(it.SeriesId, {seasonId: id}).catch(none) : [],
        it.Type === 'Series' ? api.nextUp(id).catch(none) : [],
        it.Type === 'BoxSet' || it.Type === 'Playlist' ? api.items({parentId: id}).then(r => r.Items.filter(c => c.MediaType === 'Video' || c.Type === 'Series'), none) : [],
        ['Movie', 'Series'].includes(it.Type) ? api.similarItems(id).catch(none) : [],
        it.Type === 'Episode' && it.SeasonId ? api.episodes(it.SeriesId, {seasonId: it.SeasonId}).catch(none) : [],
        it.Type === 'Person' ? api.items({personIds: id, recursive: true, includeItemTypes: 'Movie,Series,Episode', sortBy: 'PremiereDate', sortOrder: 'Descending', limit: 100}).then(r => r.Items, none) : [],
      ]);
      return {it, seasonList, episodeList, next, children, similar, more, works};
    },
  });
}

export default function Details({route, navigation}) {
  const {id} = route.params;
  const open = useOpen();
  const play = usePlay();
  const client = useQueryClient();
  const page = usePage(id);
  const [audio, setAudio] = useState(null);
  const [subtitle, setSubtitle] = useState(null);
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(false);
  const [buttonLabel, setButtonLabel] = useState('');
  const {refetch} = page;
  const loaded = page.data != null;
  useFocusEffect(useCallback(() => { if (loaded) refetch(); }, [loaded, refetch])); // back from the player
  if (!page.data) {
    return (
      <Page>
        <Header title="" />
        {page.error ? <Message title="The item could not be loaded." text={page.error.message}><Button title="Try again" onPress={() => refetch()} /></Message> : <Spinner />}
      </Page>
    );
  }
  const {it, seasonList, episodeList, next, children, similar, more, works} = page.data;
  const source = it.MediaSources?.[version];
  const streams = source?.MediaStreams ?? [];
  const audios = streams.filter(s => s.Type === 'Audio');
  const subtitles = streams.filter(s => s.Type === 'Subtitle');
  const video = streams.find(s => s.Type === 'Video');
  const playable = it.MediaType === 'Video' || ['Series', 'Season', 'BoxSet', 'Playlist'].includes(it.Type);
  const canResume = resumeTicks(it) > 0;
  const options = {mediaSourceId: version > 0 ? source?.Id : undefined, audioIndex: audio ?? undefined, subtitleIndex: subtitle ?? undefined};

  const changed = async action => {
    await action.catch(e => console.warn('details', e.message));
    refetch();
    client.invalidateQueries({queryKey: ['home']});
    client.invalidateQueries({queryKey: ['favorites']});
  };
  const people = it.People ?? [];
  const named = type => people.filter(p => p.Type === type).map(p => p.Name).join(', ');
  const cast = people.filter(p => p.Type !== 'GuestStar').slice(0, 24);
  const guests = people.filter(p => p.Type === 'GuestStar').slice(0, 24);
  const poster = it.Type === 'Episode' ? cardImage(it, 'backdrop', POSTER, 236, true) : cardImage(it, 'portrait', POSTER, POSTER * 1.5);
  const posterHeight = it.Type === 'Episode' ? 236 : it.Type === 'Playlist' ? POSTER : POSTER * 1.5;
  const details = [
    it.GenreItems?.length && ['Genres', it.GenreItems.map(g => g.Name).join(', ')],
    named('Director') && ['Director', named('Director')],
    named('Writer') && ['Writers', named('Writer')],
    it.Studios?.length && ['Studios', it.Studios.map(s => s.Name).slice(0, 4).join(', ')],
  ].filter(Boolean);
  const menuItems = [
    canResume && {id: 'start', title: 'Play from beginning', icon: 'replay'},
    it.SeriesId && it.Type !== 'Series' && {id: 'series', title: 'Go to series', icon: 'tv'},
    it.SeasonId && it.Type === 'Episode' && {id: 'season', title: 'Go to season', icon: 'tv'},
    {id: 'home', title: 'Home', icon: 'home'},
  ].filter(Boolean);
  const onMenu = i => {
    setMenu(false);
    if (i.id === 'start') play(it, {resume: false, ...options});
    if (i.id === 'series') navigation.push('Details', {id: it.SeriesId});
    if (i.id === 'season') navigation.push('Details', {id: it.SeasonId});
    if (i.id === 'home') navigation.popToTop();
  };

  return (
    <Page backdrop={backdrop(it)}>
      <ScrollView contentContainerStyle={{paddingBottom: em(3)}}>
        <Header title="" />
        <View style={styles.top}>
          <View style={[styles.poster, {height: posterHeight}, !poster && {backgroundColor: cardBackgrounds[0]}]}>
            {poster ? <Image source={{uri: poster}} style={{width: POSTER, height: posterHeight}} resizeMode="cover" /> : <Icon name="movie" size={6} />}
            {!it.IsFolder && it.UserData?.PlayedPercentage > 0 && it.UserData.PlayedPercentage < 100
              ? <View style={styles.track}><View style={{height: '100%', width: `${it.UserData.PlayedPercentage}%`, backgroundColor: colors.primary}} /></View> : null}
          </View>
          <View style={styles.info}>
            {it.SeriesName && it.Type !== 'Series' ? (
              <>
                <T size={1.8} color={colors.white} numberOfLines={1}>{it.SeriesName}</T>
                <T size={1.17} color={colors.white} bold numberOfLines={1} style={{marginVertical: em(0.4)}}>
                  {it.Type === 'Episode' && it.SeasonName ? `${it.SeasonName} - ` : ''}{displayName(it, false)}
                </T>
              </>
            ) : <T size={2} color={colors.white} bold numberOfLines={2}>{it.Name}</T>}
            {it.OriginalTitle && it.OriginalTitle !== it.Name ? <T numberOfLines={1}>{it.OriginalTitle}</T> : null}
            <MediaInfo item={it} style={{marginTop: em(0.5)}} />
            <View style={styles.buttons}>
              {playable ? <DetailButton onLabel={setButtonLabel} icon="play-arrow" label={canResume ? 'Resume' : 'Play'} text={canResume ? `Resume · ${duration(it.RunTimeTicks - resumeTicks(it))} left` : 'Play'} preferred onPress={() => play(it, options)} /> : null}
              {canResume ? <DetailButton onLabel={setButtonLabel} icon="replay" label="Play from beginning" onPress={() => play(it, {resume: false, ...options})} /> : null}
              {it.LocalTrailerCount > 0 ? <DetailButton onLabel={setButtonLabel} icon="theaters" label="Trailer" onPress={async () => { const t = await api.localTrailers(it.Id).catch(() => []); if (t[0]) play(t[0], {resume: false}); }} /> : null}
              {['Series', 'Season', 'BoxSet', 'Playlist'].includes(it.Type) ? <DetailButton onLabel={setButtonLabel} icon="shuffle" label="Shuffle" onPress={() => play(it, {shuffle: true})} /> : null}
              {playable && it.Type !== 'Playlist' ? <DetailButton onLabel={setButtonLabel} icon="check" label={it.UserData?.Played ? 'Mark unplayed' : 'Mark played'} color={it.UserData?.Played ? colors.primary : undefined} onPress={() => changed(api.setPlayed(it.Id, !it.UserData?.Played))} /> : null}
              <DetailButton onLabel={setButtonLabel} icon="favorite" label={it.UserData?.IsFavorite ? 'Remove from favorites' : 'Add to favorites'} preferred={!playable} color={it.UserData?.IsFavorite ? '#e5484d' : undefined} onPress={() => changed(api.setFavorite(it.Id, !it.UserData?.IsFavorite))} />
              <DetailButton onLabel={setButtonLabel} icon="more-vert" label="More" onPress={() => setMenu(true)} />
              <T style={{marginLeft: em(0.4)}}>{buttonLabel}</T>
            </View>
            {it.MediaSources?.length > 1 ? (
              <Select label="Version" value={source?.Name ?? ''} items={it.MediaSources.map((s, i) => ({id: s.Id, i, title: s.Name, selected: i === version}))}
                onSelect={i => { setVersion(i.i); setAudio(null); setSubtitle(null); }} />
            ) : null}
            {video ? <View style={styles.fact}><T style={{width: 150}}>Video</T><T color={colors.text} numberOfLines={1} style={{flex: 1}}>{video.DisplayTitle}</T></View> : null}
            {audios.length > 1 ? (
              <Select label="Audio" value={languageName(audios.find(s => s.Index === (audio ?? source.DefaultAudioStreamIndex)) ?? audios[0])}
                items={audios.map(s => ({id: String(s.Index), index: s.Index, title: languageName(s), selected: s.Index === (audio ?? source.DefaultAudioStreamIndex)}))} onSelect={i => setAudio(i.index)} />
            ) : audios.length ? <View style={styles.fact}><T style={{width: 150}}>Audio</T><T color={colors.text}>{languageName(audios[0])}</T></View> : null}
            {subtitles.length ? (
              <Select label="Subtitles" value={languageName(subtitles.find(s => s.Index === (subtitle ?? source.DefaultSubtitleStreamIndex)) ?? {Title: 'Off'})}
                items={[{id: '-1', index: -1, title: 'Off', selected: (subtitle ?? source.DefaultSubtitleStreamIndex ?? -1) === -1},
                  ...subtitles.map(s => ({id: String(s.Index), index: s.Index, title: languageName(s), selected: s.Index === (subtitle ?? source.DefaultSubtitleStreamIndex)}))]} onSelect={i => setSubtitle(i.index)} />
            ) : null}
            {it.Taglines?.[0] ? <T size={1.17} color={colors.text} style={{marginTop: em(0.5)}}>{it.Taglines[0]}</T> : null}
            {it.Overview ? <T color={colors.text} numberOfLines={12} style={{marginTop: em(0.5), lineHeight: em(1.4)}}>{it.Overview.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')}</T> : null}
            <View style={{marginTop: em(0.6)}}>
              {details.map(([label, value]) => (
                <View key={label} style={styles.fact}><T style={{width: 150}}>{label}</T><T color={colors.text} numberOfLines={2} style={{flex: 1}}>{value}</T></View>
              ))}
            </View>
            {next.length ? (
              <View style={{marginTop: em(0.8)}}>
                <T size={1.5} color={colors.text}>Next Up</T>
                <View style={{marginLeft: -24, flexDirection: 'row'}}><Card item={next[0]} shape="backdrop" own onPress={open} /></View>
              </View>
            ) : null}
            {episodeList.length ? <View style={{marginTop: em(0.8), marginLeft: -em(0.5)}}>{episodeList.map(e => <EpisodeRow key={e.Id} item={e} onPress={open} />)}</View> : null}
          </View>
        </View>
        <CardRow title="Seasons" items={seasonList} lines={s => [s.Name]} onPress={open} />
        <CardRow title="Items" items={children} onPress={open} />
        <CardRow title={`More from ${it.SeasonName ?? 'this season'}`} items={more} shape="backdrop" own lines={e => [displayName(e, false)]} onPress={open} />
        <CardRow title="Filmography" items={works} onPress={open} />
        <CardRow title="Cast & Crew" items={cast} lines={p => [p.Name, p.Role || p.Type]} onPress={p => navigation.push('Details', {id: p.Id})} />
        <CardRow title="Guest Stars" items={guests} lines={p => [p.Name, p.Role || '']} onPress={p => navigation.push('Details', {id: p.Id})} />
        {it.Chapters?.length > 1 && it.Chapters.some(c => c.ImageTag) ? (
          <CardRow title="Scenes" shape="backdrop" lines={c => [c.Name, clock(c.StartPositionTicks / TICKS)]}
            items={it.Chapters.map((c, i) => ({...c, Id: `${it.Id}-${i}`, n: i}))} onPress={c => navigation.navigate('Player', {ids: [it.Id], startTicks: c.StartPositionTicks, ...options})} />
        ) : null}
        <CardRow title="More Like This" items={similar} onPress={open} />
      </ScrollView>
      <ActionSheet visible={menu} title={it.Name} items={menuItems} onClose={() => setMenu(false)} onSelect={onMenu} />
    </Page>
  );
}

const styles = StyleSheet.create({
  top: {paddingLeft: LEFT, paddingRight: PAD, minHeight: POSTER * 1.5 + 20, paddingTop: em(0.3)},
  poster: {position: 'absolute', left: PAD, top: em(0.3), width: POSTER, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center'},
  info: {flex: 1},
  buttons: {flexDirection: 'row', alignItems: 'center', marginTop: em(0.8), marginBottom: em(0.9)},
  button: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: 68, height: 68, borderRadius: 34, marginRight: 14, backgroundColor: 'rgba(255,255,255,0.14)'},
  mainButton: {width: 'auto', paddingLeft: em(0.8), paddingRight: em(1.1), backgroundColor: 'rgba(255,255,255,0.9)'},
  select: {backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, paddingHorizontal: em(0.6), paddingVertical: em(0.3), minWidth: 420, maxWidth: 900},
  fact: {flexDirection: 'row', marginBottom: em(0.3)},
  track: {position: 'absolute', left: 0, right: 0, bottom: 0, height: em(0.28), backgroundColor: 'rgba(51,51,51,0.8)'},
  episode: {flexDirection: 'row', alignItems: 'center', padding: em(0.4), borderRadius: 18, marginBottom: 6},
  episodePicture: {width: 308, height: 177, borderWidth: 4, borderColor: 'transparent', borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center'},
});
