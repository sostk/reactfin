// Jellyfin for LG webOS TVs, in React Native (react-native-webos-core)
import React, {useEffect, useState} from 'react';
import {DarkTheme, NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import * as api from './src/api';
import {getState, loadState, useStore} from './src/storage';
import {colors} from './src/theme';
import {Page, Spinner} from './src/components/ui';
import Home from './src/screens/Home';
import Library, {Items} from './src/screens/Library';
import Details from './src/screens/Details';
import Player from './src/screens/Player';
import Search from './src/screens/Search';
import LiveTv from './src/screens/LiveTv';
import User from './src/screens/User';
import {AddServer, Login, QuickConnect, SelectServer} from './src/screens/SignIn';

const Stack = createNativeStackNavigator();
const theme = {...DarkTheme, colors: {...DarkTheme.colors, background: colors.bg}};
const DEMO = 'https://demo.jellyfin.org/stable';

export default function App({launchParams}) {
  const [ready, setReady] = useState(false);
  const store = useStore();
  useEffect(() => {
    (async () => {
      await loadState();
      // launch parameter {"demo": true}: Jellyfin's public demo server, for trying the app out (or
      // {"demo": "<address>"}: another server with a "demo" user without a password, for tests)
      const demo = launchParams?.demo === true ? DEMO : launchParams?.demo;
      const current = getState().servers.find(x => x.id === getState().currentId);
      if (demo && (!current?.token || (demo !== DEMO && current.url !== demo))) {
        const server = await api.findServer(demo);
        if (server) await api.signIn(server, 'demo', '').catch(e => console.warn('demo', e.message));
      }
      setReady(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const server = store.servers.find(s => s.id === store.currentId);
  const session = server?.token ? `${server.id}-${server.userId}` : null;
  // one cache per session: nothing of one user's is shown to another
  const [cache, setCache] = useState({session: null, client: null});
  if (session && cache.session !== session) {
    setCache({session, client: new QueryClient({defaultOptions: {queries: {retry: 1, staleTime: 30000}}})});
  }
  if (!ready) return <Page><Spinner /></Page>;
  if (session && !cache.client) return null;
  return session ? (
    <QueryClientProvider client={cache.client} key={session}>
      <NavigationContainer theme={theme} onStateChange={s => console.log('screen', s?.routes[s.index]?.name)}>
        <Stack.Navigator screenOptions={{headerShown: false, animation: 'none', contentStyle: {backgroundColor: colors.bg}}}>
          <Stack.Screen name="Home" component={Home} />
          <Stack.Screen name="Library" component={Library} />
          <Stack.Screen name="Items" component={Items} />
          <Stack.Screen name="Details" component={Details} />
          <Stack.Screen name="Search" component={Search} />
          <Stack.Screen name="LiveTv" component={LiveTv} />
          <Stack.Screen name="User" component={User} />
          <Stack.Screen name="Player" component={Player} options={{contentStyle: {backgroundColor: 'transparent'}}} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>
  ) : (
    <NavigationContainer theme={theme} key="signin">
      <Stack.Navigator initialRouteName={server ? 'Login' : store.servers.length ? 'SelectServer' : 'AddServer'}
        screenOptions={{headerShown: false, animation: 'none', contentStyle: {backgroundColor: colors.bg}}}>
        <Stack.Screen name="SelectServer" component={SelectServer} />
        <Stack.Screen name="AddServer" component={AddServer} />
        <Stack.Screen name="Login" component={Login} initialParams={{server}} />
        <Stack.Screen name="QuickConnect" component={QuickConnect} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
