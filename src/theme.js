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
// What the remote's focus is on: a white ring with Jellyfin's blue around it, a little larger
export const FOCUS = {boxShadow: '0 0 0 4px #ffffff, 0 0 0 9px rgba(0,164,220,0.55), 0 20px 50px rgba(0,0,0,0.55)', transform: [{scale: 1.06}]};
export const glass = {backgroundColor: 'rgba(32,32,35,0.82)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)'};
// themes/dark/theme.scss: .defaultCardBackground1-5
export const cardBackgrounds = ['#00455c', '#44bae1', '#00a4db', '#1c4c5c', '#007ea8'];
export const font = 'Noto Sans';
