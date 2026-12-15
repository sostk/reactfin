# Contributing to React Fin

Thank you for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a problem or suggesting something

Open an [issue](../../issues/new/choose) and fill in the form. For a bug, the three lines under **Settings → About**
(app, server, TV) and the steps to reproduce matter most. Check logs for private information before you paste them.

## Building

```sh
npm ci
npx react-native package-webos --release   # build/webos/com.sostk.reactfin_<version>_arm.ipk
npx react-native run-webos --ares <tv>     # install and start it on a TV in Developer Mode
```

React Fin runs on [react-native-webos](https://github.com/sostk/webos-react), which has a guide to
[running on a TV](https://github.com/sostk/webos-react/blob/main/docs/running-on-a-tv.md): Developer Mode, rooted TVs, live reload
and logs. To try the app without an account, launch it with `{"demo": true}`: it signs in to Jellyfin's public demo server.

## Pull requests

- Keep one change in each pull request, and say in it how you tested (which TV and webOS version, or which VM).
- Settings are kept on the TV. The app must not change anything on the user's Jellyfin server beyond what playing needs
  (progress, played state).
- Keep to the remote: everything must work with the arrow keys, OK and Back.
- Do not add dependencies lightly: the package is installed on TVs with little memory.

## Licence

By contributing you agree that your work is licensed under the [MIT licence](LICENSE).
