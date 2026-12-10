# Voyager public website

- `viewer/index.html`: the stream companion (tabs: Live, My card, Medals, Boards, Winners, Guide). It reads the live feed (and `crew.json` for the card lookup) from the `public-data` branch.
- `viewer/companion.js`: tabs, on-air status, the Dreadnought, find-your-card, naval ranks and medals.
- `viewer/manifest.webmanifest`, `viewer/sw.js`: install to the home screen and offline support.
- `download.html`: the app download page, served at `/download/`.
- `manual/manual.pdf`, `manual/cover.jpg`: the member manual, served at `/manual.pdf` and shown in the Guide tab.
- `freight-feed.mjs`: turns UEX commodity prices into the price file for the Freight page; the Worker refreshes it every six hours and serves it at `/api/freight`. It also builds the cargo ship and quantum drive list (`/api/freight/ships`) and the orbit distances (`/api/freight/distances`), each refreshed once a day, and the open listings of the UEX player marketplace (`/api/freight/market`, every two hours; titles, prices and places only, each linking back to UEX). The page itself is `voyager-freight.js` and `voyager-freight.css` in the repository root, shared with the Voyager app's Freight page.
- `flight-deck.mjs`: Voyager Flight's private flight deck, a Durable Object bound as `FLIGHT`. It relays the Star Citizen flight between the streamer's two PCs and nothing on the public site shows it. The Flight recorder (`Voyager_Flight/` in the repository root) connects to `/api/flight/source` with a key; the Voyager app reads `GET /api/flight` with `Authorization: Bearer <the streamer's key>`, and every other read is refused. The keys are the Worker secrets `FLIGHT_KEY` and `FLIGHT_CREW_KEY`, set by the workflow from the repository secrets `VOYAGER_FLIGHT_KEY` and `VOYAGER_FLIGHT_CREW_KEY`; without the first, Flight is off. The Flight page (`voyager-flight.js`, `Voyager_Flight.html`) and the end-of-show summary (`Voyager_Flight_Overlay.html`) are in the Voyager app only.
- `mining-feed.mjs`: builds the Mining page's three files, each refreshed once a day by the Worker: ores and where they are found from the Star Citizen Wiki API (`/api/mining/ores`), ore prices and refineries (`/api/mining/market`) and mining gear (`/api/mining/gear`) from UEX. The page is `voyager-mining.js` and `voyager-mining.css` in the repository root.
- `build-site.mjs`: builds both pages into `_site/`.
- `cloudflare.mjs`: adds Cloudflare deploy settings and security headers.

Hosting: https://voyagercommand.com on Cloudflare (Worker `voyager-site`), deployed by the **Public website** workflow whenever this folder changes. GitHub Pages is the fallback when the Cloudflare secrets are not set.
