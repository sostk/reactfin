// Opening an item, and playing it
import {useNavigation} from '@react-navigation/native';
import {useCallback} from 'react';
import {Alert} from 'react-native';
import {playQueue, resumeTicks} from './playback';

export function useOpen() {
  const navigation = useNavigation();
  return useCallback(it => {
    if (it.Type === 'CollectionFolder' || it.Type === 'UserView') navigation.push('Library', {view: it});
    else if (it.Type === 'Genre' || it.Type === 'MusicGenre') navigation.push('Items', {title: it.Name, params: {genreIds: it.Id, recursive: true, includeItemTypes: it.only ?? 'Movie,Series', parentId: it.within}});
    else if (it.Type === 'Studio') navigation.push('Items', {title: it.Name, params: {studioIds: it.Id, recursive: true, includeItemTypes: 'Movie,Series'}});
    else if (it.Type === 'Folder') navigation.push('Items', {title: it.Name, params: {parentId: it.Id, sortBy: 'IsFolder,SortName'}});
    else navigation.push('Details', {id: it.Id});
  }, [navigation]);
}

export function usePlay() {
  const navigation = useNavigation();
  return useCallback(async (it, {resume = true, shuffle = false, ...options} = {}) => {
    try {
      const queue = await playQueue(it, {resume, shuffle});
      if (!queue.length) throw new Error('There is nothing to play.');
      navigation.navigate('Player', {
        ids: queue.map(q => q.Id),
        startTicks: resume && !shuffle ? resumeTicks(queue[0]) : 0,
        ...options,
      });
    } catch (e) {
      Alert.alert('Playback Error', e.message);
    }
  }, [navigation]);
}
