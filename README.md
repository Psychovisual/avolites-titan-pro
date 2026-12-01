# Avolites Titan Pro: Companion module

A [Bitfocus Companion](https://bitfocus.io/companion) module for Avolites Titan, adding **playback groups** (fire one playback exclusively within its group, group-aware feedback, variables and presets) to everything the standard Titan module does.

See [companion/HELP.md](companion/HELP.md) for how to use it.

## Install in Companion

1. Download the `.tgz` package from the latest build (Actions → latest run → artifacts) or build it yourself (below).
2. In Companion, open **Modules**, choose **Import module package**, and pick the `.tgz`.
3. Add a connection and search for **Avolites Titan Pro**.

## Develop

```sh
npm install
npm test        # builds, then runs unit tests and tests against a mock Titan WebAPI
npm run lint
npm run package # writes avolites-titan-pro-<version>.tgz
```

## Credits

Based on [companion-module-avolites-titan](https://github.com/bitfocus/companion-module-avolites-titan) by Matteo Piccina, Vincent Bouquet and contributors (MIT licence).
