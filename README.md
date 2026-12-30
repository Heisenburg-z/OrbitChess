# OrbitChess

An independent DevOrbit Build community fork of [Chessroulette](https://github.com/movesthatmatter/chessroulette), licensed under MIT. Original copyright and license remain in [LICENSE](LICENSE).

**Status:** [OrbitChess](https://chess.devorbit.co.za/) offers public guest chess and a verified-account ranked beta with saved games and private match text chat, unrated Stockfish practice bots and browser-side analysis when its account database is enabled. Social video is private-testing only. See [public play](docs/PUBLIC_PLAY.md) and [accounts](docs/ACCOUNTS.md), and [email verification and bots](docs/EMAIL_AND_BOTS.md), and [ranked chat and moderation](docs/RANKED_CHAT.md).

See [the contributor roadmap](docs/ROADMAP.md) for the initial work packages. Contributions are voluntary and separate from recruitment and paid client work.

## Local development

Follow [the Ubuntu Docker Compose guide](docs/LOCAL.md) for an isolated, camera-off guest sandbox. Public video matchmaking is not enabled; public guest and ranked play use the separate lightweight lobby.

## Upstream project

Chessroulette is an online platform that combines chess gameplay with real-time video interaction. It allows you to play one-on-one matches with friends or new opponents, join virtual classrooms for studying chess with instructors, and connect through video chat while playing. Designed to make online chess more interactive and personal, Chess Roulette helps players learn, play, and connect with ease.


<div align="center">

[![License][license-image]][license-url]
[![contributions welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg?style=flat)](https://github.com/Heisenburg-z/OrbitChess/issues)


[license-image]: https://img.shields.io/badge/license-MIT-green
[license-url]: https://github.com/movesthatmatter/chessroulette/blob/main/LICENSE

</div>

## 🙏 Contributing

First off, thank you for showing an interest in contributing to the Chessroulette project! We have created a [Contributing Guide](CONTRIBUTING.md) that will show you how to setup a development environment and how to open pull requests and submit changes.

## 💾 Project Setup

Chessroulette is using a handful of services to function properly.

<a href="https://movex.dev" target="_blank">
  <picture width="200">
    <source media="(prefers-color-scheme: dark)" srcset="https://user-images.githubusercontent.com/2099521/242976573-84d1ea96-1859-43a7-ac0c-d2f1e0f1b882.png" width="200">
    <img alt="Movex Logo" src="https://user-images.githubusercontent.com/2099521/242976534-60d063cd-3283-45e3-aac5-bd8ed0eb8946.png" width="200">
  </picture>
</a>

- __Movex__: The Multiplayer Infrastructure. Learn more at [movex.dev](https://movex.dev).
  
- __Turn Server__: Ensuring the WebRTC connects even behind firewals or complex network systems via [Twilio](https://www.twilio.com).
- __Signaling Server__: Providing the WebRTC handshaking mechanism via [Peerjs](https://github.com/peers/peerjs).
- __Chess Engine Server__: Stockfish, Leela, etc.

### 🚀 Build & Run

1. Install the Dependencies 
```bash
yarn
```

1. Create an Env file `.env.local` at the project root, and duplicate the sample variables found at `sampleEnv` into it. Replace the "TBD" values with your own tokens!
   
```bash
cp sampleEnv .env.local
```

1. Start the Client
```bash
yarn start:client
```

1. In a separate Terminal, start the Server (Movex)
```bash
yarn start:movex
```

1. Navigate to `localhost:4200` and enjoy your experience!


## 🛡️ License

This fork retains the upstream MIT license. See [LICENSE](LICENSE).


## 👽 Community

[Join our Discord](https://discord.gg/hudVbHH4m8)

## 🥷 Thanks To All Contributors

Movex wouldn't be the same without you, so thank you all for your amazing efforts and contribution! 

<a href="https://github.com/movesthatmatter/chessroulette/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=movesthatmatter/chessroulette&v=2" alt="Contributors" />
</a>

Made with [contrib.rocks](https://contrib.rocks).
