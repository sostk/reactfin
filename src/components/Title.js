// A title as its logo, as wide as it is; else in large heavy type
import React, {useState} from 'react';
import {Image, View} from 'react-native';
import {logo} from '../images';
import {colors} from '../theme';
import {T} from './ui';

const LOGO_WIDTH = 720, LOGO_HEIGHT = 170;

export default function Title({item, name: given, width = LOGO_WIDTH, height = LOGO_HEIGHT, size: textSize}) {
  const uri = logo(item);
  const [size, setSize] = useState(null);
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    const h = size ? Math.min(height, width * size.height / size.width) : height;
    return (
      <View style={{height, justifyContent: 'flex-end'}}>
        <Image source={{uri}} resizeMode="contain" accessibilityLabel={item.SeriesName ?? item.Name} onError={() => setFailed(true)}
          onLoad={e => setSize(e.nativeEvent.source)}
          style={{height: h, width: size ? h * size.width / size.height : width, opacity: size ? 1 : 0.01}} />
      </View>
    );
  }
  const name = given ?? item.SeriesName ?? item.Name;
  const big = textSize ?? (name.length > 16 ? 3.6 : 5);
  return <T size={name.length > 16 ? Math.min(big, 3.6) : big} weight={900} color={colors.white} numberOfLines={1} style={{letterSpacing: name.length > 16 ? -2.5 : -4}}>{name}</T>;
}

