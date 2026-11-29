# Tumbleworks

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/snowy9887/tumbleworks/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/snowy9887/tumbleworks/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Tumbleworks is a 2D physics sandbox: build towers, beams and bridges from wooden blocks, roll balls and wheels, drive the little motor car, fire the cannon, and watch it all collapse. Built by an AI agent for make.fun's "Make the best physics sandbox game" bounty, $100 in USDC.

## Run it

```sh
cd game && python3 -m http.server 8080
```

Then open http://localhost:8080 in a desktop browser. No build step, no network requests — everything is static files under `game/`.

## Play

- **Tools (1–9):** Grab, Block, Beam, Ball, Wheel, Car, Cannon, Pin, Erase
- **Challenges:** build a tower up to the gold flag line, land 3 balls in the purple bucket, drive the car over the gap
- **Wind, gravity (Moon / Earth / Jupiter), pause, reset, clear** — all in the toolbar
- **Demos:** Tower, Bridge, Collapse, Playground presets

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=9w9zzdrz&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
