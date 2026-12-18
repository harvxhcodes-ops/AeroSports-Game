# Aero Sports Club

A 3D browser party-sports game in a glossy "Frutiger Aero" style, with online multiplayer for up to 8 players (4+ recommended) and offline play against bots. All characters, art, sound effects and music are original and generated in code. There are no audio or image files.

**Sports:** Bowling · Golf · Ping Pong · Pool (8-ball) · Soccer
**Hub:** walkable island plaza with a sport-vote board, Wardrobe, Boutique, and a Gambling Corner (Roulette, Blackjack, Slots)

## Run it

```bash
npm install      # installs the one dependency (ws)
npm start        # serves the game and the multiplayer server on http://localhost:8080
```

Open `http://localhost:8080`, enter a name, and either:
- **Play Online**: *Create Room* and share the 4-letter code. Friends open the same address and choose *Join*.
- **Play Offline**: choose 1–7 bots and a difficulty (Easy / Normal / Pro / Champion). No server is needed for this mode.

For play over the internet, deploy the folder to any Node host (Render, Fly.io, Railway, a VPS, etc.). Set `PORT` if your host needs it. Over HTTPS the client switches to `wss://` automatically. For the lowest latency, host the server in a region close to your players.

Three.js and cannon-es load from the jsDelivr CDN, so players need internet access to that CDN.

## How a session flows

1. **Hub**: walk around (WASD, Space to jump, right-drag to orbit the camera, E to interact, Enter to chat).
2. **Vote**: anyone can start a vote at the board or from the top button. Most votes wins, and ties are broken at random. The match starts when everyone has voted or after 15 s.
3. **Match**: if the room has fewer players than the sport needs, bots fill in. The room host sets the bot count and difficulty.
4. **Results**: coins are paid by finishing place (plus in-game bonuses), then everyone returns to the hub.
5. **Spend** coins in the Boutique (click any item to try it on before buying) (hats, shirts, eyes, body colours, bowling balls, pool cues, paddles, golf clubs) or gamble them at the Gambling Corner. If you go broke, a 100-coin "lifeline" refills you every 5 minutes.

## Controls

| Sport | Controls |
|---|---|
| **Bowling** | A/D position · Q/E aim · Z/C or mouse wheel set curve · **hold mouse, pull back, flick up and release** (release speed = ball speed, sideways flick adds extra hook). You can also hold Space for a power meter. |
| **Golf** | A/D aim (Shift for fine) · W/S club · Q/E top/backspin · V flyover · **3-click swing**: click to start, click to set power (past 100% = overswing risk), click in the accuracy zone (early = hook, late = slice). Hold F to fast-forward the ball. |
| **Ping Pong** | Mouse moves the paddle · **swing through the ball**: faster = harder/deeper, upward = topspin, downward = backspin, sideways = angle · contact near the paddle edge is less accurate · W/S step in/out · click to toss and serve. |
| **Pool** | Mouse aims · **hold click and pull the mouse back**, release to shoot · A/D fine aim (Shift = finer) · W/S follow/draw · Q/E left/right english · V overhead · ball-in-hand: click to place. |
| **Soccer** | WASD move · Shift sprint (stamina) · mouse aims · **hold left-click** to charge a shot (overcharging reduces accuracy) · **hold right-click** for a chip/lob · E smart pass · Space slide tackle. |

## Developer menu

Click **DEV** in the hub (bottom right) or press the **`** key, then enter the password `BINGUS`. The menu has:
- **Coins:** add 1,000 or 10,000, or reset to 0.
- **Items:** unlock everything, re-lock everything, or open a free try-on wardrobe that equips any item without buying it.
- **Launch:** start any sport instantly. Online, only the room host can do this.
- **Testing:** set game speed to 1×, 2× or 4×; set the hub's time of day or freeze its cycle; play any sound effect; show an FPS counter; reset the lifeline timer.

The password is checked in the browser, so it keeps casual players out but is not real security.

## Physics overview

- **Bowling**: real rigid-body pins (cannon-es, 3-part compound shapes, regulation spacing), a ball that slides on oil and hooks on the dry back end, kickback walls, and a pit. Standard strike/spare scoring, including bonus balls in the final frame (5 frames with 3+ players, otherwise 10).
- **Golf**: a seeded 3-hole island course (par 3/4/4) with fairway, rough, bunkers, water, trees, and sloped greens with slope arrows. Ball flight uses quadratic drag, backspin lift and sidespin curve, tuned so a driver carries about 225 m and a sand wedge about 70 m. Wind, per-surface bounce and roll, lip-outs, and water/OB penalties are included. The course has a day/night cycle with course lights.
- **Ping Pong**: the ball has drag and Magnus force from 3D spin. Table bounces couple spin and travel (topspin kicks, backspin checks), and there is net and net-cord behaviour. Rules: bounce on the opponent's side, double bounce, faults, games to 7 (win by 2), and serve rotation (2v2 doubles when there are 4 players).
- **Pool**: a sliding-to-rolling friction model, so stun, follow and draw shots work naturally. English changes cushion rebounds, collisions are near-elastic, and the cushions are open at the pocket jaws. 8-ball rules: open table, group assignment, scratches, wrong-ball-first and no-rail fouls, ball in hand, and early-8 loss.
- **Soccer**: a walled arena (the ball rebounds off the boards) with posts, crossbar and net box, ball drag and bounce, dribbling, traps, passes with lead, chips, slide tackles and stamina. Matches last 2:30, and the sun sets as the match goes on.

## Netcode (why it feels responsive)

- **Turn-based sports** (bowling, golf, pool): the shooter's client sends only the shot parameters. Every client runs the same deterministic simulation immediately, so there is no waiting for the server. The host then broadcasts the authoritative settled state, which corrects any floating-point drift.
- **Ping Pong**: hitter-authoritative. Whoever hits the ball computes the shot locally (zero delay for them) and broadcasts it with a server-synced timestamp. Receivers fast-forward the ball by the measured latency. Point calls are made by the host after a short grace window, so a late-arriving hit can still count.
- **Soccer**: each client owns its own player's movement (dead-reckoned on other screens). Ball authority moves to the last toucher using sequence numbers, so your own touches and kicks happen instantly.
- **Server**: a thin relay (`server.js`) with Nagle's algorithm off and compression off, NTP-style clock sync (best-of-8 RTT samples), host migration if the host leaves, and server-side vote tallying.
- **Bots**: run on the host only. In online rooms, a player who disconnects is replaced by a bot for the rest of the match.

## Audio

- **Sound effects** are synthesized: modal synthesis for pins, clubs, paddles and pool balls (each has its own resonant partials), filtered noise for rolling, swooshes, sand, splashes and crowds, plus a shared convolution reverb. Sounds are panned and attenuated in 3D.
- **Music** is generative and original. Each area has its own seeded tune and style:
  - Title and results: upbeat marimba pop
  - Hub: bell pop by day, electric-piano keys at night
  - Gambling Corner: bossa nova
  - Bowling and Ping Pong: electronic
  - Golf: calm keys
  - Pool: swing jazz (walking bass, ride cymbal, vibes)
  - Soccer: brass pop

## Project layout

```
server.js                 static file server + WebSocket rooms/relay/voting
public/index.html         entry (import map for three.js / cannon-es)
public/css/style.css      Frutiger Aero UI
public/js/main.js         app, input, scene manager, title/results
public/js/net.js          OnlineNet / LocalNet (same interface), seeded RNG
public/js/audio.js        SFX synth + generative music
public/js/avatar.js       rounded characters + cosmetics
public/js/sky.js          sky domes (clouds, stars, aurora, sun/moon) + day/night
public/js/hub.js          hub island, vote board, wardrobe/boutique
public/js/casino.js       slots, roulette, blackjack
public/js/economy.js      coins, catalogue, persistence
public/js/sports/*.js     bowling, golf, pingpong, pool, soccer (+ shared base)
```

## Known limits

- Coins and unlocks are saved in each player's browser (localStorage), so a determined player could edit them. If that matters, move the profile to the server.
- The transport is WebSocket (TCP). It is very responsive on LAN and in-region, but a WebRTC/UDP data channel would handle packet loss better over long distances.
- Gambling uses in-game coins only. Nothing can be bought with real money.
