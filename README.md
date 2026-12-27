# Petri

A live multiplayer game for phones, in a Petri dish. Each player starts as one bacterium, one eukaryotic cell, or one virus, leads its growing lineage, and tries to leave more descendants than anyone else. Matches last 2, 4, 6, 8 or 10 minutes, with up to 8 people. Computer players fill a dish that has fewer than 6.

It is a plain web page with no build step, so it runs in the browser on iPhone and Android.

## Organisms

You steer one marked unit. Its parents and siblings follow loosely and forage on the way. If your unit dies, its closest relative takes over.

| | Prokaryote | Eukaryote | Virus |
|---|---|---|---|
| Feeds on | Nutrients in the agar | Its prey classes, by engulfing them; algae also use light | Nothing |
| Reproduces by | Binary fission, automatic after about 3 nutrients | Mitosis, or mating with another lineage's eukaryote | Infecting a host and bursting it |
| Main button | Conjugate: recruit wild bacteria, or copy a gene from a rival colony | Divide or Mate | Burst now, or wait for more copies |
| Life cycle | Newborn, adult, division; Bacillus can form a spore | Newborn, adult, division or mating | Virion, infection, ripening, burst |

### Starting types

Every cell belongs to one of four classes. Each type has preferred targets. Against other cells a fight takes far longer, or is not possible; see Battles.

| Type | Class | Preferred targets | Strength | Weakness |
|---|---|---|---|---|
| E. coli | Gram-negative | Gram-negative | Fastest bacterium | No special defense |
| Staph | Gram-positive | Protozoa | Takes less damage | Slow swimmer |
| Bacillus | Gram-positive | Gram-positive | Becomes a spore once instead of dying | Needs more food |
| Acidophile | Gram-negative | Algae | Immune to acid | Base harms it more |
| Amoeba | Protozoa | All bacteria, algae | Widest diet | Slow |
| Ciliate | Protozoa | All bacteria | Fastest eukaryote | Low health |
| Green alga | Algae | Gram-negative | Energy from light | Slow |
| Diatom | Algae | Gram-positive | Glass shell, some light | Slowest |
| T4 phage | Virus | Gram-negative | Quick bursts | |
| Staph phage | Virus | Gram-positive | An infected host may divide first | |
| Algal virus | Virus | Algae | Lasts longer outside | |
| Giant virus | Virus | Protozoa | Lasts longest outside | Slowest virus |

### Speed, replication, and hardiness

| | Virus | Prokaryote | Eukaryote |
|---|---|---|---|
| Movement | Fastest | Middle | Slowest |
| Shortest generation | About 4 to 6 seconds | About 6 seconds | About 12 seconds |
| Harm from acid, base, copper, drying, and brine | Most | Less | Less |

The order holds for every pair of starting types; the tests check it. Mutations can narrow or reverse a gap during a match.

### Recognition

- Cells that a virus can infect can also recognize it, and may digest it on contact.
- Every other cell sees that virus only as a faint shimmer. They collide, and the virus scratches the cell. The Pattern receptors mutation lets a eukaryote see and digest such viruses.
- Viruses cannot harm each other, but a cell that is already infected is closed to every other virus.

## Battles

| Rule | Prokaryote | Eukaryote | Virus |
|---|---|---|---|
| How it fights | Poisons cells it touches | Engulfs bacteria, bites smaller eukaryotes | Infects a host and bursts it |
| What a fight costs | Energy for the toxin, then health | Health, as the prey struggles; a hard target hurts more | The virion itself; scraping along a wrong cell shortens its life |
| Cell that is not a preferred target | Poison works at a fifth of the strength | Takes three times as long | Not possible, unless Host jump opens the class; such a host ripens 1.6 times slower |

The winner earns nucleotides in proportion to the loser's size and difficulty. Difficulty rises with a wild cell's level and with every mutation the loser carries. Cells that die from the environment leave nucleotides for anyone.

## Signature abilities

| Organism | Ability | Effect | Cooldown |
|---|---|---|---|
| Prokaryote | Toxin | Wounds and pushes away every cell around the led unit; about a third as strong against classes it does not target | 30 s |
| Eukaryote | Cyst | Nearby units of the lineage close up for 4 seconds: nothing harms them, they heal, and they barely move | 32 s |
| Virus | Rest | Infections pause for 7 seconds, hidden from rivals and safe; the burst is then up to 50% larger | 30 s |

## Biofilms

The Settle button leaves relatives behind (4 bacteria, 2 eukaryotes, or 5 virions) as a biofilm, up to two per player. It earns points and nucleotides, cuts damage to the lineage's units inside by 40%, and helps them resist viruses and engulfing. Rivals inside wear it down, and whoever breaks it takes 6 nucleotides. It also dissolves when no settlers are left or the agar dries. Pressing the button inside your own biofilm calls the settlers back.

## Adaptive immunity

A lineage remembers which rival attacks it. After enough losses to the same rival, that rival's attacks lose 15%, then 30%, then 45% of their effect. The memory fades slowly. Blue bars beside a name on the scoreboard show your level against that player. Viruses adapt too: hosts that keep digesting them do so less often.

## Evolution paths

Each organism has two paths. Three different mutations from one path start the change to a final form, which takes 45 seconds and longer each time the led unit dies. Everyone is told when it starts. A lineage gets one final form per match, marked by a golden halo.

| Organism | Final form | Path | Benefit | Drawback |
|---|---|---|---|---|
| Prokaryote | Superbug | Exotoxin, Capsule, CRISPR, Biofilm | Stronger, wider toxin burst; 25% less damage | Divides on 10% more food |
| Prokaryote | Swarmer | Flagella, Lean metabolism, Sex pilus, Quorum sensing | 20% faster; divides on 18% less food | 15% less health |
| Eukaryote | Apex predator | Cytoskeleton, Mitochondria, Lysosomes, Feeding current | Engulfs and bites 40% faster; 15% more energy | Takes 10% more damage |
| Eukaryote | Living fortress | Pellicle, Fast cell cycle, RNA interference, Pattern receptors, Meiosis | 40% more health; longer cysts | 8% slower |
| Virus | Pandemic strain | Attachment proteins, Host jump, Tough capsid, Acid-stable or Base-stable coat | Lasts 35% longer, 10% faster, attaches from farther away | 8% fewer virions |
| Virus | Hyperlytic strain | Bigger burst, Fast replicase, Stealth coat, Prophage | 30% more virions; hosts ripen 10% sooner | Lasts 10% less |

Defeating a final form also pays more nucleotides.

## Symbiosis

When two players' led units are close, either can offer a pact, and the other accepts with one tap. Partners cannot harm each other, and both earn nucleotides while it lasts. If it holds for 60 seconds, each gains 12 more. After 8 seconds, either partner can turn parasite (two taps) and steal 40% of the other's savings, at least 8. The parasite is marked for 40 seconds, raids on it pay double, the victim gains adaptive immunity against it, and it cannot form a new pact for 80 seconds.

## Rivalry between players

- **Raids.** Destroying a rival's unit pays extra points. If it is the unit the rival steers, the raider also takes 25% of the rival's saved nucleotides (at least 3, if there are that many).
- **Crown.** After 45 seconds the player in front wears a crown. Everyone sees it on the map, and raids on that player pay double points.
- **Blooms.** About every 100 seconds a nutrient bloom opens for 45 seconds, about equally far from all players. The lineage with the most units inside earns points and nucleotides. Larger units count more, and a tie pays nobody.
- **Rival missions.** Some missions name a rival whose cells you have to take down.

## Wild cells level up

Wild cells rise from level 1 to 5 with time and with every meal. Each level adds health, size, speed, bite or toxin strength, and resistance to viruses. At level 3 a plain cell may turn into a mutant strain. From level 2, amoebas and ciliates chase players' cells, and from level 3 they also bite eukaryotes smaller than themselves.

## Map and fog of war

The round map shows the whole dish. Dark parts are unexplored. Visited parts show spills and crystals. Rivals and dangerous wild cells appear only close to the unit you steer. Blooms, the crown, and a mission's target show through the fog. The host's phone sends a player only the spills and crystals that player has found or can see on screen.

## Nucleotides, mutations, and missions

Nucleotides (A, C, G, T) are the currency. They drift in the dish, battles pay them, and missions pay more. Once a player can afford a mutation, three are drawn to choose from. A player who saves 2.5 times the price also gets a fourth, picked at random, with 1.5 times the benefit at the normal cost. Every mutation has a benefit and a drawback, both shown on its card. The price rises with each purchase, and everything resets after the match. Solo play pauses while the choice is open; a shared match does not.

## The dish

There are at most five features, at least 380 units apart.

| Feature | Effect |
|---|---|
| Acid spill, base spill | Degrade every cell and virus that is not resistant |
| Sugar crystal | Solid; keeps shedding nutrients |
| Copper crystal | Solid; inactivates viruses fastest, then kills bacteria, and harms eukaryotes little |
| Salt crystal | Solid; the brine around it halves speed, and slows viruses more |

Wild cells are the same types that players choose from. They level up as the match goes on. Some strains carry mutations such as CRISPR, a capsule or RNA interference, and these become more common as the match goes on. In the last third of a match the agar dries from the edge inward.

### Where the biology is simplified

- Real colicins are usually released when the producing cell bursts; here the led bacterium survives.
- Viruses do not form true biofilms, though HTLV-1 gathers in biofilm-like assemblies on infected cells (Pais-Correia et al., Nature Medicine 2010;16:83-89). The game treats both alike.
- A resting virus stands for lysogeny. A real prophage can stay for many generations, and does not store up virions.
- Virions drift where the player steers, and faster than cells swim. Real virions have no propulsion and move by diffusion.
- Viruses are the most fragile here by design. Many real capsids survive drying or acid better than bacteria do.
- Host jump can take a virus from bacteria to eukaryotes or back. No known virus infects both.
- Real hosts recognize viruses by many routes, and bacteria do not feed on them. Here recognition follows the host class, and digesting a virus gives a little energy.
- Toxin targets are simplified to one class per type.
- Times are compressed: a full burst takes about 4 to 5 seconds here.
- Mating gives one offspring and may copy one mutation from the partner, in place of full meiosis and syngamy.
- Any lineage can spend nucleotides on a chosen mutation. Real mutations are random, and selection does the choosing.

## On a phone

- The left thumb steers from wherever it lands. The four round buttons sit on an arc under the right thumb, and all buttons work while the other thumb steers.
- Messages and missions stay above your unit, and the camera sits slightly low to make room.
- If drawing is slow, the game lowers its sharpness in steps until it is smooth.
- Android phones switch to full screen. On an iPhone, add the page to the home screen for the same effect.
- Android phones vibrate for button presses and for losing your unit; iPhones do not offer this to web pages.

Keyboard: arrow keys or WASD to steer, Space for the main button, Q ability, F biofilm, R pact, E mutations.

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
