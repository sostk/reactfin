// Choosing a server and signing in: selectServer, addServer, login and quickConnect of jellyfin-web.
import React, {useEffect, useRef, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import * as api from '../api';
import {getState, update, useStore} from '../storage';
import {accent, cardBackgrounds, colors, em, FOCUS, glass} from '../theme';
import {Button, Icon, Input, Page, Spinner, T} from '../components/ui';
import {findServers, hasUdp} from '../lan';

const FORM = 760;
// the sign-in pages: a soft glow behind, the logo, a heading and a card
const Glow = () => <View pointerEvents="none" style={styles.glow} />;
const Form = ({title, text, children}) => (
  <ScrollView contentContainerStyle={styles.center}>
    <Image source={require('../assets/banner-light.png')} style={styles.banner} resizeMode="contain" />
    {title ? <T size={2.6} weight={900} color={colors.white} style={{letterSpacing: -1.5}}>{title}</T> : null}
    {text ? <T color="rgba(255,255,255,0.65)" style={{marginTop: em(0.3), textAlign: 'center', width: FORM}}>{text}</T> : null}
    <View style={styles.card}>{children}</View>
  </ScrollView>
);
const Wide = props => <Button {...props} style={[{marginTop: em(0.5)}, props.style]} />;
const ErrorText = ({children}) => (children ? <T color="#ff8a80" style={{marginVertical: em(0.5), textAlign: 'center'}}>{children}</T> : null);

const ServerRow = ({server, badge, preferred, onPress}) => (
  <Pressable hasTVPreferredFocus={preferred} onPress={onPress} style={({focused}) => [styles.server, focused && {backgroundColor: colors.white}]}>
    {({focused}) => (
      <>
        <View style={[styles.serverIcon, focused && {backgroundColor: colors.primary}]}><Icon name="dns" size={1.4} color={colors.white} /></View>
        <View style={{marginLeft: em(0.8), flex: 1}}>
          <T weight={700} color={focused ? '#0b0b0c' : colors.white} numberOfLines={1}>{server.name}</T>
          <T size={0.8} color={focused ? 'rgba(11,11,12,0.6)' : 'rgba(255,255,255,0.5)'} numberOfLines={1}>{server.url}</T>
        </View>
        {badge ? <T size={0.72} weight={800} color={focused ? colors.primary : 'rgba(255,255,255,0.5)'}>{badge}</T> : null}
      </>
    )}
  </Pressable>
);

// the Jellyfin servers that answer a broadcast on the LAN, but those already known
function Nearby({known, onPick}) {
  const [found, setFound] = useState([]);
  const [looking, setLooking] = useState(hasUdp);
  useEffect(() => {
    if (!hasUdp) return undefined;
    const stop = findServers(s => setFound(f => [...f, s]));
    const timer = setTimeout(() => setLooking(false), 4000);
    return () => { stop(); clearTimeout(timer); };
  }, []);
  const list = found.filter(s => !known.includes(s.id));
  if (!looking && !list.length) return null;
  return (
    <>
      <T size={0.78} weight={800} color="rgba(255,255,255,0.45)" style={styles.nearby}>{'ON YOUR NETWORK'}</T>
      {list.map(s => <ServerRow key={s.id} server={s} onPress={() => onPick(s)} />)}
      {looking ? <T size={0.85} color="rgba(255,255,255,0.5)" style={{marginLeft: em(0.6), marginBottom: em(0.4)}}>Looking for servers…</T> : null}
    </>
  );
}

export function SelectServer({navigation}) {
  const {servers} = useStore();
  const choose = s => {
    if (s.token) update({currentId: s.id});
    else navigation.navigate('Login', {server: s});
  };
  return (
    <Page>
      <Glow />
      <Form title="Select Server" text="Choose the server to sign in to.">
        {servers.map((s, i) => <ServerRow key={s.id} server={s} badge={s.token ? 'SIGNED IN' : null} preferred={i === 0} onPress={() => choose(s)} />)}
        <Nearby known={servers.map(s => s.id)} onPick={s => navigation.navigate('Login', {server: s})} />
        <Wide icon="add" title="Add Server" preferred={!servers.length} onPress={() => navigation.navigate('AddServer')} />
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
      <Glow />
      <Form title="Connect to Server" text="Enter the address of your Jellyfin server.">
        <Input label="Host" help="192.168.1.100:8096 or https://myserver.com" value={host} onChangeText={setHost} keyboardType="url" returnKeyType="go" onSubmitEditing={connect} hasTVPreferredFocus />
        <ErrorText>{error}</ErrorText>
        <Wide title="Connect" submit onPress={connect} />
        {navigation.canGoBack() ? <Wide title="Cancel" onPress={() => navigation.goBack()} /> : null}
        <View style={{height: em(0.8)}} />
        <Nearby known={[]} onPick={s => navigation.navigate('Login', {server: s})} />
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
    <View style={manual === null ? styles.extras : {marginTop: em(0.5)}}>
      {manual === null ? <Button title="Manual Login" icon="person" onPress={() => { setName(''); setManual(''); }} style={styles.extra} /> : null}
      {quick ? <Button title="Use Quick Connect" icon="dns" onPress={() => navigation.navigate('QuickConnect', {server})} style={manual === null ? styles.extra : {marginTop: em(0.5)}} /> : null}
      <Button title="Change Server" icon="storage" onPress={() => (getState().servers.length ? navigation.navigate('SelectServer') : navigation.navigate('AddServer'))} style={manual === null ? styles.extra : {marginTop: em(0.5)}} />
    </View>
  );
  if (!users) return <Page><Spinner /></Page>;
  return (
    <Page>
      <Glow />
      {manual !== null ? (
        <Form key="manual" title={manual ? `Hi, ${manual}` : 'Please sign in'} text={`to ${server.name}`}>
          <Input label="User" value={name} onChangeText={setName} hasTVPreferredFocus={!manual} returnKeyType="next" />
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry hasTVPreferredFocus={!!manual} returnKeyType="go" onSubmitEditing={() => go(name, password)} />
          <ErrorText>{error}</ErrorText>
          <Wide title="Sign In" submit onPress={() => go(name, password)} />
          {users.length ? <Wide title="Cancel" onPress={() => { setError(''); setManual(null); }} /> : extras}
        </Form>
      ) : (
        <ScrollView key="users" contentContainerStyle={styles.center}>
          <Image source={require('../assets/banner-light.png')} style={styles.banner} resizeMode="contain" />
          <T size={2.6} weight={900} color={colors.white} style={{letterSpacing: -1.5}}>Who's watching?</T>
          <T color="rgba(255,255,255,0.65)" style={{marginTop: em(0.3), marginBottom: em(1.2)}}>{server.name}</T>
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
    <Pressable hasTVPreferredFocus={index === 0} onPress={onPress} style={{width: 280, alignItems: 'center', marginBottom: em(1)}} accessibilityLabel={user.Name}>
      {({focused}) => (
        <>
          <View style={[styles.userPicture, {backgroundColor: cardBackgrounds[index % 5]}, focused && FOCUS]}>
            {uri ? <Image source={{uri}} style={{width: 200, height: 200}} /> : <T size={3.4} weight={900} color="rgba(255,255,255,0.9)">{user.Name.slice(0, 1).toUpperCase()}</T>}
          </View>
          <T weight={700} size={1.05} color={focused ? colors.white : 'rgba(255,255,255,0.7)'} style={{marginTop: em(0.7)}}>{user.Name}</T>
          {user.HasPassword ? <T size={0.72} color="rgba(255,255,255,0.4)">Password</T> : null}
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
      <Glow />
      <Form title="Quick Connect" text="On a phone or computer where you are signed in, open the user menu, choose Quick Connect and enter this code:">
        <View style={styles.code}>
          {(code || '      ').split('').map((c, i) => <View key={i} style={styles.digit}><T size={2.6} weight={900} color={colors.white}>{c.trim()}</T></View>)}
        </View>
        <ErrorText>{error}</ErrorText>
        <T size={0.8} color="rgba(255,255,255,0.5)" style={{textAlign: 'center', marginBottom: em(0.5)}}>{code ? 'Waiting for the code…' : ''}</T>
        <Wide title="Cancel" preferred onPress={() => navigation.goBack()} />
      </Form>
      {!code && !error ? <Spinner /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  nearby: {marginLeft: em(0.6), marginTop: em(0.8), marginBottom: em(0.4), letterSpacing: 1.5},
  glow: {position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, experimental_backgroundImage: `radial-gradient(circle at 50% 0%, ${accent(0.22)} 0%, rgba(170,92,195,0.10) 35%, rgba(11,11,12,0) 70%)`},
  center: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: em(2)},
  banner: {width: 380, height: 110, marginBottom: em(1)},
  card: {...glass, width: FORM, marginTop: em(1.2), padding: em(1.3), borderRadius: 36, backgroundColor: 'rgba(28,28,31,0.9)'},
  server: {flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 22, padding: em(0.6), marginBottom: em(0.5)},
  serverIcon: {width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)'},
  users: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1700},
  userPicture: {width: 200, height: 200, borderRadius: 100, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  extras: {flexDirection: 'row', justifyContent: 'center', marginTop: em(1)},
  extra: {marginHorizontal: 8},
  code: {flexDirection: 'row', justifyContent: 'center', marginBottom: em(0.8)},
  digit: {width: 84, height: 108, marginHorizontal: 6, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)'},
});
