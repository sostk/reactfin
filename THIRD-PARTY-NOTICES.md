# Third-party software

React Fin's own code is MIT (see [LICENSE](LICENSE)). The package it builds contains:

The installed app carries the licence texts too, in its `licenses/` folder (`npm run package` puts them there).

- **[React Native](https://reactnative.dev)** and the JavaScript libraries in `package.json`: MIT.
- **`react-native-webos-core`**, the runtime that draws and handles input: MIT.
- **`@react-native-webos/direct-player`**, which plays the files LG's players refuse. Its own code is MIT,
  and it is built with FFmpeg and FriBidi (LGPL-2.1-or-later), libass (ISC), FreeType (FreeType License),
  HarfBuzz (MIT), libdovi (MIT) and nlohmann/json (MIT). They are used unmodified; the version of each, the
  licence texts, and how to rebuild or replace them are in that package's
  [`licenses/`](https://github.com/sostk/webos-react/tree/main/packages/react-native-webos-direct-player/licenses)
  folder (also in `node_modules/@react-native-webos/direct-player/licenses` after `npm ci`).
- LG's own libraries are used from the TV and are not included.

The logo is the Jellyfin logo with a React atom in it. Jellyfin's artwork belongs to the Jellyfin project and
is not covered by React Fin's MIT licence ([jellyfin-ux](https://github.com/jellyfin/jellyfin-ux)). React Fin
is not made by the Jellyfin project.
