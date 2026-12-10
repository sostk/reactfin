// An item's page (itemDetails/index.js, TV layout): poster at the left; name, info, buttons,
// overview at the right; then seasons or episodes, cast and similar items.
import React, {useCallback, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import * as api from '../api';
import {CardRow} from '../components/Card';
import {Header} from '../components/Header';
import MediaInfo from '../components/MediaInfo';
import {ActionSheet, Button, Chip, Icon, IconButton, Message, Page, Progress, Spinner, T} from '../components/ui';
import ThemeSong from '../components/ThemeSong';
import Title from '../components/Title';
import {clock, displayName, duration, languageName} from '../format';
import {backdrop, cardImage} from '../images';
import {resumeTicks, TICKS} from '../playback';
import {colors, em, FOCUS, PAD, WIDTH} from '../theme';
import {useOpen, usePlay} from '../nav';

const PANEL = 540; // the info panel at the right

// A round button; its name shows beside the row while it is focused
function DetailButton({icon, label, onPress, preferred, color, onLabel}) {
  return <IconButton name={icon} label={label} onPress={onPress} preferred={preferred} color={color} onFocus={() => onLabel(label)} onBlur={() => onLabel('')} size={1.25} style={styles.round} />;
}

function Select({label, value, items, onSelect}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={({focused}) => [styles.fact, styles.select, focused && {backgroundColor: colors.white}]}>
        {({focused}) => (
          <>
            <T size={0.78} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.55)'} style={styles.factLabel}>{label}</T>
            <T size={0.78} weight={700} numberOfLines={1} color={focused ? '#0b0b0c' : colors.white} style={{flex: 1}}>{value}</T>
            <Icon name="chevron-right" size={1} color={focused ? '#0b0b0c' : 'rgba(255,255,255,0.5)'} />
          </>
        )}
      </Pressable>
      <ActionSheet visible={open} title={label} items={items} onClose={() => setOpen(false)} onSelect={i => { setOpen(false); onSelect(i); }} />
    </>
  );
}
const Fact = ({label, value}) => (
  <View style={styles.fact}>
    <T size={0.78} color="rgba(255,255,255,0.55)" style={styles.factLabel}>{label}</T>
    <T size={0.78} weight={600} color={colors.white} numberOfLines={2} style={{flex: 1}}>{value}</T>
  </View>
);

// 4K, HDR, 5.1, CC: what the version has
function qualities(video, audios, subtitles) {
  const q = [];
  if (video?.Width >= 3800) q.push('4K'); else if (video?.Width >= 1900) q.push('HD');
  const range = video?.VideoRangeType ?? '';
  if (/DOVI/i.test(range)) q.push('DOLBY VISION'); else if (/HDR10Plus/i.test(range)) q.push('HDR10+'); else if (/HDR|HLG/i.test(range)) q.push('HDR');
  const a = audios[0];
  if (a?.Profile && /atmos/i.test(a.Profile)) q.push('ATMOS');
  if (a?.Channels >= 8) q.push('7.1'); else if (a?.Channels >= 6) q.push('5.1');
  if (subtitles.length) q.push('CC');
  return q;
}

function EpisodeRow({item, onPress, preferred}) {
  const uri = cardImage(item, 'backdrop', 300, 169, true);
  const percent = item.UserData?.PlayedPercentage;
  return (
    <Pressable onPress={() => onPress(item)} hasTVPreferredFocus={preferred} style={({focused}) => [styles.episode, focused && {backgroundColor: 'rgba(255,255,255,0.1)'}]}>
      {({focused}) => (
        <>
          <View style={[styles.episodePicture, focused && FOCUS]}>
            {uri ? <Image source={{uri}} style={{width: 300, height: 169}} resizeMode="cover" /> : <Icon name="tv" size={3} />}
            {percent > 0 && percent < 100 ? <Progress percent={percent} style={styles.track} /> : null}
          </View>
          <View style={{flex: 1, marginLeft: em(1)}}>
            <T weight={700} color={colors.white} numberOfLines={1}>{displayName(item, false)}</T>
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
  const chips = it.Type === 'Person' ? [] : qualities(video, audios, subtitles);
  const details = [
    it.GenreItems?.length && ['Genres', it.GenreItems.map(g => g.Name).slice(0, 3).join(', ')],
    named('Director') && ['Director', named('Director')],
    named('Writer') && ['Writers', named('Writer')],
    it.Studios?.length && ['Studios', it.Studios.map(s => s.Name).slice(0, 4).join(', ')],
  ].filter(Boolean);
  const facts = details.length || video || audios.length || subtitles.length;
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
      <ThemeSong id={it.Id} />
      <ScrollView contentContainerStyle={{paddingBottom: em(3)}}>
        <Header title="" />
        <View style={styles.top}>
          <View style={styles.info}>
            {chips.length ? <View style={{flexDirection: 'row', marginBottom: em(0.7)}}>{chips.map(c => <Chip key={c} text={c} />)}</View> : null}
            {it.SeriesName && it.Type !== 'Series' ? (
              <>
                <Title item={it} name={it.SeriesName} height={130} size={3.4} />
                <T size={1.35} weight={700} color={colors.white} numberOfLines={1} style={{marginTop: em(0.4)}}>
                  {it.Type === 'Episode' && it.SeasonName ? `${it.SeasonName} · ` : ''}{displayName(it, false)}
                </T>
              </>
            ) : <Title item={it} name={it.Name} height={170} size={it.Name.length > 22 ? 3 : 4.6} />}
            {it.OriginalTitle && it.OriginalTitle !== it.Name ? <T numberOfLines={1} style={{marginTop: 6}}>{it.OriginalTitle}</T> : null}
            <MediaInfo item={it} style={{marginTop: em(0.6)}} />
            {it.Taglines?.[0] ? <T size={1.05} weight={600} color={colors.white} style={{marginTop: em(0.6)}}>{it.Taglines[0]}</T> : null}
            {it.Overview ? <T color="rgba(255,255,255,0.8)" numberOfLines={4} style={{marginTop: em(0.5), lineHeight: em(1.45)}}>{it.Overview.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')}</T> : null}
            <View style={styles.buttons}>
              {playable ? <Button submit icon="play-arrow" title={canResume ? 'Resume' : 'Play'} preferred onPress={() => play(it, options)} style={{marginRight: 14}} /> : null}
              {canResume ? <Button icon="replay" title="From the start" onPress={() => play(it, {resume: false, ...options})} style={{marginRight: 14}} /> : null}
              {it.LocalTrailerCount > 0 ? <DetailButton onLabel={setButtonLabel} icon="theaters" label="Trailer" onPress={async () => { const t = await api.localTrailers(it.Id).catch(() => []); if (t[0]) play(t[0], {resume: false}); }} /> : null}
              {['Series', 'Season', 'BoxSet', 'Playlist'].includes(it.Type) ? <DetailButton onLabel={setButtonLabel} icon="shuffle" label="Shuffle" onPress={() => play(it, {shuffle: true})} /> : null}
              {playable && it.Type !== 'Playlist' ? <DetailButton onLabel={setButtonLabel} icon="check" label={it.UserData?.Played ? 'Mark unplayed' : 'Mark played'} color={it.UserData?.Played ? colors.primary : undefined} onPress={() => changed(api.setPlayed(it.Id, !it.UserData?.Played))} /> : null}
              <DetailButton onLabel={setButtonLabel} icon="favorite" label={it.UserData?.IsFavorite ? 'Remove from favorites' : 'Add to favorites'} preferred={!playable} color={it.UserData?.IsFavorite ? '#e5484d' : undefined} onPress={() => changed(api.setFavorite(it.Id, !it.UserData?.IsFavorite))} />
              <DetailButton onLabel={setButtonLabel} icon="more-vert" label="More" onPress={() => setMenu(true)} />
              <T weight={600} color={colors.white} style={{marginLeft: em(0.5)}}>{buttonLabel}</T>
            </View>
            {canResume && it.RunTimeTicks ? (
              <View style={{flexDirection: 'row', alignItems: 'center', marginTop: em(0.2)}}>
                <Progress percent={it.UserData?.PlayedPercentage ?? 0} width={300} />
                <T size={0.78} color="rgba(255,255,255,0.65)" style={{marginLeft: em(0.6)}}>{duration(it.RunTimeTicks - resumeTicks(it))} left</T>
              </View>
            ) : null}
          </View>
          {facts ? (
            <View style={styles.panel}>
              {details.map(([label, value]) => <Fact key={label} label={label} value={value} />)}
              {it.MediaSources?.length > 1 ? (
                <Select label="Version" value={source?.Name ?? ''} items={it.MediaSources.map((v, i) => ({id: v.Id, i, title: v.Name, selected: i === version}))}
                  onSelect={i => { setVersion(i.i); setAudio(null); setSubtitle(null); }} />
              ) : null}
              {video ? <Fact label="Video" value={video.DisplayTitle} /> : null}
              {audios.length > 1 ? (
                <Select label="Audio" value={languageName(audios.find(a => a.Index === (audio ?? source.DefaultAudioStreamIndex)) ?? audios[0])}
                  items={audios.map(a => ({id: String(a.Index), index: a.Index, title: languageName(a), selected: a.Index === (audio ?? source.DefaultAudioStreamIndex)}))} onSelect={i => setAudio(i.index)} />
              ) : audios.length ? <Fact label="Audio" value={languageName(audios[0])} /> : null}
              {subtitles.length ? (
                <Select label="Subtitles" value={languageName(subtitles.find(x => x.Index === (subtitle ?? source.DefaultSubtitleStreamIndex)) ?? {Title: 'Off'})}
                  items={[{id: '-1', index: -1, title: 'Off', selected: (subtitle ?? source.DefaultSubtitleStreamIndex ?? -1) === -1},
                    ...subtitles.map(x => ({id: String(x.Index), index: x.Index, title: languageName(x), selected: x.Index === (subtitle ?? source.DefaultSubtitleStreamIndex)}))]} onSelect={i => setSubtitle(i.index)} />
              ) : null}
            </View>
          ) : null}
        </View>
        {next.length ? <CardRow title="Next Up" items={next.slice(0, 1)} shape="backdrop" own onPress={open} /> : null}
        {episodeList.length ? <View style={{marginTop: em(0.6), paddingHorizontal: PAD - em(0.5)}}>{episodeList.map(e => <EpisodeRow key={e.Id} item={e} onPress={open} />)}</View> : null}
        <CardRow title="Seasons" items={seasonList} lines={s => [s.Name]} onPress={open} />
        <CardRow title="Items" items={children} onPress={open} />
        <CardRow title={`More from ${it.SeasonName ?? 'this season'}`} items={more} shape="backdrop" own lines={e => [displayName(e, false)]} onPress={open} />
        <CardRow title="Filmography" items={works} onPress={open} />
        <CardRow title="Cast & Crew" items={cast} shape="square" width={220} round lines={p => [p.Name, p.Role || p.Type]} onPress={p => navigation.push('Details', {id: p.Id})} />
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
  top: {flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: PAD, paddingTop: em(1.2), minHeight: 700},
  info: {width: WIDTH - 2 * PAD - PANEL - 80},
  buttons: {flexDirection: 'row', alignItems: 'center', marginTop: em(1), marginBottom: em(0.6)},
  round: {width: 68, height: 68, borderRadius: 34, marginHorizontal: 0, marginRight: 14},
  panel: {position: 'absolute', right: PAD, top: em(4), width: PANEL, padding: em(0.9), borderRadius: 28, backgroundColor: 'rgba(18,18,20,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', boxShadow: '0 24px 60px rgba(0,0,0,0.45)'},
  fact: {flexDirection: 'row', alignItems: 'center', paddingVertical: em(0.28)},
  factLabel: {width: 140},
  select: {borderRadius: 14, paddingHorizontal: 12, marginHorizontal: -12},
  track: {position: 'absolute', left: 12, right: 12, bottom: 10},
  episode: {flexDirection: 'row', alignItems: 'center', padding: em(0.5), borderRadius: 24, marginBottom: 6},
  episodePicture: {width: 300, height: 169, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center'},
});
