# Petri

A live multiplayer game for phones, in a Petri dish. Each player starts as one bacterium, one eukaryotic cell, or one virus, and tries to leave more descendants than anyone else. Matches last 2, 4, 6 or 10 minutes, with up to 8 people. Computer players fill a dish that has fewer than 6.

It is a plain web page with no build step, so it runs in the browser on iPhone and Android.

## Organisms

| | Prokaryote | Eukaryote | Virus |
|---|---|---|---|
| Feeds on | Nutrients in the agar | Bacteria, by engulfing them | Nothing |
| Reproduces by | Binary fission, automatic after 3 nutrients | Mitosis, or mating with another lineage's eukaryote | Infecting a host and bursting it |
| Round button | Conjugate: recruit wild bacteria, or copy a gene from a rival colony | Divide or Mate | Burst now, or wait for more copies |
| Weak against | Being engulfed, infection | Toxin from a swarm, infection after Host jump | Decay outside a host, CRISPR and RNA interference |

Score points buy mutations. Each organism has its own set, with three levels each, and they reset every match. In the last third of a match the agar dries from the edge inward.

### Where the biology is simplified

- Virions drift where the player steers. Real virions have no propulsion and move by diffusion.
- One virus can go from bacteria to eukaryotes with Host jump. No known virus infects both.
- Times are compressed: a phage burst takes about 5 seconds here.
- Mating gives one offspring and one new trait, in place of full meiosis and syngamy.

## Play and develop

```
npm start        # then open http://localhost:8000
npm test         # simulation and network format
npm run balance  # win rates between computer players, with 95% confidence intervals
```

## Publish on GitHub Pages

In the repository, a user with admin rights opens Settings, then Pages, chooses "Deploy from a branch", and selects the branch and the `/ (root)` folder.

## How multiplayer works

The host's phone runs the match and sends each player a compact picture of their part of the dish 15 times a second. Phones connect directly to each other over WebRTC. The free PeerJS service introduces them, using the four-letter match code.

- The host has to keep the game open. If the host leaves, the match ends.
- Some work, school and mobile networks block direct connections.
- The host's phone decides everything, so a dishonest host could cheat. That is acceptable among friends, but not for ranked play.
- To run your own introduction service, set `window.PETRI_BROKER = {host, port, path, secure}` before `js/net.js` loads.

## Files

| Path | Purpose |
|---|---|
| `js/sim.js` | Rules and simulation; all balance numbers are in `CFG` |
| `js/bots.js` | Computer players |
| `js/protocol.js`, `js/net.js` | Snapshot format and connections |
| `js/render.js`, `js/audio.js` | Drawing and sound |
| `js/app.js` | Screens, controls, and sessions |
| `tools/` | Balance report and icon generator |

Third-party: PeerJS (MIT) in `vendor/`, Shantell Sans (SIL OFL 1.1) in `fonts/`.
