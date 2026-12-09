// Choosing a server and signing in: selectServer, addServer, login and quickConnect of jellyfin-web.
import React, {useEffect, useRef, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import * as api from '../api';
import {getState, update, useStore} from '../storage';
import {cardBackgrounds, colors, em} from '../theme';
import {Button, Icon, Input, Page, Spinner, T} from '../components/ui';

const FORM = 830;
const Form = ({title, children}) => (
  <ScrollView contentContainerStyle={styles.center}>
    <Image source={require('../assets/banner-light.png')} style={styles.banner} resizeMode="contain" />
    {title ? <T size={1.8} color={colors.white} style={{marginBottom: em(0.8)}}>{title}</T> : null}
    <View style={{width: FORM}}>{children}</View>
  </ScrollView>
);
const ErrorText = ({children}) => (children ? <T color="#ff8a80" style={{marginVertical: em(0.5), textAlign: 'center'}}>{children}</T> : null);

export function SelectServer({navigation}) {
  const {servers} = useStore();
  const choose = s => {
    if (s.token) update({currentId: s.id});
    else navigation.navigate('Login', {server: s});
  };
  return (
    <Page>
      <Form title="Select Server">
        {servers.map((s, i) => (
          <Pressable key={s.id} hasTVPreferredFocus={i === 0} onPress={() => choose(s)} style={({focused}) => [styles.server, focused && {backgroundColor: colors.primary}]}>
            {({focused}) => (
              <>
                <Icon name="dns" size={1.8} color={focused ? colors.onPrimary : colors.secondary} />
                <View style={{marginLeft: em(0.8), flex: 1}}>
                  <T color={focused ? colors.onPrimary : colors.white} numberOfLines={1}>{s.name}</T>
                  <T size={0.8} color={focused ? colors.onPrimary : colors.secondary} numberOfLines={1}>{s.url}</T>
                </View>
              </>
            )}
          </Pressable>
        ))}
        <Button title="Add Server" preferred={!servers.length} onPress={() => navigation.navigate('AddServer')} />
      </Form>
    </Page>
  );
}

export function AddServer({navigation}) {
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const connect = async () => {
    if (!host.trim() || busy) return;
    setBusy(true);
    setError('');
    const server = await api.findServer(host);
    setBusy(false);
    if (server) navigation.navigate('Login', {server});
    else setError("We're unable to connect to the selected server right now. Please ensure it is running and try again.");
  };
  return (
    <Page>
      <Form title="Connect to Server">
        <Input label="Host" help="192.168.1.100:8096 or https://myserver.com" value={host} onChangeText={setHost} keyboardType="url" returnKeyType="go" onSubmitEditing={connect} hasTVPreferredFocus />
        <ErrorText>{error}</ErrorText>
        <Button title="Connect" submit onPress={connect} />
        {navigation.canGoBack() ? <Button title="Cancel" onPress={() => navigation.goBack()} /> : null}
      </Form>
      {busy ? <Spinner /> : null}
    </Page>
  );
}

export function Login({navigation, route}) {
  const {server} = route.params;
  const [users, setUsers] = useState(null);
  const [manual, setManual] = useState(null); // null: the users; else the name to start with
  const [quick, setQuick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => {
    let gone = false;
    api.publicUsers(server).catch(() => []).then(u => {
      if (gone) return;
      setUsers(u ?? []);
      if (!u?.length) setManual('');
    });
    api.quickConnectEnabled(server).then(q => !gone && setQuick(q === true));
    return () => { gone = true; };
  }, [server]);
  const go = async (user, pw) => {
    setBusy(true);
    setError('');
    try {
      await api.signIn(server, user, pw); // the app switches to Home once there is a session
    } catch (e) {
      setBusy(false);
      setError(e.status === 401 ? 'Invalid username or password. Please try again.' : "We're unable to connect to the selected server right now. Please ensure it is running and try again.");
    }
  };
  const pick = u => {
    if (!u.HasPassword) return go(u.Name, '');
    setName(u.Name);
    setManual(u.Name);
    return undefined;
  };
  const extras = (
    <View style={{width: FORM, marginTop: em(1)}}>
      {manual === null ? <Button title="Manual Login" onPress={() => { setName(''); setManual(''); }} /> : null}
      {quick ? <Button title="Use Quick Connect" onPress={() => navigation.navigate('QuickConnect', {server})} /> : null}
      <Button title="Change Server" onPress={() => (getState().servers.length ? navigation.navigate('SelectServer') : navigation.navigate('AddServer'))} />
    </View>
  );
  if (!users) return <Page><Spinner /></Page>;
  return (
    <Page>
      {manual !== null ? (
        <Form key="manual" title="Please sign in">
          <Input label="User" value={name} onChangeText={setName} hasTVPreferredFocus={!manual} returnKeyType="next" />
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry hasTVPreferredFocus={!!manual} returnKeyType="go" onSubmitEditing={() => go(name, password)} />
          <ErrorText>{error}</ErrorText>
          <Button title="Sign In" submit onPress={() => go(name, password)} />
          {users.length ? <Button title="Cancel" onPress={() => { setError(''); setManual(null); }} /> : extras}
        </Form>
      ) : (
        <ScrollView key="users" contentContainerStyle={styles.center}>
          <T size={1.8} color={colors.white} style={{marginBottom: em(0.8)}}>Please sign in</T>
          <View style={styles.users}>
            {users.map((u, i) => <User key={u.Id} server={server} user={u} index={i} onPress={() => pick(u)} />)}
          </View>
          <ErrorText>{error}</ErrorText>
          {extras}
        </ScrollView>
      )}
      {busy ? <Spinner /> : null}
    </Page>
  );
}

function User({server, user, index, onPress}) {
  const uri = api.userImageUrl(server, user);
  return (
    <Pressable hasTVPreferredFocus={index === 0} onPress={onPress} style={{width: 300, alignItems: 'center'}} accessibilityLabel={user.Name}>
      {({focused}) => (
        <>
          <View style={[styles.userFrame, focused && {borderColor: colors.primary}]}>
            <View style={[styles.userPicture, {backgroundColor: cardBackgrounds[index % 5]}]}>
              {uri ? <Image source={{uri}} style={{width: 240, height: 240}} /> : <Icon name="person" size={5} color="rgba(255,255,255,0.8)" />}
            </View>
          </View>
          <T color={colors.text} style={{marginTop: 6}}>{user.Name}</T>
        </>
      )}
    </Pressable>
  );
}

export function QuickConnect({navigation, route}) {
  const {server} = route.params;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const gone = useRef(false);
  useEffect(() => {
    let timer;
    const poll = async secret => {
      if (gone.current) return;
      try {
        const s = await api.quickConnectState(server, secret);
        if (gone.current) return;
        if (s.Authenticated) {
          await api.signInQuickConnect(server, secret);
          return;
        }
      } catch (e) {
        if (gone.current) return;
        if (e.status) { setError('The code has expired. Go back and try again.'); return; } // else: a network hiccup
      }
      timer = setTimeout(() => poll(secret), 5000);
    };
    api.quickConnectStart(server).then(r => {
      if (gone.current) return;
      setCode(r.Code);
      poll(r.Secret);
    }).catch(() => setError('Quick Connect is not available on this server.'));
    return () => { gone.current = true; clearTimeout(timer); };
  }, [server]);
  return (
    <Page>
      <Form title="Quick Connect">
        {code ? <T style={{textAlign: 'center'}}>Enter this code in Jellyfin on a device where you are signed in (user menu, Quick Connect):</T> : null}
        <T size={4} color={colors.white} bold style={{textAlign: 'center', marginVertical: em(1), letterSpacing: 12}}>{code || ' '}</T>
        <ErrorText>{error}</ErrorText>
        <Button title="Cancel" preferred onPress={() => navigation.goBack()} />
      </Form>
      {!code && !error ? <Spinner /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  center: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: em(2)},
  banner: {width: 520, height: 151, marginBottom: em(1.5)},
  server: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper, borderRadius: 14, padding: em(0.8), marginBottom: em(0.5)},
  users: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1700},
  userFrame: {borderWidth: em(0.5), borderColor: 'transparent', borderRadius: em(0.7)},
  userPicture: {width: 240, height: 240, borderRadius: em(0.2), overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
});
