// Jellyfin's "Dark" theme, at the sizes jellyfin-web's TV layout has on a 1080p screen
// (styles/fonts.sized.scss: 1em = 27px; themes/_base/_palette.scss).
export const em = n => Math.round(n * 27);
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const PAD = 63; // .padded-left / .padded-right: 3.3%

export const colors = {
  bg: '#101010',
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
};
// themes/dark/theme.scss: .defaultCardBackground1-5
export const cardBackgrounds = ['#00455c', '#44bae1', '#00a4db', '#1c4c5c', '#007ea8'];
export const font = 'Noto Sans';
