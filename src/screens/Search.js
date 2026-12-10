// Search: a field, then a row per kind of item found; before that, suggestions (search.tsx)
import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import * as api from '../api';
import {CardRow} from '../components/Card';
import {Header} from '../components/Header';
import {Icon, Message, Page, Spinner, T} from '../components/ui';
import {accent, colors, em, glass, PAD} from '../theme';
import {useOpen} from '../nav';

const KINDS = [['Movies', 'Movie', 'portrait'], ['Shows', 'Series', 'portrait'], ['Episodes', 'Episode', 'backdrop'], ['Collections', 'BoxSet', 'portrait'],
  ['Videos', 'Video', 'backdrop'], ['Playlists', 'Playlist', 'square'], ['People', 'Person', 'portrait']];

// a wide pill with the magnifier; white edge when focused
function Field({value, onChangeText}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && styles.fieldFocused]}>
      <Icon name="search" size={1.5} color={focused ? colors.primary : 'rgba(255,255,255,0.6)'} />
      <TextInput value={value} onChangeText={onChangeText} placeholder="Movies, shows, people…" placeholderTextColor="rgba(255,255,255,0.4)" hasTVPreferredFocus
        returnKeyType="search" autoCapitalize="none" autoCorrect={false} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={styles.input} />
    </View>
  );
}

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
        <Field value={text} onChangeText={setText} />
        {term && results.data ? <T weight={700} color="rgba(255,255,255,0.55)" style={{marginLeft: PAD + 8, marginTop: em(0.8)}}>
          {`${results.data.reduce((n, r) => n + r.length, 0)} results for “${term}”`}</T> : null}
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

const styles = StyleSheet.create({
  field: {...glass, flexDirection: 'row', alignItems: 'center', marginHorizontal: PAD, marginTop: em(0.5), height: 96, borderRadius: 48, paddingHorizontal: 36, borderWidth: 3},
  fieldFocused: {borderColor: colors.white, backgroundColor: 'rgba(44,44,48,0.92)', boxShadow: `0 0 0 6px ${accent(0.45)}`},
  input: {flex: 1, marginLeft: 20, fontSize: em(1.3), color: colors.white, fontFamily: 'Noto Sans', fontWeight: '600'},
});
