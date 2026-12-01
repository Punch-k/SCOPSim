# SCOPSim: Supply Chain Operations Simulator

**Play:** https://punch-k.github.io/SCOPSim/

Run a distribution network for 12 weeks. Each week you decide how to stock and move product across the DCs, and see the result in revenue, gross profit and budget. The themes are the ones I work on: flow over stock, JIT, demand sensing, transport mode mix, fill rate and variance discipline.

Progress is saved to the cloud under the player's name, so a run continues on any device and an instructor can review every session.

I built it as part of my supply chain and operations portfolio: https://punch-k.github.io/Portfolio/

**Stack:** single-page React 18 (in-browser Babel), D3 + TopoJSON for the US network map, Firebase Firestore for saved sessions. No build step: `index.html` is the whole app.
