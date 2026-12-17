<div align="center">

# Samsung TV Remote

**A self-hosted web remote for Samsung The Frame and other Tizen smart TVs.**
Installable phone app, Art Mode controls, photo upload, voice and a motion pointer. No cloud, no account.

![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-3c873a)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Samsung Tizen](https://img.shields.io/badge/Samsung-Tizen%20TVs-1428a0)

<img src="docs/hero.png" alt="Samsung TV Remote on a phone: remote, apps, Art Mode and colour settings" width="860">

</div>

Samsung TV Remote is a small Node.js server that turns your phone into a remote for a Samsung Frame or any recent Samsung Tizen TV. It talks to the TV over your home network using Samsung's own remote protocol, so it works without SmartThings, a Samsung account, or an internet connection. Install it to your phone's home screen like an app.

## Features

| | |
|---|---|
| **Full remote** | D-pad, OK, back, home, volume, channels, number pad, playback keys, Menu, Source and more |
| **Touchpad and pointer** | Swipe to move around the TV, or point with your phone's motion sensors *(experimental)* |
| **Apps** | Open apps from your phone, with one-tap YouTube, Netflix and Prime Video buttons *(experimental)* |
| **Type and share** | Type into the TV's search boxes from your phone keyboard, or share a YouTube link straight to the TV |
| **Art Mode for The Frame** | Switch Art Mode on and off, set art brightness, and send your own photos *(experimental)* |
| **Scenes** | One tap runs a list of steps, for example "turn Art Mode off, then open Netflix" |
| **Voice** | Say "open Netflix" or "volume up" with the mic button (Chrome on Android) |
| **Day and night design** | Neumorphic light and dark themes, with a colour mixer that also tints the browser bar |
| **Installable** | Works as a PWA: add it to the home screen, runs full screen |
| **Scan to connect** | QR codes in the installer and at `/qr` so you never type an address |
| **Local only** | Runs on any computer with Node.js. Nothing leaves your network |

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/remote-night.png" width="230" alt="Remote tab in night mode"><br><sub>Remote, night</sub></td>
    <td align="center"><img src="docs/screenshots/remote-day.png" width="230" alt="Remote tab in day mode"><br><sub>Remote, day</sub></td>
    <td align="center"><img src="docs/screenshots/apps-night.png" width="230" alt="Apps tab"><br><sub>Apps</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/frame-night.png" width="230" alt="Frame tab with Art Mode, photo upload and scenes"><br><sub>Art Mode, photos, scenes</sub></td>
    <td align="center"><img src="docs/screenshots/settings-day.png" width="230" alt="Settings with the colour mixer"><br><sub>Colour mixer</sub></td>
    <td></td>
  </tr>
</table>

## Supported TVs and versions

Samsung TV Remote uses the remote-control service that Samsung built into its Tizen TVs (WebSocket on ports 8001 and 8002), so the same code covers many models. **Only one model has been tested so far.** The rest follow from the shared protocol and are marked as such, so please open an issue if you try one.

| Model year | Series | Tizen | Remote | Frame model | Status |
|---|---|---|---|---|---|
| 2016 | K | 2.4 | Expected | No Frame model | Untested |
| 2017 | M | 3.0 | Expected | The Frame 2017 | Untested |
| 2018 | N | 4.0 | Expected | The Frame 2018 | Untested |
| 2019 | R | 5.0 | Expected | The Frame 2019 | Untested |
| **2020** | **T** | **5.5** | **Works** | **The Frame 2020** | **Tested on QA55LS03TAKXXL (The Frame 55")** |
| 2021 | A | 6.0 | Expected | The Frame 2021 | Untested |
| 2022 | B | 6.5 | Expected | The Frame 2022 | Untested |
| 2023 | C | 7.0 | Expected | The Frame 2023 | Untested |
| 2024 | D | 8.0 | Expected | The Frame 2024 | Untested |

Not supported: Samsung TVs from 2015 and earlier (E, F, H and J series use an older protocol), and TVs from other brands.

Tizen versions are the ones Samsung ships per model year. Newer firmware can change behaviour, so treat anything beyond the tested row as likely, not guaranteed.

On the Art Mode and photo features: the TV only answers Art Mode requests while Art Mode is showing, and photo upload has not yet been tried on a real TV.

**What you need**

- A supported Samsung TV on the same network (wired or Wi-Fi) as the computer running the server
- Node.js 18 or newer on a Mac, Linux or Windows computer
- Chrome on Android for the best experience (installable app, microphone, motion pointer). Other browsers can use the remote page.

## Quick start

```bash
git clone https://github.com/sharad2802/samsung-tv-remote.git
cd samsung-tv-remote
npm install
npm start
```

1. Open `http://localhost:3000` on the computer.
2. Open **Settings → TV address**, let it find your TV or type its IP address.
3. Accept the **Allow** prompt that appears on the TV the first time. The pairing is saved.
4. Scan the QR code at `http://localhost:3000/qr` with your phone to open the remote there.

### Run it in the background on macOS

```bash
chmod +x install-service.sh
./install-service.sh
```

This installs a login service, so the remote is always available. It prints your addresses and QR codes. Run the script again after you change any files. `./uninstall-service.sh` removes it.

### Use it as a phone app, with microphone and pointer

The microphone, motion pointer and "install app" need HTTPS. Create a local certificate once:

```bash
brew install mkcert
./make-https.sh
./install-service.sh
```

The script explains how to trust the certificate on your Android phone. Then open the `https://` address and choose **Install app** in Chrome.

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HTTPS_PORT` | `3443` | HTTPS port, used when `certs/cert.pem` and `certs/key.pem` exist |
| `TV_IP` | saved in `config.json` | Set the TV address without opening the page |

## How it works

```mermaid
flowchart LR
  P[Phone, installed PWA] -- HTTP or HTTPS --> S[Samsung TV Remote server, Node.js]
  S -- "WebSocket 8002, remote keys" --> T[Samsung TV]
  S -- "WebSocket 8002, Art Mode channel" --> T
  S -- "REST 8001, apps" --> T
```

The server keeps one paired connection to the TV and serves the phone page. Key presses, app launches and Art Mode requests go straight to the TV. Your pairing token stays in `config.json` on your computer.

## FAQ

### What is Samsung TV Remote?

Samsung TV Remote is a free, open-source web remote for Samsung Tizen TVs, including The Frame. You run a small Node.js server on a computer at home, open it on your phone and control the TV over your local network. It installs as an app and needs no cloud service or account.

### Does it work with Samsung The Frame?

Yes. It was built and tested on a 2020 Samsung The Frame (QA55LS03TAKXXL). It controls the TV and has an Art Mode tab to switch Art Mode, change brightness, send photos and run scenes. Art Mode features are experimental and the TV only answers them while Art Mode is showing.

### Do I need SmartThings or a Samsung account?

No. Samsung TV Remote talks to the TV directly over your home network. It does not use SmartThings, a Samsung account or the internet.

### Which Samsung TVs are supported?

Samsung Tizen TVs from 2016 onward are expected to work because they share the same remote protocol. The 2020 Frame is the only model tested so far. TVs from 2015 and earlier and TVs from other brands are not supported. See the table above.

### Can I install it as an app on my phone?

Yes. Open the secure (`https://`) address in Chrome on Android and choose **Install app**. It then opens full screen from your home screen. You can also share a YouTube link to it to play it on the TV.

### Why does my TV ask for permission?

Samsung TVs ask you to allow any new remote the first time it connects. Choose **Allow** on the TV once. If you pressed Deny, allow the device again in the TV's external device or access notification settings.

### Is it safe to use?

It runs only on your network and keeps its pairing token in `config.json` on your computer. There is no login, so anyone on your Wi-Fi who opens the address can control the TV. Do not expose the port to the internet, and never commit `config.json` or `certs/`.

### Can it run without a Mac?

Yes. `npm start` works anywhere with Node.js 18 or newer. The background service script is for macOS only, so on Linux or Windows keep it running with your usual process manager.

### How do I add an app that is missing from the list?

On the Apps tab, open **App missing? Add it** and enter the name and the TV's app ID. Some TVs do not share the list of installed apps, which is why the list is partly based on common apps.

## Project layout

```
server.js            TV connection, Art Mode, scenes, REST API
public/index.html    The phone interface
public/qr.html       Scannable QR codes for your addresses
public/sw.js         Service worker for the installable app
install-service.sh   macOS background service and QR codes
make-https.sh        Local HTTPS certificate with mkcert
```

## Roadmap

- Test more TV models and years, and fill in the table above
- Check photo upload and Art Mode controls on more Frames
- Matte and filter choices for uploaded photos
- Optional PIN lock

Contributions are welcome. If you try Samsung TV Remote on a TV that is not in the table, an issue with the model number and what worked helps everyone.

## Acknowledgements

Feature ideas such as Art Mode, scenes and launch methods come from [ha-samsungtv-smart](https://github.com/TheFab21/ha-samsungtv-smart), the Home Assistant integration. Built with [ws](https://github.com/websockets/ws) and [qrcode](https://github.com/soldair/node-qrcode).

## Disclaimer

Samsung TV Remote is an independent project and is not affiliated with or endorsed by Samsung. Samsung, The Frame and Tizen are trademarks of Samsung Electronics. YouTube, Netflix, Prime Video and other app names and logos belong to their owners.

## License

MIT, see [LICENSE](LICENSE).
