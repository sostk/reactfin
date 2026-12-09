// Search: a field, then a row per kind of item found; before that, suggestions (search.tsx)
import React, {useEffect, useState} from 'react';
import {ScrollView} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import * as api from '../api';
import {CardRow} from '../components/Card';
import {Header} from '../components/Header';
import {Input, Message, Page, Spinner} from '../components/ui';
import {em, PAD} from '../theme';
import {useOpen} from '../nav';

const KINDS = [['Movies', 'Movie', 'portrait'], ['Shows', 'Series', 'portrait'], ['Episodes', 'Episode', 'backdrop'], ['Collections', 'BoxSet', 'portrait'],
  ['Videos', 'Video', 'backdrop'], ['Playlists', 'Playlist', 'square'], ['People', 'Person', 'portrait']];

export default function Search() {
  const open = useOpen();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 500);
    return () => clearTimeout(t);
  }, [text]);
  const results = useQuery({
    queryKey: ['search', term],
    enabled: term.length > 0,
    queryFn: () => Promise.all(KINDS.map(async ([, type]) => (type === 'Person'
      ? (await api.request('/Persons', {params: {userId: api.currentUserId(), searchTerm: term, limit: 24}})).Items
      : (await api.items({searchTerm: term, includeItemTypes: type, recursive: true, limit: 24})).Items))),
  });
  const suggestions = useQuery({
    queryKey: ['suggestions'],
    queryFn: async () => (await api.items({includeItemTypes: 'Movie,Series', recursive: true, sortBy: 'IsFavoriteOrLiked,Random', limit: 20})).Items,
  });
  return (
    <Page>
      <ScrollView contentContainerStyle={{paddingBottom: em(3)}}>
        <Header title="Search" />
        <Input value={text} onChangeText={setText} placeholder="Search" hasTVPreferredFocus returnKeyType="search" style={{marginHorizontal: PAD, marginTop: em(0.5)}} />
        {term ? (
          results.isPending ? <Spinner style={{height: 700}} />
            : results.error ? <Message title="The search failed." text={results.error.message} />
            : results.data.some(r => r.length) ? KINDS.map(([title, type, shape], i) => <CardRow key={type} title={title} items={results.data[i]} shape={shape} own={type === 'Episode'} onPress={open} />)
            : <Message title={`Sorry! No results found for "${term}"`} />
        ) : (
          <CardRow title="Suggestions" items={suggestions.data} onPress={open} />
        )}
      </ScrollView>
    </Page>
  );
}
