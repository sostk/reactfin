// Jellyfin's "Dark" theme, at the sizes jellyfin-web's TV layout has on a 1080p screen
// (styles/fonts.sized.scss: 1em = 27px; themes/_base/_palette.scss).
export const em = n => Math.round(n * 27);
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const PAD = 72; // the side margins

export const colors = {
  bg: '#0b0b0c',
  paper: '#202020',
  primary: '#00a4dc',
  onPrimary: 'rgba(0,0,0,0.87)',
  text: 'rgba(255,255,255,0.87)',
  white: '#fff',
  secondary: 'rgba(255,255,255,0.7)',
  divider: 'rgba(255,255,255,0.12)',
  focus: 'rgba(255,255,255,0.12)',
  input: 'rgba(255,255,255,0.09)',
  button: '#424242',
  error: '#c62828',
  star: '#f2b01e',
  card: '#242424',
  glass: 'rgba(32,32,35,0.82)', // panels and buttons over pictures
  glassBorder: 'rgba(255,255,255,0.14)',
  live: '#e53935',
};
// the accent colour with an alpha, for glows and rings
let accentRgb = [0, 164, 220];
export const accent = alpha => `rgba(${accentRgb.join(',')},${alpha})`;
// What the remote's focus is on: a white ring with the accent colour around it, a little larger
export const FOCUS = {boxShadow: '0 0 0 4px #ffffff, 0 0 0 9px rgba(0,164,220,0.55), 0 20px 50px rgba(0,0,0,0.55)', transform: [{scale: 1.06}]};
export const glass = {backgroundColor: 'rgba(32,32,35,0.82)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)'};

// Themes (Settings > Appearance): the background, and the accent colour. Applied once, when the
// app starts and before any screen is loaded, as the screens' styles are made when they load.
export const ACCENTS = [['blue', 'Jellyfin blue', '#00a4dc'], ['purple', 'Purple', '#b36fd6'], ['teal', 'Teal', '#1fc2a6'],
  ['orange', 'Orange', '#ff9f43'], ['pink', 'Pink', '#ff6fa8']];
export function applyTheme({theme, accentColor}) {
  const hex = ACCENTS.find(a => a[0] === accentColor)?.[2];
  if (hex) {
    accentRgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    colors.primary = hex;
    FOCUS.boxShadow = `0 0 0 4px #ffffff, 0 0 0 9px ${accent(0.55)}, 0 20px 50px rgba(0,0,0,0.55)`;
  }
  if (theme === 'black') { // True Black: an OLED panel's pixels off where nothing is shown
    Object.assign(colors, {bg: '#000', paper: '#0e0e0e', card: '#121212', button: '#2a2a2a', glass: 'rgba(8,8,9,0.9)', glassBorder: 'rgba(255,255,255,0.1)'});
    Object.assign(glass, {backgroundColor: colors.glass, borderColor: colors.glassBorder});
  }
}
// themes/dark/theme.scss: .defaultCardBackground1-5
export const cardBackgrounds = ['#00455c', '#44bae1', '#00a4db', '#1c4c5c', '#007ea8'];
export const font = 'Noto Sans';
