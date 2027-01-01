<div align="center">

<img src="app/main/build/icons/512x512.png" alt="The icon of Kalandra, a mirror in a gold frame" width="140">

# Kalandra

**The Path of Exile 2 overlay that tells you what your items are worth**

[**Download**](https://davidcristian.github.io/Kalandra/download) &nbsp;•&nbsp;
[**Website**](https://kalandra.ashoal.com) &nbsp;•&nbsp;
[**Docs**](https://davidcristian.github.io/Kalandra/) &nbsp;•&nbsp;
[**Discord**](https://kalandra.ashoal.com/discord)

[![Downloads of the latest stable release](https://img.shields.io/github/downloads/davidcristian/Kalandra/latest/Kalandra-Setup-1.1.1.exe)](https://tooomm.github.io/github-release-stats/?username=davidcristian&repository=Kalandra)
[![Latest stable release](https://img.shields.io/github/v/release/davidcristian/Kalandra?label=latest%20version)](https://github.com/davidcristian/Kalandra/releases/latest)
[![Commits since the latest stable release](https://img.shields.io/github/commits-since/davidcristian/Kalandra/latest/master)](https://github.com/davidcristian/Kalandra/commits/master/)
[![license: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-3b82f6)](LICENSE)

<sub>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</sub>

</div>

Point at an item and press a hotkey. Kalandra opens in front of the game, finds matching items on the official trade site, and works out
an estimated value from their prices, also for rares. It is free and open source, for Windows, Linux and macOS.

<table>
<tr>
<td width="50%" valign="top">

![A price check of a rare ring, with an estimated value of 12 divine above the matching items](docs/reference-images/readme/PriceCheck.png)

### Price check

One price, a range, and how reliable they are. Kalandra leaves out likely price fixing, and for a rare it picks the stats that set the price.
[How it works](https://davidcristian.github.io/Kalandra/suggested-price)

</td>
<td width="50%" valign="top">

![Part of a stash tab, with a yellow frame and a price on each valuable item and a trash icon on the others](docs/reference-images/readme/Stash.png)

### Stash prices

Open a stash tab, press a hotkey and click your items. Each one gets its price over the stash, or a trash icon.
[Set it up](https://davidcristian.github.io/Kalandra/stash-prices)

</td>
</tr>
<tr>
<td width="50%" valign="top">

![A list of Expedition rewards with a price beside each one and a yellow frame around the highest](docs/reference-images/readme/Expedition.png)

### Expedition prices

See a price beside each reward of a Remnant, and pick the best one. It works on Windows, and is off by default.
[Turn it on](https://davidcristian.github.io/Kalandra/expedition-prices)

</td>
<td width="50%" valign="top">

![The stash page of Kalandra's website, with the prices of the items in a tab](docs/reference-images/readme/Website.png)

### Your stash in the browser

Price your public stash tabs on [Kalandra's website](https://kalandra.ashoal.com), without the overlay. It needs the browser extension.
[Get the extension](https://davidcristian.github.io/Kalandra/browser-extension)

</td>
</tr>
</table>

There is more in the overlay: a map check, item info, Ritual prices, stash search, an XP tracker and chat commands.
[See all features](https://davidcristian.github.io/Kalandra/features).

> [!IMPORTANT]
> Download Kalandra only from its [download page](https://davidcristian.github.io/Kalandra/download) or from the
> [releases on GitHub](https://github.com/davidcristian/Kalandra/releases). A copy from any other site can contain malware.

## Coming from Exiled Exchange 2 or Awakened PoE Trade?

Kalandra installs beside both and keeps its settings in its own folder. The
[download page](https://davidcristian.github.io/Kalandra/download) has the steps to copy your settings over.

## Help

The [FAQ](https://davidcristian.github.io/Kalandra/faq) answers the common questions. For anything else, ask on
[Discord](https://kalandra.ashoal.com/discord).

Report a vulnerability in private, as the [security policy](SECURITY.md) says.

## Development

See [developing.md](docs/dev/developing.md) to run and build the app, and [docs/dev/](docs/dev/index.md) for the
architecture, the decisions and the module docs. The rules every change follows are in [AGENTS.md](AGENTS.md).

## Credits

Kalandra continues [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) by Kvan7, which is a fork of
[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) by SnosMe. It also uses
[libuiohook](https://github.com/kwhat/libuiohook) for the hotkeys and [poe.ninja](https://poe.ninja/) for currency and unique prices.

## License

Kalandra is under the [GNU Affero General Public License v3.0](LICENSE). It contains code from Awakened PoE Trade and Exiled Exchange 2
under the [MIT License](LICENSES/MIT.txt).
