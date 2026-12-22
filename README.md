# Grand Theft Auto Smart Car

A 3D driving and action game for the browser, where every car is a smart car.

![Grand Theft Auto Smart Car](thumb.jpg)

## Play

The game has no build step. Serve this folder with any web server and open it:

```
python3 -m http.server 8000
```

Then go to http://localhost:8000. Opening `index.html` as a file does not work, because browsers block modules loaded from files.

**Play online:** https://edmondberube-ship-it.github.io/Grand-Theft-Auto-Smart-Car/ (once GitHub Pages is on: **Settings → Pages → Deploy from a branch → main → Save**).

The game needs an internet connection, because it loads Three.js and Rapier from jsDelivr.

## What works where

| | On Claude | On GitHub Pages or your computer |
|---|---|---|
| Driving, police, shops, weapons, garage | Yes | Yes |
| Play with friends and chat | Yes, for people who can open it there | Yes, for everyone. No account needed |
| Your car saved to your account | Yes | No, only in the browser |

## Playing with friends

One person taps **Play with friends**, then **Create a room**, and gives the code to the others. Everyone has to use the same version: the web version and the Claude version have separate rooms.

In the web version the players' browsers connect directly to each other ([PeerJS](https://peerjs.com), WebRTC). This means players in a room can technically see each other's IP address, so only share a code with people you know. Some school or work networks block this.

## Controls

Open **How to play** on the start screen. It shows the controls for your mouse, trackpad, touch screen or controller. MacBooks start with the trackpad controls; you can change this in **Settings**.

## Weapon credits

The models come from Sketchfab. They were resized and simplified for this game.

| Weapon | Model | Maker | License |
|---|---|---|---|
| Glock 18C | [Glock 18C](https://sketchfab.com/3d-models/none-3e36ad594fa94a5caa71825ebd28eaea) | HorsetPol | Sketchfab Free Standard |
| Python revolver | [Low-Poly Python Revolver](https://sketchfab.com/3d-models/low-poly-python-revolver-80be25747ad244e198b889a40e55cec7) | notcplkerry | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| MP5 | [MP5](https://sketchfab.com/3d-models/mp5-744306effe634be99e390d91ff90e6f3) | LÉONARDO S2 (mikeyxpc) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 870 shotgun | [870 MCS Shotgun](https://sketchfab.com/3d-models/870-mcs-shotgun-8fa7d482920e4eda8648766fb38596c0) | FelipeMSX | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| AK-47 | [AK-47 Classic Assault Rifle Kalashnikov](https://sketchfab.com/3d-models/ak-47-classic-assault-rifle-kalashnikov-cf9c771eb89a47f797f55e6520f50cb6) | Márcio Costa | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| AWM sniper | [AWM AWP](https://sketchfab.com/3d-models/awm-awp-81b77123321f471f95c20aa56c02c784) | Joker Boss | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Rocket launcher | [Low Poly Weapons](https://sketchfab.com/3d-models/low-poly-weapons-2883d7fe0c9847fbb2e441ccc79e0e75) | Gunnar Correa | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Note

This is a fan-made game. It is not made by, connected to or approved by Rockstar Games or Take-Two Interactive.
