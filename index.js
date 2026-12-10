import React, {useEffect, useState} from 'react';
import {AppRegistry, View} from 'react-native';
import {getState, loadState} from './src/storage';
import {applyTheme} from './src/theme';

// The settings are read first, and the theme applied, before the screens load: their styles are
// made when they load.
function Boot(props) {
  const [App, setApp] = useState(null);
  useEffect(() => {
    loadState().then(() => {
      applyTheme(getState().settings);
      setApp(() => require('./App').default);
    });
  }, []);
  return App ? <App {...props} /> : <View style={{flex: 1, backgroundColor: '#000'}} />;
}

AppRegistry.registerComponent('App', () => Boot);
