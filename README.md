# React Fin

A Jellyfin client for LG webOS TVs, written in React Native with
[react-native-webos](https://github.com/sostk/webos-react). It plays on the TV's own players, and
through `@react-native-webos/direct-player` for what they can't play.

## Install

Download the `.ipk` from the latest [release](../../releases) and install it on a TV in Developer
Mode (`ares-install com.sostk.reactfin_*.ipk`) or on a rooted TV with webOS Homebrew Channel.

## Build

```sh
npm ci
npx react-native package-webos --release   # build/webos/com.sostk.reactfin_<version>_arm.ipk
npx react-native run-webos --ares <tv>     # or install and start it on a TV
```

## Releases

CI builds the package on every push. To release, push a tag: `git tag v0.2.0 && git push origin v0.2.0`.
The app's version is taken from the tag and the package is attached to a GitHub release.

## Credits

The logo is the Jellyfin logo with a React atom in it. Jellyfin's artwork is by the Jellyfin project
([jellyfin-ux](https://github.com/jellyfin/jellyfin-ux)). React Fin is not made by the Jellyfin project.
