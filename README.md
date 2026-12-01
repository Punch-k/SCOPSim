# SCOPSim: Supply Chain Operations Simulator

**Launch the simulation:** https://punch-k.github.io/SCOPSim/

A supply chain operations simulation for MBA and business students. Run a distribution network for 12 weeks. Each week you decide how to stock and move product across the DCs, and see the result in revenue, gross profit and budget. The themes are the ones I work on: flow over stock, JIT, demand sensing, transport mode mix, fill rate and variance discipline.

Students sign in with Google; each game is saved to their account, so a run continues on any device, only its owner can change it, and the instructor's class board shows every session.

I built it as part of my supply chain and operations portfolio: https://punch-k.github.io/Portfolio/

**Stack:** single-page React 18 (in-browser Babel), D3 + TopoJSON for the US network map, Firebase Firestore for saved sessions. No build step: `play/index.html` is the whole simulation; `index.html` is the landing page.

**What's next:** see [ROADMAP.md](ROADMAP.md) for the student and instructor journey and the planned upgrades.

**How it's built and where the engine is going:** see [ARCHITECTURE.md](ARCHITECTURE.md) (one shared engine with industry scenario and functional stream layers).

## Copyright
© 2026 SCOPSim. All rights reserved. This repository is published for hosting only; no licence is granted to copy, modify or redistribute any part of it. See [LICENSE](LICENSE).
