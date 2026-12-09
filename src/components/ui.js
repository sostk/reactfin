// Jellyfin's building blocks in the TV layout: text, icons, buttons, inputs, menus.
import React, {useState} from 'react';
import {ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View} from 'react-native';
import {colors, em, font, HEIGHT, WIDTH} from '../theme';
import glyphs from '../glyphs.json';

export function T({style, size = 1, color = colors.secondary, bold, ...rest}) {
  return <RNText {...rest} style={[{fontFamily: font, fontSize: em(size), color, fontWeight: bold ? 'bold' : 'normal'}, style]} />;
}
export function Icon({name, size = 1.67, color = colors.secondary, style}) {
  const px = em(size);
  return <RNText style={[{fontFamily: 'Material Icons', fontSize: px, lineHeight: px, width: px, height: px, color, textAlign: 'center'}, style]}>{String.fromCodePoint(glyphs[name])}</RNText>;
}

// .raised / .button-submit: blue when focused
export function Button({title, onPress, submit, preferred, style, disabled}) {
  return (
    <Pressable onPress={onPress} hasTVPreferredFocus={preferred} disabled={disabled} accessibilityRole="button"
      style={({focused}) => [styles.button, submit && {backgroundColor: colors.primary}, focused && styles.buttonFocused, disabled && {opacity: 0.4}, style]}>
      {({focused}) => <T bold color={focused || submit ? colors.onPrimary : colors.text} style={{textAlign: 'center'}}>{title}</T>}
    </Pressable>
  );
}
// .paper-icon-button-light: a blue circle when focused
export const IconButton = React.forwardRef(function IconButton({name, label, onPress, preferred, size = 1.67, color = colors.secondary, style, onFocus, onBlur, children}, ref) {
  return (
    <Pressable ref={ref} onPress={onPress} hasTVPreferredFocus={preferred} onFocus={onFocus} onBlur={onBlur} accessibilityLabel={label} accessibilityRole="button"
      style={({focused}) => [styles.iconButton, focused && {backgroundColor: colors.primary}, style]}>
      {children ?? (({focused}) => <Icon name={name} size={size} color={focused ? colors.onPrimary : color} />)}
    </Pressable>
  );
});

export function Input({label, help, style, ...rest}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{marginBottom: em(1)}, style]}>
      {label ? <T color={focused ? colors.primary : colors.secondary} style={{marginBottom: em(0.25)}}>{label}</T> : null}
      <TextInput {...rest} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} autoCapitalize="none" autoCorrect={false}
        style={[styles.input, focused && {borderColor: colors.primary}]} placeholderTextColor="rgba(255,255,255,0.4)" />
      {help ? <T size={0.86} style={{marginTop: em(0.25)}}>{help}</T> : null}
    </View>
  );
}

export const Spinner = ({style}) => (
  <View pointerEvents="none" style={[styles.spinner, style]}><ActivityIndicator size="large" color={colors.primary} /></View>
);
export const Message = ({title, text, children}) => (
  <View style={styles.message}>
    <T size={1.4} color={colors.white} style={{textAlign: 'center'}}>{title}</T>
    {text ? <T style={{textAlign: 'center', marginTop: em(0.6)}}>{text}</T> : null}
    {children}
  </View>
);

// A select / context menu: actionSheet.js, centred over a dimmed screen.
// items: [{id, title, aside, selected, icon}]
export function ActionSheet({visible, title, items, onSelect, onClose}) {
  if (!visible) return null;
  const selected = Math.max(0, items.findIndex(i => i.selected));
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.sheetBack}>
        <View style={styles.sheet}>
          {title ? <T size={1.17} color={colors.white} style={{paddingHorizontal: em(1), marginVertical: em(0.6)}}>{title}</T> : null}
          <ScrollView style={{flexGrow: 0}}>
            {items.map((i, n) => (
              <Pressable key={i.id} hasTVPreferredFocus={n === selected} onPress={() => onSelect(i)}
                style={({focused}) => [styles.sheetItem, focused && {backgroundColor: colors.primary}]}>
                {({focused}) => {
                  const c = focused ? colors.onPrimary : colors.text;
                  return (
                    <>
                      <View style={{width: em(2.2)}}>{i.selected || i.icon ? <Icon name={i.icon ?? 'check'} size={1.36} color={c} /> : null}</View>
                      <T color={c} numberOfLines={1} style={{flexShrink: 1, flexGrow: 1}}>{i.title}</T>
                      {i.aside ? <T size={0.9} color={c} style={{marginLeft: em(3), opacity: 0.7}}>{i.aside}</T> : null}
                    </>
                  );
                }}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// The page's background: the item's backdrop, darker towards the text
export function Page({backdrop, children}) {
  return (
    <View style={styles.page}>
      {backdrop ? (
        <>
          <Image source={{uri: backdrop}} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, styles.shadeLeft]} />
          <View style={[StyleSheet.absoluteFill, styles.shadeBottom]} />
        </>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  shadeLeft: {experimental_backgroundImage: 'linear-gradient(90deg, rgba(16,16,16,0.92) 0%, rgba(16,16,16,0.82) 50%, rgba(16,16,16,0.35) 100%)'},
  shadeBottom: {experimental_backgroundImage: 'linear-gradient(0deg, rgba(16,16,16,1) 0%, rgba(16,16,16,0.7) 35%, rgba(16,16,16,0) 70%)'},
  page: {flex: 1, backgroundColor: colors.bg},
  button: {backgroundColor: colors.button, borderRadius: 14, paddingVertical: em(0.7), paddingHorizontal: em(1), marginVertical: em(0.25)},
  buttonFocused: {backgroundColor: colors.primary, transform: [{scale: 1.05}]},
  iconButton: {padding: em(0.556), marginHorizontal: em(0.29), borderRadius: 100, alignItems: 'center', justifyContent: 'center'},
  input: {fontFamily: font, fontSize: em(1.1), color: colors.text, backgroundColor: colors.input, borderWidth: 4, borderColor: 'transparent',
    borderRadius: 14, paddingHorizontal: em(0.6), paddingVertical: em(0.4), height: em(2.6)},
  spinner: {position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, alignItems: 'center', justifyContent: 'center'},
  message: {paddingVertical: em(5), width: 900, alignSelf: 'center', alignItems: 'center'},
  sheetBack: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)'},
  sheet: {backgroundColor: colors.paper, minWidth: 560, maxWidth: 1150, maxHeight: 800, padding: em(0.6), borderRadius: 24, overflow: 'hidden'},
  sheetItem: {borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingVertical: em(0.6), paddingLeft: em(0.6), paddingRight: em(1.2)},
});
