# Petri

A live multiplayer game for phones, in a Petri dish. Each player starts as one bacterium, one eukaryotic cell, or one virus, leads its growing lineage, and tries to leave more descendants than anyone else. Matches last 2, 4, 6 or 10 minutes, with up to 8 people. Computer players fill a dish that has fewer than 6.

It is a plain web page with no build step, so it runs in the browser on iPhone and Android.

## Organisms

You steer one marked unit. Its parents and siblings follow loosely and forage on the way. If your unit dies, its closest relative takes over.

| | Prokaryote | Eukaryote | Virus |
|---|---|---|---|
| Feeds on | Nutrients in the agar | Bacteria, by engulfing them | Nothing |
| Reproduces by | Binary fission, automatic after 3 nutrients | Mitosis, or mating with another lineage's eukaryote | Infecting a eukaryote and bursting it; bacteria too after the Host jump mutation |
| Round button | Conjugate: recruit wild bacteria, or copy a gene from a rival colony | Divide or Mate | Burst now, or wait for more copies |
| Weak against | Being engulfed, copper, infection after Host jump | Toxin from a swarm, infection | Decay outside a host, copper, CRISPR and RNA interference |

## Nucleotides, mutations, and missions

Nucleotides (A, C, G, T) are the currency. They drift in the dish and spill from dead cells. Missions pay more: race through an acid spill to a finish ring, clear a marked mob, reproduce or feed a set number of times, or gather nucleotides. They buy mutations, which have three levels each and reset every match. Solo play pauses while the mutation list is open; a shared match does not.

## The dish

There are only four or five features, at least 400 units apart.

| Feature | Effect |
|---|---|
| Acid spill | Harms everything that crosses it |
| Sugar crystal | Solid; keeps shedding nutrients |
| Copper crystal | Solid; kills bacteria and inactivates viruses that touch it, and harms eukaryotes less |
| Salt crystal | Solid; the brine around it halves speed |

Wild strains carry the same mutations that players buy. Bacteria: Drifter (none), Capsule, CRISPR, Toxin, Spore. Eukaryotes: Alga (none), Amoeba (hunts), Diatom (hard shell), Ciliate (fast, hunts, RNA interference). Mutant strains become more common as the match goes on. In the last third of a match the agar dries from the edge inward.

### Where the biology is simplified

- Virions drift where the player steers. Real virions have no propulsion and move by diffusion.
- One virus can go from eukaryotes to bacteria with Host jump. No known virus infects both.
- Times are compressed: a full burst takes about 6 or 7 seconds here.
- Mating gives one offspring and may copy one mutation from the partner, in place of full meiosis and syngamy.
- Any lineage can spend nucleotides on a chosen mutation. Real mutations are random, and selection does the choosing.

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
