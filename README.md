<h1 align="center">React Fin</h1>

<p align="center">
  <img src="webos/largeIcon.png" width="96" alt="React Fin logo"><br>
  <b>A Jellyfin client for LG webOS TVs, built for the remote.</b>
</p>

<p align="center">
  <a href="../../actions/workflows/build.yml"><img src="../../actions/workflows/build.yml/badge.svg" alt="Build"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="MIT licence"></a>
  <a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/sostk/reactfin" alt="Latest release"></a>
</p>

React Fin brings your [Jellyfin](https://jellyfin.org) library to the big screen. It is a native app written in React Native with
[react-native-webos](https://github.com/sostk/webos-react), not a web page in a box. It plays on the TV's own decoders, and
through a built-in direct player for the files LG's players refuse.

<table>
  <tr>
    <td><img src="docs/screenshots/home.jpg" alt="Home, with Continue Watching"></td>
    <td><img src="docs/screenshots/library.jpg" alt="A library of films"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/details.jpg" alt="A film's details, with cast"></td>
    <td><img src="docs/screenshots/search.jpg" alt="Search, with suggestions"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/settings.png" width="640" alt="Settings"></td>
  </tr>
</table>

<sub>Screenshots of React Fin on a webOS 26 emulator, signed in to Jellyfin's public demo server.</sub>

## Features

**Watching**
- Video goes to the TV's hardware decoders, through its own players and through a direct player for MKV, HEVC, HDR10, HLG and
  Dolby Vision. DTS and TrueHD sound is converted so the TV or your soundbar can play it.
- The audio track, subtitle track and playback speed you choose in one episode carry over to the rest of the series.
- Subtitles: size, outline or shadow, position and background, and a timing offset for files that are out of sync.
- Multi-part films (cd1, cd2) play one after the other. Theme songs play on a show's page, if you turn them on.

**Finding things**
- Home with Continue Watching and Next Up, which you can merge and reorder, plus "Because you watched" and genre rows.
- Libraries with sorting and filters, search, a details page with cast and file information, and Live TV.
- Blurred placeholders while pictures load.

**Yours**
- App settings are kept on the TV, not on your server. Marking items watched, favourites and your playback progress are saved to your Jellyfin server, as in any Jellyfin client.
- Sign in with a password or Quick Connect. Servers on your network are found for you, and can be woken first (Wake-on-LAN).
- Dark and true black themes with accent colours.

## Install

React Fin is a native webOS app. You need a TV in [Developer Mode](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)
or a [rooted](https://www.webosbrew.org/rooting/) TV. It does not need root to run.

1. Download `com.sostk.reactfin_<version>_arm.ipk` from the [latest release](../../releases/latest).
2. Install it on the TV:
   - with the webOS CLI: `ares-install --device <tv> com.sostk.reactfin_*.ipk`, or
   - with [Dev Manager Desktop](https://github.com/webosbrew/dev-manager-desktop), by dropping the file on your TV.
3. Open **React Fin** from the launcher and enter your server's address, or let it find one.

Each release also carries the files the webOS Homebrew repository needs (see [webOS Homebrew](#webos-homebrew)).

**Just looking?** Launch it with the demo parameter and it signs in to Jellyfin's public demo server:
`ares-launch --device <tv> com.sostk.reactfin --params '{"demo": true}'` (the TV must be online when it starts).

## Compatibility

React Fin runs on the same runtime for every webOS version, and has been run on:

| webOS | Checked on | Installs and opens | Home and library | Video plays |
|---|---|---|---|---|
| 6.5 | LG C1 (a real TV) | ✅ | ✅ | ✅ |
| 1 | Emulator | ✅ | ✅ | ✅ |
| 2 | Emulator | ✅ | ✅ | ✅ |
| 3 | Emulator | ✅ | ✅ | ✅ |
| 3.5 | Emulator | ✅ | ✅ | ✅ |
| 4 | Emulator | ✅ | ✅ | ✅ |
| 4.5 | Emulator | ✅ | ✅ | ✅ |
| 5 | Emulator | ✅ | ✅ | ✅ |
| 6 | Emulator | ✅ | ✅ | ✅ |
| 22 | Emulator | ✅ | ✅ | ✅ |
| 23 | Emulator | ✅ | ✅ | ✅ |
| 24 | Emulator | ✅ | ✅ | ✅ |
| 25 | Emulator | ✅ | ✅ | ✅ |
| 26 | Emulator | ✅ | ✅ | ✅ |

Video plays on every version, on the C1 and in the emulators (the maintainer's tests). If something works differently on your model, please
[tell us](../../issues/new/choose).

## Something wrong?

[Open an issue](../../issues/new/choose) and pick **Bug report**. Three things make it quick to fix:

1. The three lines under **Settings → About** (app version, server, TV and webOS version).
2. What you did, what you expected and what happened, and for video, what Jellyfin's Media Info says about the file.
3. A log, if the app closes or shows an error: `npx react-native log-webos` from a checkout, or `/tmp/com.sostk.reactfin.log` over SSH on a rooted TV
   or one in Developer Mode. Read it first and remove server addresses and names.

Problems with your server itself (scans, metadata) belong to [Jellyfin](https://github.com/jellyfin/jellyfin/issues). Security problems: see
[SECURITY.md](SECURITY.md).

## Build

```sh
npm ci
npm run package   # build/webos/com.sostk.reactfin_<version>_arm.ipk
npx react-native run-webos --ares <tv>     # install and start it on a TV
```

More in [CONTRIBUTING.md](CONTRIBUTING.md). The guide to
[running on a TV](https://github.com/sostk/webos-react/blob/main/docs/running-on-a-tv.md) covers Developer Mode, live reload and logs.

## Releases

CI builds the package on every push. To release, push a tag: `git tag v0.2.0 && git push origin v0.2.0`.
The app's version is taken from the tag, and the package and the Homebrew files are attached to a GitHub release.

## webOS Homebrew

Each release carries a manifest, `com.sostk.reactfin.manifest.json`, which the Homebrew Channel reads (the package's URL, size and
SHA-256), and `com.sostk.reactfin.yml`, the package definition for [webosbrew's apps-repo](https://github.com/webosbrew/apps-repo).
Both are made by `scripts/homebrew-manifest.js` from `webos/appinfo.json` and `homebrew/`: edit the tagline and summary in
`homebrew/listing.json` and the long description in `homebrew/description.md`. To list the app, submit the `.yml` once as
`packages/com.sostk.reactfin.yml`; its `manifestUrl` always points at the newest release.

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT: see [LICENSE](LICENSE). The libraries in the package, and the logo's origin, are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). React Fin is not made by the Jellyfin project; the logo is the Jellyfin logo with a
React atom in it, and Jellyfin's artwork is by the Jellyfin project ([jellyfin-ux](https://github.com/jellyfin/jellyfin-ux)).
