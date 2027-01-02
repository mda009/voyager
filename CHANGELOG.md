# Voyager changelog

Older update notes are listed in `Voyager_Guide.html` (Update history) and kept in `docs/updates/` and `docs/updates/versus/`.

## 3.27.0 (2 January 2027)

- **Finance (new page, under Operate).** What the stream earns and spends, as it happens. Every sub, resub, gifted sub, cheer, YouTube membership, Super Chat, Super Sticker, Jewel gift, Kick sub and Kick gift that Voyager hears is priced at your share and shown by platform: Twitch, YouTube, Kick and Other. Pick "This stream", Today, This month, This year or All time.
- **Expenses.** A prize the Subathon wheel lands on is booked by itself at its listed cost. Every other giveaway prize or cost is added on the page (category, what, cost, date, note). Income Voyager cannot see (adverts, sponsors, tips paid elsewhere) is added by hand the same way.
- **Estimates, in US dollars.** The figures come from the rates at the bottom of the page (your Twitch split, tier prices, Prime, bits, YouTube and Kick shares, currency conversions for Super Chats), all of which you can change. They are not payout figures. Subs that renew without a chat message and adverts are not seen. A Super Chat in a currency with no rate is flagged for you to set.
- Kept in `finance.json` on this computer only, behind the control token. Nothing from it goes to an overlay, the website or chat. Export to CSV from the page.
- Tracking starts when this version first runs; nothing earlier is filled in.
- Fix: the back-pay list added in 3.26.1 could not be read or added to through the app (the payments themselves were not affected).

## 3.26.1 (2 January 2027)

- **Back-pay.** A short list of one-off point payments the owner has approved (`back-pay.json` in the data folder, or `POST /api/points/back-pay`). Each is paid once through the Points Ledger as soon as Streamer.bot is connected, with the reason "Back-pay: …", and recorded so it is never paid twice. If a payment could not be confirmed it is not tried again by itself. First use: first words missed by a regular because Streamer.bot's first-words list did not reset between streams.

## 3.26.0 (1 January 2027)

- **Voyager Wrapped award winners carry their award on their membership card.** Stream awards › Voyager Wrapped has a new button, "Add the awards to the winners' membership cards". Each of the eleven winners gets a permanent medal named for the award and the year ("Voyager MVP 2026", "Quiz Master 2026", …) in the Hall of Honour: it shows on the `!voyager badges` side of the card and on the website card, counts towards Honour, and can be worn with `!voyager title`.
- Done once per year with the winners as they stand when the button is pressed; the list is kept in `wrapped-honours.json`, so it stays as it was on the day although the running totals move on. Pressing again adds nobody.
- The medals are hidden from everyone who did not win them, so nobody sees eleven medals they can never earn.

## 3.25.0 (1 January 2027)

- **The stage no longer needs a folder in OBS.** The game source on Voyager Dreadnought › Stage can be left empty: the Streamer.bot action (v1.8) then finds your game by itself, the largest visible capture (video capture device, game, window or display capture) sitting directly in the live scene, leaving out the stage cameras and the sources hidden while the stage is up. Naming a source, folder or nested scene still works.
- The action now works out where the picture really is for every OBS sizing mode. A capture that OBS "scales to inner bounds" was measured wrongly before and could shrink to nothing in the window.
- The item that was moved is the one put back, even when the name on the page was changed, or the source was deleted in OBS, while the stage was up; hidden sources and cameras are still returned in that case.
- **Paste `Voyager_Dreadnought_Stage.cs` v1.8 into the "Voyager - Dreadnought Stage" action** (Compile, Save). With v1.7 the game source still has to be named.

## 3.24.3 (1 January 2027)

- **A sub credit lost when two payments landed together is now found and paid back by itself.** On a Tier 2 or Tier 3
  sub, Streamer.bot's fast track (credit the tier price, buy the tier) and the sub reward write the member's balance at
  the same moment. When they overlap, one credit is overwritten: the member ends the tier price short (the purchase
  still takes it), or loses the sub reward. Voyager now checks the Points Ledger's own sums around every tier-price
  movement, and when a member ended lower than the sums say by exactly one of the credits, pays that credit back through
  the Points Ledger with the reason "Correction: sub credit lost when two payments landed together". It looks two
  minutes after a large credit, a minute after start and every half hour, whenever Streamer.bot is connected. It only
  ever pays, never takes, and never pays the same case twice. Lifetime points are kept right (the lost credit was
  already counted there once).
- On first run it repays the two cases from the New Year's Eve stream: 3,000 points and 265 points.

## 3.24.2 (1 January 2027)

- **Voyager Wrapped: Lucky Star, an eleventh award.** Most giveaways won, shown before Viewer of the Year and the MVP.
  It adds up the prize giveaways each viewer won and confirmed and their raffle wins. The Raffle only remembers its
  last 20 draws, so Voyager now keeps its own running tally of raffle winners from this version on; for this first
  show the raffle part covers the last 20 raffles. The show is about 3.3 minutes.

## 3.24.1 (31 December 2026)

- **Squadron war: "show on stream: off" now hides everything.** With the war's show setting off, the score pop-up
  and result card after each game still appeared. Now nothing from the war reaches the stream while it is off, and
  the wings keep scoring in the background.

## 3.24.0 (31 December 2026)

- **Viewer of the Stream.** A new award in the end-of-stream show: who watched longest this stream, with the top five.
  It has its own button on Stream awards and plays third in "Play the whole show", after Stream MVP and Ticket
  Champion. Time watched comes from the watch-time payments in the Points Ledger (one point per 10 minutes); because
  a payment is sometimes missed, the figure can read a little under the real time, the same for everyone. Ties go to
  whoever arrived first. Bots, the tier accounts and your own account are left out. The winner is said in chat and
  added to the website's Stream awards list like the other awards.
- **Voyager Wrapped: Viewer of the Year.** A tenth award, shown just before the MVP: most hours watched live. Dozens of
  accounts sit in every minute of every stream, so only viewers who also chat count (two messages per stream on
  average), and equal hours go to the chattier viewer. The show is now about 3.1 minutes.

## 3.23.2 (31 December 2026)

- **Subathon: Tier 2 and Tier 3 subs count for more.** A Twitch Tier 2 sub or gifted sub now adds 2 to the crew total
  and a Tier 3 adds 4 (each gifted sub in a bundle counts that way too). Two new boxes in the rules, "Tier 2 sub
  counts as" and "Tier 3 sub counts as", let you change the numbers. Tier 1, Prime, YouTube and Kick still add 1.
  The numbers follow what you earn at a 60% split: about $3.59 for Tier 1, $5.99 for Tier 2 and $14.99 for Tier 3.

## 3.23.1 (31 December 2026)

- **Voyager Wrapped: podium reveals and a slower pace.** Each of the nine awards is now a podium: 3rd place rises
  first, then 2nd, then the winner in the centre with the long name scramble and the gold burst. Every place shows
  its figure. Every scene holds about two seconds longer, and each award runs about 12.6 seconds (the MVP 16.5), so
  the whole show is about 2.9 minutes. Refresh the Voyager Wrapped source in OBS once.

## 3.23.0 (31 December 2026)

- **Voyager Wrapped: the end-of-year show.** A new card on Games & events › Stream awards with **Play Voyager Wrapped**,
  **Practice with invented names** and Stop, and its own OBS Browser source (`Voyager_Wrapped_Overlay.html`,
  1920 × 1080, also listed under OBS sources). About two minutes: the title, the year in numbers (streams, viewers,
  hours watched, points earned, chat messages, gifted subs, bits, medals), what we played (one row per game), nine
  awards each with a winner and two runners-up (Ever-Present, Voice of the Fleet, Most Decorated, Crew Patron, Top
  Gunner, Fleet MVP, Quiz Master, Arena Champion, and Voyager MVP of the year), the squadron of the year, and a
  thank-you with fireworks. It covers the screen with a dark backdrop while it plays (`?clear=1` leaves that out).
- **Points are counted after corrections.** Points earned include subs, gifted subs and bits, minus the points taken
  back by the repeated MVP bonus and tier sub corrections. Bot accounts, the tier accounts and your own account are
  left out. The card lists every winner with their figure before you play it.
- Reads only: nothing is said in chat, and nothing is paid, granted or changed. Totals run from the day Voyager began
  counting them (31 October 2026).

## 3.22.7 (30 December 2026)

- **Spin the wheel for the prize.** A new button on the prize wheel card spins the wheel on stream to decide the prize
  only. Nobody types `!join` and Voyager draws no winner: you pick the winner with your usual giveaway. Press it
  whenever you like, as often as you like (not while the wheel is still spinning). The wheel panel reads "Giveaway
  prize … The prize is …", chat is told the prize when the wheel stops, and the spin is listed under Prizes won
  (a Once prize leaves the wheel and its cost is added to the tally).
- This replaces the "Run a bonus giveaway now" button from 3.22.6. Each stop's own Run giveaway button is unchanged.
  Refresh the subathon overlay source in OBS once.

## 3.22.6 (30 December 2026)

- **Run a giveaway at any time.** Two ways on the Subathon tab:
  - **Run a bonus giveaway now** (prize wheel card): a giveaway that belongs to no stop. Chat types `!join`, one winner
    is drawn and the wheel spins for them. Press it whenever you like, as often as you like. Needs the subathon and the
    prize wheel on, with at least one open slice.
  - Every stop in The route now always has its button. Before the target is reached it reads **Run giveaway now** and
    asks for a second press within 5 seconds. Each stop is still drawn once, and running it early does not change
    whether its target counts as reached or missed.

## 3.22.5 (30 December 2026)

- **Prize wheel: a 60-second spin.** The wheel now spins for 60 seconds (was 9): fast at the start, about a turn and a
  half every second, then a long slow-down. In the last 10 seconds it creeps roughly one or two slices, and barely moves
  in the last 5. During the slow part the slice under the pointer is lit, and it can stop close to a slice's edge.
  The chat line with the prize is sent after the wheel stops. Refresh the subathon overlay source in OBS once.

## 3.22.4 (30 December 2026)

- **Prize wheel: Fill the wheel for me.** A new box at the top of the prize wheel card: tick the kinds of prize you want
  (subscriber store, armour and gear packs, weapons, paints, bundles and ship packs, ships and vehicles, merch, modules
  and other), set how many slices and, if you like, a top price, then press **Fill the wheel at random**. Voyager picks
  that many prizes at random, spread evenly across the kinds you ticked, from your own rows and the saved pledge-store
  list. Press again for a different mix. Tick **Keep what is already on the wheel** to top up instead of replace.
- **Resets.** **Take everything off the wheel** switches every row off; **Remove rows that are off** shortens the list;
  **Reset prizes won** (press twice) forgets which prizes were won, the spend tally and the Prizes won list, and leaves
  the prize list, route and crew total alone.
- Typing `on` or `off` in the filter box now shows exactly the rows that are on or off the wheel.

## 3.22.3 (30 December 2026)

- **Subathon overlay: the progress bar now follows the crew total in real time.** On a route with times (such as the
  New Year's Eve plan) the bar used to show how far the stream was guaranteed to run, so with every stop guaranteed it
  sat full all night. It now fills with each gifted sub, sub and bit: each stretch between two stops fills as the total
  climbs toward the next target and reaches that stop's marker exactly when the target is met. The white marker still
  shows the time. The overlay also checks for new support every second instead of every two.

## 3.22.2 (30 December 2026)

- **Prize wheel: add anything from the pledge store.** The Subathon tab's prize wheel card has a new chooser and
  **+ Add from the pledge store** button. Pick a kind (armour, suits and gear packs · weapons and weapons packs · paints ·
  ship modules, bodykits and extras · ship packs and the game package · every ship and vehicle · everything) and the
  rows are added with their standard US price, switched off. Prizes under $25 are always open and can be won again;
  dearer ones get a suggested unlock number and leave the wheel once won.
- The list comes from a snapshot saved inside Voyager (656 items, read on 30 December 2026); Voyager does not contact
  the store. Not included: the Subscribers Store (needs a subscriber sign-in), gift cards and physical merchandise.
  Sale and warbond prices can be lower, and whether an item can be gifted is only shown at checkout.
- The prize list now holds 1,500 rows (was 400), prize names can be 60 characters (was 40), the filter box also matches
  a kind (for example "paint"), and only the first 150 matching rows are drawn so the page stays quick.

## 3.22.1 (30 December 2026)

**Prize wheel: add every ship in the pledge store with one button.**

Added (Subathon tab › Prize wheel)
- **+ Add every ship in the pledge store.** Voyager reads the ships and ground vehicles on sale right now (every page of the fleetyards.net list, the same source as SC Intel) and adds **one of each family**: the cheapest variant on sale, with its pledge price as the cost, "Once" ticked and a suggested "Unlock at" number (cost ÷ $2.50, rounded up to the next 5). Anything already in your list is skipped, so it is safe to press again.
- **On the wheel tick box** on every row. The ships arrive **switched off**, so the wheel is not flooded: tick the ones you want. A row that is off stays in the list and is never spun.
- **The wheel shows 40 slices at most** (the list can hold 400 rows). The count is shown above the list and saving is refused above 40.
- **Filter box** above the list: type part of a name, or "on" / "off".

How a family is told: by name. Avenger Titan, Stalker and Warlock are one family; so are the Cutlass, Freelancer, Hornet, Hercules and Constellation variants and the Origin number series (100i, 125a, 135c). Each Hull (A, B, C…) counts as its own ship.

Checked here: family grouping against the 60 ship names in the owner's own Voyager store list (41 families); the button, the tick box, the filter and saving in a test copy with that list standing in for the store. Not checked: the live read of every store page (the test machine cannot reach fleetyards.net).

## 3.22.0 (30 December 2026)

**Subathon prize wheel: one winner per giveaway, the wheel picks the prize, ships locked behind the crew total.**

Added (Subathon tab › Prize wheel)
- **The wheel.** With it on, each stop's giveaway has one winner (free `!join`, as before). After the draw, the wheel spins on the subathon overlay and lands on that winner's prize. Voyager picks the slice; every open slice has the same chance.
- **Locked slices.** A slice with an "Unlock at" number is padlocked until the crew total reaches it, which is how the ships sit behind the gifted-sub targets. A slice ticked "Once" leaves the wheel when it is won.
- **Spend cap.** Each slice can carry a cost (never shown on stream). Once the prizes won reach the cap, every unlockable slice locks again.
- **Every celebration spins.** With the wheel on, a guaranteed stop whose target was missed still has its giveaway; only what the target would have unlocked stays locked.
- **Prizes won** list on the tab: who won what at which stop, with a running total, so you know what to send.
- **Test spin** button: plays on the overlay with a sample name and records nothing.
- **Load the New Year's Eve wheel plan:** eight stops two hours apart (Auckland 10 pm to London 11 am Sydney time) with targets 10, 30, 50, 85, 130, 185, 255 and 355; 24 slices (subscriber store items, gear, paints, bundles, three Unprofessionals merch slices to rename, and seven ships from the Cutter to the Corsair, each unlocked at its stop's target); cap $1,000. Everything can be edited.
- The overlay's wording follows the wheel: "UNLOCKED ON THE WHEEL", "Cutlass Black on the wheel", "The prize wheel spins at midnight".

To use it in OBS: refresh the Voyager subathon overlay source once after updating, so it loads the new page.

Checked here: unit test for locking, unlocking, the cap, one winner, missed stops and test spins; the plan loaded in a test copy, a test spin watched from start to result (the wheel stops with the chosen slice under the pointer), the tab's editor and winners list drawn. Not checked: in OBS, or a real draw with chat entering.

## 3.21.10 (29 December 2026)

**Squadron war: bigger panels that are no longer cut off.**

Found: in the OBS scene the Voyager - Engage source is shown twice, each copy cropped: one shows the top 429 px of the page and one the bottom 457 px. The squadron war cards started 190 px down and ran past 429, so their lower half was cut off. The type was also small once the source is scaled onto the stream.

Changed
- **Scoreboard:** wider and taller (1080 × 96), scores nearly twice the size, larger wing names and badges.
- **Result line** after each game: larger, directly under the scoreboard.
- **Cards** (game called, the night's winner, season champion): wide and shallow, at the top of the page, so they sit wholly inside the visible part. The night and season cards put the winner on the left and the table on the right. While a card shows, it takes the scoreboard's place; the scoreboard returns after it.
- Everything now sits within the top 300 px of the Engage page.

Checked here in a browser with the cropped area marked, using sample scores: scoreboard, result line and all three cards. Not seen in OBS.

## 3.21.9 (29 December 2026)

**The ticker's label reads LIVE.**

Changed
- The label at the left of the bottom ticker reads **LIVE**, in red with a red dot, in both overlay styles. Until now the Classic style still said "RIGHT NOW", and a source that had not picked up its style yet could show it too. The same ticker is used on the stage.

Checked here in both styles in a browser. Not seen in OBS.

## 3.21.8 (29 December 2026)

**Voyager now says when Streamer.bot cannot reach OBS.**

Found (29 December): the scene and cameras did not move for Versus or the games because Streamer.bot had no connection to OBS. Its log shows it retrying `192.168.50.120:4455` every 30 seconds without success since 28 December 11:22; the stage worked on the stream before that. Voyager sent every cue and Streamer.bot ran the action, but OBS never received anything. The fix is in Streamer.bot (Stream Apps › OBS), not in Voyager.

Added
- **Status strip:** when the last stage cue came back showing OBS did not answer, the "OBS sources" item turns red and reads "Streamer.bot can't reach OBS", with what to do. It clears on the next cue that works (press Move my scene to check).

Checked here with the two messages from the owner's log (test added). Not checked against a live Streamer.bot.

## 3.21.7 (29 December 2026)

**Missions page: changes no longer reset themselves.**

Fixed
- **Edits to the missions were being thrown away.** The page refreshes itself every 30 seconds, and unless the cursor happened to be in a text box that refresh replaced your changes with the saved missions. Removing a mission, switching one off, changing its type or platform, or adding an idea all lost focus, so the list snapped back. Now any change marks the list as unsaved and the refresh leaves it alone until you save or discard.
- **Changing a mission's type could block the save**: a goal left over from the old type (for example 300 points on a mission changed to "streams attended") was refused. The goal now fits itself to the new type.
- A failed save now says "Not saved:" with the reason.

Added
- **Save missions (unsaved changes)** on the button while there is something to save, a **Discard changes** button, and a warning if you leave the page with unsaved changes.
- **Move up / Move down** on each mission, to change their order.

Checked here in a test copy: removed, retyped and reordered missions, waited past the refresh (kept), saved, reopened the page (kept), discarded (restored). Not checked on your PC with your own missions.

## 3.21.6 (29 December 2026)

**Subathon: the usual alerts do the job, with the fireworks.**

Changed
- **Follows, subs, resubs, gifted subs, cheers and raids are always shown by the usual alert line** (the Voyager Fleet Alerts source) during a subathon, with fireworks. The subathon overlay no longer has alert cards of its own for them, so nothing can show twice.
- **Kept on the subathon overlay:** the bar, the banner, the stops and their giveaways, the power window, last call, and the Happy New Year alert with fireworks at each stop's time.
- **Subathon tab › Try an alert:** a follow, sub, resub, gift, cheer or raid now plays on the alert line with fireworks: in the tab's preview straight away, and on the Voyager Fleet Alerts source in OBS within a few seconds. It does not go through Streamer.bot and counts for nothing. Midnight still plays on the subathon overlay.
- **The tick box in the rules** now reads "Fireworks on the usual alerts while the subathon is on, and a Happy New Year alert at each stop's time". Off means the usual alerts play without fireworks.

On the night: keep the Voyager Fleet Alerts source visible.

Checked here: a test gift from the tab plays in the tab's preview and on a live copy of the alert source with fireworks; with a subathon on, the subathon overlay receives only the midnight alert. Not checked in OBS or with real Streamer.bot events.

## 3.21.5 (29 December 2026)

**Voyager app pages laid out properly again; alerts can stay on screen up to 20 seconds.**

Fixed
- **Every page in the Voyager app had lost part of its layout** since 3.19.0: headings cut off under the side menu, status items and tabs run together. Cause: the stream's glass style was saved over `voyager-glass.css`, the file that carries the app's own theme. The app theme is back in that file, and the stream style now lives in its own file, `voyager-glass-overlay.css`. The stream's look is unchanged from 3.21.4.

Changed
- **Time on screen** (Support alerts › How the alert sits on stream) now goes from 4 to **20 seconds**. A raid stays half as long again.
- **Fleet Alerts v2.1** (Streamer.bot): each alert's place in the queue follows that setting, so the next alert waits its turn. Saving the look sends the time to Streamer.bot. **Until v2.1 is pasted, alerts stay 8 seconds**, and the page says so when you save a longer time.
- The alert type buttons show the current time ("LINE · 14S").

Checked here: the Support alerts page and the home dashboard drawn at two window widths; slider to 20 saves; a 20-second preview alert stays up and leaves on time; C# v2.1 compiles with the other scripts and the 61 existing C# checks pass. Not checked: v2.1 running in Streamer.bot, and a real queue of alerts at a longer time.

## 3.21.4 (29 December 2026)

**Glass style back to the look in the "Voyager stream in glass" mock-up, with boxed panels.**

Changed
- The glass style is exactly as it was in 3.19.1: soft dark glass capsules with a thin coloured edge and a gentle glow, plain white lettering. Everything added in 3.21.0 to 3.21.3 (metal rims and lettering, grain and reflections, the drift, the clear and no-background versions) is removed.
- **Boxed panels:** panels are squared-off boxes with slightly softened corners in place of the pill shapes. Round badges stay round.
- Applies to the alert line, goals strip, on-screen moments, live stats, Versus timer and squadron war. Classic style and the membership cards were never changed.

Checked here: apart from the corner rules the style sheet matches the 3.19.1 file; each overlay drawn in a browser. Not seen in OBS.

## 3.21.3 (29 December 2026)

**Glass style: no backgrounds.**

Changed (Glass style only)
- Panels have **no fill, no sheen and no shadow below**. What remains sits straight over the game: the hairline edge, the badges, the bars and the lettering.
- Text carries a stronger dark shadow so it reads with nothing behind it; bars sit in a thin outlined track.
- Applies to the alert line, goals strip, on-screen moments, live stats, Versus timer and squadron war.

Checked here in a browser over a bright stand-in backdrop. Not seen in OBS over a game.

## 3.21.2 (29 December 2026)

**Glass style: clear, sleek glass, closer to the panels on the last stream.**

Changed (Glass style only)
- **Much clearer panels:** bodies are almost clear, so the game shows through, as the panels did before the glass style.
- **One hairline edge** in each panel's own colour, with a faint sheen along the top. The grain, the diagonal reflection, the bevels and the heavy badge rings are gone.
- **Kept:** rounded shapes, the slow drift with a light shadow below, and the metal lettering. Plain text has a stronger shadow so it reads over bright scenes.
- Applies to the alert line, goals strip, on-screen moments, live stats, Versus timer and squadron war.

Checked here in a browser over a bright stand-in backdrop. Not seen in OBS over a game.

## 3.21.1 (29 December 2026)

**Glass style: no white glow, clearer glass, floating panels.**

Changed (Glass style only)
- **No white glow:** the bright metal rim and the coloured halos around panels are gone. Each panel keeps only a thin glass edge that catches light at the top left, with a faint tint of its own colour.
- **Clearer glass:** panel bodies are about half as opaque, so more of the game shows through. Lettering keeps its metal and its shadow so it stays readable.
- **Floating:** panels cast a soft shadow well below themselves and drift up and down by a few pixels, each at its own pace.
- Applies to the alert line, goals strip, on-screen moments, live stats, Versus timer and squadron war.

Checked here in a browser over a bright stand-in backdrop; the drift runs and the alert still leaves on time. Not seen in OBS over a game.

## 3.21.0 (28 December 2026)

**Glass style: real glass and metal, with metal lettering.**

Changed (Glass style only; Classic is untouched, and the membership cards are untouched)
- **Thicker glass:** panels have a specular band along the top, a soft diagonal reflection, a fine grain and a darker body, with a contact shadow under them.
- **Brushed-metal rim:** the thin coloured edge is now a bevelled metal rim lit from the top left, with a glint of the panel's own colour.
- **Metal lettering:** names, scores and headline figures are bold again and carry the membership card's metal: gold for subs, resubs, gifted subs and promotions; steel elsewhere; the goals strip's Silver, Gold and Platinum labels in their own metal; the squadron war's winner in the wing's colour.
- **Badges, bars and pills:** badges are enamel set in a metal ring; progress tracks are recessed with a glossy fill; chips and command pills are bevelled.
- Applies to the support alert line, giveaway goals strip, on-screen moments, live stats, Versus timer and the squadron war.

Nothing to change in OBS. Checked here in a browser against a stand-in backdrop with sample data, in Glass and Classic; not seen in OBS over a game.

## 3.20.1 (28 December 2026)

**Website and member manual brought up to date.**

Changed
- **voyagercommand.com › Community › Squadron war** now shows the war itself: this stream's scores, the season league, the all-time totals, last stream's winner, the wing leaders (only when "Show viewer names" is on), past season champions and how wings score. The weekly background scores sit below it.
- **Website text:** the `!squadron` command entry and the "New this month" card now describe the squadron war, subathons, the new support alerts, the Slipstream hazards, the ship matrix and Wikelo, the three new medals and platform marks.
- **Member manual, revised 28 December (33 pages):** new pages for the squadron war and for subathons and support alerts; Slipstream hazards, the `!squadron` command, the website page, the FAQ and "New in this edition" updated; 44 medals.

Checked here: the public feed carries the war tables and drops anything else (test added); the section drawn in a browser with sample data at desktop and phone width; the manual built with no page overflowing and the changed pages read. Not checked on the live site until it deploys and your Voyager sends its next feed.

## 3.20.0 (28 December 2026)

**Squadron war: the wings face each other in every game.**

Added
- **Every game result scores for the wings.** Slipstream race: the top ten score 25, 18, 15, 12, 10, 8, 6, 4, 2, 1 for their wing and the best wing takes +50. Dreadnought: 1 per 100 damage, +50 for the most damage, +25 for the final blow. Versus: +50 for beating a pilot from another wing, +10 against your own. Bridge Quiz: +10 per correct answer, +50 for the round. Battleship: +20 per ship sunk, +50 for the most in a win. Prospect Run: 30, 20 or 10 per pilot for a gold, silver or bronze haul, +50 for the richest wing. Chat (1 a message, 20 a stream) and missions (25) count quietly in the background.
- **Three scores that build.** Tonight resets each stream. The night's winner earns league points (3, second 1) in a season that runs the calendar month. The all-time total never resets.
- **On stream** (the existing Voyager - Engage source, nothing to add in OBS): a scoreboard capsule at the top, shown around games; a card when a game is called; a result line after each game with what each wing gained; a card for the night's winner and for the season champion.
- **Fair play.** In each game only a wing's ten best scorers count. `!squadron` on its own puts a new pilot in the smallest wing (they may pick another within a day); `!squadron` from an enlisted pilot answers with tonight's score.
- **Squadron Champion** medal for every pilot who scored for the wing that wins a season. Each night names a wing leader for every wing.
- **Chat engagement › Squadron war**: the scores, "Settle tonight and announce the winner", "Show scoreboard", "Test a result on stream", and every scoring value.

Notes
- The war never pays Voyager points or giveaway tickets.
- The night settles on its own when the next stream starts; settle it by hand to show the result before you end.
- Not in this release: wing colours inside each game's own graphics, the league on voyagercommand.com, and the member manual, which still describes the weekly scores. The older weekly scores are unchanged and still feed the website.

## 3.19.1 (28 December 2026)

**Glass style: fixes after a sweep of every restyled overlay.**

Fixed
- Switching Overlay style while a promotion card is on screen now redraws that card (insignia in Glass, lace bars in Classic) instead of leaving the other style's badge until the next promotion.
- A glass alert joined part-way through (a source refreshed mid-alert) now fades out instead of running the classic un-typing exit.
- The On-screen moments preview placed the crew surge chip partly off the right edge; its sample position now matches the real default.

Changed
- Medal toast (Glass): the medal's icon is white on a deeper tone of its grade colour, matching the other badges.
- Dreadnought board (Glass): the target symbol sits beside its title during a fight.

## 3.19.0 (28 December 2026)

**Glass style for the stream.**

Added
- **Overlay style: Glass or Classic** (Support alerts › How the alert sits on stream). Glass is now the look; Classic is the cut-corner look from before. One setting switches five overlays together, a few seconds after saving, with nothing to change in OBS: the support alert line, the giveaway goals strip, the on-screen moments, live stats and the Versus timer. Adding `?style=classic` or `?style=glass` to one source's address pins that source.
- **Support alerts in glass**: a frosted capsule that opens out from a round badge, with the words drifting into focus instead of being typed, and a ring around the badge that runs down while the alert shows. The badge carries a symbol for the kind of support: the Voyager ship for a follow, a heart for a sub, a bolt for a resub, a gift box for gifted subs (a rocket for large drops), a coin for bits and Supers, wings for a raid. The platform mark sits by the name.
- **Giveaway goals**: one rounded capsule with rounded bars.
- **On-screen moments**: rounded glass panels and capsules with a thin coloured edge. The promotion ceremony shows the new rank's sleeve insignia from the membership card; the medal toast keeps the medal's own icon on its grade metal; the Dreadnought board has round rank badges; points chips carry the points coin; each ticker item starts with a symbol for its kind; the ticker label reads LIVE in red.
- **Live stats**: a rounded panel with each platform in its own soft card. **Versus timer**: a glass card with the command as a pill and a rounded progress bar.

Notes
- OBS draws a browser source apart from the game, so the panels are translucent rather than blurring the game behind them.
- Not restyled: the giveaway draw, the games, the stage screen, the subathon overlay, the camera frame and the full-screen medal and membership card moments.

## 3.18.1 (28 December 2026)

**Groundwork for SCTC notifications: a quiet recorder.**

Added
- Voyager now keeps the chat lines posted by the SCTC bot (sctc_atc), and nothing else, in `sctc-lines.jsonl` in the data folder: the time, the bot's line and the command word typed just before it (not who typed it). SCTC has no events feed, so these lines are how its key events (Cross Stream Events, wins, rank-ups) will be recognised and turned into on-screen notifications in a later update.
- Nothing changes on stream and nothing is sent anywhere. The file stops at 5 MB and can be deleted at any time.

## 3.18.0 (28 December 2026)

**One alert system on subathon night, and a rehearsal button.**

Added
- **Fireworks on the alert line during a subathon.** While a subathon is on, every follow, sub, gift, cheer and raid sends rockets up behind the slim alert line: a couple for a follow, more for gifts and bits by size, a full mixed-colour display for the largest. The line already shows progress to the next giveaway.
- **Run a rehearsal in OBS** (Support alerts page): eight test alerts through the real queue, about a minute and a half on stream: three follows, a sub, 25 gifted subs, a resub and a cheer with messages, and a raid. Tests never change points, the roster or the subathon.
- The preview's "Add to the preview" list has **Subathon fireworks**.

Changed
- With "Fireworks during a subathon" ticked (the default), the **subathon overlay no longer shows its own cards for follows, subs, gifts, bits and raids**; it keeps its bar, banner and each city's midnight. Each alert is shown once, by the alert line, so **keep the Voyager Fleet Alerts source visible on the night**. Untick the box to go back to the subathon's own cards.
- **Fleet Alerts v2.0** (Streamer.bot): a test alert can carry a sample message, used by the rehearsal. It includes everything in v1.9 (short gaps, viewer messages).

To do in Streamer.bot
- Paste **Voyager - Fleet Alerts** v2.0 (Settings & Streamer.bot › Copy C#) and compile. If you already pasted v1.9, paste again for the rehearsal's messages.

## 3.17.0 (28 December 2026)

**Support alerts are now one slim line, with nine upgrades.**

Changed
- **Voyager Fleet Alerts** is redrawn as a single thin line in the same family as the goals strip: the kind of support, the platform mark and name, and one detail, drawn in and typed out as before. About half the height of the 3.16 card.
- **Shorter gaps (needs the new script).** Fleet Alerts v1.9 gives each alert a 9 second place in the queue (13 for a raid) instead of 14 to 28, so a burst plays one after another without empty screen. Until v1.9 is pasted into Streamer.bot the old spacing stays.
- **Bursts of follows fold into one line** ("3 new followers", the first name, then the others) when they are already waiting in the queue.
- **Larger support, larger line.** Gifts, cheers and raids over a threshold get a bigger line, a light sweep and a number that counts up. Defaults: large from 10 gifted subs, 1,000 bits or any raid; largest from 50 gifted subs, 10,000 bits or 100 raiders.
- **The viewer's message** on a sub, resub, cheer or Super Chat types out on a second row (needs v1.9). Links are removed, cheer emote codes are removed from cheers, and it is cut at 140 characters.
- **Sound.** A different chime for each kind of support and a soft tick under the typing. Volume follows the Support alerts slider.
- **Exit.** The line un-types and its outline retracts instead of fading.
- **Tie-ins.** A "Surge" marker while a crew surge runs, the points for gifted subs and bits (from the rates in Crew surge, times the surge multiplier), and progress to the next subathon giveaway while a subathon is on.
- **Settings on the Support alerts page** ("How the alert sits on stream"): position, side, size, time on screen, exit, sound, typing tick, folding, messages, points, subathon progress and the thresholds. Changes show in the preview straight away and reach OBS a few seconds after saving. Options written on the OBS address still win.
- **Tidy-up.** The camera spotlight ends when the line leaves (plus the saved hold). The roster and Lumia fields use plain names (Follower, Subscriber, Gifter, Returning sub, Supporter) instead of the ship stages.
- The preview on the Support alerts page can add a viewer message, a burst of follows, a crew surge or subathon progress to the sample.

To do in Streamer.bot
- Paste **Voyager - Fleet Alerts** v1.9 (Settings & Streamer.bot › Copy C#) and compile. Without it the line still works, with the old gaps and no viewer messages.

## 3.16.1 (28 December 2026)

**The support alert card is drawn in and its words are typed out.**

Changed
- **Voyager Fleet Alerts**: the card's outline is traced around the box in the alert's colour, the panel fills in behind it, then the label, the name and the detail are typed a letter at a time with a caret (the name with a decoding glyph in front, as in the giveaway signal lock). The platform mark pops in as the name starts. About two seconds from first line to finished card; the 8 second hold (12 for a raid) is unchanged.
- An alert joined part-way through (a source refreshed mid-alert) appears complete, without the draw-in.

## 3.16.0 (28 December 2026)

**Support alerts are now one clean card instead of the ship scenes.**

Changed
- **Voyager Fleet Alerts (`Voyager_Fleet_Overlay.html`)** now shows each follow, subscription, gift, resub, cheer or Super, and raid as a single compact card in the game overlays' style: the kind of support in small letters, the platform mark and name, and one line of detail (5 gifted, 14 months, 500 bits, 150 raiders). A thin line runs down while it shows. Cyan for follows, gold for subs and gifts, orange for bits and Supers, green for raids.
- The card shows for 8 seconds (12 for a raid) at the top centre of the source, with a short chime. The ship scenes, their captions and the battle sounds are no longer loaded, so the source uses far less of the graphics card.
- Nothing to change in OBS or Streamer.bot: same source, same address, same alert queue, and the Lumia lights and camera spotlight cues are sent as before.
- Address options: `?pos=top|middle|bottom`, `?align=left|center|right`, `?size=0.6` to `2`, `?mute=1`. `?ships=1` brings back the ship scenes exactly as they were.
- **Support alerts page**: the preview and its buttons are relabelled for the card (Follow, Subscription, Gifts, Resub, Bits, Raid).

Not changed
- The alert queue still gives each alert its original slot (14 to 28 seconds), so alerts that arrive together are spaced as before; the card is simply off screen for the rest of the slot. Shortening the slots needs a change to the Fleet Alerts C# in Streamer.bot.

## 3.15.0 (28 December 2026)

**The giveaway goals strip is now one slim line.**

Changed
- **Voyager - Goals (`Voyager_Bucket_Overlay.html`)** is redrawn as a single thin strip in the game overlays' style: for each of Silver, Gold and Platinum a label, a slanted bar and the percentage. The heading, the three logos, the status text and the points figures are gone. At the usual 900 × 110 source it is 636 × 29 instead of 868 × 103, about a sixth of the area, and sits at the top left of the source.
- A small amber dot appears beside it only when the figures are not live. A goal that is met glows in its tier colour.
- Nothing to change in OBS: same source, same address, same data.

New address options
- `?size=1.3` makes it bigger or smaller (0.6 to 2.5).
- `?align=center` or `?align=right` places it in the source.
- `?detail=1` adds the points figures (for example 8,400 / 72,000 pts).
- `?classic=1` brings back the earlier three-tile strip.

Fixed
- Switching the strip off under On-screen moments now takes it off screen. Before, only the bars emptied.

Notes
- The strip now waits for its first figures before it appears, so it stays hidden while Streamer.bot is not connected.
- Checked with sample figures on a test host; not seen in OBS or with live figures.

## 3.14.2 (27 December 2026)

**The Subathon overlay can stand in for your alert overlay on the night: fireworks alerts for every kind of support, a Happy New Year finale at each midnight, and a New Year's Eve banner.**

New
- **Banner.** The plate at the top left carries a banner line; loading the New Year's Eve route sets it to "New Year's Eve Subathon 2027". Change it under Rules.
- **Alerts with fireworks** for follows, subs, resubs, gifted subs, cheers and raids, one at a time. Bigger support launches more rockets. The card shows who, what, and how much it added to the crew total. Follows and raids are shown but do not count.
- **Midnight finale.** When a stop's time arrives the overlay shows "Happy New Year" for that city with a full display. A reached target gets fireworks too.
- **Try an alert** buttons on the Subathon tab play a sample of each on the overlay. They count for nothing.
- Options on the overlay address: `?sound=1` adds soft firework sounds (off unless added), `?alerts=0` hides the alerts.

Notes
- Hide your usual alert source for the night, or alerts show twice.
- Alerts come from the Fleet Alerts queue, like the crew total. Checked on a test host; not yet seen in OBS or with real events. The sounds have not been heard.

## 3.14.1 (27 December 2026)

Changed
- **The Subathon overlay now matches the rest of the stream.** It uses the same on-screen language as the Dreadnought and the other crew games: dark glass panels with a thin cyan line and cut corners, wide-spaced labels, a slanted progress bar, diamond markers for the stops, the game overlays' cyan and gold, and the shared platform marks. The reached, last call and missed cards use the games' centre-card style. What it shows is unchanged.

## 3.14.0 (27 December 2026)

**Subathon: one crew total from gifted subs, subs and bits; each stop on a route unlocks a giveaway. Includes a New Year's Eve route that follows midnight from Auckland to London.**

New
- **Games & events › Subathon.** Turn it on and off, edit the route, and run each giveaway.
- **Crew total.** A gifted sub counts 1, a new sub or resub counts 1, and every 500 bits counts 1. Each can be switched off, per platform too.
- **The route.** Each stop has a target, an optional time it must be reached by, a prize, a quantity (1 to 5) and who can enter (everyone, subscribers and members, Silver and above, Gold and above). Guaranteed stops only put their giveaway at stake; from the first stop that is not guaranteed, a missed target ends the route.
- **New Year's Eve route.** One button loads nine city midnights for the coming New Year (Auckland, Sydney, Tokyo, Singapore, Bangkok, Dubai, Moscow, Paris, London) with suggested targets and prizes, shown in your own time. Everything can be edited.
- **Power window.** For 15 minutes after each stop's time, everything counts double.
- **Last call.** A stop missed by 5 or fewer gets 10 more minutes.
- **Giveaways are drawn by the Raffle**: free `!join`, one entry each, 1 to 5 winners. Support never adds entries. A subathon draw works even when the Raffle page is switched off.
- **Boarding Pass** medal for anyone whose support counted, and **Midnight Passport**: being in chat within 5 minutes of a stop's time earns a free stamp; 5 stamps earn the medal and 10 giveaway tickets.
- **OBS overlay** `Voyager_Subathon_Overlay.html` (1920 × 1080): countdown to the next stop, the route with targets, what the next target unlocks, the latest support, a card when a target is reached, last call and the power window. `?preview=1` shows a sample.
- **Website.** The Live tab shows the subathon while it is on, with every time in the viewer's own time zone.

Notes
- Support is read from the Fleet Alerts queue, the same events the crew surge uses.
- Not included: fireworks on demand, cheer-to-vote, first-footer titles and leg navigators.
- Covered by tests on the host module. The overlay and tab were checked on a test host; not yet seen in OBS, with live chat or with real support events. The website section has not been seen in a browser.

## 3.13.2 (24 December 2026)

**`!points` and other point payments no longer wait behind the watch-time payout. Needs two scripts pasted into Streamer.bot.**

Why
- On the 23 December stream, 5 of 13 `!points` commands took 5½ to 8 minutes to answer. Each was waiting behind the Twitch watch-time payout, which ran 26 times and held Streamer.bot's currency queue for 6 to 9 minutes each time (165 minutes in all). First words, cheers, subs and gifted subs wait in the same queue.
- The payout pays each viewer one at a time, and after every +1 the Points Ledger read the balance of every member (about 11,000) to confirm that one write: about 3 seconds per viewer.

Changed
- **Points Ledger 4.5.0** (`Voyager_Points_Engine.cs`): new `DeferMovement` and `FlushMovements`. A run of payments is confirmed with one read of the member list at the end instead of one read per payment. What the ledger records is unchanged. `EndMovement` works as before for single payments.
- **Currency System • Events 1.1** (`Voyager_Currency_Events.cs`): the watch-time payout uses the new batch confirmation. With an older ledger it falls back to the old way, so the two scripts can be pasted in either order.
- Settings & Streamer.bot lists **Currency System • Events** in the install list, with Copy C#.

To install
1. Settings & Streamer.bot › find **Voyager - Points Ledger** › Copy C#. In Streamer.bot open that action's Execute C# Code, replace all the code, Compile, Save and Compile.
2. The same for **Currency System • Events**.
3. In Streamer.bot, move the action **Currency System • Commands** to a queue of its own, so `!points` never waits behind a payout.

Notes
- Single payments (first words, cheers, subs) still take about 3 seconds each to confirm.
- The import files `Voyager_Points_Tracking_Update.sb` and `Voyager_Watchtime_10_Minute_Update.sb` still carry the earlier scripts.
- Tested against a stand-in for Streamer.bot (22 checks, now part of the automated tests); not yet run in Streamer.bot itself.

## 3.13.1 (20 December 2026)

Fixed
- The website's Slipstream Race help and the app's menu search still mentioned wormholes. They now list the current hazards.

## 3.13.0 (20 December 2026)

**Slipstream Race: new random events you can see on the circuit. The wormhole is gone.**

Removed
- The **wormhole** that threw a back-marker forward. No hazard moves anyone up the track any more.

Added
- **Turret fire:** turrets rise beside the track ahead of the leaders and fire on them as they run the gauntlet. The first one to
  four ships (by the size of the field) are slowed for five seconds.
- **Debris field:** wreckage tumbles on the course ahead of the pack; about a third of the racers are slowed picking their way through.
- **Asteroid shower** (was "asteroid field"): rocks cross the track and catch the middle third of the pack.
- **Solar flare:** a hot wash sweeps the whole picture as it hits the front of the pack.

Changed
- The same hazard never comes twice running, so one race shows more of them.
- The turrets, wreckage and rocks are built when the race source loads and drawn only while their hazard is on.

Unchanged
- Engine stall and slipstream surge, how often hazards come, the six-second shield after being slowed, and everything cheers and
  subs do.

## 3.12.0 (19 December 2026)

**Stage: a Balanced layout. The game is the largest thing on screen, your gaming scene the next largest.**

Added
- **Balanced** layout (Voyager Dreadnought, Stage, Layout). It applies to every game that uses the stage: the Dreadnought, Versus,
  Slipstream Race, Battleship and Prospect Run.
  - Game window 1120 × 630, top left (still the largest).
  - Your scene 1004 × 565, bottom right: 1.7 times the area it has in the Big game window layout, and about 440 px wide on a phone
    held sideways (was about 340).
  - Scoreboard top right, drawn larger than before.
  - Two equal camera windows (438 × 246, 16:9) side by side under the game, for two named camera sources, and the chat strip
    beneath them.
- Your scene window, camera windows and hidden sources work as before: the settings (scene, source, Camera source, second camera,
  sources to hide) are unchanged and need no new Streamer.bot action.

Notes
- The layout is not switched on by itself. Choose **Balanced** under Layout and save.
- Your scene is 1004 × 565 rather than the mock-up's 1040 × 585, so it covers no more of the game window's corner than today and
  every game's on-screen graphics stay clear of it.
- Big game window and Classic are unchanged.

## 3.11.1 (19 December 2026)

**Versus: the game stage waits for both pilots; a small card shows the call.**

Changed
- When someone calls `!versus`, the game stage no longer takes over the screen. Your normal scene stays as it is, and OBS is not
  touched, for as long as the call waits. A call that nobody answers, or that is cancelled, never raises the stage.
- While the call waits, a **small card** shows who is calling and how to accept ("Type !versus in Twitch chat to accept"). It leaves
  when a challenger accepts or the call ends.
- Once both pilots are in, the stage comes up with a short "PILOT VS PILOT" splash (up to four seconds, so the launch countdown is
  still running when the stage is built), then the battle and the result as before.
- Settings (Voyager Dreadnought, Stage, Versus): **While a call waits for a challenger** = small call card (default), nothing, or the
  full stage straight away as before; and where the card sits (top centre, or any corner).

## 3.11.0 (19 December 2026)

**Points payments reviewed: one guarded queue, no double payments, and system problems no longer marked as failed rewards.**

Why payments kept failing (from the payout records: 405 failed rows)
- "Pay all owed now" ran in the page, outside auto-pay's queue and without its guards. A slow answer from the Points Ledger was
  recorded as a failure and the reward paid again later (the daily muster was paid two and three times on 17 December).
- Each unanswered preview stayed open in the Points Ledger. At twenty open previews it refuses new ones for five minutes, so every
  remaining row failed with "Several previews are already open" (234 rows).
- Streamer.bot not being connected, or not answering, was written on each member's row as that reward failing.

Changed
- **One queue.** Pay all owed now (Missions and Dreadnought pages) now runs in Voyager's own queue, the same one auto-pay uses, one
  reward at a time. It works with auto-pay off, follows progress on the page, and two open pages can no longer pay the same list.
- **Nothing is paid twice.** Before a reward is paid, Voyager reads the Points Ledger: if the member already has that reward, the row
  is marked paid and no points move. Rewards the page paid under its older wording are recognised too.
- **A payment with no answer is not repeated blind.** Voyager keeps its preview and asks the ledger what became of it before trying
  that reward again, including after a restart.
- **System problems wait instead of failing.** Not connected, no answer, too many previews open, or an upgrade running: the run stops,
  the rewards stay owed, and it carries on by itself (after five minutes when previews need to clear).
- **Checked before sending.** A reward must be a whole number of points above zero with a valid reason; anything else is refused
  with a plain message and never sent.
- **Live page:** a Points payments tile shows paying, waiting, up to date, or "Auto-pay OFF" with what is owed.
- **Missions page:** the auto-pay line says when rewards are owed and auto-pay is off, why it is waiting, and what it found already paid.
- The record of what has been paid now has a spare copy, so a damaged file no longer wipes it.

Notes
- Hand payments skip the daily limits (you asked for those rewards); every other guard applies.
- Tier credit and the one-off corrections still talk to the Points Ledger directly; they were not part of this change.

## 3.10.5 (19 December 2026)

**The on-screen chat box leaves out game commands while a game is running.**

Changed
- While a game is on, the commands for that game still count but no longer appear in the stage's chat box, so real chat stays
  readable: Battleship shots (`!fire B4`, or a bare square such as `B4`), Slipstream `!race` / `!join` / `!boost`, Prospect Run
  `!mine` / `!fire` / `!sell`, Raffle entries, Doorframe votes, Dreadnought `!join` / `!fire` / `!shoot`, and Versus commands on Twitch
  while a call or battle is on.
- This works whether or not **Show !commands** is ticked. That setting still decides every other `!` line.
- New setting on the Dreadnought page, Chat window: **Show game commands during a game** (off by default) brings them back.

Notes
- Bridge Quiz answers are ordinary sentences, so they stay in the chat box.
- Nothing about how commands are heard or scored has changed; only what the chat box shows.

## 3.10.4 (17 December 2026)

**Live: start a Bridge Quiz round from Start a game.**

Added
- A **Bridge Quiz** button in the Start a game row on the Live page. One press starts a quiz round (the number of questions set under
  Chat engagement, ten by default); the button shows "Question 3 of 10" while it runs, and a second press stops the round. Answers
  already won keep their rewards.
- The button says why when it cannot start: the quiz is turned off, or every question has been asked.
- It will not start while another game is running, the same rule as starting a round from the Chat engagement page.

## 3.10.3 (17 December 2026)

**A Reset Versus button, for when Versus is frozen or stuck on screen.**

Added
- **Reset Versus** on the Versus page (beside End battle) and on the Live deck (beside Open Versus now). Click it twice within four
  seconds. From any state (a call, the countdown, a battle, the result card, a paused arena) it:
  - clears the call or battle straight back to the lobby, with no result card, no win or loss recorded and no rewards for the
    unfinished battle (rewards a finished battle had already queued are kept);
  - resumes the arena if it was paused and reopens entries if they were closed, and empties any waiting queue;
  - makes the game stage let go of the last Versus result and sends the stage-off cue to Streamer.bot again, so OBS goes back to the
    normal scene;
  - reloads the Versus screens in OBS (the Versus browser source, its copy inside the game stage, and the stage page).
- It does not change the Versus recharge timer and does not hand back the per-stream entries the two pilots used; use Open Versus now
  if you want the next call straight away.

Notes
- If a browser source in OBS has stopped completely (not even polling), it cannot hear the reset: right-click the source in OBS and
  choose Refresh.

## 3.10.2 (17 December 2026)

**Every game, the raffle, the quiz and the end of stream show now say which platform each viewer is on.**

Added
- The same small coloured mark Slipstream got in 3.10.1, everywhere a viewer is named: **TW** (Twitch, purple), **YT** (YouTube, red),
  **KI** (Kick, green), or the platform's name in full beside a winner.
- **Battleship** and **Prospect Run**: the crew list (in place of the coloured dot), the lines in the feed, and the MVP on the result card.
- **Dreadnought**: the fleet list (in place of the coloured dot).
- **Raffle**: each "you are in" ticket stub, the winner as each ticket is drawn, the winners so far and the final board; and the raffle panel.
- **Bridge Quiz**: the winner line on the quiz card and the quiz leaderboard panel.
- **End of stream show**: the Stream MVP and Ticket Champion (winner and the places under them), every game winner and runner-up, and
  the raffle's lucky winners.
- **Game stage**: the MVP celebration card after each game.
- **Voyager Versus** takes Twitch chat only, so its pilots are marked TW.
- One shared file, `voyager-platform.js`, draws the mark for all of these.

Fixed
- Nothing was broken; the host now also records the platform on Battleship events and the Prospect Run feed so the feed lines can show it.

## 3.10.1 (17 December 2026)

**Slipstream Race: the screen shows which platform each racer joined from.**

Added
- A small coloured mark beside every racer's name: **TW** (Twitch, purple), **YT** (YouTube, red) or **KI** (Kick, green). It is on the
  timing tower, on the name tags over the first three ships, and on the result card (the platform's name in full under the winner,
  second and third; the short mark for fourth to tenth).
- While the grid is forming, an **On the grid** list at the left shows the ten latest racers to line up, each with their platform.
- The flat view (`?flat=1`, also the fallback when the 3D circuit cannot start) shows the same marks.

Changed
- The timing tower is a little wider to make room for the mark.

## 3.10.0 (16 December 2026)

**Website: a Ship matrix, with RSI's loaner matrix.**

Added
- **Ship matrix** under Voyager Operations on voyagercommand.com: every Star Citizen ship and ground vehicle with its maker, roles,
  flight-ready or concept status, crew, cargo (and the largest box it takes), size, landing pad and the cheapest in-game price and where
  it is sold. Search by ship, maker, role or loaner; filter by maker, role, status and ships or ground vehicles; order by name, maker,
  cargo, crew, length or price. Ship names link to RSI's page for the ship.
- **Loaner matrix** on the same page: RSI's own table of the ships it lends while a pledged ship is not flyable (52 rows, as RSI last
  changed it on 12 November 2026 for Alpha 4.10.3), with RSI's rules for loaners and a link to RSI's page. Each ship in the matrix shows
  the loaner it comes with, and "Only ships that come with a loaner" narrows the matrix to those.
- The site's Worker stores the ship list once a day from UEX (the same read the freight planner already makes) and serves it at
  `/api/ships`. The first read happens within about ten minutes of this release going live.

Notes
- The loaner table is copied by hand from RSI's support page: there is no feed for it, so it needs re-checking when RSI changes it.
  UEX's own loaner field was not used because it disagrees with RSI's page.

## 3.9.8 (16 December 2026)

**Battleship: every sinking is announced with "You sunk my battleship!".**

Changed
- When a ship goes down the banner across the screen reads **YOU SUNK MY BATTLESHIP!**, with who sank which ship
  under it ("NEBULAKNIGHT SANK THE CRUISER"). Before, the banner read "CRUISER SUNK · NAME". The victory banner ("ENEMY FLEET SUNK") and the chat lines are unchanged.

## 3.9.7 (15 December 2026)

**Voyager Freight: changing where you start now changes the routes at once, and every route shows the flight from there.**

Fixed
- **A new starting place did nothing until "Find best routes" was pressed.** Picking a ship or a drive re-planned at
  once, but changing "Starting at", the budget, the hold, the route length, loading or either tick box left the old
  routes on screen. They all re-plan now. The planner itself always counted the start: checked with tonight's live
  prices, Lorville, New Babbage, Baijini Point and Levski each gave a different top route.

Added
- **Each route shows the flight from where you are**: a FLY line before the first buy ("From Lorville to
  HDMS-Lathan · same orbit · 4 min flight"), and before a second trade from where you just sold. The sell line shows
  the haul's flight time.
- **The time is split**: minutes getting to the cargo, hauling and loading.
- **Sort by "Nearest first stop".**

Not changed
- How time is worked out. Starting places in the same orbit (a planet, its moons and stations) give the same list, and
  inside one system the start usually moves a route's time by a few minutes, because take-off, landing and loading are
  most of a run.

## 3.9.6 (15 December 2026)

**Slipstream Race: smooth with a field of 50, and lighter on the PC.**

Fixed
- **A race of more than 40 looked broken.** The circuit had 40 ships. The host sent only the first 40 racers in race
  order, so with 50 racing ten had no ship, and every time a racer dropped out of the first 40 their ship froze on the
  track while the racer who replaced them could not get one. The circuit now has **64 ships**, the host sends 64, and
  a ship is released the moment its racer leaves the list (for races larger than 64).
- **A late answer from the app no longer hitches the whole field.** Ships glide on at their measured speed for up to
  1.5 seconds without a new reading (it was half a second, after which every ship slowed and then surged).

Lighter
- **Each frame is now the 3D picture and nothing else.** The page used to copy a full-screen graphics canvas over the
  race sixty times a second and redraw the name tags on it. The graphics canvas is now repainted only when its
  content changes (about five times a second), and the three name tags are small elements that are just moved.
- The asteroids use a quarter of the triangles (48,000 instead of 192,000). A 50-ship race draws about 139,000
  triangles in 15 draw calls.
- **Steady half rate as a last resort.** If frames still run late at the lowest resolution, the race draws every other
  frame (30 a second on a 60 source), which is steadier than uneven frames. `?fps=30` on the source's address forces it.

Added
- `?stats=1` on the race source's address shows frames a second, the worst frame, ships, resolution and what is drawn.
  `?preview=1&racers=50` plays a sample race of any size.

## 3.9.5 (15 December 2026)

**voyagercommand.com › Voyager Operations › Wikelo now lists every ship Wikelo builds, what each costs and where to find the items.**

Added
- **Ships Wikelo builds:** 42 trades (34 ships, 3 ground vehicles, 5 ATLS suits and paints) with the contract's name
  in the Emporium, the Favors it costs and every other item and quantity. Search by ship or by item ("Carinite" shows
  every ship that needs it) and filter by kind. Two trades show the rank they need; the Polaris is marked as a
  short-time deal.
- **Where to find the items:** each item with its star system and the planet, moon or site, and how it is obtained:
  Stanton (Hathor laser sites on Aberdeen and Daymar, ASD Onyx Facilities on Hurston and microTech, patrol contracts),
  Pyro (Pyro I Lazarus Complex, Ruin Station), Nyx (Vanduul-tech contracts, Glaciem Ring and Keeger Belt) and what is
  traded at the Emporium itself (Favors, Polaris Bits).
- **Track this ship:** one press copies a ship's recipe into your tracker; each line in the tracker now shows where
  the item comes from.
- **Before you start:** the three Emporium stations, the first-visit contract and how a hand-in works.

Sources and limits
- Recipes are the Star Citizen Wiki's Wikelo list as read on 15 December 2026 (Alpha 4.10.3 live). Where to find things
  is from the wiki and public trackers and guides. Lines the sources disagree on, or that only one gives, are marked
  "check". Nothing was checked in the game itself, and Wikelo's trades change with patches: the page says to read the
  contract in the Emporium before collecting.

## 3.9.4 (14 December 2026)

**Housekeeping: duplicated and unused files removed, and the member manual brought up to date.**

Removed (nothing uses them; no change to what you see)
- **A second copy of the brand folder** (`wheel-assets/brand`: two logos, the MDA009 mark and two fonts, 2.4 MB). The
  giveaway wheel, Signal lock, sequence preview and Slipstream Race pages now read the same files from `brand-assets`.
- `wheel-assets/wheel-preview.js` and `Preview_Live_OBS.html`: nothing loads or links to them.
- Four pictures in the manual's working folder that the manual no longer prints.
- **Website:** the Bounty Hunt card and "Bounty Hunt is on" tile. The game was retired in 3.7.0 and the website has
  not been sent anything to show there since.

Member manual (revised 14 December, 31 pages)
- The giveaway draw is the **Signal lock**, with a new picture; a replayed winner's claim timer starts again.
- **Slipstream Race**: three laps of a 3D circuit; a sub slows the leader, gifted subs mine the front of the pack.
- The Dreadnought: the fight takes most of the screen, with MDA's game and camera in a window.
- "New in this edition" brought up to date.

## 3.9.3 (14 December 2026)

**A second camera window on the stage, beside the first and the same size.**

Added
- **Voyager Dreadnought › Stage: "Second camera window"** (a tick box under the bottom strip's last place) and
  **Second camera source**. The named source is shown there while the stage is up, cropped to the window's shape, and
  put back afterwards, exactly like the first camera. It takes the whole place, so nothing else is stacked there.
  Needs **Voyager - Dreadnought Stage v1.7** in Streamer.bot (DREADNOUGHT_SETUP.html, first card).

Changed
- The three places in the bottom strip are now the same size (368 × 226; they were 372, 330 and 402 wide), so a camera
  window in the second place and the second camera window beside it match.

## 3.9.2 (14 December 2026)

**A camera of its own on the stage: name a source and Voyager puts it in the camera window while the stage is up.**

Added
- **Voyager Dreadnought › Stage › Camera source.** Choose "Camera window (transparent)" for a slot and type the name of
  a camera source in your live scene (for example a second camera). When the stage comes up the source is shown in that
  window, cropped at the edges to the window's shape; when the stage goes away it is put back exactly as it was, and
  hidden again if it was hidden. Needs **Voyager - Dreadnought Stage v1.6** in Streamer.bot (DREADNOUGHT_SETUP.html).
- With a camera source named, the camera window is a real see-through window in the stage, so the camera shows whether
  it sits above or below the stage source in OBS.
- A camera window chosen as the side panel stays there during Prospect Run, Battleship and Slipstream Race; the game's
  scoreboard moves to the bottom strip.

Not changed
- With no camera source named, the camera window is the empty frame it was: place a source over it yourself in OBS.
- The camera source must be directly in the live scene, not inside a group.

## 3.9.1 (14 December 2026)

**On the stage, your camera and game now fill their window.**

Fixed
- **Your scene was small inside its window, with empty space round it.** The Streamer.bot action shrank the whole
  source to fit the window. A group or capture that is larger than the screen (zoomed in, or an ultrawide game with
  its sides off screen) was shrunk edge to edge, off-screen parts and all, so the part you actually show came out
  small. The window now gets **the same view your stream shows**, scaled down, so it is filled.
  Needs **Voyager - Dreadnought Stage v1.5** pasted into Streamer.bot (DREADNOUGHT_SETUP.html, first card).

Added
- **Voyager Dreadnought › Stage › Trim off the top / bottom of your screen (%)**: if your game leaves bars above and
  below it on stream, enter how much of the screen each bar takes; the picture is enlarged to fill the window and the
  sides are trimmed instead.
- **Your scene in its window**: "Same view as on stream" (new, the default) or "Whole source shrunk to fit" (as before).
- The Stage checklist says so when the Streamer.bot action is older than v1.5.

## 3.9.0 (14 December 2026)

**The game stage is re-proportioned for every game: a much bigger game window, a bigger window for your own scene, and smaller panels.**

Changed
- **The game window is 1440 × 810: 56% of the screen, up from 36%.** It sits in the top corner instead of the middle.
- **Your own scene (camera and game) is 768 × 432, up from 640 × 360**: 44% more picture. Streamer.bot moves it there
  as before; no change is needed in OBS or Streamer.bot.
- **The panels take about half the room they did.** One tall panel beside the game (the game's own scoreboard during
  a game) and one short strip under it: two panels and the ticker. They were two full columns, a corner panel and a
  large block.
- Two 16:9 windows cannot both grow side by side on one screen, so your scene's window sits over the bottom corner of
  the game window (under 5% of it). That corner is cut out of the game window, and each game keeps its own corner
  graphics clear: Battleship's and the Dreadnought's command chips, the Versus footer, and the Slipstream Race call
  to line up and hints.
- The same scoreboard is no longer shown twice (beside the game and again in the strip).
- A panel placed in the short strip is fitted whole and centred instead of being cut off.
- Applies to the Dreadnought, Voyager Versus, Prospect Run, Battleship and Slipstream Race.

Added
- **Voyager Dreadnought › Stage › Layout**: "Big game window" (new, the default, also for settings saved before this
  version) or "Classic" (the layout as it was). The picture on that page is drawn to scale. With your scene set to the
  bottom left, the whole layout is mirrored.

## 3.8.2 (14 December 2026)

**Slipstream Race no longer stutters: the ships now glide instead of surging five times a second.**

Fixed
- **The stutter was in how the ships moved, not in the graphics load.** The host works the race out ten times a second
  and the overlay reads it five times a second. Each ship eased toward the newest reading, so it sped up after every
  read and slowed before the next: its speed swung between about half and 1.7 times the true speed, five times a
  second. On the chase camera, which rides with the leader, the whole track pulsed with it. Each ship now keeps a
  measured speed and glides at it; a new reading only corrects the speed and gently closes any gap. In the same test
  the speed now stays within a few per cent, at 60 and at 30 frames a second.
- The host now tells the overlay exactly when the positions were worked out, and sends them in finer steps, so the
  speed can be measured properly.
- **The camera no longer swings when two ships swap the lead by a nose.** It stays with the ship it is on until the
  next cut unless another pulls clearly ahead or finishes.

Changed
- The broadcast graphics (timing tower, clock, lap, feed, result card) are painted only when something on them changes,
  about five times a second, instead of being redrawn from nothing sixty times a second over the 3D picture. Name tags
  and banners still move every frame.

Measured
- On the streaming PC (RTX 4090), 3.8.0's sample race ran at a steady 60 frames a second at full 1080p: 591 of 600
  frames on time, none longer than two frames. That is with the page on its own, not inside OBS with the game running.

## 3.8.1 (14 December 2026)

**Giveaways: a winner can be confirmed after a replay, and you can move to another giveaway without hunting for the button.**

Fixed
- **Replay no longer locks you out of confirming the winner.** The claim window was fixed at the first draw (it ends
  two minutes after you click Draw). A replay runs for 50 seconds, so by the time it finished the window had usually
  run out: Mark claimed went grey and the engine refused the claim. Replaying a winner who has not been confirmed now
  gives them a **new 60-second claim window**, timed from the replay, and they can be confirmed at any point during it.
  Needs **Giveaway Engine v10.2** pasted into Streamer.bot (START_HERE.html, first card).
- The control page thought a reveal lasted 20 seconds; it lasts 50. For those 30 seconds New giveaway, Draw and Reroll
  looked available and answered "Wait for the current reveal to finish". They now stay greyed until the winner is on
  screen, and the countdown and progress bar on the page match the overlay.
- The claim hint said the window "starts after the 20-second reveal"; it starts after the 50-second reveal and a
  10-second hold.

Changed
- **The giveaway buttons work while a giveaway is loaded.** Impromptu, Blue, Silver, Gold, Platinum and the others
  used to be greyed out until you found New giveaway. Clicking one now asks "Start the Silver giveaway?", says which
  giveaway is still loaded and whether its winner is unconfirmed, and sets the new one up when you agree.
- When the claim window has run out the page now says what to do: replay the winner for a new window, or Reroll.

Not changed
- One giveaway is loaded at a time. Starting another ends the loaded one; its draws stay in the history and an
  unconfirmed winner is recorded as "not confirmed". A giveaway cannot be parked and returned to.
- Ticketed giveaways (Gold / Silver bucket tickets) have no replay and are not affected.

## 3.8.0 (13 December 2026)

**Slipstream Race is now a 3D race on a circuit, cut like a race broadcast.**

Changed
- The flat lanes are replaced by a 3D scene: Voyager's own fighters race **three laps of an orbital circuit**, a banked
  track with light rails and timing gates strung through an asteroid field in front of the gas giant.
- **Broadcast cameras** that cut every few seconds: a chase camera on the leader, trackside cameras that pan as the
  pack goes by, a nose camera looking back at the chasers, a helicopter shot, a wide view of the whole circuit, a
  camera on a fight further down the field, the finish line for the flag, and a hero shot of the winner.
- **Race graphics over the picture**: a timing tower with the top ten, their boosts left and BOOST / SLOWED / STALLED
  tags; the clock and lap counter with FINAL LAP and CHEQUERED FLAG; name tags on the first three ships; hazard and
  cheer banners; the grid forming on the start straight before the race.
- Boosts leave a long white burn, slowed ships trail red sparks, and hazards and paid hits flash and shake the camera.
- Up to 40 ships are shown (the timing tower still lists the leaders; everyone is counted).
- The race itself is unchanged: the same rules, lengths, hazards and payouts. Each ship's place on the track is the
  host's own progress number.
- Nothing to change in OBS (refresh the Slipstream Race source once, or restart OBS). If the 3D scene cannot start
  on a machine the earlier flat lanes are used; `?flat=1` forces them and `?quality=low` lowers the resolution.
- New file `race-3d.js`. The ships, textures and track are Voyager's own or drawn in code; no outside art.

## 3.7.2 (13 December 2026)

**Slipstream Race pays by finishing place: the top ten only, 10 tickets for the winner down to 1 for tenth.**

Changed (this reverses the 3.7.1 payout)
- **Only the first ten finishers earn giveaway tickets**: 10 for the winner, 9 for second, and so on down to 1 for
  tenth. Racers outside the top ten earn none.
- **Cheers and subs no longer award tickets.** They still upset the race (ion pulse, tractor beam, minefield) but pay
  nothing to anyone.
- **The winner is the race's MVP and earns 50 Voyager points** on top of the 10 tickets.
- The race now runs on until ten have crossed the line, or 20 seconds after the winner (it was three finishers or 12
  seconds); anyone still on the track is then placed by how far they got. The result card lists all ten places.
- Settings (Slipstream Race › Rewards): tickets for the winner (each place after gets one fewer), how many places
  earn tickets, and the winner's points. Payouts saved by 3.7.0 or 3.7.1 are replaced by these once.

## 3.7.1 (13 December 2026)

**Slipstream Race pays 2 tickets for taking part, extra for racers who cheer or gift subs, and 12 to the winner.**

Changed
- Every racer who lined up: **2 giveaway tickets** (was 10).
- A racer who cheers 100 bits or more during the race: **2 more**. A racer who gifts subs during the race: **2 more**.
  Each is paid once a race however much is given, and only to someone who is in the race: cheering or gifting without
  lining up earns nothing. A plain sub or resub slows the leader but is not a gift.
- **The winner gets 12 in all** (2 for taking part and 10 for the win), plus any cheer or gift extras and 50 points.
- All four amounts are on the Slipstream Race page under Rewards; 0 switches one off. The result card, the chat line,
  the website and the manual say the new amounts.
- This is the first Voyager game where a paid action adds giveaway tickets directly.

## 3.7.0 (13 December 2026)

**Slipstream Race: a viewer racing game that takes Bounty Hunt's place.**

Added
- **Slipstream Race** (Games & events › Slipstream Race). Viewers race each other to the Voyager gate.
  - `!race` (or `!join`) lines up during the 30-second lobby. Nobody can join once the race has started.
  - `!boost` is free: a five-second burst of speed, twice a race for each racer.
  - **Cheers** of 100 bits or more fire an ion pulse that slows the three leaders (6 seconds, 2 more per further 100
    bits, up to 12). **A sub or resub** puts a tractor beam on the leader for 8 seconds. **Gifted subs** lay mines
    across the front of the pack (one more racer per gift, up to five).
  - **Hazards** upset the race at random about every twenty seconds: an asteroid field, a solar flare on the front of
    the pack, a wormhole that throws a back-marker forward, stalled engines, a slipstream surge for the back half.
  - A race is 150 seconds by default; the winner usually finishes within ten seconds either side of that. It ends once
    three have finished or twelve seconds after the winner.
  - A racer who has just been slowed is shielded for six seconds, so nobody can be held back for a whole race.
  - Rewards: every racer gets 10 giveaway tickets, the winner 2 more and 50 Voyager points (all adjustable). Cheers
    and subs earn no tickets by themselves, but they change the running order, so they can change who takes the
    winner's bonus. Practice races pay nothing.
- New OBS source "Slipstream Race game" (`Voyager_Race_Overlay.html`, 1920 × 1080; `?preview=1` plays a sample). With
  the game stage in OBS the race plays there and the winner gets the celebration card.

Changed
- **Bounty Hunt is retired from the menus.** Slipstream Race replaces it in: the app's menu and the Live page's game
  buttons, viewer game calls (`!race` in chat and the Call a game button on the website; `!bounty` no longer calls
  anything), the Stage takeover switches, the Stream awards (Race Champion), the website's Live tab and help, and the
  member manual. One game an hour and one game at a time apply to it like the other games.
- Bounty Hunt's past results, its medals and its two weekly mission types are still stored. The mission types can no
  longer be completed, so leave them out of new weeks.

## 3.6.2 (13 December 2026)

**Every giveaway sequence plays the Signal lock, the test reveal included. OBS sources now pick up updates themselves.**

Checked
- Group, chat and ticketed giveaways, the leaderboard panel's reveal and "Test reveal" all play through the one
  sequence page, and all of them show the Signal lock in place of the wheel. The test reveal was run through the real
  giveaway overlay to confirm it.

Fixed
- A browser source that had been open in OBS since before the update kept showing the wheel until it was refreshed.
  The sequence page now checks Voyager's version once a minute while nothing is on screen and reloads itself after an
  update. Sources that are still on a copy from before 3.6.2 need one manual refresh (or an OBS restart) first.

## 3.6.1 (13 December 2026)

**Signal lock leaves the winner announcement to the reveal.**

Changed
- The Signal lock only replaces the wheel's 30 seconds. The countdown, the buildup, the big explosion with the winner's
  name and the claim countdown timer are the same as before and were not touched.
- When the signal locks it now says "STAND BY" instead of "WINNER", so the explosion that follows is the announcement.

## 3.6.0 (13 December 2026)

**The giveaway draw is now the Signal lock. It replaces the wheel.**

Changed
- The 30 seconds between the buildup and the winner reveal no longer show a spinning wheel. Every entrant is listed
  down both sides of the screen with a bar for their tickets; names drop off the board while a decoder in the centre
  flicks through whoever is left, slowing down, through "final three" and "final two"; then the winner's name decodes
  letter by letter and locks, and the usual winner reveal takes over.
- Colours and lettering follow the rest of the stream's giveaway graphics (deep navy, cyan, royal blue, gold labels,
  Rajdhani).
- It is display only, exactly like the wheel: Streamer.bot still picks the winner, the animation plays to the saved
  draw, and if the saved pool does not match it shows nothing rather than a different name. Timing, countdown,
  soundtrack, claim window and re-roll are unchanged.
- Large pools: the board lists up to 32 names (the winner is always among them) and says how many more are in the
  draw; the "signals left" counter counts the whole pool.
- Nothing to change in OBS. The wheel is kept: add `?draw=wheel` to the giveaway overlay's address to use it instead.
- New files: `Voyager_Giveaway_Signal.html` (add `?demo=1` to watch it with invented names), `giveaway-signal.js`,
  `giveaway-signal-model.js`.

## 3.5.5 (11 December 2026)

**A Tier 2 / Tier 3 sub by a member already in a higher tier no longer adds to the Silver / Gold account.**

Changed (your decision of earlier this evening, reversed)
- The tier price of such a sub is still counted for the member on the live board, the website and the Stream awards.
- It is no longer added to the tier account. The one deposit that was made under 3.5.2 – 3.5.4 (3,000 to the Gold
  account on 11 Dec) is taken back out automatically, once, through the Points Ledger, as soon as this version is
  running and Streamer.bot is connected.
- Nobody's own balance is affected either way.

## 3.5.4 (11 December 2026)

**Voyager Versus is back on its own 45 minutes. The other games stay at one an hour.**

Changed
- **Versus can be called every 45 minutes again**, as before 3.4.1. It is no longer part of the one-game-an-hour rule:
  a `!versus` call is not held by the hour after another game, and a Versus battle does not start the hour for the
  other games.
- **Battleship, Bounty Hunt, Prospect Run, the Dreadnought, the Bridge Quiz and the Raffle are unchanged**: one of
  them an hour, by anyone, and one at a time from the website.
- Still one game at a time: Versus waits while another game is running, and the other games wait while a battle is on.
- "Open Versus now" still ends the recharge whenever you want a battle sooner. A recharge that is already running
  when you update keeps its end time; the 45 minutes apply from the next call.
- Website help, the member manual and the Versus help pages say 45 minutes for Versus again.

## 3.5.3 (11 December 2026)

**Every Tier 2 / Tier 3 sub counts for the member on the live board and in the end-of-stream show.**

Fixed
- The boards recognised the fast track in one shape only (an unlabelled credit taken straight back). On 11 Dec the
  ledger recorded it two other ways, and those subs showed only the small sub reward: a credit labelled
  "GOLD FAST TRACK" (a Tier 3 sub showed 280 instead of 3,280), and no credit at all, only the Silver purchase marked
  as a fast-track purchase (a Tier 2 resub showed 295 instead of 1,495).
- All three shapes now count the tier price once for the member, on the live board, the website and the Stream awards
  (Stream MVP counts subs when "count supporter points" is on). Buying a tier with your own points is still spending,
  not earning.
- Balances are not affected: this is only what the boards show as generated this stream.

## 3.5.2 (11 December 2026)

**A Tier 2 / Tier 3 sub by a member already in a higher tier now counts: on the boards and in the tier account.**

Fixed
- A Platinum member who subscribed at Tier 3 (or a Gold or Platinum member at Tier 2) skipped the fast track, so the
  sub did not demote them. That also meant the 3,000 (1,200) never appeared: nothing for their name on "this stream"
  and nothing added to the Gold (Silver) account. Seen on 11 Dec: one Gold member's Tier 3 sub showed 3,000+, a
  Platinum member's showed 305.
- Voyager now watches its own sub alerts. Two minutes after a Tier 2 / Tier 3 sub it checks the Points Ledger: if the
  fast track moved the tier price, nothing more happens; if it did not, the tier price is counted once for the member
  on the live board and the website (and in the Stream MVP count when supporter points are on), and the same amount is
  added to the Gold / Silver account through the Points Ledger's bucket adjustment.
- The member's own balance and tier are not touched. Each sub is acted on once, a replayed alert within six hours is
  ignored, and the record (`tier-credit.json`) survives a restart. If Streamer.bot is not connected the deposit is
  tried again every five minutes for a day.

## 3.5.1 (11 December 2026)

**Open Versus now: run Voyager Versus whenever you like, and viewers call it with `!versus`.**

Added
- **"Open Versus now"** on the Live page (Voyager Versus buttons) and on the Versus page. One press ends the arena's
  60-minute recharge, opens entries, resumes the arena if it was paused, and lets the next `!versus` through even
  inside the one-game-an-hour wait. Viewers then call and answer the battle in chat exactly as before.
- A battle opened this way is yours, like any game you start from the app: it does not start the hour for the other
  viewer-called games. The arena's own recharge starts again from that call, and you can press the button again.
- Still one game at a time: if another game is running, the button says so and `!versus` works as soon as it ends.
  Each viewer's one call and one answer per stream is unchanged.

## 3.5.0 (10 December 2026)

**Voyager Freight grows up, and Voyager Mining arrives.**

Added
- Voyager Mining: what to mine with your ship, where to find it, the laser, module and gadget fit-out for it, and where
  to refine and sell. On the website under Voyager Operations and in the app's sidebar.
- Freight: every route shows total cost, total profit, the aUEC needed to start, return and profit per SCU, with a line
  per trade.
- Freight: sort routes (profit per hour, total profit, return, shortest, lowest capital, freshest) and filter them
  (commodity, price age, minimum profit, maximum minutes). The Prices view sorts and filters too.
- Freight: a Player market view listing open offers from the UEX marketplace; each opens on UEX.
- Freight: a route board with a wagon wheel of the best routes and a map of the system, each route's hold drawn in
  containers with the fewest boxes to move, a chart of the wallet through the run, and live telemetry in run mode.
- Website: a Voyager Operations tab in the menu bar holding Freight and Mining.

Changed
- Freight and Mining use the MDA009 / Voyager / The Unprofessionals stream look: navy, royal blue and cyan with
  Rajdhani capitals.

## 3.4.2 (10 December 2026)

**"Make every game ready now" also opens the Versus arena.**

Changed
- The button on Viewer requests › Viewer game calls already cleared the one-game-an-hour wait and every game's own
  timer. It now ends the Voyager Versus arena's 60-minute recharge as well, so one press from the app really does
  make everything callable.

## 3.4.1 (10 December 2026)

**One game an hour, Voyager Versus included; one game at a time from the website. The app still overrides.**

Changed
- **Only one game can be called an hour, by anyone.** The shared wait between any two viewer-called games is now
  60 minutes (it was 45). An install still on 45 is moved to 60 once; a value you set yourself afterwards is kept
  (Viewer requests › Call a game).
- **Voyager Versus is part of that hour.** A fresh `!versus` call is held while the hour from the last called game is
  running, with a line in the Versus log (like its other refusals), and a Versus battle called in chat starts the hour for every other game. The
  arena's own recharge is 60 minutes too (it was 45). Answering an open call as the challenger is never held.
- **From the website only one game can be called at a time.** While a game is running, or a call is waiting to start,
  website calls are turned away with "One game at a time" instead of joining a queue, and the Call a game buttons
  stay closed until it is over. Chat keeps its single waiting place.
- **The app overrides, as before.** Games you start yourself from Voyager Control ignore both timers, and
  "Make every game ready now" on Viewer requests clears the hour, the Versus hold included.
- Website help, the member manual and the game-timer note now say 60 minutes.

## 3.4.0 (10 December 2026)

**Voyager Flight is private now, lives in Voyager Control, and has an end-of-show flight summary.**

Changed
- **Flight is off the public website.** The Flight page, its menu entry and its files are gone from voyagercommand.com,
  and the flight data can no longer be read without your flight key: where you are flying is not public. The website
  only relays the flight between your gaming PC and this app.
- **Flight in Voyager Control** (Games & events › Flight) is where you see it: the ship and what it is doing, the flight
  log, the journey, the run ledger, chapters and the org board. Paste your flight key once under **Flight key** on
  that page (the same key as on the gaming PC). It is saved only on this PC and never shown again.

New
- **Flight summary**, an end-of-show takeover in the family of the Stream awards. One OBS Browser source
  (`Voyager_Flight_Overlay.html`, 1920 × 1080, transparent, invisible until played) runs through the flight scene by
  scene: a title, **In the air** (flight time, distance and top speed count up), **The journey** (the stops light up
  one by one), **Combat** (kills against deaths and ships lost), **The ledger** (net aUEC) and **Moments** (the
  session's highlights), then a sign-off. A scene with nothing to show is left out.
- **Play flight summary** on the Flight page starts it; **Practice run** marks it PRACTICE and uses a sample flight if
  you have not flown yet; **Stop** ends it. "Seconds each scene stays up" (5 to 15, default 8) sets the pace. The
  source is listed under OBS sources › Takeovers, and `?preview=1` loops a sample for placing it.

Good to know
- The recorder on the gaming PC is unchanged: the `Voyager_Flight` folder and `flight-config.json` you already have
  keep working.
- Org pilots still appear on the org board, in Voyager Control only. Their key lets them send, never read.
- The summary shows what the recorder shares: other pilots stay unnamed unless you switched names on in the recorder.

## 3.3.0 (10 December 2026)

**Voyager Flight: your Star Citizen flight, live on the website.**

New
- **Flight page on the website** (More › Flight, `#flight`) and **in Voyager Control** (Games & events › Flight). While you
  fly it shows the ship and what it is doing (flying, landed, in quantum, on foot), speed, altitude, heading, G-force,
  fuel and health, and updates about once a second. When you stop, the last flight stays on the page.
- **Flight log.** Boarding, take-offs, landings, quantum jumps with time and distance, kills, deaths, ship losses,
  contracts, places and jurisdictions, each with its time in the session.
- **Journey.** The stations, cities and outposts you arrived at, in order, with a map of the star system (Stanton or
  Pyro) showing the worlds you visited.
- **Run ledger.** What the session earned and spent, entry by entry, with the net per hour, and a link to Freight.
  Your wallet balance is never sent, only the changes to it.
- **Chapters.** The session's moments as a chapter list for the video description, with a box for how long the stream
  had been running when the game started, and a Copy button.
- **Org board.** Org pilots who run the recorder with the org key appear on a board (status, ship, where, kills,
  deaths) with a shared feed of their kills, losses, jumps and landings. Up to 24 pilots.
- **The Flight recorder** (`Voyager_Flight` folder) runs on the PC that runs Star Citizen, which can be a different PC
  from the streaming one. It reads the game's own `Game.log` and, when turned on, the game's own local telemetry
  stream (4.10 and newer), and sends the flight straight to the website. It only reads: it never touches the game,
  its memory or its files. It needs Node.js 22.4 or newer and nothing else. `DEMO-FLIGHT.bat` plays a made-up flight
  to the page, and `CHECK-FLIGHT-RECORDER.bat` shows what it can read without sending anything.

How it works
- The website gets a live "flight deck" (a Cloudflare Durable Object, free plan). The recorder and every viewer hold
  one connection to it, so a stream's worth of updates costs a handful of requests.
- **It is off until you add a key.** Add the repository secret `VOYAGER_FLIGHT_KEY` (and `VOYAGER_FLIGHT_CREW_KEY` for
  org pilots), run the Public website workflow, and paste the same key on the gaming PC. Until then the Flight page
  stays out of the website's menu. Steps: `FLIGHT_SETUP.html`.
- Other pilots are never named on the page unless you switch that on in the recorder's settings.

Good to know
- The game's telemetry stream is Cloud Imperium's own, but undocumented, and may change in a patch. Without it the
  recorder still shows places, kills, deaths, ship losses and contracts from the log.
- Kills are only those involving your own character (all the game has logged since 4.0.2). "Where" is the last place
  the game logged for you, not a live position.
- Checked with tests, a local copy of the website and the demo flight; not yet run against the live game. Run
  CHECK-FLIGHT-RECORDER.bat in the game once after setting it up.
- Chat predictions and automatic clip saving are not part of this version.

## 3.2.0 (10 December 2026)

**Website: a Stream awards list, so everyone can see each stream's MVPs and winners.**

- **Community › Stream awards** on voyagercommand.com lists the end-of-stream show stream by stream, latest first:
  Stream MVP, Ticket Champion, and each game's winner (Fleet MVP, Top Gunner, Top Hunter, Top Prospector, Quiz
  Master, Arena Champion, the raffle's Lucky Winners), with the winning figure and the runners-up.
- **How it fills.** Every award you play on stream is added under that stream's date as it is shown. Practice runs
  are never added, and playing an award again replaces it. Up to 12 streams show on the site; 60 are kept.
- **It starts from this version.** Shows played before 3.2.0 were not recorded, so the list begins with the next
  show you play.
- **Control.** Games & events › Stream awards has a new "Stream awards list" card showing what is on the site, with
  a Remove button per stream in case a show was played by mistake.
- Names follow the site's "Show viewer names" setting (initials when it is off), and the list is shown with the
  Recent winners section.

## 3.1.1 (10 December 2026)

**Viewer game calls: each game once every 60 minutes, and only one game every 45 minutes.**

- **Each game keeps its own 60-minute timer** (Battleship, Bounty Hunt, Prospect Run, the Dreadnought, Bridge Quiz,
  Raffle).
- **New shared wait: 45 minutes between any two viewer-called games.** After any game is called, no other game can be
  called for 45 minutes, even if its own timer is at zero. A game is "ready" only when both have run out, and the
  ready card, the reminders, the on-stream timer and the website buttons all follow that. Chat is told which wait
  applies ("The next game can be called in 35 minutes").
- **Only one runs at a time.** The raffle no longer starts beside a running game: like the others it waits and starts
  when the game has finished. Only one call can be waiting; a second is turned away, because it would start inside
  the 45 minutes.
- **Setting.** Games & events › Viewer requests › Viewer game calls › "Minutes before any other game can be called"
  (45; 0 switches the shared wait off). It is on for existing installs.
- Games you start yourself from Voyager Control are not held by either timer, as before. Voyager Versus keeps its
  own 45-minute arena recharge.
- The website's Call a game text and the member manual (revised 10 Dec) say the same.
## 3.1.0 (9 December 2026)

**Voyager Freight: a Star Citizen hauling planner, on the website and in Voyager Control.**

New
- **Freight page on the website** (More › Freight, `#freight`) and **in Voyager Control** (Games & events › Freight). Pick a
  ship, a starting station and a budget; it ranks trade routes by profit per hour, marks routes built on old prices down,
  and can chain two trades. Safe mode skips lawless stops and prices over 48 hours old.
- **Your ship and quantum drive.** 107 cargo ships with their real cargo capacity and largest container. Choose the drive
  size and the drive; quantum legs then use the drive's speed and the real distance between orbits.
- **Quantum drive advisor.** Today's best route with each drive of your ship's size: profit per hour, the cheapest shop,
  and the hours of hauling until the drive has paid for itself. Links to Erkul for the full build.
- **Ships view.** Every cargo ship on your settings, with its in-game price, where it is sold and the payback.
- **Run mode and trade log.** A tick-off checklist for the run with the prices you really paid, the crew's even split,
  and a log of planned against actual profit (kept in the browser; copy it out as CSV).
- **Plan links and the crew brief.** "Copy plan link" opens the same plan on the website for a crewmate; "Copy crew
  brief" is the run as text for Discord.
- **Freight panel for OBS** (`Voyager_Freight_Panel.html`, 640 × 400): cycles your top three routes. The address is on the
  Freight page in Voyager Control.
- **`!haul`** (also `!freight`, `!cargo`): Voyager answers in chat with the best safe hauling trade in Stanton for a C2
  Hercules with 500,000 aUEC, and a link to the planner. Uses the SC Intel switch, cooldown and Streamer.bot action.

How it gets its data
- Prices, ships, drives and distances come from UEX (uexcorp.space), read by the website: prices every six hours, the
  rest once a day. The Freight page in Voyager Control and the OBS panel read them from the website, so they need an
  internet connection but not Streamer.bot.

Good to know
- Travel and loading times are estimates. The drive size each ship takes comes from a short built-in list; check your
  own ship on Erkul and change the size if it is wrong.
- Quantum fuel range, refuel stops and hauling contracts are not covered.
- `!haul` has not yet been run in a live chat.

## 3.0.8 (6 December 2026)

**Member manual: December 2026 edition (revised 6 Dec), 31 pages.**

Corrections
- **Subs.** A Prime sub earns 250 points, the same as Tier 1 (the manual said 50), plus 5 for each month subscribed
  on a renewal. Tier 2 and Tier 3 subs are worth 1,200 and 3,000 points, which Voyager spends for the member on
  Silver or Gold; they are not added to the balance, and they count as generated by the member on the website.
- **Bridge Quiz.** A correct answer wins 1 giveaway ticket, not 5 points; questions also come in rounds of 10.
- **The Dreadnought.** 3 minutes (was 4), 15–35 damage per shot (was 25–50), hull 8,000 + 100 per pilot, and four
  stages with fighters at 75%, shields and bombers at 50%, and enraged at 25% (was 20%).
- **Christmas goal.** 1,000 Twitch subscribers by 24 December pays 1,000 points to everyone who helped; the ×1.5
  multiplier is gone. Score bonus for a sub is 200.
- Prospect Run Gold haul 10 tickets (was 8) and an MVP bonus; Versus battles last 2 minutes; squadron Versus win 25.
- Six medals that had no description (Gunner, Ship Sinker, Bounty Hunter, Dead Reckoning and two secrets) now have
  one, and the medal pages no longer run off the page.

New sections
- **Battleship, Bounty Hunt and the Raffle** (section 13).
- **Call a game, Stream awards and Crew surge** (section 13): the six call commands and their 60-minute timers,
  Stream MVP, Ticket Champion and the game winners, and how a crew surge starts and what it pays.
- **voyagercommand.com: This stream, live** (section 18): your place, points and tickets as they happen, where each
  came from, and what the numbers mean (generated this stream, not your balance).
- Four new FAQ answers (Tier 3 points, Prime, calling a game, Stream MVP); the FAQ now runs over two pages.

Also: the website's Guide tab describes the new edition, and its `!fire` help says 15–35 damage. The manual is built
from `tools/manual/build.mjs` (`NODE_PATH=/opt/npm-tools/node_modules node tools/manual/build.mjs`).

## 3.0.7 (6 December 2026)

**Website: payments the ledger recorded without a label are named properly.**

- A sub, gifted sub or cheer that the Points Ledger records with no label showed as "Stream activity". Voyager now
  names it from its own support alert for the same member (within five minutes): Subscription, Gifted subs or Bits.
  If the alert arrives after the payment, the entry is renamed when it does. With no alert to go by (after a
  restart), an amount of 250 plus 5 per month is taken as a Subscription unless it is a round number that could be
  a cheer.
- An unlabelled single point is a watch-time tick and now counts under Watch time.
- Only the names change. Totals, places and balances are the same.

## 3.0.6 (6 December 2026)

**A tier sub counts for the member who generated it, even though the points go to the tier account.**

This replaces the 3.0.5 rule, which left the tier price out of the boards altogether.

- **Generated, not kept.** A Tier 3 sub generates 3,000 points (Tier 2: 1,200) plus 5 per month. Those points buy the
  tier and go to the tier account, so they are not in the member's balance, but the member generated them this
  stream. The website's live board and the Stream MVP board now count the sub at its full value for that member.
- **Counted once.** It is taken from StreamUP's sub credit when that carries the tier price, otherwise from the fast
  track's pass-through, never both. So a Gold resub shows about 3,090, not 6,090 and not 90.
- **Corrections do not reduce it.** When Voyager takes the over-paid tier price back out of the balance, the board
  still shows what the member generated.
- Balances are unchanged by this release. On the Stream MVP board, subs count only when "count supporter points" is
  on, as before.

## 3.0.5 (6 December 2026)

**The tier price in a sub is never counted as "points earned": Stream MVP and the website.**

- A Tier 3 sub's 3,000 points (Tier 2: 1,200) only buy the Gold or Silver tier. The end-of-stream Stream MVP board and
  the website's live board now leave that part out of a sub or resub credit from the moment it lands, and count only
  what is above it (5 points per month). They no longer wait for the correction to take it back.
- Stream MVP therefore cannot be won on a tier sub, with "count supporter points" on or off. With it off (the
  default) subs, bits and unlabelled credits were already left out.
- Together with 2.58.1 (each Dreadnought MVP win counted once) and 3.0.1 / 3.0.4 (credits taken straight back are not
  counted), the boards now show only points a member was meant to keep.

## 3.0.4 (6 December 2026)

**Tier sub points are taken back within about two minutes, and the live board no longer shows them as earned.**

- The automatic correction for Tier 2 / Tier 3 subs waited 20 minutes. Across the whole ledger the tier purchase has
  always landed within 7 seconds of the sub credit (or before it), so it now acts two minutes after the sub, as soon
  as Voyager sees the credit in the ledger.
- The website's live board counted the fast track's 3,000 as "Stream activity" when the matching debit carried a
  label ("Gold Membership Purchase"), so a Gold resub showed about 6,000 points earned. Any credit taken straight back
  by an equal debit is now left out, labelled or not.

## 3.0.3 (5 December 2026)

**Fix: Battleship, Bounty Hunt and Prospect Run showed a black screen in 3.0.1 and 3.0.2.**

- The step that stamps the version number into the game files for 3.0.1 also changed seven unrelated numbers in the
  game scripts and overlay pages (for example a timing of 30000 became "3.0.10"), which stopped the scripts loading.
  Battleship, Bounty Hunt, Prospect Run, their overlays, the Stage page and the Versus cooldown page were affected.
- Those files are restored exactly as they were in 3.0.0, with only the version number updated. All three games were
  run again on the Stage page with no script errors.
- The version stamp now matches the version number literally, so it cannot touch other numbers again.

## 3.0.2 (5 December 2026)

**Tier 2 and Tier 3 sub points that stayed in a balance are taken back.**

A Tier 3 sub is worth 3,000 points and a Tier 2 sub 1,200, but only to buy the Gold or Silver tier; they are not meant
to stay in the member's balance. Two Streamer.bot rules run on such a sub: the fast track (credit, buy the tier, move
the points on) and StreamUP's own sub reward, which paid the tier price again plus 5 points per month. Whenever both
ran, or the fast track was skipped because the member was already in a higher tier, the tier price was left behind.

- **Correction.** Voyager reads every daily file of the Points Ledger (back to 18 October 2026) and works out, sub by
  sub, what stayed that should not have. A sub where StreamUP's credit was the one that paid for the tier owes
  nothing, and the monthly part of the reward is always left with the member. It takes the rest back through the
  Points Ledger, never below zero (anything already spent is written off), records it so nothing is taken twice, and
  brings lifetime points, ranks and the promotions list into line. `GET` / `POST /api/community/tier-correction`.
- **From then on it is automatic.** Once the correction has been run once, any new case is corrected by itself
  20 minutes after the sub, so the outcome is right even if the StreamUP amounts in Streamer.bot are left as they are.
- **Unsure cases are never taken.** A credit of the same size with no label and no fast-track movement beside it is
  listed for the owner and left alone.
- The website's live board takes these corrections off the member's Subscription points for the stream.

## 3.0.1 (5 December 2026)

**Live board: points that pass straight through a balance are not "earned".**

- When a membership renews, the ledger shows an unlabelled credit to the member and, a second later, an equal debit
  as the points move on to the tier account. The website's live board and the Stream MVP points board counted the
  credit as "Stream activity" and ignored the debit, so the member looked as if they had earned it.
- Both boards now leave out an unlabelled credit that is taken back in full within a minute. Example from the
  5 December stream: one Gold member showed 6,065 points earned; the real figure is 3,065 (a 3,055 resub award and
  10 for first words). No balances were wrong and none were changed.

## 3.0.0 (4 December 2026)

**A new look for the Voyager app and the Voyager website.**

The redesign reviewed as a mock-up on 4 December is now the look of every Voyager Control page and of voyagercommand.com.

- **App.** Flat, darker and calmer: a near-black navy ground, solid panels with a thin edge instead of frosted glass
  and glows, one blue accent for the main action on a page, amber for points, red only for what is live or
  destructive. Headings and buttons use Space Grotesk and text uses Inter (both bundled, open licence), in sentence
  case rather than wide capitals. The sidebar is part of the window, the page title bar is a plain strip, and buttons,
  fields, pills, tabs, the Jump-to box and the help panel all follow the same style.
- **Live page.** The stats tiles are larger cards and the six numbered steps are a run-sheet bar across the page.
- **Website.** The same colours, type and flat panels. Tabs and buttons are sentence case with larger tap areas, the
  main button on each card is the blue accent, and points are amber throughout. A first-time visitor now sees three
  plain steps on Home (find your card, join in from chat, watch your points land) that go to the right place; they
  disappear once a card is chosen.
- **What did not change.** Every page, button and setting is where it was, and nothing about OBS overlays or on-stream
  graphics changed: the new look applies to control pages only. The mock-up's combined Games, On screen and Crew
  screens are not built yet; those pages have the new look but their existing layout.
- The look lives in one file, `voyager-next.css`, loaded last on each control page, so it can be adjusted or removed
  without touching the pages.

## 2.59.0 (4 December 2026)

**Live: the Live panel and the Dashboard are now one page.**

The two tabs under **Live** are combined. Stream stats are at the top, then every control in the order a stream runs.

- **Stream stats.** Combined audience and the audience-over-time chart, Twitch / YouTube / Kick cards, a row of status
  tiles (this stream's time on air with points and tickets awarded so far, Streamer.bot, Dreadnought, Versus, community
  goal, Goal FX, website) and the Twitch chat figures.
- **1 · Connect.** Connect or disconnect chat, with links to connection settings and the system check.
- **2 · Start of stream.** Numbered in order: reset per-stream counters, read goals from OBS, scan tier groups, re-arm
  Goal FX, publish the website.
- **3 · Run the show.** Big moments (Dreadnought, Versus, quiz, crew surge), a new **Start a game** card with one button
  each for Battleship, Bounty Hunt, Prospect Run, Raffle and Doorframe (pressed = running, press again to stop; the
  Raffle's second press closes entries and draws), and Active giveaways.
- **4 · On screen.** Everything you can show or hide in OBS in one place: the on-screen moments (chips, ticker, HUD),
  Community panel, Squadron panel, live stats strip, ticket giveaway panel, and the leaderboard panel with recent
  activity.
- **5 · Celebrations & tests.** Goal FX celebrations, card preview, support alert and Versus ready alert tests.
- **6 · End of stream.** New buttons for the Stream awards (whole show, Stream MVP, Ticket Champion, stop), links to the
  points check and reporting, and the feed of what you pressed.
- A row of numbered buttons under the stats jumps to each step. The old Live address still opens the new page, so
  shortcuts and the app's start page keep working. Nothing about the overlays or OBS sources changed.

## 2.58.2 (4 December 2026)

**Website: recent promotions show the right rank.**

- The "Recent promotions" list on the website showed every promotion as "Promoted to Midshipman". The promotions
  themselves were recorded correctly (for example Sub-Lieutenant to Lieutenant); the website feed read the wrong
  field for the new rank and fell back to the lowest one. It now shows the rank each member was actually promoted to.
- Nothing about anyone's rank, points or card changed; only this list on the website was wrong.

## 2.58.1 (4 December 2026)

**Last stream's boards follow the 4 December correction.**

- The website's live board and the Stream awards points board now count a Dreadnought MVP win **once** per member,
  however many times the ledger shows it paid. The repeated payments from before the fix (already taken back from
  balances on 4 December) no longer inflate "points earned this stream" or the places.
- For the 3 December stream this changes the total shown from 21,859 points to 8,009: 283 Dreadnought MVP payments
  (14,150 points) become the 10 real wins (500 points). Streams from now on are unaffected, because the repeat can no
  longer happen.

## 2.58.0 (4 December 2026)

**The website shows each viewer this stream as it happens.**

- **This stream · you** (Home, once a viewer has found their card). Their place this stream, the Voyager points they
  have earned and the game tickets they have won, then a breakdown of where each came from: watch time, first words,
  each mission by name, daily muster, the Dreadnought victory and MVP, each game's MVP bonus, the Bridge Quiz, a crew
  surge, subs, gifted subs, bits and raids, and tickets from each game. Below it, their latest awards with the time,
  and a short notice when a new one lands while the page is open.
- **This stream, live** (Live tab). A running list of awards to everyone as they are made, and the top ten earners of
  the stream, with the viewer's own row marked.
- **How fresh it is.** Voyager follows the Points Ledger's file on this PC and publishes a small extra file
  (`live.json`) with the usual feed. While the stream is on air the site is refreshed about every 20 seconds, so an
  award normally shows within about a minute. It is not instant, and it only updates while Voyager is running.
- **What it shows and does not.** Earnings only: spending, membership purchases and the tier accounts are never
  published, and bits and subs show as the Voyager points they earned, never as money. Points with no label in the
  ledger show as "Stream activity". Game tickets count once the giveaway has accepted them.
- **Switches.** It follows the existing Public website settings: it appears only when Show viewer names, Points and
  Activity are all on. After the stream it stays up for six hours, marked "Last stream".
- Publishing now re-uses unchanged files, so the more frequent updates send only what changed.

## 2.57.0 (4 December 2026)

**Stream awards: an end-of-stream show.**

A new page, Games & events › **Stream awards**, with a button for each segment and one OBS source that plays them.

- **Stream MVP (points).** A leaderboard of the Voyager points each member earned this stream. The places are revealed
  from the bottom up with the numbers counting, then a drum roll with the names spinning, then the MVP bursts out under
  a crown with confetti. Points from taking part count (watch time, missions, muster, quiz, game bonuses, first words);
  points that came from subs, bits and gifted subs are left out unless you tick the setting; purchases never count.
- **Ticket Champion (game tickets).** Its own leaderboard and its own look: gold ticket stubs that flip in, and it rains
  tickets. It counts the giveaway tickets each member won through the games this stream (the Dreadnought, Battleship,
  Bounty Hunt, Prospect Run, the Bridge Quiz and raffles). Voyager starts keeping this tally from this version.
- **A winner for each game.** A card in the game's own colour with the award, the winner's name slammed in, their best
  stat and the runners-up: Fleet MVP (Dreadnought), Top Gunner (Battleship), Top Hunter (Bounty Hunt), Top Prospector
  (Prospect Run), Quiz Master (most correct answers), Arena Champion (most Versus wins) and Lucky Winners (the raffle's
  winning tickets, one by one).
- **Play the whole show** runs Stream MVP, Ticket Champion and every game that has a winner, one after another.
  **Stop** ends it. Each winner is also said in chat (can be switched off).
- **Practice with sample names** plays any of it with invented names and says nothing in chat.
- The page shows who is leading each one right now, so you know what a button will say before you press it.
- OBS: add one Browser source, 1920 × 1080, above your game and camera (the address is on the page and under Screen &
  overlays). It is invisible until you press a button.
- It only reads and shows: nothing is paid from here.

## 2.56.1 (4 December 2026)

**Website brought up to date with this week's changes.**

- **New this week** card on the website's How Voyager works page: call a raffle, hourly game calls and the queue, the
  Dreadnought's four stages, tickets for quiz rounds and game wins, 2-minute Versus battles, the new cameras, and the
  crew surge and community-goal rules.
- **Commands and descriptions corrected:** the Dreadnought (four stages; a viewer can call it), Battleship, Bounty Hunt,
  Prospect Run and the raffle (a viewer can call them), Call a game (the queue; a raffle runs alongside), Voyager
  Versus (up to 2 minutes), and the quiz (a ticket per answer, not 5 points).
- **Good to know:** who earns a community goal's reward, and how a crew surge starts and what it boosts.
- **Live tab:** while the Dreadnought is being fought, its card shows the stage and what it is doing.

## 2.56.0 (4 December 2026)

**Viewers can call a raffle, once every 60 minutes.**

- **Website:** a **Raffle** button joins the Call a game buttons on the Live tab, with its own 60-minute countdown.
- **Chat:** `!raffle` (or `!callraffle`) starts one when none is open. While a raffle is open, `!raffle` still means
  "give me a ticket", as before, alongside `!join`.
- **It runs beside the games.** A raffle is never queued behind a game and never holds one up, so a ten-minute raffle
  does not block Battleship, the Dreadnought and the rest.
- It is the same raffle as the one you start: ten minutes to enter, free tickets, up to 5 winners at 10 giveaway
  tickets each (Games & events › Raffle for the settings). It joins the on-screen "ready" cards, the 45-minute
  reminders and the Versus timer strip like the other callable games.
- Switch it off for viewers under Viewer requests › Viewer game calls (untick Raffle); you can still start one yourself.

## 2.55.1 (4 December 2026)

- **Voyager Versus: a match now lasts 2 minutes by default** (it was 30 seconds). The battle clock starts at 2:00 after
  the 10-second countdown; a match still ends early when a ship is destroyed. The shorter lengths (30, 45, 60, 75 and
  90 seconds) are still there under Versus › Rules › Round duration.

## 2.55.0 (4 December 2026)

**Cinematic cameras in every 3D game.**

One shared camera now drives Battleship, Bounty Hunt and Prospect Run, and the Dreadnought's own camera gains the same
moves. In all four the camera is never still: three slow, unrelated swings (round, up-and-down, in-and-out) keep it
drifting, and it always eases into a new framing rather than cutting.

- **Battleship:** sweeps in over the open sea while the battle is called; leans in towards every hit with a jolt; goes
  in close and low over the water when a ship sinks; rises for a sonar ping; circles the wreckage on a win and pulls
  up and away on a loss. The grid letters and shot call-outs follow the camera.
- **Bounty Hunt:** a slow wide orbit during the call; then it follows the search ring and closes in as the fix
  tightens; a nudge on every scanner pulse; right in on the capture, circling the target; a whip after one that escapes.
- **Prospect Run:** in on the rock while it is mined, a jolt and a step back when it cracks; wide and trailing for the
  jump; tight when pirates attack; a slow arrival at the station; a step back for the result. The scene is staged
  side-on, so its swings are kept small.
- **Dreadnought:** more drift (two swings layered), a few degrees of roll that grows with the tension, a lens that
  tightens for a stage card, a torpedo and the kill, and a slow sideways track while the result is on screen.
- No extra load: the camera is a few lines of arithmetic a frame and allocates nothing.
- Voyager Versus is unchanged (its arena is drawn flat-on by design).

## 2.54.1 (4 December 2026)

**Balances shown above lifetime points after the correction: fixed.**

- **What was wrong.** The lifetime points were right, and so were the real balances in the Points Ledger. Voyager was
  showing an old copy of the balances, read at 00:52 on 4 December, an hour before the correction. Voyager only saved
  its copy when somebody *earned* points; a balance that only went down (points spent or taken back) was held in memory
  and lost when the app restarted. Streamer.bot has been disconnected since, so nothing refreshed it.
- **Fixed.** A balance or tier that changes on its own is now saved. On start, if Voyager's last reading is older than
  the correction, the points taken back are taken off its copy too (once), so the pages agree until Streamer.bot is
  connected and a fresh reading replaces them.
- **Safeguard.** A corrected member's lifetime points can never show below their balance once the balance has been read
  again after the correction.

## 2.54.0 (4 December 2026)

**Dreadnought: four stages and a moving camera.**

- **Stages.** The fight now changes with every quarter of the hull. A card announces each stage on screen, the hull bar
  is marked at 75%, 50% and 25%, and the stage is shown under it and called out in chat.
  - **Stage 1, 100–75%, Approach:** as before. The main guns knock a few pilots out every 20 seconds.
  - **Stage 2, 75–50%, Fighter screen:** the Dreadnought launches its fighters. They strafe the fleet every 12 seconds;
    pilots they hit are out for 3 seconds.
  - **Stage 3, 50–25%, Bombing runs:** shields go up (as before) and bombers join, with a bombing run every 15 seconds;
    pilots caught are out for 4 seconds. The fighters keep coming.
  - **Stage 4, 25–0%, Last stand:** it is enraged (this was at 20%) and opens with a double barrage; the main guns fire
    twice as often and everything else keeps coming.
  - A stage is never left once reached, one big hit can pass through several, and a fleet of fewer than four is often
    missed, so one or two pilots are not kept out of the fight. Rewards, tickets and medals are unchanged.
  - Switch: Voyager Dreadnought › settings › **Four stages** (on by default). Off gives the old fight exactly.
- **On screen.** Red fighter wings and heavier orange bombers launch from the Dreadnought, loiter between it and the
  fleet, dive on the pilots they hit and fire; bombers drop ordnance.
- **Camera and framing.** The camera is no longer fixed. It starts low under the bow as the Dreadnought arrives, pushes
  in when a stage begins, swings to the fleet when it is strafed, bombed or shelled, closes in for a torpedo, sits
  tighter and restless for the last stand, stays on the hull for the kill and then pulls far back. It always eases
  between framings and drifts slowly the whole time.

## 2.53.1 (4 December 2026)

- **Ready reminders every 45 minutes** (it was 15). A game that is ready and has not been called is announced on
  stream when it becomes ready, then again every 45 minutes until someone calls it. Existing installs are moved from 15
  to 45 once; still editable under Viewer requests › Viewer game calls (0 = no reminders).
- Voyager Versus is unchanged: it keeps its 45-minute arena recharge.

## 2.53.0 (4 December 2026)

- **Each callable game can be called once every 60 minutes** (it was 45): Battleship, Bounty Hunt, Prospect Run, the
  Dreadnought and the Bridge Quiz, each on its own timer, from chat or the website. Existing installs are moved from 45
  to 60 once; a timer already running simply ends 15 minutes later. The website buttons, the on-screen countdown and
  ready cards, the Versus timer strip and the chat line all follow the new time. Still editable under Viewer requests ›
  Viewer game calls.
- Voyager Versus keeps its own 45-minute arena recharge.

## 2.52.0 (4 December 2026)

**Christmas goal overhaul: a flat 1,000 points to everyone who contributed, and no enhanced points.**

- **The long-term subscriber goal now pays 1,000 points** to each contributor when it is reached (it was 150). Set once
  on update for the running Christmas goal; you can still change it under Community goals.
- **The helper multiplier is removed.** A goal could multiply everything a helper earned during the run (the Christmas
  goal had ×1.5, paid when the run ends). It is gone from goals, the goal editor, the owed list and the website. On the
  4 December data it had built up 157,757 points for 66 members, partly on the repeated-MVP points; none of that will
  be paid.
- **Everyone who contributed is counted.** For a Twitch subscriber goal a contributor is now anyone who subscribed,
  renewed **or gifted subs** during the run, plus viewers credited by an import. Before, only people who subscribed or
  renewed themselves counted, so six gifters (188, 93, 66, 32, 5 and 5 gifted subs) would have been left out.
- **Once reached, it stays reached.** If Twitch's subscriber number dips below the target afterwards, the goal stays
  reached and the points stay owed.
- **Corrected points do not count as run points.** Points taken back by the MVP correction no longer count in the
  Christmas standings.
- **Auto-pay guard:** a community-goal reward goes to many members at once, so it is not counted against the
  everyone-per-day limit (the per-member limit still applies).
- Not changed: the supporter bonus in the standings (ranking only, it pays no points), the YouTube 1K goal, and the
  crew surge (×1.5 on gifted subs and bits for 3 minutes).

## 2.51.1 (4 December 2026)

- **Crew surge: each further hype train level adds one minute.** The surge starts at level 5 for 3 minutes; level 6
  adds a minute to the time left, level 7 another, and so on (before: each level restarted a full 3 minutes). If the
  surge has already run out when the next level is reached, it comes back for that one minute.
- The minutes added per level can be changed, or set to 0, under Screen & overlays › Moments settings.

## 2.51.0 (4 December 2026)

**Crew surge overhaul.**

- A crew surge now starts in only two ways: a Twitch **hype train reaching level 5** (anything above level 4), or
  **you starting one** from Live › Start a crew surge. Supports piling up no longer start one.
- It lasts a fixed **3 minutes**. Supports do not extend it. Each further hype train level (6, 7, …) gives a fresh
  3 minutes; pressing the Live button while one runs ends it.
- While it runs, **gifted subs and bits only** earn ×1.5: the extra half is listed on Missions › Points owed and paid
  with everything else. Subs, resubs, follows and raids earn no surge bonus.
- The on-screen chip shows "HYPE TRAIN LEVEL n" when a hype train started it, and the time left.
- Settings (Screen & overlays › Moments settings): hype trains on/off, the level, the minutes. Existing installs are
  moved once to 3 minutes, ×1.5 and level 5.
- Hype train events come from Streamer.bot (Twitch › Hype Train). If your Streamer.bot does not send them, the Moments
  settings page says so and the manual button still works.

## 2.50.0 (4 December 2026)

**Auto-pay guard: points cannot be paid out over and over.**

Three separate stops, so a single fault can no longer repeat a payment:

- **No repeats.** Auto-pay keeps its own record on disk of what it has paid (member, reason, size) for 21 days. A reward
  is paid no more often than Voyager has separate rewards on file under that exact reason, even after a restart and even
  if the books lose track of it. A refused repeat is marked paid and listed as "Repeat payments stopped".
- **Daily limits.** Auto-pay gives one member at most 2,500 points a day and everyone together at most 15,000 (both
  editable on Missions › Points owed › Points check; 0 = no limit). Anything over is held: it stays owed and is listed,
  and you can pay it by hand if it is right. Your busiest day on record was about 4,000 in total and 1,175 to one member.
- **Live check.** The points check now also runs every 5 minutes while you are live. If it finds a Voyager reward paid
  too often, it switches **Pay automatically** off straight away and shows why. It stays off until you tick it again.
- The guard covers auto-pay. **Pay all owed now** (paying by hand) is not limited by it.

## 2.49.0 (4 December 2026)

**Points check after each stream.**

- When a stream ends, Voyager reads the Points Ledger for that stream and sense-checks what every member was given
  against how long the stream ran, how many games were played and what Voyager itself owed. The result is on
  Missions › Points owed › **Points check**. It only reports: nothing is paid or removed from there.
- A stream is a run of watch-time points in the ledger; it counts as ended 30 minutes after the last one. Voyager has to
  be open at that time (or press **Check now** next time you open it; the last day and a half is covered).
- Faults (points that should not have been paid, with the amount):
  - a Voyager reward paid to the same member more often than it can happen in one stream;
  - a reward paid at a different size from the one Voyager has on file;
  - more game MVP bonuses than games were played (Battleship, Bounty Hunt, Prospect Run, Dreadnought);
  - more watch-time points than the stream was long.
- For review: a single unexplained movement of 500 points or more, a member earning more than 1,000 points in the
  stream (subs, bits, raids and purchases aside; you can change the figure), and a "first words" bonus paid twice.
- The card shows the stream's length, the games played, where the points came from, each finding, and who earned what.
- **Check now** runs it during a stream as well ("stream so far").
- Run against the copied ledger, it flags the repeated MVP bonus in every stream from 12 November onward.

## 2.48.3 (4 December 2026)

**Ranks and promotions follow the corrected points.**

- The one-click correction (Missions › Points owed › Repeated MVP bonus) now also adjusts ranks. Each member's rank is
  worked out again from their corrected lifetime points, and the table shows "rank now → rank after" for every member
  before you press the button.
- Promotions those members received during the fault (10 November onward) that they no longer hold are removed from the
  promotions list, so they stop showing on the website and in Moments. Genuine promotions, and anything from before the
  fault, stay. A promotion card or chat line still waiting for one of them is dropped.
- It is done quietly: no chat lines and no card pop-ups, and nobody is "promoted" a second time when they earn their way
  back. Their next genuine promotion is announced from the corrected rank.
- If the points were already corrected with 2.48.2, the button reads "Adjust ranks and promotions" and does just that;
  it does not need Streamer.bot for that step.
- Membership tiers bought with points are not changed.

## 2.48.2 (4 December 2026)

**One-click correction: take back the Dreadnought MVP points that auto-pay paid too many times.**

- **Where:** Missions & goals › Missions › Points owed, a new card called **Repeated MVP bonus**. It appears only if your Points Ledger shows repeated MVP payments.
- **What it shows:** each member affected, how many times they were paid and for how many MVP wins, how much that is over, their balance now, what will be removed and what they will have afterwards. The figures are read from the Points Ledger's own records at the moment you open the page.
- **One button, Remove the overpaid points.** Each removal is an ordinary audited Points Ledger adjustment with the reason "Correction: repeated Dreadnought MVP bonus", so it shows in Points history. Every member keeps one bonus for each MVP win.
- **Members who have already spent some of it** are taken to 0. The Points Ledger does not allow a negative balance, so the part already spent is shown but not removed and is not carried as a debt.
- **Lifetime points** (rank progression) come down by the full overpaid amount as well. Untick the box to leave lifetime points alone.
- **Safe to press again.** What has been taken back is recorded and is also recognised in the ledger, so nobody is corrected twice. If one removal fails (for example Streamer.bot drops out), the rest are reported and you can run it again.
- It needs Voyager connected to Streamer.bot. It does not undo tier upgrades bought with the extra points.

## 2.48.1 (4 December 2026)

**Fix: auto-pay was paying the Dreadnought MVP bonus again every 10 minutes.**

- **What went wrong.** When auto-pay paid a Dreadnought MVP's 50-point bonus, Voyager wrote "paid" in its books under the wrong name, so the bonus still looked owed and was paid again every 10 minutes for as long as Voyager was open and that fight was among the last ten. It affected only the Dreadnought MVP bonus. Missions, muster, victories, goals, surges and the new game MVP bonuses were recorded correctly and paid once.
- **Fixed.** A reward is now recorded under exactly the name it is looked up by, whatever that name looks like, and long reward names are no longer cut short when recorded.
- **Second lock.** Once this app has paid a reward it will not pay that reward again while it is running, even if the books could not be written. A reward that cannot be identified is refused rather than recorded under a wrong name.
- **On first start after updating**, the MVP bonuses that were already paid are marked as paid, so the fix does not pay each of them one more time.
- The reason shown in the Points Ledger for an MVP bonus now carries the date instead of "Invalid Date".
- The extra points already paid are still in those members' balances. Nothing is taken back automatically.

## 2.48.0 (3 December 2026)

**Called games queue up: they start one after another, never on top of each other.**

- **A queue instead of a refusal.** If a game is called while another game, a quiz round or a Versus battle is running, it now joins a queue and starts by itself about 20 seconds after the one before it finishes (time for the result card to clear). If several games are called at once, the first starts and the rest line up in the order they were called.
- **One place per game.** A game already in the queue cannot be queued again, and a game whose own 45-minute timer is still running does not queue. A game's timer starts when it actually starts, not when it was queued.
- **Chat is told** who queued what and where it stands: "⏳ NAME queued Bounty Hunt. It starts as soon as Battleship has finished."
- **Website:** while a game is running the buttons stay live and read "tap to queue"; a queued game shows QUEUED and its place.
- **Versus timer:** the badge shows what is up next ("UP NEXT: BOUNTY HUNT +2").
- **Versus too:** `!versus` can no longer call a battle while Battleship, Bounty Hunt, Prospect Run or a quiz round is running (it already could not during a Dreadnought fight).
- **Safety valves:** a queued game that cannot start is tried again for three minutes and then dropped with a word in chat; a call that has waited 45 minutes is dropped; the queue empties when the stream ends. **Clear the queue** is on the Viewer requests page.
- Ready and reminder announcements wait until the queue is empty.

## 2.47.0 (3 December 2026)

**Ready reminders every 15 minutes, ready games on the Versus timer, and a countdown on screen when a game is called too early.**

- **Reminders.** A game that is ready and has not been played is announced again every 15 minutes ("Reminder · still ready to call") until someone calls it or you start it yourself. Games that are due together share one card.
- **Versus timer.** The Next-battle timer source now also shows the callable games: a badge counts the games that are ready (or names the next one due and its time), and the bottom line takes turns between the Versus hint and each ready game with its command.
- **Called too early.** If someone types a game's command, for example `!battleship`, before its timer is up, that game's live countdown is shown on screen for 10 seconds, with who called it and the command to use at zero. One card a game; repeats within 20 seconds are ignored.
- **No overlapping.** Announcements are shown one at a time with a pause between them, never while a game, a quiz round or a Versus battle is running, and not for 20 seconds after one ends so they stay clear of its result card.
- **Settings** (Games & events › Viewer requests): Remind every (minutes), 0 turns reminders off; Seconds an announcement stays on screen applies to all three kinds of card.
- **In OBS:** the cards use the Viewer request alert source as before. The Versus timer keeps its address and size (640 × 240); refresh that source once after updating (right-click › Refresh, or restart OBS) so it loads the new page. After that it reloads itself when Voyager updates.

## 2.46.0 (3 December 2026)

**Bridge Quiz rounds that viewers can call, with a ticket for every correct answer; 10 tickets a win and 50 points for the MVP in every game.**

- **Quiz rounds.** A round asks 10 questions one after another (a few seconds between them). The first correct answer to each question wins **1 giveaway ticket** for the active ticketed giveaway, instead of Voyager points. Chat is told the question number (3/10) and, at the end, who topped the round.
- **Viewers can call a round** like the other games: `!quiz` in chat (or `!bridgequiz`), or the new Bridge Quiz button on the website's Call a game card. It has its own 45-minute timer and its own on-screen "ready" announcement. While a round is running, `!quiz` still repeats the current question.
- **You can start one too:** Chat engagement › Bridge Quiz › Start a round. Ask one question still works, and also pays a ticket. Tickets per answer, optional points per answer and questions per round are settings there.
- **Questions are never repeated**, so each round uses up 10. The shipped set has 227 questions; the page shows how many are left, and a round is shorter if fewer than 10 remain. Add your own questions to keep rounds going.
- **10 tickets a win.** Bounty Hunt and Battleship now pay every winning player 10 tickets (was 5), and Prospect Run pays 10 for Gold (was 8). Saved figures that you had changed yourself are left alone. The Dreadnought already paid 10.
- **50 Voyager points for the MVP.** The MVP of a won Bounty Hunt, Battleship or Prospect Run now also earns 50 Voyager points, as the Dreadnought's MVP already did. They appear under Missions › Points owed and are paid by auto-pay if it is on. The MVP's extra tickets are unchanged. Each game's page has the new setting.
- Tickets need a ticketed giveaway that is collecting, and Ticket Giveaway v1.5 in Streamer.bot, as before.

## 2.45.0 (3 December 2026)

**Each callable game now has its own 45-minute timer, shown on the website, and an on-screen announcement when a game is ready.**

- **A timer on every game.** Battleship, Bounty Hunt, Prospect Run and the Dreadnought each have their own 45-minute timer. Calling one starts only that game's timer; the others stay ready. (Before, one timer covered all four.) A call is still turned away while any game or a Versus battle is running.
- **Website:** the Call a game card on the Live tab now shows a button for each game with a live countdown, or READY, and the chat command underneath.
- **On-screen announcement:** when a game's timer reaches zero, a card appears on stream for 10 seconds naming the game and the command that calls it, for example "Battleship is ready · type !battleship in chat, or press Call a game on the Voyager website". When you go live with games ready, one card names them all. It waits for a running game to finish.
- **Where it shows:** on the **Viewer request alert** source (the same OBS source as request alerts; it works even with viewer requests switched off). If that source is not in your scene yet, add it from Sources, or use the address on the Viewer requests page.
- **Your controls** (Games & events › Viewer requests): Each game has its own timer (untick for the old single timer), Announce on screen when a game is ready, how long the card stays, Make every game ready now, and Show a test announcement.
- With separate timers, viewers can call up to four games in 45 minutes instead of one, each awarding tickets as usual. Untick a game, or untick Each game has its own timer, if that is more than you want.

## 2.44.0 (3 December 2026)

**Bounty Hunt is now 3D, and Prospect Run is sharper and has a real backdrop. Both are tuned for OBS the same way as Battleship.**

- **Bounty Hunt** has moved from a flat map to a 3D sector: Voyager's own fighters (the Versus ships, with their hull surface maps) fly the search ring through an asteroid belt in front of a gas giant and star field. The ring, its radar sweep and the scanner pulses glow on a disc that closes on the target; wingmen fly their own orbit; hunters leave engine trails. On capture the target ship is revealed in a burst of sparks and bracketed; on escape it streaks away.
- **Prospect Run** is now drawn at 1080p (it was 720p stretched up), in front of the same star field and gas giant, and the asteroid and its fragments have a fine surface grain.
- **Dreadnought** is unchanged: it already had 4K surface maps, shadows, its own quality settings and its own frame-rate governor.
- **Built not to stutter in OBS**, as in Battleship: everything is prepared when the source loads; nothing is drawn while no game is on screen (Prospect Run used to keep drawing behind the game stage); and the picture resolution lowers itself (1080p, 900p, 720p) if frames start arriving late, whether OBS runs the source at 30 or 60 frames a second. All forty hunters in a Bounty Hunt are drawn as one model, so a full lobby costs about the same as one ship.
- **Nothing to change in OBS:** same sources, same addresses, same sizes. Add `?quality=high`, `medium` or `low` to an address to pin the resolution; `?flat=1` on Bounty Hunt brings back the flat map, which is also used automatically if a PC cannot draw 3D.
- No outside textures or models: Bounty Hunt and Prospect Run use Voyager's existing star field, planet and hull maps (2K), and the rocks are generated by code.

## 2.43.0 (3 December 2026)

**Battleship is now 3D: a moving sea, steel ships, fire, smoke and shell splashes.**

- **The sea** is a wave simulation that reflects the sky and the sun, with foam on the crests and around the hulls. The grid, misses, hits, sunk squares and sonar contacts are drawn on the water and move with it.
- **Ships** are 3D models with plated steel, a waterline and rust, and they ride the swell. A sunk ship surfaces where it was hit, lists and burns; at the end the ships that got away are shown too. Each fleet size has its own model.
- **Shots:** a tracer comes in, then a hit explodes and keeps burning, and a miss throws up a column of spray. Air strikes arrive as a row of bombs; a sonar ping sweeps a green ring across the board.
- **Built not to stutter in OBS.** Everything is prepared when the source loads, never in the middle of a battle; nothing is drawn while no battle is on screen, so it costs your graphics card nothing between games; and if frames start arriving late the picture resolution lowers itself (1080p, then 900p, then 720p) and stays there for that session. This works whether OBS runs the source at 30 or 60 frames a second.
- **Nothing to change in OBS:** same source, same address, same size. The HUD, splash, result card and stage takeover are unchanged. To pin the resolution add `?quality=high`, `medium` or `low` to the address; `?flat=1` brings back the earlier flat board. If a PC cannot draw 3D, the flat board is used automatically.
- Every surface is generated by Voyager's own code. No outside textures or models are bundled.

## 2.42.0 (2 December 2026)

**Viewers can call and start a game themselves, from chat or the website. One game every 45 minutes.**

- **Chat commands, like `!versus`:** `!battleship`, `!bountyhunt` (or `!bounty`), `!prospect` and `!boss` (the Dreadnought). The first viewer to call starts the game for everyone and chat is told who called it.
- **Website buttons:** a new **Call a game** card on the Live tab has a button for each game. It shows when the next call is possible and what was called last. The viewer needs to have picked their crew card.
- **One shared timer:** after a viewer-called game, nobody can call another (any game, chat or website) for 45 minutes. A call is also turned away while any game or a Versus battle is running, and while the stream is not live.
- **Your controls** are on Games & events › Viewer requests: on/off, chat and website separately, the minutes, which games can be called, and **Let the next call through now**. Games you start yourself never use the timer and are never held back by it.
- A game that is switched off on its own page cannot be called and its button is hidden.
- Viewer-called games are real games (not practice), so they award tickets as usual when a ticketed giveaway is collecting.

## 2.41.1 (20 November 2026)

**Battleship is now one of the website request buttons.**

- Viewers can ask for **Battleship** from the website's request buttons, next to Bridge Quiz, Dreadnought, Frenzy, Marbles, Voyager Versus and Prospect Run. It is added to your saved list once; switch it off or remove it under Viewer requests like any other.
- If Battleship itself is switched off, its request button is hidden.

## 2.41.0 (20 November 2026)

**YouTube subscriber goal: a goal bar that follows your YouTube subscriber number, and rewards your YouTube crew at 1,000.**

- **A new goal, "YouTube 1K", has been added for you** under Missions & goals › Community goals: target 1,000 YouTube subscribers, reward 15 giveaway tickets and 1,000 Voyager points. Change or remove it there.
- **It shows wherever the Sub Goal shows:** as a second bar on the compact goal bar panel, on the Christmas goal panel, on the Community goals panels and on the website.
- **Where the number comes from.** Streamer.bot cannot read a YouTube subscriber count, so Voyager asks YouTube itself every 5 minutes. That needs your channel name and a free YouTube Data API key, entered once on the Community goals page (steps are on the page; the key stays on this PC and is never shown again or uploaded). Without a key you can type the number in by hand.
- **Who is rewarded.** YouTube does not tell anyone who a channel's subscribers are. So the reward goes to every YouTube account Voyager knows: everyone who has chatted on your YouTube stream. The list is fixed the moment the goal is reached.
- **When it is reached:** chat is told, the tickets are queued straight away (they need a ticketed giveaway that is collecting, and Ticket Giveaway v1.5), and the points appear under Missions › Points owed, where auto-pay pays them if it is on. The goal stays reached even if the number dips afterwards. If no giveaway was collecting, **Give the tickets again** on the goal sends them later.
- The YouTube goal counts with or without a goal run, has no deadline unless you give it one, and its goals can now be saved without starting a run (**Save goals**).

## 2.40.0 (19 November 2026)

**New game: Battleship. Chat calls squares to find and sink a hidden enemy fleet.**

- **Games & events › Battleship.** Only you can start it. An enemy fleet is hidden on a grid, with letters across the top and numbers down the side, exactly like the board game. Chat has four minutes to find and sink every ship.
- **Three ways to help**, the same shape as the Dreadnought:
  - **Free:** `!fire B5` shoots square B5 (typing just `B5` works too; `!shot` and `!shoot` also work). One shot per person every 6 seconds. A square that has already been shot costs nothing, so nobody loses a turn to a repeat.
  - **Cheers:** Bits and Super Chats of 100 or more ping the sonar. One hidden ship square is marked as a **contact** for every 100, up to 3 a cheer. A contact is a clue, not a hit: someone still has to shoot it.
  - **Gift subs:** each gifted sub calls an **air strike** on a random unshot square, up to 5 a gift.
- **The board grows with the crew** that signs on in the 30 seconds before the battle: 6 × 6 with 3 ships for up to 3 players, 8 × 8 with 4 ships for up to 11, and 10 × 10 with 5 ships beyond that. Chat is told the grid size when the battle opens.
- **Tickets:** when the whole fleet is sunk, every player who fired at least one shot gets 5 tickets for the active ticketed giveaway and the **MVP 2 more** (both adjustable). If time runs out nobody is paid, and the board shows where the surviving ships were hiding.
- **Paying never earns more tickets.** Cheering or gifting alone earns none, an air strike never lands the final hit, and by default the MVP is the player with the most hits from their own shots (there is a switch if you want air-strike hits to count).
- **On screen, in the Dreadnought's style** (OBS Browser source, 1920 × 1080, `/control/Voyager_Battleship_Overlay.html`): the splash with a countdown to join, the grid with splashes for misses, explosions for hits and the hull drawn in when a ship is sunk, pulsing sonar contacts, air strikes flying in, who shot what, the enemy fleet roster, the gun-crew panel with the top five and an MVP tag, feed, legend, banners and the result card. `?preview=1` plays a sample battle.
- **Game stage:** Battleship takes over the stage like the Dreadnought, Prospect Run and Bounty Hunt (splash, your scene moving to the corner, panels, the leaderboard panel top-left, the MVP celebration). There is a switch and a 60-second test showing on Dreadnought › Stage takeover. Its own OBS source steps aside while the stage shows it.
- **Medals:** Gunner (hits), Ship Sinker (sinking shots), one secret, and Battleship MVPs count toward Dead Reckoning. **Missions:** join Battleship battles, hit enemy ships.
- **Website:** a Battleship card on the Live tab while a battle is on (ships sunk and the result, never where the ships are), a Home tile, and `!fire B5` in the command list.
- Practice battle, call it off, on/off switch, recent battles and the ticket-grant status are on the Battleship page. A battle cannot start while a Dreadnought fight, a Prospect Run or a Bounty Hunt is under way, and those cannot start during a battle.
- Not yet run with real chat, cheers or gifted subs: do a practice battle first. The member manual PDF has not been updated.

## 2.39.0 (18 November 2026)

**A leaderboard panel top-left for Prospect Run and Bounty Hunt, like the Dreadnought's.**

- While the stage shows a Prospect Run or a Bounty Hunt, the **top-left column** is now a live leaderboard panel in the same style as the Dreadnought damage HUD:
  - the game and what is happening now (for example "Position fix 62% · 2:14 left", or "Pirate hull 7 / 15 · 0:32 left");
  - a progress bar for the current objective (position fix; rock broken, pirate hull or votes to sell);
  - the top eight players with a bar each and their count (`!track` counts for Bounty Hunt, commands that counted for Prospect Run), with the **MVP** tag on the leader.
- It appears by itself in the top-left column for these two games, whatever panel you chose there for the Dreadnought. If the HUD is also in your bottom stack, it shows the game there too.
- The Dreadnought damage HUD is unchanged; when the Dreadnought is called it takes the HUD back.
- The small crew panel inside each game's own display (top five and MVP) is still there.

## 2.38.2 (18 November 2026)

**A clear warning when your scene cannot move into the stage corner.**

- Moving your scene (the GAME group) into the bottom-right corner is done by Streamer.bot, through the "Voyager - Dreadnought Stage" action. When Voyager is not connected to Streamer.bot the stage still appears, but your scene stays full-size behind it, so the corner window shows a cropped piece of it. That is what happened on 18 November: the stage card's last cue read "failed: Voyager is not connected to Streamer.bot".
- The stage test buttons (Dreadnought, Versus, Prospect Run, Bounty Hunt) now say this in red straight away, with what to do: start Streamer.bot, wait for the Streamer.bot light to turn green, show the stage again. The same warning appears if the scene or game source is not named, or the action is missing or disabled.
- Starting a Prospect Run or a Bounty Hunt while Streamer.bot is disconnected now warns that chat commands will not be heard, the scene will not move and no tickets can be given.

## 2.38.1 (18 November 2026)

**Fix: Prospect Run and Bounty Hunt on the stage now leave your scene visible in the corner.**

- **What went wrong.** In your OBS scene the games' own sources ("Voyager - Prospect" and "Voyager - Bounty") sit above the stage source and are full-screen with a solid background. In 2.38.0 they were meant to hide themselves while the stage showed the game, but that rule lived inside the overlay page, and OBS was still running the copy it had cached before the update. So the game's own source stayed on top and covered the whole stage, including the picture-in-picture corner where your scene had been moved.
- **Fix.** Voyager itself now decides: while the stage is showing a game, it sends that game only to the copy inside the stage and nothing to the game's own source. That works whatever copy of the page OBS has cached and wherever the source sits in the scene, so your game group (with the camera inside it) is visible in the bottom-right corner exactly as with the Dreadnought.
- Both game overlays now also reload themselves after a Voyager update, like the stage page does, so OBS does not keep an old copy.
- The Dreadnought and Versus stage were not changed by 2.38.0 or by this fix.
- With the takeover switched off for a game (Dreadnought › Stage takeover), that game plays full-screen on its own source as before.

## 2.38.0 (18 November 2026)

**Prospect Run and Bounty Hunt now play on the game stage, the same takeover as the Dreadnought.**

- When you start a Prospect Run or a Bounty Hunt and the **game stage** source is in OBS (the one the Dreadnought and Versus already use), the same sequence plays:
  1. **Splash:** the title slams in over your stream ("Contract posted · Prospect Run" with `!mine !fire !sell`, or "Wanted" with the target's name and `!track`).
  2. **Transition:** your own scene shrinks into the picture-in-picture corner (the same Streamer.bot cue and timing as the Dreadnought) while the panels you chose arrive around the edge.
  3. **The game** plays in the main frame with its lobby card, live display and result card.
  4. **MVP celebration:** after the result card, the MVP gets the full-screen celebration with their name, what they did and their bonus giveaway tickets, for the same number of seconds as the Dreadnought MVP.
  5. The stage leaves and your scene returns to full size.
- It uses the layout you already set for the Dreadnought stage: the same slots, bottom stack, picture-in-picture corner, splash length, animation speed and MVP seconds. Nothing new to add in OBS or Streamer.bot if the stage already works for the Dreadnought.
- **Switches:** Dreadnought › Stage takeover has "Take over the screen for a Prospect Run" and "…for a Bounty Hunt" (both on by default), and a 60-second test showing for each.
- **No doubles:** while the stage shows a game, that game's own OBS source steps aside by itself, so you can keep both in your scenes. With the takeover switched off (or no stage source), the games play on their own sources as before.
- If the Dreadnought is called during one of these games, the Dreadnought takes the stage.
- Checked with practice runs on a test copy; not yet run in your OBS with real chat.

## 2.37.0 (18 November 2026)

**Bounty Hunt, and Prospect Run restyled to match the Dreadnought. Both now name an MVP.**

- **New game: Bounty Hunt** (Games & events › Bounty Hunt). Only you can start it. A wanted ship is hiding in a sector and chat has four minutes to close a search ring onto it before it jumps away. Three ways to help, the same shape as the Dreadnought:
  - **Free:** `!track` (or `!hunt`) joins the hunt and tightens the ring, once every 8 seconds per person.
  - **Cheers:** Bits and Super Chats of 100 or more fire a scanner pulse that tightens the ring faster, capped per cheer.
  - **Gift subs:** each gifted sub launches a wingman that keeps tightening the ring until the hunt ends.
- **Tickets:** on a capture, every hunter who typed `!track` at least once gets 5 tickets for the active ticketed giveaway, and the **MVP 2 more** (both adjustable). If the target jumps, nobody is paid. Cheers and gifts help the whole crew but do not earn tickets by themselves, cannot land the final fix, and by default do not count toward MVP (the MVP is the hunter with the most `!track` counts; there is a switch if you want paid help to count).
- **The hunt scales itself:** the ring needs 10 fixes plus 8 for every hunter.
- **On screen, in the Dreadnought's style** (one OBS Browser source, 1920 × 1080, `/control/Voyager_Bounty_Overlay.html`): a wanted splash with a countdown to join, the target's nameplate with a position-fix bar, the clock, a hunters panel with the top five and an MVP tag, the feed, the three-way command legend, banners for scanner pulses and wingmen, the capture with lock-on brackets and a flash, and a result card that names the MVP. `?preview=1` plays a sample hunt.
- **Prospect Run restyled to match.** The contract card is now a Dreadnought-style splash with a countdown; the phase has a nameplate and an objective bar (rock broken, pirate hull, votes to sell); there is a clock, a crew panel with the top five and an MVP tag, a feed, a legend that lights the current command, banners (Rock cracked, Interdicted, Pirate destroyed, Sold) and a result card with the MVP. The 3D scene and the mining, hauling and selling gauges are unchanged.
- **Prospect Run MVP:** the crew member with the most commands that counted gets 2 extra tickets (new setting; 0 turns it off). Prospect Run is still free-only.
- **Medals:** Bounty Hunter (captures helped), Dead Reckoning (MVP of a Bounty Hunt or a Prospect Run) and one secret. **Missions:** join Bounty Hunts, help capture a bounty.
- **Website:** a Bounty Hunt card on the Live tab while a hunt is on, a Home tile, and `!track` in the command list.
- Practice hunt, call it off, on/off switch, recent hunts and the ticket-grant status are on the Bounty Hunt page. A hunt cannot be started while a Dreadnought fight or a Prospect Run is under way.
- Not yet run with real chat, cheers or gifted subs: do a practice hunt first. The member manual PDF has not been updated for this release.

## 2.36.0 (18 November 2026)

**Update any member's lifetime points.**

- **Ranks › Update lifetime points** (button at the top of the Ranks page, or **Update** beside a name in the roster). Find anyone in the points list by typing two or more letters of their name: the search covers every member on Twitch, YouTube and Kick, including members beyond the first 1,000 in the roster and members with no lifetime points yet.
- **Three ways to change the total:** *Set the total to*, *Add*, or *Take off*. Before you save, the page shows the old total, the new total and the naval rank it gives. After saving it confirms the rank and all-time place.
- Points the member earns afterwards keep adding on top of the figure you set. **Only lifetime points change: the member's balance to spend is not touched.**
- Everyone you have changed is listed under **Set by you**, with **Undo** to put them back on their counted lifetime points. Up to 5,000 members can be set by hand (was 200).
- This builds on the corrections added in 2.32.0; corrections you already made are kept.
- The membership card on stream and the website follow within a couple of minutes.

## 2.35.2 (18 November 2026)

**A sub or resub keeps the member's higher Voyager tier.**

- **Cause.** A Twitch Tier 2 sub or resub always ran SILVER FAST TRACK, and Tier 3 always ran GOLD FAST TRACK. Each ends by buying that membership, which removes the member from every other tier group. A Gold or Platinum member who resubscribed at Tier 2 was moved down to Silver; a Platinum member who resubscribed at Tier 3 was moved down to Gold.
- **Fix.** Both fast tracks now check first: Silver fast track stops if the member is already Gold or Platinum, Gold fast track stops if the member is already Platinum. Stopping also skips the fast-track credit, purchase, bucket transfer, "has purchased" chat line and upgrade animation. Normal sub and resub points, the Fleet alert and the membership card are unchanged. Members in the same or a lower tier are fast-tracked exactly as before.
- **This needs one import in Streamer.bot:** `Voyager_Fast_Track_Keep_Tier_Update.sb` (replaces only SILVER FAST TRACK and GOLD FAST TRACK). Steps, a by-hand alternative and a test are in `FAST_TRACK_KEEP_TIER_SETUP.html` (Help › Keep the higher tier on a resub). Updating the desktop app alone does not change Streamer.bot.
- Members already moved down are not put back automatically: use Voyager Points › Member controls.
- `Voyager_Points_Tracking_Update.sb` carries the same check, so a fresh install has it too.

## 2.35.1 (18 November 2026)

**Lifetime points now include what a member held before tracking started, and no longer fall when points are spent.**

- **What was wrong.** Lifetime points were taken as the larger of two numbers: the points the Points Ledger has counted in since it started, and the current balance. For anyone who already had points when the ledger started, that meant lifetime was just their balance: points they had since spent were missing, and spending more would have lowered their lifetime points and could have lowered their rank.
- **Now:** lifetime points = the balance the member held when the Points Ledger started counting + every point counted in since. The opening balance is already recorded by the ledger in Streamer.bot; Voyager now reads it. Spending never lowers the total. Members with no recorded opening balance keep the old rule (never less than their balance).
- Members who have spent points since tracking started will see their lifetime points rise, and some will move up a rank. The first reading records those ranks **quietly**: no burst of promotion lines in chat or card pop-ups.
- Points spent *before* the ledger started were never recorded anywhere and cannot be recovered. Use **Ranks › Correct** to set a member's lifetime points by hand where you know the figure.
- Corrections already made on the Ranks page are kept as they are.

## 2.35.0 (18 November 2026)

**Lifetime points and balance shown separately on the points leaderboards.**

- **Two numbers, clearly labelled.** *Lifetime points* are everything a member has ever earned; they set the naval rank and never go down when points are spent. *Balance* is what the member has left to spend. The leaderboards used to show only the balance next to a rank earned on lifetime points, which is why a high rank could sit beside a small number.
- **Website:** the Voyager points leaderboard is now ranked by lifetime points, with each member's balance underneath and a short explanation below the list. The Ranks top officers list shows the balance for the leaders too, and "your card" on the Home tab shows Balance beside Lifetime points when the Activity section is published.
- **OBS Voyager points leaders panel** (and the same panel on the Dreadnought stage): ranked by lifetime points, with `BAL` and the balance under each number. The column header reads LIFETIME · BALANCE. Lifetime comes from Voyager on this PC; if that is not available the panel falls back to the balance-only list as before.
- **Voyager app:** the Voyager points list on the Command Center Leaderboards page shows lifetime and balance the same way.
- **Rank progression** was already worked out from lifetime points (with any correction made on the Ranks page) and that is unchanged; nothing uses the balance for ranks. An account whose lifetime figure is inflated by test points still needs its correction on the Ranks page.
- Balances are only sent for members who can appear on a ten-row board; everyone else's stay on this PC.
- Fixed: the leaderboard panel preview with sample names stopped with an error.

## 2.34.1 (18 November 2026)

**Raffle: the command is now `!join`.**

- While a raffle is open, viewers type **`!join`** to get their ticket. The opening ticket, the panel, the chat announcements, the control page and the website all say `!join`. `!raffle` and `!joinraffle` still work, so nobody who types the old word is left out.
- `!join` only enters the raffle while one is open; at any other time it does nothing for the raffle.
- `!join` is also how chat boards a Dreadnought. If a raffle is open while a Dreadnought lobby is open, one `!join` does both: the viewer boards the fleet and gets a raffle ticket.

## 2.34.0 (18 November 2026)

**Raffle: ten minutes to join, a random ticket each, up to five winners.**

- New **Raffle** page under Games & events. Press **Start a raffle** and it opens for 10 minutes (1 to 60 in settings). Only you can start one. Viewers type `!raffle` (or `!joinraffle`) on Twitch, YouTube or Kick and get **one ticket with a random four-digit number**. Entry is free and everyone gets exactly one ticket; subs, gifts, Bits and points change nothing.
- **Entries are confirmed twice:** a "you are in" ticket stub with the viewer's name and number slides onto the screen, and chat gets the numbers a few names per line every 8 seconds (so a busy chat is not flooded). Typing `!raffle` again repeats your number rather than giving a second ticket. Chat confirmations can be turned off.
- **On-screen animations** (one OBS Browser source, 1920 × 1080, `/control/Voyager_Raffle_Overlay.html`): a gold ticket swings in with confetti when the raffle opens, entry stubs stack bottom-left, a countdown appears for the last 10 seconds, then each winning ticket is drawn digit by digit on a number drum before the name bursts out, and a winners board closes the raffle.
- **Raffle panel** (a second OBS Browser source, 460 × 640, `/control/Voyager_Raffle_Panel.html`), in the style of the Bridge Quiz panel: time left to join with a progress bar, how many tickets are in the draw, the newest tickets, then the winners. It shows itself when a raffle starts and leaves 30 seconds after it ends.
- **Up to 5 winners, 10 giveaway tickets each** (both adjustable; 1 to 5 winners, 0 to 100 tickets). Nobody can win twice in one raffle; with fewer entries than winners, everyone who entered wins. The tickets go to the **active ticketed giveaway** the same way Dreadnought victories pay, so that needs a collecting ticketed giveaway and Voyager - Ticket Giveaway v1.5 in Streamer.bot. Set the prize to 0 to raffle something you hand out yourself.
- The page has **Close entries and draw now**, **Call it off** (nobody wins, nothing is paid), a **Raffle on / off** switch, the live list of entries, the ticket-grant status and a log of recent raffles. Chat is told at the opening, at 5 minutes and 1 minute left, at the close, and the winners are always announced.
- **Website:** the Live tab shows the open raffle with its countdown and entry count, then the winners; `!raffle` is in the command list.
- The draw uses the PC's secure random number generator. Not yet run with real chat: do one test raffle off stream first.

## 2.33.1 (18 November 2026)

**Prospect Run: an on/off switch.**

- The Prospect Run page now has a **Game on / Game off** switch in the header, next to Start a run. One click, no Save. While it is off the game cannot be started, `!mine`, `!fire` and `!sell` do nothing, the overlay stays hidden and Prospect Run disappears from the list viewers can request on the website. Switching it off during a run calls the run off and pays nothing. (It replaces the tick box that was under Settings.)

## 2.33.0 (18 November 2026)

**Prospect Run: a mining and hauling crew game that pays giveaway tickets. Website and member manual brought up to date.**

- **Prospect Run** (new tab under Games & events). You press **Start a run**; a contract card appears and anyone who types a command during the run is on the crew. Three phases, one command each:
  - **Mine · `!mine`** keeps that viewer's laser on the rock for 10 seconds, and the charge cools by itself. About half the miners at a time holds it in the green window until the rock breaks; everyone at once overcharges it and ore is lost.
  - **Haul · `!fire`** the jump drive spools, then a pirate pulls the freighter out of the jump. Every hit counts; the longer the pirate lives, the more cargo is shot loose.
  - **Sell · `!sell`** the price swings; the cargo sells the moment half the crew (20 at most) has typed it.
- **Tickets.** Cargo delivered × sale price is the haul score. Everyone who flew gets the same tickets for the active ticketed giveaway: **8 for Gold, 5 for Silver, 3 for Bronze, 1 if the cargo is lost** (all settings). Tickets go out the way Dreadnought victory tickets do, so it needs Ticket Giveaway v1.5 in Streamer.bot and a ticketed giveaway that is collecting. Cheers and gifted subs do nothing in this game.
- **On stream.** A new OBS source, `Voyager_Prospect_Overlay.html` (1920 × 1080; address on the Prospect Run page and in Screen & overlays). It uses your Fleet Alerts ships: the tender hauls, lancers mine, fighters escort, a raider attacks. Invisible until a run starts.
- **Practice run** button: plays the whole thing with nothing paid or counted. A cooldown (2 minutes by default) stops back-to-back runs, and each person's command counts once every 6 seconds so chat stays inside the platforms' limits.
- **Medals:** Rock Breaker, Gun Runner and Long Hauler (Bronze to Legend) and the secret Not a Scratch. **Missions:** three new types (fly runs, fly a Gold haul, help crack the rock). **Viewer requests:** Prospect Run is added to the list viewers can ask for.
- **Website.** The Live tab shows a run while it is on, with the command for the current phase, and Home gets a tile. The Commands page gains Prospect Run and Star Citizen intel (`!news !patch !sales !deals !events`), and the Dreadnought entry now says victories pay tickets.
- **Member manual** revised 18 November (26 pages): a new Prospect Run page, Dreadnought rewards as tickets, 35 medals, tickets from playing, and the website's requests, notifications, SC Intel and ticket-holder list. The manual's sources are now kept in the repository (`tools/manual`).
- **In-app guide** lists Prospect Run, Doorframe, Viewer requests, SC Intel and the Ranks correction.

## 2.32.0 (17 November 2026)

**Members' cards update on the website straight away, and lifetime points can be corrected.**

- **Faster card updates.** Members' cards for the website are now rebuilt every 2 minutes (was 10), and the feed tells the website the moment a card changed, so it reloads the cards at once instead of waiting up to five more minutes. A card that is already open on someone's phone now redraws with the new numbers; before, it stayed as first drawn until the page was reopened.
- **Correct a member's lifetime points** (Ranks › Correct beside a name). Lifetime points are everything that ever reached an account, so points given by mistake or for testing still counted after they were taken back — which is how an account with a small balance could hold Admiral of the Fleet. Set what the lifetime total should be (one click to use the current balance); points earned afterwards add on top, and promotions carry on from the corrected rank. **0** leaves the account out of the ranks and the all-time board. Corrections are listed with Undo. The card on stream, the Ranks page, the website's ranks and the member's card all follow.

## 2.31.0 (17 November 2026)

**SC Intel: up-to-date news, patch notes, what is playable now, and a section for each active event.**

- **Why the news was weeks old, and the fix.** SC Intel read the Star Citizen Wiki API, whose Comm-Link list runs days to weeks behind RSI and skips some posts (its newest was 2 November; patch notes were missing). News is now read from **RSI's own Comm-Link page first**, merged with the wiki list as back-up and ordered by Comm-Link number. Each source shows its own status on the SC Intel page.
- **Patch notes.** A new Patch notes list: LIVE notes from RSI's Patch Notes page, PTU and Evocati notes from the Spectrum patch-notes forum, each linking to the full notes.
- **Playable now.** The current LIVE build and, while one is ahead of LIVE, the PTU build — version, build number, wave and when it landed. If a source gets a version wrong you can type the right one under Settings.
- **New chat command `!patch`** (also `!patchnotes`, `!version`, `!ptu`): the LIVE and PTU versions with a link to the notes.
- **Event sections.** An event that is on gets its own section at the top of the website's SC Intel tab, and a tile on the Home tab. **IAE 2956** (13–27 November, free to play) is built in with the manufacturer of the day, what is next, the full schedule and the latest IAE posts. Other events (Invictus, CitizenCon, Luminalia, Pirate Week, Alien Week, Free Fly and more) get a section when a Comm-Link from the last ten days names them, and so do the Event / Free Fly rows in your own list.
- **Refreshed every day, even when you are not streaming.** The website now keeps its own copy and re-reads the sources every six hours, whether or not Voyager is open on your PC; while Voyager runs it also refreshes every 20 minutes. The page shows whichever copy is newer. (Ships in the store, your deals and your own events still come from your PC.)

## 2.30.0 (17 November 2026)

**Viewer requests: each option once per stream, one-click switches, an animated alert and a log.**

- **Each option once per person per stream.** A viewer can now ask for Bridge Quiz *and* the Dreadnought *and* Marbles in the same stream — once each — instead of one request in total. The website shows "✓ sent" (or "✓ granted") on the ones they have asked for and leaves the rest open. Still one per option per card name and per device, and only names on your crew list.
- **Switch options on and off with one click.** Viewer requests now opens with a row of switches — Bridge Quiz, Dreadnought, Frenzy, Marbles, Voyager Versus and any you add — with how many are asking for each. Click to turn one off or on straight away, no Save; the website follows within a minute and a request for something switched off is turned away.
- **New on-screen animation.** A paper plane flies in across the screen on a dotted trail, bursts into gold sparks at the top and the request card pops out of the burst: who asked, what for, and a badge with how many are asking. Same OBS source and address as before (1920 × 1080) — nothing to change in OBS.
- **Alerts for you.** As well as the chat line, a gold pop-up now appears at the top right of whatever Voyager page you are on (click it to open Viewer requests), with a chime; if the Voyager window is hidden you get a Windows notification. The overlay plays the same chime (tick "Control audio via OBS" on the source to hear it on stream). Two new switches under Settings: **Alert me inside Voyager** and **Play a chime**.
- **A log of every request.** A new Log card lists every request across streams — when, who, what, and whether it was granted, dismissed, cleared or left waiting — with a filter and **Save as spreadsheet (.csv)**. The newest 2,000 are kept on this PC; test alerts are not logged. "Clear this stream's requests" now empties the queue (everyone can ask again) but keeps the entries in the log.

## 2.29.0 (17 November 2026)

**Ticketed giveaways on the website: who has entered, their tickets and the time bar.**

- **Ticket holders on the Live tab.** While a ticketed giveaway is running, its card on voyagercommand.com now lists everyone who has entered with their ticket count, ranked, with the same time bar you see on the Ticket Giveaway page: how far each viewer is toward their next ticket and how long is left. A green dot and bar mean time is being credited right now; grey means they are entered but not currently watching.
- **The bars move.** The website is updated about once a minute, so in between the bars run on the viewer's own clock and roll over into a new ticket (the number pops) when the ten minutes are up; the next update corrects any drift. Bars pause when the stream is offline or the giveaway is paused, and show final counts once it closes.
- **Find yourself.** A search box filters by name; tapping your name pins it to the top as YOU on that device. The top 10 show by default with "Show all".
- **Your switch.** Public website › What to show › **Ticket holders** (on by default; needs Show viewer names). Only display name, platform, tickets and progress toward the next ticket are published — never account ids, logins or total watch time. Excluded accounts are left out. This replaces the earlier rule that ticket balances are never shown on the website; membership cards still do not show them.

## 2.28.0 (17 November 2026)

- **Dreadnought victories pay giveaway tickets.** Every pilot who fought now earns **10 tickets for the active ticketed giveaway** instead of Voyager points, and the MVP earns **50 Voyager points and 10 more tickets**. Your saved settings are moved to these values once; all four amounts are on Dreadnought › The fight (victory tickets, MVP extra tickets, MVP points, and victory points, now 0).
- Tickets are added by the "Voyager - Ticket Giveaway" action, which needs updating to **v1.5** (Settings & Streamer.bot › install hub): it gains a "grant" operation that adds tickets to several accounts at once and audits each one. Tickets go to the giveaway that is collecting entries when the Dreadnought is destroyed. With no ticketed giveaway running, or after its first draw, no tickets are given; the Dreadnought page shows what happened to the last grant. Pilots on a platform not enabled for the giveaway, blocked accounts, and pilots without an account id are skipped.
- The stage result line, the chat announcement and the website now say tickets.

## 2.27.1 (15 November 2026)

- **Reset per-stream counters clears the !report muster again.** Pressing the button (Live, or Chat engagement) starts the muster afresh along with squadron chat points, arrival cards, Captain's Log allowances and Versus stream entries, so everyone can !report again. This undoes the 2.23.1 change.

## 2.27.0 (15 November 2026)

- **Doorframe, a new game only you can start.** A tall, clumsy heroine in giant platform boots heads for a run of doors, with something new in the way at each one: a cat, a robot vacuum, a banana peel, one Lego brick, a chandelier, the washing line, a hanging plant, a coffee table, a wardrobe, the laundry pile. Chat has a few seconds to type **!duck**, **!hop** or **!squeeze**; the most-typed command decides. Right, and she squashes, boings or squishes past. Wrong, tied or silent, and she bonks the frame, sees stars and breaks something ("Broken: her dignity"), picking up a bandage or cast each time. Everyone who typed the right command for a door earns points (paid automatically), with a bonus for a clean run.
- New sidebar tab **Games & events › Doorframe**: Start a round, a live preview, settings (doors per round 1–5, seconds to vote, points, clean-run bonus, chat announcements), the obstacle list (switch built-ins off, add your own with a punchline), and the bones-broken scoreboard. New OBS source **Doorframe game** (1280 × 720, in the stream's glass style), invisible until a round starts.
- Viewers cannot start it: there is no chat command for it, it is not on the website and not on the request list.

## 2.26.1 (15 November 2026)

- **Website: Bridge Quiz leaderboard.** Community › Leaderboards has two new boards, **Bridge Quiz** (all-time) and **Quiz · this stream**: the top ten by correct answers with the points awarded. The Community tab gets a "new" dot when the board changes. Shown only with viewer names on; switch under Public website › What is shared › Bridge Quiz leaderboard.

## 2.26.0 (15 November 2026)

- **Bridge Quiz: new, harder questions.** 227 fresh questions replace the shipped set — Star Citizen (spaceports, Pyro, factions, lore, Squadron 42 cast, jargon, ship variants, weapon makers), space, science, computing and games, sci-fi, geography and history. None of them appeared in any earlier set; your own questions are kept.
- **Questions are never repeated.** A question is asked once, ever. Voyager remembers what has been asked by its wording, so editing the list, reloading the shipped set or restarting never brings one back, and a used question cannot be picked by hand either. Chat engagement shows how many are left (amber under 20) and marks used ones "Asked". When every question has been used the quiz stops and says so; add new questions to carry on. The list now holds up to 500.

## 2.25.1 (15 November 2026)

- **Bridge Quiz leaderboard shows itself.** The panel now slides on screen when a question is asked and stays for 30 seconds after the question finishes (answered or timed out), then leaves. A cancelled question takes it off at once. `?always=1` on the address keeps it on screen all the time; `?hold=60` changes the 30 seconds.

## 2.25.0 (15 November 2026)

- **Bridge Quiz leaderboard.** A new OBS panel (Browser source, 460 × 600) ranking the crew by correct answers, with the points awarded beside each name; first place is picked out in gold, a row flashes when someone scores, and a "Question live" badge shows while a question is open. All-time by default; add `?scope=stream` for this stream only and `&rows=5` for a shorter list. The same board, a This stream only switch and a Reset button are on Chat engagement › Bridge Quiz. It starts from the quiz wins still on file (about the last 60 rewarded questions and musters), then counts every correct answer from here on.

## 2.24.0 (15 November 2026)

- **Viewer requests.** Viewers can ask for something from the companion website (Live tab › Make a request): Bridge Quiz, Dreadnought, Frenzy, Marbles, Voyager Versus — your own list of up to 10. One request per person per stream. You are told by a **Viewer request alert** overlay (new OBS source, 1920 × 1080, a gold card top-centre) and a chat line with the running count. New page **Games & events › Chat engagement › Viewer requests**: this stream's requests with Done / Dismiss, the tally, settings (on/off, only while live, chat line, overlay, alert seconds, the list) and a test alert. The website shows who has asked and a tick when you mark a request done.
- How it travels: the website posts to the site's Cloudflare Worker; the app reads that list every 10 seconds and accepts a request only if the option is on your list, the name is on your crew list and that person has not asked this stream. The Worker also allows one request per device per stream and four per network per day. Switch for the website under Public website › What is shared › Viewer requests.

## 2.23.1 (15 November 2026)

- **Reset per-stream counters keeps the !report muster.** Pressing the button (Live, or Chat engagement) still restarts squadron chat points, arrival cards, Captain's Log allowances and Versus stream entries, but whoever has already reported stays reported and cannot collect again. A new stream that Voyager detects on its own (Twitch going live, or 4 hours without chat) still starts a fresh muster.

## 2.23.0 (15 November 2026)

- **Website: notifications (stage 2).** Viewers can turn on alerts under More › Notifications (and from a prompt on Home): **Stream is live**, **Dreadnought incoming**, **Giveaway open** and **You won** — each with its own switch, a Send a test button, no account. A small Cloudflare Worker beside the site (`site/worker.mjs`) keeps the push subscriptions in a KV namespace, reads the public feed once a minute and sends the alerts; the Voyager app is not involved and holds no new key. The deploy workflow finds or creates the storage itself; if the Cloudflare token may not manage KV the site still deploys, without notifications, and the run shows a warning saying which permission to add.
- **Website: watch here.** The Live tab has a Twitch player that loads only when tapped.

## 2.22.0 (15 November 2026)

- **Website: the companion now behaves like an app (stage 1).** Opens on a **Home** screen with the viewer's own card (tier, rank, points, crew place, medals), the on-air badge, watch links, "happening now" tiles and a "since your last visit" line. Five tabs — Home, Live, My card, Community, More — with Goals, SC Intel, Commands and Guide under More. First-visit **welcome tour** (what it is, find your name, add to home screen, with iPhone instructions). Tab transitions with remembered scroll, pull to refresh, loading placeholders, "new" dots on tabs, **Share this card** (links straight to a card via `#card/<name>`), fuller install manifest with icon sizes and shortcuts.
- **Faster live updates.** The site checks every 20 s while a Dreadnought fight, giveaway or Versus battle is on; the host publishes every 20 s during a Dreadnought fight (once a minute otherwise).
- Fixed: with a giveaway open, the Dreadnought and missions "happening now" tiles disappeared.

## 2.21.16 (14 November 2026)

- **SC Intel: ship list fixed.** Fleetyards wraps its list as `{items}` and rejects unknown sort values; Voyager now reads the wrapper and sorts by last update itself. The ships section of the panel, !sales and the website fill in on the next fetch (within a minute of starting).

## 2.21.15 (14 November 2026)

- **SC Intel.** Star Citizen news, ships in the pledge store, deals and events — on stream, in chat and on the website. A new **SC Intel panel** OBS source (640 × 400, glass card, cycles News → Pledge store → Deals → Events) and a **Games & events › Chat engagement › SC Intel** page. News comes from the Star Citizen Wiki Comm-Link API (RSI's own feed as fallback, every 20 min), ships in the store from Fleetyards (hourly); CCU, warbond and ship deals plus events are your own list on the page (with an "until" date). Chat: **!news, !sales (!ships), !deals (!ccu !upgrades !warbond), !events (!freefly), !intel** — one reply per command per 30 s, on the platform it was asked from.
- **Website: SC Intel tab** on voyagercommand.com with the same Comm-Links, ships, deals and events and the chat command chips. Switch it off under Public website › What is shared › SC Intel.

## 2.21.14 (13 November 2026)

- **Dreadnought: no more chat lockouts.** Twitch locks regular viewers out of chat for 30 s after 20 messages in 30 s, and a pilot sending one !fire and one !shoot every 3 s was already at that limit. Three things: a **Twitch-safe** preset on Dreadnought › The fight (shots every 6 s hitting twice as hard — same damage per minute, half the messages), a note under the cooldown field explaining the limit, and the battle call now says "one of each every N s counts, extra messages are ignored, so no need to spam".
- **Reload bars on the stage.** Each pilot's name tag shows a laser (!fire) and a cannon (!shoot) bar filling over the cooldown, then flashes **READY** — viewers can see when their next shot counts instead of mashing chat.

## 2.21.13 (12 November 2026)

- **Bridge Quiz, harder set.** The shipped question bank is replaced with 122 mid-range questions — Star Citizen lore (stations, moons, makers, alien races, ship classes, the UEE), space and general knowledge — pitched so a regular viewer gets most of them and a casual one about half. Updating swaps the old starter questions for the new ones and keeps any questions you added yourself; "Load the Star Citizen & general knowledge set" on Chat engagement reloads the full set.

## 2.21.12 (12 November 2026)

**Points are paid automatically.** Everything Voyager owes a viewer — muster (!report) and Bridge Quiz points, Dreadnought victory and MVP bonuses, Versus champion bonuses, mission rewards, community-goal payouts, crew-surge bonuses — is now paid by the host itself, through the Points Ledger's own audited adjustment (the same preview → apply the Pay button used), as soon as it is owed and Streamer.bot is connected. Nothing to review or press: a !report pays within seconds, a Dreadnought victory pays as the report lands. Missions & goals › Points owed shows **Pay automatically** (on by default) with a status pill — last paid, what is waiting, what failed and why; failed rows are retried every 10 minutes, rows for viewers without a points account still wait for you, and **Pay all owed now** remains for paying by hand. Versus wins (50 points) were already credited by the Versus Rewards action and are unchanged.

## 2.21.11 (12 November 2026)

**!shoot — a second free Dreadnought attack.** Pilots now have two free commands: `!fire` (lasers) and `!shoot` (cannons). Each has its own cooldown (the same length), so a pilot can use both every window; `!shoot` deals half of what `!fire` would (crits and shields apply the same way). Cannon rounds show as short amber bolts in the arena; the lobby card, legend, splash chips, chat announcements, control page, guide, website and member manual all say `!fire` and `!shoot`. No Streamer.bot command is needed — the host reads both straight from chat on Twitch, YouTube and Kick.

## 2.21.10 (12 November 2026)

**Timed OBS sources.** Screen & overlays › Layout gains **Timed sources**: name an OBS source, how long it shows and how long it hides, and Voyager repeats that cycle all stream — the Star Citizen referral code (your `SC Ref` source) is set up on first run to show for 30 seconds every 10 minutes. The switching goes through the **Voyager - Dreadnought Stage** action, now **v1.4** with `stagePhase show|hide` + `stageSources`, which finds the source in whatever scene is live (groups included) and answers back, so each row shows "Showing · changes in 18 s", when the cue was sent and what OBS said ("Not found in 'MDA Solo'" if the name is off). Show now / Hide now buttons test a row. While the Dreadnought or Versus stage is up nothing is touched and the cycle resumes when it comes down; the cycle's clock survives a host restart. **Paste the v1.4 C# from the install hub** — an older copy answers "No stagePhase argument" to show/hide and the row says so.

## 2.21.9 (10 November 2026)

**Top pilots top-left during Versus.** While the Versus stage is up (call, battle, result), the top-left column shows the **Voyager Versus top pilots** leaderboard — all-time wins, battles and win rate from the Leaderboard panel's Pilots board — instead of the Dreadnought stage's panel. The stage card gains three <i>During Versus</i> selectors (left column, right column, corner panel); blank means the same panel as the Dreadnought stage, and "Voyager Versus top pilots" is also available as an ordinary slot kind. The Leaderboard panel accepts `?kind=` on the stage so one source can show different boards in different slots.

## 2.21.8 (9 November 2026)

**VIP and Emerald ribbons stay current on the website.** The Ruby VIP and Emerald Elite ribbons on the website's membership cards come from the VIP GROUP / moderators' group in Streamer.bot, but until now those flags only reached the host while the Public website page was open in Voyager Control. The host now asks the Points Ledger for its member snapshot itself (every 10 minutes while connected), so tiers, VIP and Emerald ribbons and balances on cards and on voyagercommand.com follow the groups without any page open. The website build stamps the card template with the build version and serves scripts with revalidation, so a browser can never keep an old card design once a new one is published.

## 2.21.7 (9 November 2026)

**Sub goal synced to Twitch's live subscriber count.** New community-goal metric **Twitch active subscribers (live count)**: the goal's progress *is* Twitch's own subscriber number — read through **Voyager - Stream Stats** (its Get Subscriber Count sub-action) within seconds of connecting and every 5 minutes after, and whenever a dashboard asks for stats — instead of a tally of sub events since the run started. Everyone who subscribed or renewed on Twitch during the run counts as a helper for the reward (Kick and YouTube renewals do not move a Twitch count). Your existing goal called **Sub Goal** is moved to this metric once on update; Community goals shows the last count heard and when. Panels, the compact goal bar, the Christmas panel and the website label it "Twitch subscribers".

## 2.21.6 (9 November 2026)

**Bridge Quiz finishes when it is answered.** A correct answer ends the question on screen: the winner and answer show for 10 seconds, then the card leaves — instead of staying up until the 60-second clock would have run out. No answer still shows "Time! The answer was…" for 8 seconds after the clock.

## 2.21.5 (9 November 2026)

**!report: you can now see whether the reply went out.** Looking into "!report is not working": the host *was* recording every report (tonight's muster has 23 names, fatdaddy200 among them), so what viewers were missing was the reply in chat — which Voyager hands to Streamer.bot's **Voyager - Medals** action and, until now, never checked. Chat engagement › Set up gains **Chat replies**: every line Voyager tried to post (muster roll-call, quiz, squadrons), on which platform, and whether Streamer.bot took it — "sent to Streamer.bot" or exactly why not (not connected, action missing / disabled / duplicated, refused). "Sent" with nothing in chat points at the action itself (bot account not connected; YouTube needs exactly one monitored broadcast). The muster roll-call now posts within 5 seconds instead of 20, and a second !report in the same stream gets one quiet answer ("you already reported for duty this stream") instead of silence.

## 2.21.4 (9 November 2026)

**Companion website and member manual updated.** voyagercommand.com: the stream streak on the card back is labelled as the Twitch watch streak (and shows "share your Twitch watch streak in chat" when there is none), the How-Voyager-works note says so, the !report, !quiz (5 points, Star Citizen trivia and general knowledge) and Dreadnought (MVP bonus, screen takeover) entries are current, and the "streams in a row" mission reads as a shared Twitch streak. Member manual revised 9 Nov: Twitch-only streaks on the card and medal pages, Bridge Quiz at 5 points, the Dreadnought and Versus screen takeover, the MVP bonus and champion celebration, "New in this edition" refreshed. In-app Help gains a "Finding your way around (2.21)" section and the update history row.

**Bridge Quiz pays 5.** A saved quiz reward of 10 or 25 from an earlier version becomes 5 once on update (the 2.20.94 change only caught 25); a reward you set to anything else is left alone.

## 2.21.3 (9 November 2026)

**Stream streaks are Twitch's watch streaks, full stop.** Voyager no longer keeps a stream-streak counter of its own. The only number it holds is the watch streak a viewer shares in Twitch chat (Streamer.bot's Twitch "Watch Streak" event, or the viewermilestone chat notice, both already read since 2.20.70) — so the card back, the Unbreakable medal, the Hold the Line mission and the on-screen streak comet show exactly what Twitch shows that viewer, never a Voyager-made number. Streaks Voyager had counted itself are cleared once on update; a viewer's streak comes back the next time they share it. Stream days attended are still counted (Regular Pilot). The card says "Twitch watch streak, shared 3 Nov"; a viewer who has never shared sees "Share your Twitch watch streak in chat to show it". Medals › checklist shows the last streak heard from Twitch, so you can see it is arriving. Twitch has no API to read a streak on demand — sharing in chat is the only source.

## 2.21.2 (9 November 2026)

**Compact goal progress bar.** The Community panel has a new thing to show: **Goal progress bar (compact)** — one slim row per community goal (name, count / target, % or ✓ REACHED, a progress bar) under a small run-name header, about a quarter of the height of the full goals panel at the same width, so it can stay on screen all stream. Pick it on Live › Panels, on Missions & goals › Community goals › On stream (with a live preview), or as a Dreadnought / Versus stage slot. Same position, width and background settings as the panel; reached goals turn gold; Twitch-only or Kick-only goals carry a platform tag.

## 2.21.1 (8 November 2026)

**Dreadnought page in three tabs.** *Live* (the live view, how chat plays, paying the pilots, recent fights), *The fight* (the settings form, difficulty presets, and the folded OBS and Streamer.bot set-up) and *Stage takeover* (the stage card, full width). The tab you were on is remembered; `#stage-card` links open the stage tab.

**Difficulty presets.** Easier / Balanced / Brutal fill the fight fields in one click — hull, lasers, cooldown, clock, bits and gift damage, speed-goal times — and the form shows which preset the current numbers match (or Custom). Boss name, rewards and chat options are left alone; Save settings keeps the preset.

**Streamer.bot install hub.** Settings & Streamer.bot › Streamer.bot now opens with every C# action Voyager relies on in one list: found / missing / disabled / duplicate in Streamer.bot, the version the shipped file declares, and Copy C# · Open .cs · Guide on each row, so re-pasting after an update is one place and one routine. The host serves the `.cs` files to make that possible, and `/api/streamerbot` carries the `install` rows. Versus page title shortened to match the sidebar.

## 2.21.0 (8 November 2026)

**Voyager Control streamlined: 13 destinations instead of 27 pages.** The sidebar now reads the way a stream runs — *Operate* (Live), *Games & events* (Dreadnought, Versus, Giveaways, Chat engagement), *On screen* (Screen & overlays), *Community* (Members & points, Membership programme, Missions & goals, Public website, Reporting) and *Setup* (Settings & Streamer.bot, Help). Pages that belong together are tabs under one title: Cards · Ranks · Medals are the Membership programme; Community goals · Missions & points owed are Missions & goals; Points & members · Security review; Connection & branding · Streamer.bot actions · System check; Chat engagement · Chat commands; the three giveaway pages. Nothing moved on disk — every old link and bookmark still works.

**Live (was Stream deck) is the cockpit and the start page.** Three columns: what you fire (Call the Dreadnought, Versus entries, Ask a quiz question, Start a crew surge, with the smaller controls under them), what is on screen (panels, on-screen moments, celebrations and tests), and what is in play plus the feed of what you pressed. The "everything else" link grid is gone — the sidebar is that. The desktop app and the host open on Live.

**One status bar under every page title.** Streamer.bot · Voyager · OBS sources loaded · website publishing · points owed — the same five on every page, each a link to where it is fixed, instead of different pills on different pages. Points owed shows the total still to pay and jumps to the pay button.

**Screen & overlays › Sources: every OBS browser source in one list.** Address, size, and a health light each — green while OBS (or the stage) is asking Voyager for that page, amber when a loaded page has stopped asking (hidden, or an old cached copy), grey when never seen, blue for the Streamer.bot-driven overlays Voyager cannot see. Copy the address, open the page, send a test to the ones that have one, jump to the settings. The host now serves its pages with `Referrer-Policy: same-origin` so it can tell which page is asking (nothing leaves the machine; before, it sent no referrer at all). New `GET /api/sources` (token) and a `sources` summary on `/api/health`.

**Duplicate set-up cards folded.** The "OBS" and "Streamer.bot" install cards that ten pages carried are now one folded line each ("OBS source for this page — all sources on Screen & overlays"), still there when you click it, so the pages are about their own job. Settings & Streamer.bot and Screen & overlays keep theirs open.

## 2.20.94 (8 November 2026)

**Bridge Quiz: Star Citizen trivia & general knowledge, 5 points a question.** The question set is now 63 questions — 30 on Star Citizen (studio, Squadron 42, Stanton and Pyro, the landing zones and moons, the UEE and the Vanduul, ship manufacturers and roles, quantum travel, CitizenCon, IAE, Big Benny's…) and 33 general knowledge (space, science, geography, a little Australia) — each with forgiving answer aliases. A correct answer pays **5 Voyager points** (was 25). Existing installs are migrated on start: the ten original starters are replaced, any questions you added yourself are kept, and the reward moves to 5 unless you had changed it by hand. Chat engagement › Questions has a new **Load the Star Citizen & general knowledge set** button to reload the shipped set at any time.

## 2.20.93 (8 November 2026)

**Stage page keeps itself current.** The stage browser source now notices when Voyager has been updated and reloads itself under a new address, so OBS stops serving the cached old page (which is why, before this, a Versus test could still play as a Dreadnought until the cache was refreshed by hand). One manual cache refresh is needed to pick this version up; after that, none.

## 2.20.92 (8 November 2026)

**Versus win back to 50 points.** The champion bonus added in 2.20.91 is off by default again (set to 0; 2.20.91 installs are migrated and any bonus rows it created are dropped), so a Versus victory is the 50-point winner reward, and the champion celebration shows +50. The bonus field stays on the stage card for anyone who wants to add one.

## 2.20.91 (8 November 2026)

**Voyager Versus takes the stage.** The screen takeover built for the Dreadnought now runs for Voyager Versus too: a `!versus` call slams the splash ("<caller> CALLS") and holds 6 s, your scene glides into the corner while the arena fills the middle with your panels, chat and the hide list applied, the countdown, battle and result play, and then the **champion** is celebrated for 10 s in gold — name, "defeated <opponent> · time", and the points: the 50-point winner reward plus a new **champion bonus** (25 by default), which is paid from Missions › Points owed as a Versus stage row. A cancelled call or a draw just brings the stage down. The Dreadnought wins if both happen at once. Settings (on/off, splash hold, celebration length, bonus) and a "Show the Versus stage for 60 s" test live on the Dreadnought page's stage card, which is now "Dreadnought & Versus stage". The standalone Versus arena overlay hides itself while the stage shows the arena.

## 2.20.90 (8 November 2026)

**Dreadnought stage: splash hold and MVP celebration.** The "Dreadnought called" slam now holds over the full-screen game for 6 seconds (adjustable) before the takeover begins, and the Streamer.bot move cue waits the same time, so the scene shrinks as the panels arrive. After the battle report, the **MVP** (most damage, whatever the outcome) gets the screen for 10 seconds (adjustable): name in gold metal, damage dealt, expanding rings and confetti, and, on a victory, the **MVP bonus** — a new Dreadnought setting, 25 points by default — which is added to the Dreadnought rewards on Missions › Points owed (an escape still pays nothing). Then the stage comes down and your scene returns.

## 2.20.89 (8 November 2026)

**Dreadnought stage: columns no longer clipped.** The side columns and the bottom corner kept their slide-in offset (40 px / 30 px) after the stage was up, because the rule that cancels it lost on CSS specificity, so the left column, the chat column and the corner panel ran into the canvas edges on every canvas size. They now settle exactly 20 px in from the edges, verified at 1920 × 1080 and 3840 × 2160.

## 2.20.88 (8 November 2026)

**Dreadnought stage: hide sources, squadrons, damage HUD, MVP.** The stage card takes a list of OBS sources to hide while the stage is up (e.g. the Versus ready timer and referral graphic); `Voyager_Dreadnought_Stage.cs` v1.3 hides them when the stage comes up — found directly in the scene or inside a group — and shows the ones that were visible again when it goes down. New slot choices: **Squadron war panel** (the engage.html panel, always on inside the stage) and **Dreadnought damage HUD** (hull, speed goals, top damage) — also available as a bottom-stack item. The Dreadnought scene's fleet panel (top-left) now shows **damage dealt** with the percentage and tags the **MVP** (top damage). Fixes: the moments Dreadnought HUD mistook the battle phase and showed elapsed times ×1000 ("Destroyed in 390:10"); it now reads the live battle correctly and marks speed goals MADE IT / MISSED on the result. The standalone squadron panel steps aside while the stage is up.

## 2.20.87 (8 November 2026)

**Dreadnought stage on 1440p / 4K canvases.** `Voyager_Dreadnought_Stage.cs` v1.2 reads the OBS canvas size and scales the picture-in-picture move to it, so a 2560 × 1440 or 3840 × 2160 canvas puts the game in the same corner as the 1080p layout instead of a small box in the middle.

## 2.20.86 (8 November 2026)

**Dreadnought stage: OBS answers on the checklist.** `Voyager_Dreadnought_Stage.cs` v1.1 reports back to Voyager what OBS did with each move / restore cue (moved, restored, or the exact reason it could not — including the list of items actually in the named scene when the game source is not found), and the stage card shows that line, so no digging in the Streamer.bot log.

## 2.20.85 (8 November 2026)

**Dreadnought stage: "Move my scene again".** A button on the stage card re-sends the shrink / restore cue for the current state, for after the Streamer.bot action is compiled or the scene and source names are corrected while the stage is already showing; the notice reports whether Streamer.bot took it and points to the `[Voyager Stage]` log line if the scene still did not move. The setup guide notes the Find Refs step the C# editor needs.

## 2.20.84 (8 November 2026)

**Dreadnought stage.** When the Dreadnought is called, one browser source (`/control/stage.html`, 1920 × 1080, above everything) takes over the screen: a "Dreadnought called" slam, the fight scene in the middle, your panels in the slots around it, and your own scene shrunk into a corner, restored after the battle report. Slots and the bottom stack are chosen on Voyager Control › Voyager Dreadnought › Dreadnought stage — Leaderboard panel, Community goal standings / goals / contributors, Hall of Fame, missions, Christmas panel, the new chat window or a transparent camera window; giveaway goals strip, Right now ticker, command hints & medal toasts; your scene bottom-right or bottom-left; battle report hold and move speed. The shrink is done by the new Streamer.bot action **Voyager - Dreadnought Stage** (`Voyager_Dreadnought_Stage.cs`, no triggers): it animates the named game scene / group into the picture-in-picture window and back, keeping the original transform. The standalone Dreadnought, panel, goals-strip, moments and Christmas sources step aside while the stage is up. **Chat window** (`/control/chat.html`): Twitch, YouTube and Kick messages as Voyager hears them from Streamer.bot, with name colours and MOD / VIP / SUB badges; platforms, !commands and names switchable; usable on its own at any size. "Show the stage for 60 s" tests the layout with sample chat lines.

## 2.20.83 (8 November 2026)

**Screen overlays, refreshed look.** The Leaderboard panel and the Community goal panels (standings, goals, contributors) share a new `onair-glass.css`: the same navy glass as the On-screen moments and membership card (blur, scanlines, sheen, light-blue top edge), Rajdhani headings and numbers with Inter names, places 01 / 02 / 03 in gold, silver and bronze metal, the member's tier metal on the Leaderboard avatars, and a blue-to-gold progress bar on goal rows. The Christmas goal panel gets the same surface with a gold-metal title, metal percentages and reward chips (garland and snow kept). Giveaway goals (Bucket overlay, goals-glass-4) gain the glass blur and sheen, metal tier names and a brighter tier edge; the medals toast gets the glass surface and an accent top line. Platinum stays ultraviolet everywhere, matching the card (the moments next-celebration chip is corrected to match). Positions, sizes and opacity settings are unchanged. OBS: refresh each source's cache once.

## 2.20.82 (8 November 2026)

**On-screen moments, refreshed look.** The seven moments elements, the points chips and the stream-streak comet now share one glass language with the membership card, Stream banner and standings panels: deeper navy glass with backdrop blur, a coloured 2 px top edge, scanlines and sheen; Rajdhani for headings and numbers, Inter for names and notes. Colour where it carries meaning: medal toasts in the grade's metal (bronze / silver / gold / legend), the promotion ceremony in naval gold, the next-celebration chip in the tier colour with a progress line, the crew surge in gold with a striped countdown, Dreadnought places 01/02/03 in gold / silver / bronze, and ticker words tinted by kind (gold support, violet medals and streaks, red Versus and Dreadnought, green points). Positions and sizes are unchanged, so Screen layout settings carry over. OBS: refresh the Voyager_Moments.html source cache once.

## 2.20.81 (8 November 2026)

**Card banners float.** The WELCOME ABOARD banner on a new follower's membership card (and the TIER UP / PROMOTED banners) no longer sits on a dark band across the card: the words float over the card face with a stronger shadow, and the stat tiles underneath soften while the banner is read. OBS: refresh the card.html browser source cache once after updating.

## 2.20.80 (7 November 2026)

**Kick entries for impromptu giveaways.** `Voyager_Giveaway_Engine.cs` v10.1: `!enter` / `!ticket` are accepted from native Twitch / YouTube / Kick chat message triggers as well as Command Triggered (the command's Sources often leave Kick unticked, which silently dropped Kick entries), the platform falls back to `userType` when `commandSource` is missing, a Kick viewer without a numeric id still gets a stable entry key from their login, and rejected entries say why in the Streamer.bot log. Setup note in START_HERE.html.

## 2.20.79 (7 November 2026)

**Crew surge pays ×1.5 on bits and gifted subs.** While a crew surge is on, every gifted sub and every cheer earns the surge multiplier (1.5 by default, 1–5): Voyager works out the extra part from the normal StreamUP points (100 per gifted sub, 1 per bit; both editable on the On-screen moments page) and lists it on Missions › Points owed as "Crew surge ×1.5: 5 gifted subs", keyed to the supporter's account and paid with the other rewards. The surge chip shows the multiplier and the bonus so far; the Right now ticker adds "surge bonus +250" to the event. Can be switched to display-only. Bonuses persist in moments.json.

## 2.20.78 (7 November 2026)

**voyagercommand.com: Commands tab.** A new tab between Community and Guide listing every chat command in five groups (Your membership, Every stream, Giveaways, The Dreadnought, Voyager Versus): what it does, when to use it, and its cooldown or limit as badges (per-viewer cooldowns, once-a-stream, energy costs, Twitch-only). Tap a command to copy it. `#commands` (also `#cmd`).

## 2.20.77 (7 November 2026)

**Website and manual updated for this week's changes.** voyagercommand.com: the community goal shows its counting dates ("Counting from 1 November to 25 December"), each goal shows a helper multiplier ("×1.5 points for helpers") and what it means, and the Guide tab has a Good-to-know card (stream streaks follow Twitch watch streaks, goals count from a date, multipliers, ranks and tiers on stream). Public feed carries `multiplier` per goal. Member manual revised 7 Nov: Christmas 2026 run (1,000 subs, 1 Nov–25 Dec, ×1.5 points for contributors, Christmas Eve draw), per-person contribution tracking, stream streak synced to Twitch, FAQ.

## 2.20.76 (7 November 2026)

**Import past subs and gifts into a run.** Community goals has an import box for the part of a run before Voyager was counting: paste lines from Streamer.bot's logs, a Twitch or StreamElements export, or a hand-written list (`2026-11-03, StarNova, gift, 5`, `2026-11-04, Quillon, sub, 1`, or free text like "StarNova gifted 5 subs"), Preview shows what was understood (editable), Apply credits each viewer. From the import time on the tracker's own counts take over, so nothing is counted twice; viewers the tracker has no record of are credited by name and matched to a points account when one exists. `POST /api/community/import` (parse / apply / clear).

## 2.20.75 (7 November 2026)

**Panels: no more doubling, and the deck says when a source is missing.** The Christmas goal panel now steps aside while the Community panel (goals, standings or contributors) is showing, so the two no longer sit on top of each other at the top right like a ghost image (`?always=1` on the Christmas panel keeps the old behaviour). The Stream deck's On-stream panels card now shows a notice when the OBS source behind a panel is not loaded (the host sees each page polling): the Community panel source and the Chat engagement source (`engage.html`), which is where the squadron war panel lives, with the address to add. The squadron panel row has a status pill with the seconds left.

## 2.20.74 (7 November 2026)

**Community goals: one run, many goals, counted from a chosen date, with a points multiplier for contributors.** The two ways to start (the run form and the separate Save goals) are now one: name, **Counts from**, due date and supporter bonus, the goals of the run underneath, and one **Start the run** / **Save changes** button. A run can count from a date up to 120 days back: subs and gifts are credited from that date using Community Tracker v2's per-day counts (`giftsByDay`, `subsByDay`, passed by Stream Stats v7), with the change-since-opened and latest-event readings as fallbacks before the tracker logged days; points count from when the run was opened. Each goal has a **Points multiplier for helpers** (x1.5 = half their run points again): the bonus accrues per helper while the run is on (shown on Points owed as accruing) and becomes payable when the run ends, separate from the fixed reward paid when the goal is reached. Under the goals, a **Contributors** table per goal lists every helper with their contribution and bonus, with **Copy names** for giveaways. Tracker v2 and Stream Stats v7 are optional: without them the run counts from the moment it is opened as before.

## 2.20.73 (7 November 2026)

**No boxes behind the card or the promotion.** The membership card overlay (`card.html`) no longer darkens the screen behind PROMOTED and TIER UP title cards (it showed as a dark box when the source is not full-screen); `?dim=1` brings it back. The on-screen promotion ceremony has no panel, border or fill any more: just the sleeve lace, the name and the seal over the scene, with a text shadow for legibility.

## 2.20.72 (7 November 2026)

**Fix: Check a viewer said "api is not defined"**, and the feed line (points ledger / subs & gifts last read) was not shown on Community goals. Both from 2.20.71 work now.

## 2.20.71 (7 November 2026)

**Community goal contributions: fixes and a "Check a viewer" tool.** Two counting gaps closed: a gifter first seen after a goal started was credited with one gift even when their first gift was a bomb (the Community Tracker now records the size of the latest gift, `giftsLast`, Stream Stats passes it on, and Voyager credits the whole gift; without the updated C# it still credits one), and a member first seen in the points ledger while a goal runs now counts all their points (before, their first reading became the baseline, so nothing counted). Community goals shows the feed status (points ledger: members and last read; subs & gifts: supporters and last read, flagged when stale) and a **Check a viewer** box: type a name and it lists their tracker record, baselines, what counts towards each goal and, when nothing does, why. `POST /api/community/explain`.

## 2.20.70 (7 November 2026)

**Stream streaks match Twitch watch streaks.** Voyager now subscribes to Streamer.bot's Twitch **Watch Streak** event (and recognises the viewermilestone chat message). When a viewer shares their watch streak, Twitch's number becomes their stream streak in Voyager (card, medals, Right now ticker and the streak comet, which says "Twitch watch streak"); the day Voyager counts does not stack on top of a shared number, and the next stream day continues from it. Between shares Voyager's own count carries on as before. `medals.syncStreak`, `parseWatchStreak`; separate subscription so older Streamer.bot builds are unaffected.

## 2.20.69 (7 November 2026)

**Giveaway goals strip: the original design, shown and hidden from Voyager.** The moments overlay no longer draws its own goals tiles. The giveaway goals strip is the original `Voyager_Bucket_Overlay.html` source (Silver / Gold / Platinum glass tiles from the Points Ledger) again, and its timer is gone: the **Giveaway goals strip** switch on the Stream deck's On-screen moments row (and the On-screen moments page) shows it (heading fades in, tiles fly in, bars fill) and hides it (folds away). The source reads the switch from the Voyager app every 2 s; `?every=&show=` still gives the old timed cycle and `?always=1` keeps it on. Also restores `Voyager_Bucket_Overlay.html`, which had been emptied by mistake in 2.20.39 (sources loaded from the installed folder showed nothing since then). Its box on Screen layout is a reference, on by default.

## 2.20.68 (7 November 2026)

**Right now ticker in the Stream banner's look.** The moments ticker now uses the same aesthetic as the Stream banner overlay: 56 px glass strip with the light-blue top edge and 7 px corners, Rajdhani 600 uppercase with 2 px tracking, diamond separators, faint scanlines, text glow; event icons and highlights take the banner's border colour. Default position moved to y 1012 (height 56); saved layouts keep their x, y and width.

## 2.20.67 (6 November 2026)

**Voyager goals strip on screen.** A tenth on-screen moment, on by default: the Silver / Gold / Platinum giveaway goals drawn by Voyager as glass tiles with progress bars and points / target, from the same goal reading the next-celebration chip uses (Voyager - Read OBS Percentages). Reached tiers turn green, the next one is outlined. Position and width on Screen layout (default bottom centre, 1120 px). With it on, the StreamUP goals strip source can be removed; its reference box is now off by default.

## 2.20.66 (6 November 2026)

**Screen layout.** A new page (sidebar › Stream › Screen layout, also linked from the Stream deck and On-screen moments) shows the whole 1920 × 1080 canvas with every on-screen moment held still on it. Drag any box (arrow keys nudge, Shift = 10 px, snap to 4 px, the ticker's width by its corner) and Save: the overlay moves within 2 seconds. The other overlays are on the same canvas as amber boxes: the Community panel moves for real (top, right edge and width saved to the panel), and the OBS-positioned ones (camera + frame, goals strip, medal toast, membership card, support alerts, live stats strip, Christmas panel, Dreadnought, Versus) are reference boxes you match to where the source sits in OBS, ticked on or off, so overlaps show in red with a list. Layout and markers are saved with the moments settings (`layout`, `markers`); the overlay reads `layout` from `/api/moments/overlay`. The next-celebration chip's "goals strip top edge" setting is replaced by its position here.

## 2.20.65 (6 November 2026)

**Points added and stream streak animations.** Two more on-screen moments on the same overlay, on by default: **Points added** floats a chip up the left side for every member the Points Ledger reports a gain for (amount and new total, largest first, up to 6 per ledger with the rest summed into one chip; gains under 5 are only counted), and **Stream streak** sends a comet with a trail across the upper screen when a member keeps a stream streak (first points of the day on consecutive stream days: name, ×length, personal best; up to 5 per scan, the rest summed). Both also appear in the Right now ticker. Hooks: `community.onPoints` (gains between ledgers) and `medals.onStreak` (from the stream-day logic). Settings and sample buttons on the On-screen moments page.

## 2.20.64 (6 November 2026)

**On-screen moments.** One transparent OBS source, `Voyager_Moments.html`, with seven elements switched from the Stream deck (new "On-screen moments" row) or the new **On-screen moments** page: command hints (top-left, rotating, quiet after a command is used), crew surge (top-right chip when supports pile up, timer topped up by each support; display only), Dreadnought live HUD (hull, clocks, speed goals, top five by damage), promotion ceremony (from a chosen rank, sleeve lace and seal), next-celebration chip (distance to the next Silver / Gold / Platinum celebration from the goal reading), the "Right now" ticker (last events: medals, supports, Versus, promotions, Dreadnought), and an optional medal toast (off by default; `medals.html` already shows one). Host: `local/moments.mjs` builds the event feed from the Fleet Alerts queue, the Medals recent list, card promotions, Versus match results and Dreadnought results, and now listens to the `mda009.voyager.goals` reading; `GET /api/moments/overlay` (public, local), `/api/moments` settings, element toggle, tests. `MOMENTS_SETUP.html`; guide and Help links.

## 2.20.63 (6 November 2026)

**Leaderboard panel shows rank and member tier.** Under each leader on the OBS leaderboard panel (points, pilots, watch time, months, gifts) the caption now reads the viewer's naval rank and member tier (*Lieutenant · Gold member*), tinted by tier, instead of only the platform name; the platform icon stays. The panel reads them from a new local feed, `GET /api/cards/ranks/overlay` (rank, tier and all-time place per member; no points or balances), so Voyager must be running; local-file panels look for it on port 8740 (`?voyager=port`). Ranks are omitted when ranks are turned off.

## 2.20.62 (6 November 2026)

**Community goal contributors panel.** A new choice for the on-stream community panel (Community goals › OBS panel › Show, and the Stream deck): under each running goal (a heading row with its progress bar, total and how many are helping), the crew members who have given the most are ranked with what they gave (gifted subs, subs, points or Versus wins), a bar against the top helper, and whether they have reached the goal's minimum for the reward. Rows sets the people per goal; names are real, as on the standings panel (local overlay only; the website still shows counts). Goal values over 10,000 are shortened (25k) so reached goals fit.

## 2.20.61 (5 November 2026)

**Camera spotlight cues now come from Voyager itself.** Until now only the Fleet overlay browser source in OBS told Streamer.bot when an alert started and ended, so an old copy of the overlay in OBS (cached, or loaded as a local file from an old folder; its diagnostics say a build below 1.13) showed the frame but never the camera. The Voyager host hears the same alert queue from the Fleet Alerts broadcasts and now sends the start cue when an alert begins and the end cue after the alert plus the hold (`local/fleet-camera.mjs`, every 0.5 s while connected to Streamer.bot). The action ignores a repeated start or hide, so the overlay's own cues still work alongside. Support alerts › Camera spotlight shows the host's last cue; the frame's `?debug=1` readout too. Tip: point OBS browser sources at the Voyager host (`http://127.0.0.1:8740/control/Voyager_Fleet_Overlay.html`) instead of a local file, so they are always the current version.

## 2.20.60 (5 November 2026)

**Camera spotlight: finds the camera inside groups and nested scenes, and says what happened.** `Voyager_Fleet_Alerts.cs` v1.8 looks the camera source up through obs-websocket (the scene, its groups, then nested scenes) and enables that exact scene item, instead of the simple visibility call that silently does nothing when the source sits in a group or another scene. The result is recorded with where the source was found (`cameraLast.where`) or a clear error (`'Brio cam' is not in the scene 'BRB'…`), saved with the alert, logged in Streamer.bot, and shown on Support alerts › Camera spotlight, in the frame's `?debug=1` readout and on a new **Camera** line in the Fleet overlay diagnostics (Interact › D), which also reports each start/end cue the overlay sends. Setup page has a troubleshooting paragraph.

## 2.20.59 (3 November 2026)

**All-three stinger now 3 seconds.** `stingers/Voyager_Stinger_all.webm` runs 3 s; transition point 1400 ms.

## 2.20.58 (3 November 2026)

**All-three stinger slowed to 2 seconds.** `stingers/Voyager_Stinger_all.webm` now runs 2 s (transition point 950 ms); the other three stay at 1.5 s. The render script takes a length in seconds and stretches the animation to fit.

## 2.20.57 (3 November 2026)

**Scene transitions: Voyager stingers.** Four OBS stinger transitions in the glass design, in the new `stingers/` folder: `Voyager_Stinger_voyager.webm`, `Voyager_Stinger_mda009.webm`, `Voyager_Stinger_unprofessionals.webm` and `Voyager_Stinger_all.webm` (all three logos). Two cut-corner glass panels slide in and meet on a blue seam, a light sweeps across, the logo rises with its ring, sparks and title, then the panels slide out: 1.5 s, 1920 × 1080, 60 fps, VP9 WebM with real transparency, no audio. Transition point 700 ms. Setup, per-scene overrides and the render page (`stingers/stinger.html` + `render-stingers.cjs`) are in `STINGERS_SETUP.html`, linked from the guide and the Help list.

## 2.20.56 (3 November 2026)

**Camera frame: `?debug=1`.** Add it to the frame's source address and a small readout in the corner says exactly why the frame is on or off: whether Voyager answered, whether Voyager is connected to Streamer.bot, whether a fleet alert state has arrived (the Fleet Alerts C# must be v1.7), whether fleet alerts and the camera spotlight are enabled, what is in the queue and the camera's last state.

## 2.20.55 (3 November 2026)

**Camera frame now follows the camera from any browser source.** The frame overlay no longer opens its own Streamer.bot connection (which needed the helper scripts beside it and silently showed nothing when they were missing). It now reads the alert queue and camera state from the Voyager host (`GET /api/fleet/overlay`, which the host fills from the Fleet Alerts broadcasts) and works whether the source address is the host page or a local copy of `Voyager_Camera_Frame.html` (`?voyager=port` if Voyager is not on 8740).

## 2.20.54 (3 November 2026)

**Camera frame: blue · silver · white, thicker.** The running light is now blue into silver into white by default (gold stays available with `?accent=gold`, plain white with `?accent=white`), the border is 6 px (was 4; `?border=` still adjusts it) and the corner marks are larger.

## 2.20.53 (3 November 2026)

**Camera frame fixes.** The frame overlay now renders in OBS's own browser (it used a colour function OBS's Chromium does not have, so the running light and corner marks were missing), and it also follows **Show now / Hide now** on Support alerts › Camera spotlight, not only live alerts. Reminder: the frame is invisible until an alert plays or the camera is shown; add `?preview=1` to the source address while lining it up.

## 2.20.52 (3 November 2026)

**Camera spotlight with support alerts.** A second camera (for example the OBS source *Brio cam*) can now show itself for the length of every follow, sub, gift, resub, bits or raid alert and hide again afterwards (plus a hold you set), with OBS fading it in and out. Settings are on Support alerts › **Camera spotlight** (source, scene, hold, Show now / Hide now). The Fleet overlay cues the **Voyager - Fleet Alerts** Streamer.bot action (now v1.7 — paste the updated `Voyager_Fleet_Alerts.cs`) at the start and end of each alert, and the action shows or hides the source through Streamer.bot's OBS connection; overlapping alerts keep the camera up until the last one ends.

**The glass look for the camera.** `camera-mask.png` (rounded corners, radius 48) for an OBS Image Mask/Blend filter on the camera, and a new frame overlay `Voyager_Camera_Frame.html` placed over the camera: translucent light border, cut-corner marks and a soft light running around the edge, fading in and out in time with the camera (`?radius`, `?border`, `?accent=gold|blue|white`, `?speed`, `?static=1`, `?preview=1`). Setup steps are in the Support alerts guide (Camera spotlight).

## 2.20.51 (3 November 2026)

**voyagercommand.com regrouped the same way.** Five tabs by what the viewer is doing: **Live** (what is on right now, watch links, commands, the Dreadnought, giveaways, Versus, missions), **My card**, **Goals** (the running community goal first, then the giveaway goals), **Community** (squadron war, leaderboards, winners, every medal) and **Guide**. Live opens with a **Right now** strip — the community goal with days to go and the next target's progress, an open giveaway, a Dreadnought fight in progress, this week's missions — each one tap away. Old links (#medals, #winners, #boards) still land in the right place. The tier-giveaway buckets are now headed "Giveaway goals" so they are not confused with community goals. The member manual's website page is updated to match.

## 2.20.50 (3 November 2026)

**Stream deck and a simpler sidebar.** New page *Stream › Stream deck* (`Voyager_Stream_Deck.html`): everything you press during a stream on one page, with big buttons and live status that refreshes every 5 seconds — Streamer.bot connect/disconnect; start-of-stream resets (per-stream counters, read goals from OBS, scan tier groups, publish the website); the Dreadnought (call, start now, cancel, with pilots and time left); the Versus arena (open/close entries, pause, clear the call, test the ready alert); on-stream panels (community panel kinds, squadron war panel, live stats strip); celebrations and tests (Goal FX plays and re-arm, a membership-card preview, a test support alert); links to every other page; and a log of what you pressed. The status strip shows Streamer.bot, the Dreadnought, Versus, the running community goal, the Goal FX overlay and website publishing at a glance.

The sidebar is regrouped by what you are doing: **Stream** (Stream deck, Live dashboard, Giveaways, Dreadnought, Versus, Support alerts, Chat engagement, Stream banner, Streamer.bot actions), **Community** (the programme: points, cards, ranks, medals, missions, community goals, website, security, reporting) and **Setup**. Home links straight to the Stream deck next to Connect chat.

## 2.20.49 (3 November 2026)

**Christmas goal panel for OBS.** New overlay `Voyager_Christmas_Goal.html` (address and preview on Community › Community goals): the running community goal in the glass card design with a festive finish — garland, star, gentle snow — a countdown to the due date, and every goal with its progress bar, reward per helper, description and how many members have helped (✓ Reached / Missed when settled). It appears by itself when a community goal is running and hides when none is; the festive finish switches on when the name says Christmas (or `?theme=christmas`), otherwise it uses the plain glass look. Options: `?pos=left`, `?top=110`, `?width=440`, `?snow=0`, `?theme=glass`.

## 2.20.48 (3 November 2026)

**Seasons become Community goals, run by hand.** The Seasons page is now *Community › Community goals*. Nothing runs on its own any more: after this update every goal is switched off and no community goal is running (a season that was in progress is archived to the Hall of Fame if anyone had scored; reached goals stay payable). To run one, set the goals, give it a name and a **due date** (the form suggests *Christmas 2026 · 25 December*), and press **Start**. Standings and every goal count from that moment; it ends on its due date or when you press End, and the next one starts only when you start it.

**Custom goals.** Up to eight goals, each with its own name, what it counts (subs and renewals, gifted subs, both, **Voyager points earned by the crew**, or **Voyager Versus wins**), platform, community target, **points reward for each helper**, an optional **minimum contribution** to count as a helper, an optional **own due date** (otherwise the community goal's), and a description shown on the OBS panel and the website. Reached goals are paid from Missions › Points owed as before; a goal not reached by its due date shows as missed. The OBS panel, membership cards, medal descriptions, the public website and the Missions page use the new wording; the Hall of Fame keeps every past season.

## 2.20.47 (3 November 2026)

**Website: the real back of the card, with the stream streak.** On voyagercommand.com › My card, the Back is now the stream card's own Fleet Record side, drawn by the same template in the member's tier (Blue, Silver, Gold or Platinum, with the Ruby VIP / Emerald ribbons where they apply): Dreadnought, Voyager Versus, Missions & Seasons, and Crew & Community. Crew & Community now leads with **STREAM STREAK** — streams attended in a row on Twitch, with the best ever and total streams attended — on stream and on the site. A third side, **Medals**, shows the card's medal wall; what is still to earn is listed under it. Members who typed !voyager private keep the streak and months subscribed hidden; with the site's Activity switch off they show as Hidden. The card data in crew.json now carries the back (`back`) and the VIP / Emerald flags; the site falls back to a short record until the next publish.

## 2.20.46 (3 November 2026)

**Fleet alerts: original hero ship replaces the last third-party model.** The Fleet alerts overlay's hero is now the **Voyager Sovereign-class carrier**, an original design built from primitives when the overlay loads (`fleet-hero.mjs`): a chamfered main hull, wide hangar sponsons with lit flight decks, raised engine nacelles, a bridge tower, four stern engines and a dorsal battery deck. The RSI Polaris data (`fleet-assets/polaris-data.js`, 11.6 MB) is removed, so the install is smaller and the overlay loads faster. Hull fittings, breach sites and navigation lights now find the hull by surface probe instead of baked coordinates, and the Build, Launch, Fleet, Battle and Repair sequences, dock, cameras and weapons are unchanged. Together with 2.20.45, no Star Citizen / CIG geometry remains anywhere in Voyager. Visual build 1.14; setup page and credits updated.

## 2.20.45 (3 November 2026)

**Original Voyager fighters replace the third-party ship meshes.** Voyager Versus now flies three ships of Voyager's own design, built from primitives when the arena loads (`voyager-ships.mjs`): **VX-01 Dart** (light interceptor: slim hull, swept delta wings, wingtip guns, twin engines, V-tail), **VX-02 Bulwark** (heavy gunship: broad armoured hull, straight wings, four engines, chin cannons, dorsal turret) and **VX-03 Wraith** (stealth strike fighter: faceted wedge, blended wings, canted fins, slot exhaust). The Star Citizen holoviewer meshes, the CTM decoder and the old ship icons are removed; the hangar portraits, hangar copy, fleet preview page and credits are updated. Loadouts, weapons, effects and chat commands are unchanged (`!ship interceptor|sentinel|phantom`).

## 2.20.44 (3 November 2026)

**Dreadnought speed goals: Legendary and Hero kills with a points bonus.** Destroy the Dreadnought within **1 minute** of the battle starting and every pilot who fought earns the new **Legendary Strike** medal; within **2 minutes**, **Hero of the Fleet** (a Legendary kill counts for both). Either adds a **10% bonus** to each fighting pilot's victory points (100 → 110), shown in Missions › Points owed with the kill time. The overlay counts down the time left to the next goal under the clock during the fight and stamps the result card ("⚡ LEGENDARY STRIKE · DESTROYED IN 0:48"); chat gets the same announcement. Both medals have four grades (1 / 5 / 15 / 40 kills) and appear on the Medals overlay, membership cards and !medals. Times and bonus are in Voyager Dreadnought › Settings (0 turns a goal off).

## 2.20.43 (3 November 2026)

**Connect chat from the home page.** The "Connect chat" button from Voyager Versus › Stream setup now also sits at the top of Home, next to Open Voyager Versus, with a live status dot. One click connects Voyager's host to Streamer.bot using the address and password saved in Settings (`config.js`), read on the host, so there is nothing to type and the password never reaches the page; Disconnect appears while connected. Host control `type: "connect_saved"`.

## 2.20.42 (3 November 2026)

**Streamer.bot actions page fixes.** The "Play the Silver/Gold upgrade animation" presets are gone: in your Streamer.bot those are sub-action groups inside `THRESHOLD POINT CHECK` and the purchase actions, not actions of their own, so they could never run; "Run the giveaway threshold check" is the way to play them. When Voyager hasn't heard from the Goal FX overlay, the page now says what to do (OBS keeps the overlay page it loaded before an update: right-click the source › Refresh cache of current page). The Goal FX overlay reloads itself when it sees a new Voyager version, so that step isn't needed after this one.

## 2.20.41 (3 November 2026)

**Run your Streamer.bot actions from Voyager.** New page *Setup › Streamer.bot actions* (`Voyager_Streamerbot.html`). It lists every enabled action Streamer.bot reports, grouped as in Streamer.bot, each with a Run button, and a set of Voyager presets with the right arguments filled in: read the goal percentages from OBS, run the giveaway threshold check, play the Silver or Gold upgrade animation, scan the tier groups or broadcast a ledger snapshot (`Voyager - Points Ledger`), export medal data now, post a check message to chat through the Medals, Membership Card or Dreadnought action (all platforms or one), and send a test support alert to OBS (stage, name, amount, months, platform). Runs go through Voyager's own Streamer.bot connection and are the same as pressing Run in Streamer.bot (no test flag). A log shows the last 40 runs with the outcome. Host routes: `GET /api/streamerbot`, `POST /api/streamerbot/run` (local token).

**Goal FX celebrations from Voyager.** The same page plays the Silver, Gold or Platinum celebration on the `Voyager Goal FX` overlay and can re-arm it, without touching any points. The overlay now also polls Voyager (`/api/goalfx/overlay`, every 2 s, same-origin when opened from the Voyager host, otherwise `http://127.0.0.1:8740`, `?voyager=port` to change) and the page shows whether the overlay is open in OBS.

## 2.20.40 (3 November 2026)

**Goal FX 2.0 in the glass design, lifting off the goals strip.** The giveaway-goal celebration now ships with Voyager as `Voyager_Goal_FX.html` (point your existing "Voyager Goal FX" browser source at it): the tier's glass tile lifts off the goals strip (`?from=x,y,spread` says where the strip sits), flies to the centre and opens into the tier emblem, GOAL REACHED in the tier metal, rings, sparks and confetti, then folds back. Same Streamer.bot reader and upgrade hold as Goal FX v1.3. `goal-fx/Voyager_OBS_Bridge.cs` is the reader with the Platinum target corrected to 200,000 (was 220,000): paste it into Voyager - Read OBS Percentages. Setup: Voyager guide › Goal FX.

**Doubled sounds removed.** The 2.20.37 upgrade sound on the tier-up card and the 2.20.38 goals-strip celebration and sound are gone: Streamer.bot's upgrade animation groups already play the alert, and Goal FX celebrates met goals.

## 2.20.39 (3 November 2026)

**Goals strip celebration off by default.** The existing full-screen Voyager Goal FX source (Goal FX package v1.3, with its Streamer.bot reader) already celebrates a met giveaway goal, so the strip's own 2.20.38 goal-met animation and sound now only run with `?goalfx=1` on the source address. Nothing else changes.

## 2.20.38 (3 November 2026)

**Giveaway trigger met: animation and sound.** When Silver, Gold or Platinum community points cross their threshold live, the goals strip (`Voyager_Bucket_Overlay.html`) comes on screen, that tier's tile flares with a shockwave and sparks, a GOAL MET · GIVEAWAY UNLOCKED · STELLAR SUNDAY stamp slams in, and the upgrade alert sound plays; the strip stays up until the sound ends. `?sound=0` silences it, `?volume=60` sets the level. Only a crossing seen live fires it. The design preview has a "Gold goal met" button.

## 2.20.37 (3 November 2026)

**Upgrade alert sound.** When someone upgrades with `!upgrade` and the tier-up card plays on `card.html`, the supplied alert (`sounds/tierup.mp3`, 24 s) plays with it and the new card stays on screen until the sound has finished. On/off and volume in Membership cards (defaults on, 80); the control page's live view is muted so you only hear it once, with a "Play the alert sound here" button to check it. The sound comes out of the card.html browser source in OBS: tick "Control audio via OBS" on that source if you want it in your mixer.

## 2.20.36 (2 November 2026)

**Gifted subs: 100 points each.** The card ceremony after a gift-sub Fleet alert now shows +100 points per gifted sub by default (Membership cards › After Fleet alerts; saved settings keep whatever you set), and the member manual's points table says 100 per gifted sub. The points themselves are paid by the Currency System in Streamer.bot: set its Gift Sub amount to 100 there.

## 2.20.35 (2 November 2026)

**Reset for a new stream (Community › Chat engagement › Daily muster).** A button that resets the per-stream counters on the spot: everyone can `!report` again, squadron chat points start counting again for this stream, arrival cards can play again and Captain's Log allowances return. Points already earned or owed are not touched. The page also shows when the current stream started. Voyager still resets on its own when Twitch goes live or after 4 hours without chat.

## 2.20.34 (2 November 2026)

**Kick and YouTube cards on the website.** The site's card lookup (`crew.json`) carried only the top 2,000 members by lifetime points, so a viewer's Kick or YouTube account, which usually has far fewer points than their Twitch one, often fell below the cut-off and had no card to find. The file now always includes every Kick and YouTube member and every Silver, Gold or Platinum member in addition to the top 2,000. The on-stream `!voyager` card was never affected.

## 2.20.33 (2 November 2026)

**Partner logo rotation (new OBS source).** `Voyager_Partner_Logos.html` shows the Voyager, MDA009, The Unprofessionals, Tobii, CG and Thrustmaster logos one at a time in the bottom-right corner: each fades and floats in, holds for 30 seconds with a soft light sweep, fades out, then 10 seconds of nothing before the next, looping. Transparent, needs no connection. Options on the address: `show`, `gap`, `pos` (br/bl/tr/tl/c), `size`, `logos` (choose and order), `dark=0` for the black Thrustmaster mark. Logos are in `partner-logos/` as trimmed transparent PNGs (the Thrustmaster wordmark had its white background removed and is supplied in white and black). Setup: Voyager guide › Partner logos.

## 2.20.32 (2 November 2026)

**Fleet alerts visual 1.13: space lighting.** The follow, sub, gift, resub and bits sequences are now lit like orbital footage. The hull reflects a sun, a blue planet and stars instead of a studio room; one hard sun gives real shadow sides with blue planetshine underneath; the Polaris carries navigation lights (red port, green starboard, white strobe, tail and nose) once complete; the dock is toned to industrial grey with hazard amber on the clamps; and a soft starfield glow sits behind the ship while an alert plays, fading with it. Draw calls and triangles are unchanged and there is no post-processing, so performance is the same as 1.12. Refresh the `Voyager_Fleet_Overlay.html` source cache; add `?look=studio` to the source address to keep the old look. The release workflow now bundles the renderer from source.

## 2.20.31 (2 November 2026)

**Goals strip on a timer.** The giveaway goals strip now appears every 5 minutes for 30 seconds: the heading fades in, the Silver, Gold and Platinum tiles fly in one after another, the bars fill from empty, and it folds away again. The first appearance waits for live figures. Add `?every=300&show=30` (seconds) to the Browser Source address to change the timing, or `?always=1` to keep it on screen as before. The design preview has a "Play the 30-second appearance" button.

## 2.20.30 (2 November 2026)

**Giveaway goals strip in the glass design.** `Voyager_Bucket_Overlay.html` (Silver, Gold and Platinum thresholds) loses its outer bordered box. The three goals are now separate glass tiles with cut corners, the same surface as the membership card, with metal percentages and bars in each tier's metal, the tier line along the top and a transparent strip around them. The heading row keeps the Voyager brand, your logos and the connection status without a frame. Same 3840 x 480 source, same data; refresh the browser source cache.

## 2.20.29 (2 November 2026)

**Emerald Elite ribbon.** Members of your moderators' group in Streamer.bot get a green "★ EMERALD ELITE ★" ribbon on their membership card, on every side, on stream and on voyagercommand.com. Someone who is both VIP and Emerald gets one ribbon that runs red into green ("RUBY VIP · EMERALD"), so nothing covers the card title. **Needs the updated `Voyager_Points_Engine.cs`** in the Voyager - Points Ledger action (see the Points setup guide): the ledger now also reads the first group it finds named EMERALD GROUP, MODS GROUP, MOD GROUP, MODS, MODERATORS, MODERATOR GROUP or MODERATORS GROUP. Previews: Membership cards › Emerald Elite ribbon, VIP + Emerald.

## 2.20.28 (2 November 2026)

**Ruby VIP ribbon.** Members currently in your Streamer.bot VIP GROUP get a red "★ RUBY VIP ★" ribbon across the top-right corner of their membership card, on the front, the stats side and the medal wall, on stream and on voyagercommand.com. It follows the group: when VIP status is removed the ribbon goes. The VIP flag travels with the Points Ledger members the Public website page already sends to Voyager (keep that page open as before). Preview: Membership cards › Ruby VIP ribbon.

## 2.20.27 (2 November 2026)

**Chat engagement uses the same round emblems.** The arrival, `!report`, squadron enlistment and Captain's Log cards on `engage.html` now carry the medal-style Voyager medallion (ticked rim, space disc, star) in the event's colours, the Bridge Quiz panel has one too, and each wing in the squadron panel gets a small one in its colour.

## 2.20.26 (2 November 2026)

**Round medals, modelled on the Voyager roundel.** Every medal symbol is now a round medallion in the style of the Voyager emblem: a lettered metal rim in the grade's metal (bronze, silver, gold, legend), a dark space disc with a horizon glow, the four-point Voyager star at the top and the medal's own mark in the centre. The same mark is used everywhere a medal appears: the membership card's medal row and medal wall, the on-stream medal announcements (`medals.html`), the companion site (Medals tab, Hall of Honour, card back) and the member manual.

## 2.20.25 (2 November 2026)

**Chat replies stay on their platform.** The `!report` muster line is now posted on the platform the reports came from (one line per platform; a Kick report is announced on Kick only), and `!squadron` / `!log` replies go to the viewer's own platform. The Bridge Quiz and Comms Relay still post everywhere. **Needs the updated `Voyager_Medals.cs`** pasted into the Voyager - Medals action (Compile, Save); until then lines go to every platform as before. See the Medals setup guide.

## 2.20.24 (2 November 2026)

**!report pays at most 2 points.** Accounts are per platform (a Twitch, Kick and YouTube account never merge), so one person on all three can muster three times a stream. The reward is now capped at 2 points per report (Chat engagement › Daily muster, 0–2); a saved reward above that is brought down to 2 on start. The hint on that page now says where muster points are paid from: Missions › Points owed › Pay all. Member manual updated to match.

## 2.20.23 (2 November 2026)

**Cards after Fleet alerts: new followers are presented, and support lands on members' cards live (Community › Membership cards).**

Voyager now listens to the "Voyager - Fleet Alerts" queue. When a follow, sub, resub, gift-sub or bits alert plays its Fleet animation, a card follows on the same `card.html` source once the animation (and any alerts queued right behind it) has finished:

- **New follower.** A gold WELCOME title card, then the follower's brand-new Blue Explorer card is presented: NEW RECRUIT, member since today, and the follow reward counting onto it.
- **Subs, resubs, gift subs and bits.** The member's card opens, a data-link sweep crosses it and a ★ FLEET SUPPORT ★ banner names the event (RESUBSCRIBED · 15 MONTHS, 5 GIFT SUBS, 500 BITS). The banner clears and the tiles that changed flash and count to their new values with floating tags (+1 MONTH, +250 POINTS, +2 HONOUR), a "+points" headline plays, and a medal the support just earned or upgraded (Loyal Subscriber, Fleet Gifter, Gift Bomb, Power Supply) slams onto the medal row with NEW MEDAL / UPGRADED.
- **Settings:** switch the follower card and the support update on or off, and set the points each event pays (defaults 50 / 250 / 5 / 20 per gift / 1 per Bit; 0 leaves points out). Months, gifts and medals come from the alert itself.
- **Previews** for each of the five ceremonies in Membership cards; Fleet Control's "Send test to OBS" also plays its card.
- Raids have no supporter card. Alerts that ended more than 30 seconds before Voyager heard of them are skipped.

Also: the tier-up and promotion banners now fade as intended, and long single-word medal names fit under their tiles.

## 2.20.22 (1 November 2026)

**Chat engagement: six new ways to get chat talking (Community › Chat engagement).**

1. **Comms Relay.** During a Dreadnought fight, plain chat charges a relay (meter under the hull bar). At 50 messages the whole fleet fires a barrage for 2% of the hull. One message per viewer every 5 seconds counts, on Twitch, Kick and YouTube.
2. **Daily muster · `!report`.** Once a stream, viewers report for duty: an on-stream card, one grouped chat line every 20 seconds, a streak for streams in a row, and 10 Voyager points (0–50).
3. **Bridge Quiz.** Ask a question (or set one every N minutes). The first correct answer in chat wins 25 points (0–50). Ten starter questions about space and Voyager; add your own, with several accepted answers each. Shown on stream with a countdown.
4. **Squadrons · `!squadron red | gold | blue`.** A weekly squadron war: chat (up to 60 messages a stream), missions finished, Dreadnought damage and Versus wins score for your squadron. Viewers can switch once every 30 days. Show the standings on stream for 60 seconds or until hidden; the public site shows them under Boards.
5. **Arrival cards.** The first time a Silver, Gold or Platinum member (your choice), or anyone promoted since last time, chats each stream, a "now on the bridge" card slides in with their tier and naval rank.
6. **Captain's Log · `!log <moment>`.** Viewers log moments during the stream (3 each, no links). Pin the best in Voyager Control; pinned entries from your latest stream become the Captain's Log on voyagercommand.com.

- **New OBS source:** one Browser source at `http://127.0.0.1:8740/engage.html` (1920 × 1080) for arrival, muster, enlistment and log cards, the quiz and the squadron panel.
- Muster and quiz points are listed in Missions › Points owed and paid from there, like mission rewards. Chat replies go out through the Voyager - Medals action.
- Public website: new switches for **Squadron war** and **Captain's Log**; new copy buttons for `!report`, `!squadron` and `!log`.
- Fix: a chat reply while Streamer.bot was offline could stop the Voyager host. Replies are now skipped quietly instead.

## 2.20.21 (1 November 2026)

**Missions and medals now work together, with mission rewards capped at 50 points.**

- **Every mission works toward a medal.** Missions › each mission shows the medal it advances (Regular Pilot, Point Collector, Versus Ace, Loyal Subscriber, Fleet Gifter, Sub Streak…), and finishing any mission still counts toward Mission Runner and Full Spectrum.
- **New medal mission types**, each counting this week's progress on the same thing a medal tracks: watch hours live (Time Watched), chat messages (new **Comms Officer** medal), streams in a row (Unbreakable), Dreadnought fights and victories (Dreadnought Slayer), Dreadnought damage and MVPs (Top Gun), and torpedoes (Torpedo Run).
- **Mission ideas:** 13 ready-made missions to add with one click: Night Shift, Comms Check, Hold the Line, Boarding Party, Dreadnought Down, Heavy Hitter, Top Gun, Torpedo Run, Arena Rookie, Shore Leave Cancelled, Quartermaster, Care Package and Re-enlist (up to 8 missions run at once).
- **50-point cap:** each mission pays at most 50 Voyager points. Existing missions above 50 were lowered to 50 (unpaid rewards from this and last week now pay 50; anything already paid is unchanged). Match your Currency System also stops at 50 for missions; season goals keep their full rewards.
- **New medal: Comms Officer** (100 / 1,000 / 5,000 / 20,000 chat messages), counted from 2.20.19.
- The public site's mission cards say which medal each one works toward, and each medal lists this week's matching mission. The on-stream missions panel shows the new mission types.

## 2.20.20 (1 November 2026)

**My card on voyagercommand.com: the front is the card from stream, the back has everything else.**

- **Front:** the exact membership card viewers see on stream when they type `!voyager`. It uses the same card design and is built by the same code, so the tier, callsign, member ID, member since, points, lifetime points, time watched, Versus, season, Dreadnought, months subscribed, Honour, six medals, naval rank and next-tier bar all match. On phones, **⤢ Full screen** shows it sideways at full size.
- **Back:** only what the front doesn't show: Dreadnought victories, MVPs and damage, Versus battles and best streak, missions, season points and podiums, giveaways won, streams attended and best watch streak, chat messages, gifted subs, best sub streak, days with the crew, and the full medal wall with the medals still to earn.
- Tap the card (or use Front / Back) to flip it.
- With **Activity on cards** off, the front shows "Hidden" for time watched and months subscribed. `!voyager private` shows "Private", as on stream.
- Update the app so it publishes the card fronts; until then My card shows the back only with a note.

## 2.20.19 (1 November 2026)

**More on the back of each card at voyagercommand.com › My card.**

- New **Activity** section on the back: hours watched and streams attended, watch streak (and best ever), chat messages, months subscribed (and best sub streak), gifted subs, Voyager points balance, days with the crew and best Versus win streak — alongside the Dreadnought, Versus record, missions, season and giveaways already there.
- **Chat messages** are now counted by Voyager for Twitch, Kick and YouTube (from this version on, so everyone starts at 0).
- Members who type **!voyager private** keep their hours watched and months subscribed hidden on the site, as on their card. Bits and other money are never published.
- New switch in Public website › What is shared: **Activity on cards** (on). Turn it off to publish only the service record and medals.

## 2.20.18 (1 November 2026)

**Find your card shows both sides of the membership card.**

- On voyagercommand.com › My card, the card now has a **front** and a **back**. Tap the card (or use the Front / Back buttons) and it flips over in 3D.
- **Front:** tier, name, all-time place and lifetime points, naval rank with insignia and progress to the next rank, and the top six medals with Honour.
- **Back (service record):** Honour, Dreadnought (fights, victories, MVPs, damage), Voyager Versus record and win rate, missions completed, season place and points, giveaways won and when they joined the crew, then the full medal wall with the medals still to earn.
- The back only uses games, missions, seasons and wins (already shown on stream); watch time, subs, gifts and Bits are never published.
- A link straight to `voyagercommand.com/#crew` now opens My card.
- Update the app so it publishes the service record; until then the back shows the medal wall only.

## 2.20.17 (1 November 2026)

**The public website is now a stream companion app (voyagercommand.com).**

- **Tabs:** Live, My card, Medals, Boards, Winners and Guide. On phones they sit along the bottom like an app; the site can be installed to the home screen and opens instantly, even offline (showing the last update).
- **Live:** an on-air badge (from chat activity), watch links, one-tap copy buttons for `!voyager`, `!medals`, `!join`, `!fire`, `!enter` and `!entergiveaway`, the **Dreadnought** (boarding countdown, hull bar, pilots, time left and top pilots during a fight; results and recent fights afterwards), giveaways, Voyager Versus and this week's missions.
- **My card:** viewers search their name to see their membership tier, naval rank with insignia and progress to the next rank, all-time place, lifetime points and every medal (earned in their grade's colour, the rest locked). The page remembers who they are next time.
- **Medals:** the Hall of Honour, the latest medals awarded, and every medal with how to earn it and its four grade targets. Secret medals keep their secret.
- **Ranks:** the twelve-rank ladder with how many crew hold each, the senior officers and recent promotions.
- **Privacy:** five new switches in Public website › What is shared (on air, Dreadnought, ranks, medals, crew lookup). The crew lookup (`crew.json`, top 2,000 by lifetime points, refreshed every 10 minutes) is only published with Show viewer names on. Never published: watch time (only medal grades, as on the cards), ticket balances, user IDs or logins.
- Update the app so it publishes the new information; the website itself is already live.

## 2.20.16 (1 November 2026)

**More exciting membership card reveals, promotions and tier-ups.**

- **Every card (`!voyager`):** a warp-speed starburst, a beam of light that opens into the card like a hologram, stats that count up, medals that pop in one by one with sparks in their colour, and the naval rank stamping on with a gold shockwave. The card then floats gently with a light sweep across the glass, and folds back into a beam when it leaves.
- **Promotions:** a gold **PROMOTED** title card slams in with the member's name and old → new rank. The card opens showing their old insignia, which charges up and flips to the new one with a shockwave, a fountain of gold embers, a screen shake, the rank name decoding to the new title and gold confetti, before the promotion banner appears.
- **Tier-ups (Silver, Gold, Platinum):** the old card charges with sparks, then explodes in the new tier's colour with a screen shake before the new card opens, followed by confetti.
- No Streamer.bot changes. Refresh the membership card browser source in OBS after updating. Use the preview buttons on the Membership cards and Ranks pages to see each one.

## 2.20.15 (1 November 2026)

**Membership cards show each viewer's medals and naval rank clearly.**

- **Medals:** the medal row on the front of the card now shows each earned medal in its grade's metal (bronze, silver, gold or prismatic Legend), with a clearer icon and the medal's name underneath. Up to six are shown, best first. A viewer with none yet sees how to start earning them.
- **Rank:** the naval rank now has its own panel under the tier emblem: "NAVAL RANK", a larger sleeve-lace insignia, the rank name, and their all-time place and lifetime points.
- **Fairer ranks:** lifetime points are now never less than the points someone currently holds. Before, points earned before Voyager started counting were missed, so long-time members showed a lower rank than they'd earned.
- No Streamer.bot changes. Refresh the membership card browser source in OBS after updating.

## 2.20.14 (1 November 2026)

**Ticketed giveaway: show and hide the on-screen panel any time, and it gets out of the way of the winner reveal.**

- **Show ticket panel** and **Hide ticket panel** in Ticket controls now work at any time, with or without a ticketed giveaway running. Before, both were greyed out until a giveaway existed, so a panel already on screen couldn't be hidden. Hide takes the shared panel off screen whatever it is showing.
- **Draw winner**, **Reroll** and **Confirm** no longer pop the panel onto the stream. They hide it instead, and the countdown, buildup, wheel and winner play on their own. Press Show ticket panel to bring the list back afterwards.
- While a reveal plays in another source (such as the main Giveaway overlay), the Leaderboard panel keeps its list off screen so it never sits over the animation.
- No Streamer.bot changes. Refresh the Leaderboard panel browser source in OBS after updating.

## 2.20.13 (1 November 2026)

**New Ranks page in Voyager Control (Community › Ranks).**

- **The ladder:** all twelve Royal Australian Navy officer ranks with their sleeve-lace insignia, the lifetime points each one needs, the leaderboard place the flag ranks need, and how many crew hold each rank. Click a rank to list its holders.
- **Fleet roster:** everyone with lifetime Voyager points, by all-time place, with their rank, membership tier, platform and a progress bar to their next rank ("28,000 to Lieutenant Commander"). Search by name and filter by rank or platform.
- **At a glance:** ranked crew, flag officers (Commodore and above), promotions in the last 7 days and the senior officer.
- **Recent promotions:** every promotion is now logged, including those below the on-stream threshold.
- **Settings:** the rank settings moved here from Membership cards (show ranks, chat announcements, which promotions show on stream, points for each rank), with a reset to the default points and a promotion card preview.
- No Streamer.bot or OBS changes.

## 2.20.12 (1 November 2026)

**The Dreadnought is easier to defeat.**

- Less hull: 1,000 plus 150 per pilot (was 4,000 plus 350), and 75 per late joiner (was 150). With 10 pilots it now has 2,500 hull instead of 7,500.
- `!fire` hits harder and more often: 15–30 damage (was 12–22) every 3 seconds (was 4). Critical hits still triple it.
- Four minutes on the clock (was three).
- Its return fire knocks pilots out for 6 seconds (was 10), every 20 seconds (was 15; 10 when enraged, was 8).
- Cheers, gifted subs, the shield at 50% and victory points are unchanged.
- If your saved Dreadnought settings were still on the old defaults they move to the new ones automatically; any value you changed yourself is kept. Everything can still be tuned on the Dreadnought page.
- No Streamer.bot or OBS changes.

## 2.20.11 (1 November 2026)

**Ticketed giveaway reveals now always play on stream, in exactly one OBS source.**

- The shared **Leaderboard panel** (`Voyager_Leaderboard_Panel.html`, the source the Ticket control page uses) now plays a ticketed draw's countdown, buildup, 30-second wheel and winner even when the panel is hidden or showing a different leaderboard. Before, the reveal only played while the ticket list itself was on screen, so a draw made after hiding the panel or switching leaderboards showed the winner in Ticket controls but nothing on stream.
- One rule now decides which source plays each reveal: the main **Giveaway overlay** first, then the **Leaderboard panel**, then the separate **Ticket overlay**. A source only steps aside when a higher one is on screen and actually playing that same reveal; if it doesn't start within 2.5 seconds, the next one plays it. This replaces the 2.20.10 hand-off, which could silence the Ticket overlay while the main overlay sat in a scene that wasn't live.
- No Streamer.bot changes. Refresh the Giveaway overlay, Leaderboard panel and Ticket overlay browser sources in OBS after updating.

## 2.20.10 (1 November 2026)

**Every giveaway reveal now plays the same way, from the same OBS source.**

- The main **Giveaway overlay** (`Voyager_Giveaway_Overlay.html`, the one that plays impromptu and member giveaways) now also plays **ticketed giveaway** reveals: the same 10-second countdown, buildup, 30-second wheel (segments sized by tickets), winner reveal, claim timer and congratulations. Before, a ticketed draw only showed in the separate Ticket overlay source, so with just the main overlay in OBS nothing appeared.
- If you also keep the **Ticket overlay** in OBS for its ticket leaderboard panel, it now steps aside during reveals when the main overlay is running, so the animation and sound never play twice. On its own it still plays the reveal as before.
- Add `?tickets=0` to the main overlay's address if you ever want it to ignore ticketed giveaways.
- No Streamer.bot changes. Refresh both giveaway browser sources in OBS after updating.

## 2.20.9 (31 October 2026)

**Fix: the giveaway wheel didn't appear during the winner reveal.** Since 2.16, impromptu giveaways keep recent winners in the pool ("can enter, can't be drawn"). The Giveaway Engine leaves them out of the draw, but the wheel still counted them, so its pool no longer matched the saved draw and it stayed hidden for safety. The wheel now leaves those entrants off too, so it matches the draw exactly and spins to the real winner. Member and ticketed giveaways were not affected. No Streamer.bot changes; refresh the giveaway browser source in OBS after updating.

## 2.20.8 (31 October 2026)

**Kick (and YouTube) chat now reach Voyager directly.**

- Voyager used to hear only Twitch chat itself; Kick and YouTube only worked if a Streamer.bot command trigger forwarded them. It now also subscribes to Streamer.bot's **Kick ChatMessage** and **YouTube Message** events, so `!join`, `!fire`, `!voyager` (with `stats`, `badges`, `title`, `private`) and `!medals` work from Kick and YouTube chat even without the command triggers. Voyager Versus stays Twitch-only.
- A message that also arrives through a command trigger is only acted on once.
- The Dreadnought and Membership cards checklists show whether Kick/YouTube chat has been seen, and say so if Streamer.bot refuses those events (older Streamer.bot).
- Chat replies to Kick still go out through Streamer.bot's Kick connection (Platforms › Kick must be connected with a bot or broadcaster account).

## 2.20.7 (31 October 2026)

**Dreadnought: smoother animation and a pay-out button.**

- **No more stutter from resolution pumping.** The 60 fps governor used to resize every render target whenever a second ran a little slow, and it mistook OBS's 30 fps browser sources for a slow PC. It now learns the frame cap (30 or 60), only lowers resolution after 2 slow seconds in a row, only raises it after 15 good ones, never changes more than once every 10 seconds, and leaves the first 10 seconds alone while the scene settles.
- **Lighter HUD.** The pilot leaderboard, hull text, clock and labels are only rewritten when they change (they were rebuilt 60 times a second), and the server clock is smoothed so countdowns don't jitter.
- **Pay victory points** on the Voyager Dreadnought page: after a victory it lists every pilot who fought and pays them all with one button, through the Points Ledger's audited adjustment (same as Missions › Points owed, which stays in step). Failed payments show why and can be retried; paid pilots are never paid twice.
- OBS: refresh the Dreadnought browser source after updating.

## 2.20.6 (31 October 2026)

- **Membership card: only the card is on screen.** The OBS overlay is cut to the card's own cut-corner outline, so the space scene and glow around it are gone. Add `?frame=full` to the address to bring the surrounding scene back.
- The Voyager points tile reads "Balance for !upgrade" on one line.

## 2.20.5 (31 October 2026)

**Clearer Streamer.bot checklists** on the Voyager Dreadnought and Membership cards pages, so you can see exactly which link is missing:

- Is Voyager connected to Streamer.bot; is there exactly one **enabled** action with the exact name (or is it missing, disabled or duplicated); has Voyager seen Twitch chat; have events arrived from the action.
- **Send test message** on the Dreadnought page runs the action and posts a line in chat, proving it is installed, compiled and reachable.
- The trigger reminder is no longer shown with a tick, since Voyager can't check triggers.
- A missing action is re-checked every 20 seconds instead of every 5 minutes, so the checklist updates soon after you add it.

## 2.20.4 (31 October 2026)

**Fix: `!voyager` didn't show the card when the Streamer.bot command wasn't reaching the new action.**

- Voyager now reads Twitch `!voyager` straight from chat and asks the **Voyager - Membership Card** action for the viewer's tier and points. If that action isn't installed, isn't found or doesn't answer within 3 seconds, Voyager shows the card from its own Points Ledger data (tier, balance, leaderboard place). A request that arrives both ways shows once.
- The Public website publisher now passes each member's tier to Voyager for that.
- YouTube and Kick `!voyager` still go through the Streamer.bot command trigger.

## 2.20.3 (31 October 2026)

**Dreadnought fixes.**

- **Black box over the Dreadnought as it flies in.** One invalid (NaN/infinite) pixel from the ship's lighting could spread through the bloom passes into a large black rectangle. The bloom, final image and ambient-occlusion passes now discard invalid values (also in Voyager Versus). The ship's 2,200 hull details and 760 windows no longer get culled while it is partly off screen.
- **!join (and !fire) from Twitch chat work even without the Streamer.bot command trigger**: Voyager reads them straight from chat while a fight is running. The action's copy of the same message is ignored, so nobody boards twice or fires double.
- `Voyager_Dreadnought.cs`, `Voyager_Medals.cs` and `Voyager_Membership_Card.cs` work out the platform from `userType` when `commandSource` is missing, and a viewer without a user ID can still board (keyed by login). Paste the new Dreadnought file into its action and Save and Compile.
- OBS: refresh the Dreadnought browser source (or tick "Refresh browser when scene becomes active") so it loads the new version.

## 2.20.2 (31 October 2026)

**Fix: Voyager - Membership Card did not compile in Streamer.bot** (CS0234 "Linq does not exist in the namespace System", CS1061 / CS1955). `Voyager_Membership_Card.cs` (v1.1) and `Voyager_Medals.cs` (v1.2) no longer use System.Linq at all, so they compile with Streamer.bot's default references whatever the action's References tab holds. Paste each new file into its action's Execute C# Code and Save and Compile. The reference check now also rejects `using System.Linq` in these actions.

## 2.20.1 (31 October 2026)

**Fix: Voyager - Medals did not compile in Streamer.bot** (CS0012 "ITypedList / IBindingList / INotifyCollectionChanged ... add a reference to System"). `Voyager_Medals.cs` is now v1.1: it reads Fleet Alerts history and giveaway winners with plain loops, so it compiles with Streamer.bot's default references. Paste the new file into the action's Execute C# Code and Save and Compile. A new check stops this from coming back in the Medals, Membership Card and Dreadnought actions.

## 2.20.0 (31 October 2026)

**Naval ranks** on the membership card. **No new Streamer.bot steps** beyond 2.19's Voyager - Membership Card. Updating from 2.16? Follow `UPDATE_2.20_SETUP.html` (Help › Updating to 2.20), which covers 2.17 to 2.20 in one pass.

- Twelve Royal Australian Navy officer ranks earned by **lifetime Voyager points** (spending on `!upgrade` never lowers a rank), ranked on the all-time leaderboard of those points: Midshipman, Acting Sub-Lieutenant (5,000), Sub-Lieutenant (15,000), Lieutenant (40,000), Lieutenant Commander (80,000), Commander (150,000), Captain (300,000), Commodore (600,000), Rear Admiral (1,000,000), Vice Admiral (2,000,000 and top 10), Admiral (3,500,000 and top 3), **Admiral of the Fleet (10,000,000 and #1 all-time, one holder)**.
- The card shows the sleeve-lace insignia, rank and "#6 ALL-TIME · 214,560 POINTS EARNED" under the tier title, and a **Lifetime points** tile with the points to the next rank. Bucket accounts are left out of the leaderboard.
- **Promotions**: announced in chat (grouped) and, from Lieutenant Commander up, a PROMOTED card on stream. The first check records everyone's current rank quietly.
- Voyager Control › Membership cards: turn ranks on or off, edit every rank's points, choose which promotions show on stream, see how many viewers hold each rank, and preview a promotion.

## 2.19.0 (31 October 2026)

**The new `!voyager` membership card**, built on your existing tiers and upgrade logic, alongside the Voyager Dreadnought (2.17) and Voyager Medals (2.18). **New Streamer.bot action: Voyager - Membership Card** (see `MEMBERSHIP_CARD_SETUP.html`, which also lists what your current Streamer.bot setup still needs).

- **Tier glass card** in Blue Explorer, Silver Sentinel, Gold Commander and Platinum Vanguard (ultraviolet) colours: chrome titles, faceted crest, machined roundel, planet and nebula backdrop. OBS source `/card.html` (`?backdrop=0` for the card alone), one card at a time with a tier entrance (scan, chrome sweep, crest flare, ultraviolet pulse).
- **Live data**: points balance and leaderboard place (from your `points` variable), lifetime points, time watched and streak, Versus record, season rank, Dreadnought, months subscribed, Honour, six best medals, a callsign and a member ID and member-since date.
- **Next-tier bar from your upgrade prices**: Silver 1,200 points, Silver → Gold 1,800, Gold → Platinum 17,000 (as in your purchase actions), with "type !upgrade" once affordable.
- **`!voyager stats`** (Fleet Record) and **`!voyager badges`** (Medal Wall) back sides; **`!voyager title <medal>`** picks a callsign; **`!voyager private`** hides time watched and months subscribed.
- **Tier-up ceremony**: when someone is added to SILVER, GOLD or PLATINUM GROUP (by !upgrade, a purchase or a FAST TRACK sub), the old card charges, flashes and reveals the new tier with a TIER UP banner.
- Tiers, `!upgrade`, purchases, bucket accounts, threshold giveaways and upgrade sounds are unchanged. Giveaway ticket balances are never shown.
- **Voyager Control › Membership cards**: previews for every tier, side and the tier-up, seconds on screen, per-viewer cooldown, upgrade prices and a setup checklist.
- Medals now record Dreadnought damage and fights joined (shown on the card).

## 2.18.0 (31 October 2026)

**Voyager Medals**: medals viewers earn for their time with the crew, their support and taking part. **New Streamer.bot action: Voyager - Medals** (see `MEDALS_SETUP.html`).

- **24 medals in four grades** (Bronze, Silver, Gold, Legend) plus four special medals. Built to reward the viewers who have been here longest and contributed most:
  - **Time & loyalty**: Time Watched (10 h → 1,500 h), Follower Since (3 months → 4 years), Unbreakable (streams in a row), Regular Pilot (stream days).
  - **Subs & support**: Loyal Subscriber (months), Sub Streak (months in a row), Fleet Gifter (gifted subs), Gift Bomb (biggest single drop), Power Supply (Bits, Kicks and Super Chats), Goal Breaker (season sub goals).
  - **Hall of Honour** (by rank): Fleet Patron (top supporters), Elder of the Fleet (longest-serving), Season Patron.
  - Versus & Dreadnought, Community (points, missions, seasons, giveaway wins) and Special (Founding Crew until Season 2 ends, First Contact, and two secret medals).
- **Honour rating**: 1, 2, 4 and 8 stars per grade; the loyalty, support and Hall of Honour medals count double. Shown in `!medals` and the Medals page's Hall of Honour.
- **Prestige only**: medals never pay points or giveaway tickets and never change anyone's odds. A medal is never taken away.
- **`!medals`** in chat (Twitch, YouTube, Kick): medal count by grade, Honour and rank, latest medal and the closest next grade. One reply every 30 seconds per viewer.
- **Announcements**: grouped chat lines (at most one every 20 seconds) and a glass medal pop-up on stream (`/medals.html`, Silver and above by default). The first run awards everyone's history quietly with one summary line.
- **Voyager Control › Medals**: change any grade target, switch medals off, choose what shows on stream, preview the pop-up, see recent unlocks and the Hall of Honour.
- The Dreadnought now records the killing blow and passes each fight's pilots, torpedoes and MVP to Medals.

## 2.17.3 (31 October 2026)

The Dreadnought's photoreal lighting comes to **Voyager Versus**. **No Streamer.bot changes.**

- Versus ships (Gladius, Paladin, Sabre) in the battle arena, challenger splash and hangar now reflect the space scene (nebula, star, gas giant) instead of a studio light box.
- Ambient occlusion in the battle arena darkens intakes, panel gaps and the joins between hull sections. It's off with `?quality=low`.
- The lighting code is now shared by Versus and the Dreadnought (`space-lighting.mjs`). Gameplay, controls and overlays are unchanged.

## 2.17.2 (31 October 2026)

More photorealistic PBR for the Voyager Dreadnought overlay. **No Streamer.bot changes.**

- **Physically correct materials.** The armour is now painted plating (non-metal paint with realistic roughness) over steel, instead of everything behaving like bare metal. Paint chips and wears through at plate edges and in flecks, exposing bright bare steel. Seams are dark, vents are unpainted metal, and grime, run-off streaks and scorch marks change roughness as well as colour. All 4K/2K/1K texture sets are regenerated.
- **Image-based lighting from space.** Reflections now come from the actual scene (the nebula, the star and the gas giant, with cool and warm fill) instead of a studio light box, so metal and paint pick up believable highlights. The player ships get the same lighting.
- **Ambient occlusion.** A screen-space AO pass darkens crevices, the gaps between hull tiers and the bases of turrets and details, on both the Dreadnought and the fleet. It's off at `?quality=low`.
- **Bevelled edges.** Every hull edge and every hull detail block is chamfered, so edges catch thin highlights the way machined armour does.
- **Engine bells** are heat-tinted titanium (iridescent, brushed metal).
- **Painted markings** on the hull: the hull number XV-07, its class name, hazard chevrons and thruster-wash warnings, all worn so the plating shows through.

## 2.17.1 (31 October 2026)

Dreadnought visual overhaul and reward rule. **No Streamer.bot changes.**

- **If the Dreadnought escapes, no points are awarded** (and none for a fight ended early). The escape screen and chat message now say so.
- **New Dreadnought model:** a faceted, three-tier armoured hull with a ventral keel, command tower with lit bridge, 8 twin-barrel turrets that track the fleet, 5 engine bells with animated volumetric plumes, prow spikes, swept fins, hangar bays, comms dishes, about 2,000 hull details, 700 lit windows and blinking running lights.
- **4K PBR materials** made for it (base colour, normal, ambient occlusion/roughness/metal, emissive): weathered armour plating with seams, rivets, vents, hatches, run-off streaks and scorch marks. 2K and 1K versions are used automatically with `?quality=balanced` / `?quality=low`.
- **Cinematic rendering:** HDR with multi-level bloom, ACES tone mapping, 4K soft shadows, MSAA, impact lights that light the hull, hex-shield ripples where shots land, sparks and smoke trails, fires and smoke that spread as the hull is damaged, a breakup with flying debris on victory and a jump-to-light-speed escape.
- **4K space backdrop** (nebula and star field) with a gas giant and atmosphere glow, plus drifting dust for depth. `?backdrop=0` still gives a transparent overlay.
- **60 fps:** effects are pooled (no stutter mid-fight), shaders compile before the first fight, and a governor lowers the render resolution slightly if frames run slow. Set the OBS Browser source to a custom frame rate of 60. For a 4K canvas, use 3840 × 2160 and `?res=2`.

## 2.17.0 (31 October 2026)

**Voyager Dreadnought**: a chat co-op boss fight. **One Streamer.bot change:** create the **Voyager - Dreadnought** action from `Voyager_Dreadnought.cs` and add its commands and triggers (see `DREADNOUGHT_SETUP.html`).

- **You call it** from **Voyager Control › Voyager Dreadnought** (or a moderator types `!dreadnought`). Chat has a boarding countdown to type **`!join`**; only pilots who join can attack.
- **`!fire`** is free: lasers for 12–22 damage every 4 seconds, with the odd critical hit. **Cheers and YouTube Super Chats** fire missile barrages (2.5 damage per bit). **Gifted subs** on Twitch, YouTube and Kick fire torpedoes, the biggest hits (600 each). Cheering or gifting joins the fleet automatically.
- The boss raises **shields at 50%** (`!fire` halved for 8 seconds), becomes **enraged at 20%**, and knocks pilots out for 10 seconds every 15 seconds. Destroy it before the clock runs out (3 minutes by default) or it escapes.
- **OBS overlay** `http://127.0.0.1:8740/dreadnought.html` in the Voyager Versus style: the same 3D ships and hull materials, a Dreadnought capital ship with shields, lasers, missiles, torpedoes, a hull bar, timer, fleet leaderboard, battle feed and a victory or escape screen. It is invisible between fights.
- **Rewards:** victory pays the **same** points (100 by default) to every pilot who fought, through **Missions › Points owed**. Paid support only changes damage, never rewards, and never gives giveaway tickets.
- **Preview (simulated chat)** shows a full fight without posting in chat or paying anyone. Every setting (hull, damage, timings, rewards, boss name) is on the page.
- Fight updates post to Twitch, YouTube and Kick chat through the new action. Voyager Versus is paused while a fight is on.

## 2.16.1 (31 October 2026)

Subscriber rewards now follow your Currency System's own points. **No Streamer.bot changes.**

- **Missions › Match your Currency System** reads what StreamUP already pays per gifted sub and per sub/resub from Points history, and sets:
  - **Crew Supporter** = one sub's points,
  - **Fleet Gifter** = one gifted sub's points (a bonus on top of what each gift already earns),
  - **Veteran Crew** = half a sub's points,
  - **Season sub goals** = one gift's points per helper (subs-only goals: one sub's),
  - **Supporter bonus** (season score only) = one gift's points.
- Rewards you haven't edited are matched automatically the first time the Points Ledger connects. If no sub or gift events are in Points history yet, type the two numbers and click **Match subscriber rewards**.
- Until then, the 2.15 subscriber rewards are lowered: Crew Supporter 250 (was 500), Fleet Gifter 250 (was 750), Veteran Crew 125 (was 300), Grow the Crew 250 (was 300); Gift Fleet stays 200. Rewards you changed yourself are kept.

## 2.16.0 (31 October 2026)

Fairer impromptu giveaways. **One Streamer.bot change:** paste the new `Voyager_Giveaway_Engine.cs` (v10) into **Voyager - Giveaway Engine** and compile.

- **Everyone can enter.** Anyone who won an **impromptu** giveaway in the last 30 days can still type `!enter` and is counted as an entrant, but **can't be drawn** as the winner. Giveaway Control marks them "can't be drawn", and the chat lock message says how many there are.
- **Silver, Gold and Platinum giveaways are not affected.** Recent impromptu winners can win them, and winning one doesn't count toward the 30 days.
- The rule is **Hasn't won an impromptu giveaway recently** under Who can win (on by default, 1–365 days). Security rules (watchlist, confirmed bots or alts, account age) still keep those accounts out completely.
- **Fair-draw proof:** the list of entrants who couldn't be drawn is locked into the fingerprint before the draw (proof version 2), so voyagercommand.com can still re-check every draw. Its entrant list marks them "entered, could not be drawn".

## 2.15.0 (30 October 2026)

Subscriber goals for Missions and Seasons, for Twitch subs, YouTube memberships and Kick subs. **One Streamer.bot change:** paste the new `Voyager_Stream_Stats.cs` (v6) into **Voyager - Stream Stats** and compile (see `NATIVE_COMMUNITY_SETUP.html`). **Voyager - Community Tracker** must be enabled.

### New weekly missions (Community › Missions)
- Three subscriber missions are added and switched on (switch any off, edit or remove them):
  - **Crew Supporter**: subscribe or renew this week (500 points),
  - **Fleet Gifter**: gift 3 subs or memberships this week (750 points),
  - **Veteran Crew**: renew this week with 6+ months subscribed (300 points).
- Every mission now has a **Platform** option (All, Twitch, YouTube or Kick), so you can run a Kick-only or YouTube-only push.
- Subscriber rewards go through **Points owed** and **Pay all owed** like the other missions. Subscribers without a points account show as "No points account" until they earn their first points.

### Season sub goals (Community › Seasons)
- Up to four **community sub goals** per season, counting subs and renewals, gifted subs, or both, on all platforms or one. Two are ready: **Grow the Crew** (50 subs, renewals and gifted subs, 300 points each helper) and **Gift Fleet** (25 gifted subs, 200 points each helper).
- When a goal is reached, everyone who helped earns its reward. It appears in **Missions › Points owed** and stays payable after the season ends.
- **Supporter bonus**: each sub, renewal or gifted sub this season adds 100 to a viewer's **season score** (change it or set 0). Standings now show points earned, subs and gifts, and the score.
- New OBS panel view: **Season sub goals** with progress bars (Seasons › Show on stream).
- voyagercommand.com shows the sub goals with progress and how many supporters helped (never who), and the subscriber missions.

Rewards are always Voyager points, never giveaway tickets. Anonymous gifts can't be credited.

## 2.14.0 (30 October 2026)

Season and missions on stream. **No Streamer.bot changes** and nothing to import.

- New OBS panel, **Voyager_Community_Panel.html**, in the same style and position options as the leaderboard panel. It shows one of:
  - **Season standings** (top 3–10, points earned this season and Versus wins),
  - **Hall of Fame** (past season champions),
  - **This week's missions** (rewards and how many viewers finished).
- Control it from **Seasons › Show on stream**: choose what to show, rows, an optional title, how long it stays up (or until hidden), and position, width, background and scroll speed. A live preview shows exactly what OBS will show.
- **Missions** has a **Show on stream** button that puts the missions panel up (or takes it down) in one click.
- Add it once in OBS: a **Browser** source, 1920 × 1080, address `http://127.0.0.1:8740/control/Voyager_Community_Panel.html` (Copy button on the Seasons page). Leave "Local file" unticked. It reads from Voyager, so Voyager must be running.

## 2.13.0 (30 October 2026)

Missions and seasons. **No Streamer.bot changes** and nothing to import: both work from data Voyager already has (Points Ledger and Voyager Versus). Installed apps update themselves.

### Missions (Community > Missions)
- Weekly missions, reset every Monday at 12:00 am on your PC. Three are ready to go, and you can edit, switch off, remove or add up to eight:
  - **Regular Pilot**: earn points on 3 different stream days (250 points),
  - **Point Collector**: earn 500 Voyager points this week (150 points),
  - **Ace of the Arena**: win a Voyager Versus battle (400 points).
- Each mission shows how many viewers have started and finished it, with progress bars for the leaders.
- **Points owed** lists everyone who finished a mission this week or last week. **Pay all owed** pays them one by one through your Points Ledger's own audited adjustment (the same preview-and-apply as Points > member controls), so every payment appears in Points history. Payments are recorded so nobody is paid twice.
- Versus missions count Twitch pilots and pay to the matching Twitch points account.

### Seasons (Community > Seasons)
- Standings rank **points earned this season** plus Versus wins. They are separate from balances: spending points never lowers a standing, and nobody loses saved points.
- Seasons last 13 weeks by default (change the name and length any time). When a season ends, automatically or with **End season now**, its top five go into the **Hall of Fame** and the next season starts from zero.

### Public website
- New **This week's missions** section (mission names, rewards and how many viewers finished; no names) and a **Season** section with the top-10 standings and the Hall of Fame.
- Both can be switched off under Public website > What is shared. Names follow **Show viewer names**.

### Notes
- Progress needs Voyager running (the app keeps the Public website publisher going in the background). Points earned while Voyager was closed are counted the next time it runs, but stream days are only seen while it runs.
- Badges and a chat message on completion are planned for a later update; for now, payments show in Points history.

## 2.12.0 (30 October 2026)

Fairer, clearer giveaways. **One Streamer.bot update:** paste the new `Voyager_Giveaway_Engine.cs` into your existing **Voyager - Giveaway Engine** action (see below). Everything else updates itself.

### How to update the Giveaway Engine (once, about 2 minutes)
1. Finish or start a new giveaway first. A giveaway that is already open keeps working, but only giveaways started after the update get a fair-draw proof.
2. In Streamer.bot, open the **Voyager - Giveaway Engine** action and double-click its **Execute C# Code** sub-action.
3. Select all the code, delete it, and paste the whole of `Voyager_Giveaway_Engine.cs` (tray menu > **Open Streamer.bot import files**).
4. Click **Compile**. It should say "Compiled successfully". Then **Save and Compile**.
5. In Voyager Control, Giveaway control should show the engine as connected. The engine version is now 9.

### Fair-draw proof
- When a pool locks (members giveaway) or entries close (chat giveaway), Voyager seals the entrant list and posts a short **fingerprint** in chat before anyone is drawn.
- Each draw uses a secret seed that can only come from that fingerprint. After a pick is confirmed or re-drawn, its seed is published.
- On voyagercommand.com, the giveaway card shows the fingerprint, and every winner has a **✓ Check** button. Viewers' own browsers repeat the draw and show each step, including the full entrant list.
- A pick waiting for confirmation is never published, so the site can't spoil the on-stream reveal. A re-drawn pick is shown as "re-drawn" without its name, though it can be worked out from the published list.
- Entrant names are only published while **Show viewer names** is on (Public website). With names hidden, viewers can still check the seeds but not the full list.
- Ticketed giveaways don't have a proof yet; that comes in the next update.

### Who can win
- Giveaway control has a new **Who can win** section with three rules, saved for every giveaway:
  - **Hasn't won recently** (default: confirmed winners in the last 30 days),
  - **Not flagged by Security** (watchlist and confirmed bot, alt, abuse, compromised or impersonation accounts),
  - **Account old enough** (off by default; uses the Twitch account dates Security has looked up).
- It lists exactly who will be left out and why before you lock the pool. They are added to the giveaway's exclusions, so they can't be drawn and can't enter chat giveaways.
- Ticketed giveaways keep their own Block controls for now.

### Chat commands page
- New **Chat commands** page (Setup in the sidebar, or Ctrl K) lists every Streamer.bot command, which Voyager feature it belongs to, and its platforms.
- It warns about **duplicates** (one word used by two commands) and **look-alikes** such as `!ticket` and `!tickets`.
- Optional: import the new **Voyager - Command Manager** action (`Voyager_Command_Manager.cs`, one Execute C# Code sub-action, no triggers) to switch commands on and off from this page. Without it the page is read-only.
- Cooldowns and permissions are still changed in Streamer.bot.

### For maintainers
- The Streamer.bot actions are now compiled on every push (against a stand-in for Streamer.bot) and the Giveaway Engine's fair draw is run end to end. The website verifier is tested with the same numbers.

## 2.11.0 (30 October 2026)

Less clutter and one place for settings. **No Streamer.bot C# changes**, nothing to re-import, and OBS overlays are unchanged. Installed apps update themselves.

- **New Settings page** (sidebar footer, Ctrl K, or the tray menu):
  - **Connections:** change the Streamer.bot address, port and password once. Voyager saves them into your `config.js` (only those lines; your comments and other settings are kept), so every page and OBS source uses them. The password is never shown again. Test the connection from the same screen.
  - **Branding & logos:** choose whether the MDA009 and Unprofessionals logos appear on Home and in the sidebar.
  - **Public website** and **App** show publishing status, the version and your data folder.
- **Live status in the sidebar.** Every page shows whether Streamer.bot, Voyager and the public site are working, with links to Settings and System check.
- **One header per page.** The large "Voyager Control" banner with three logos is gone from control pages, so content starts higher. The Voyager emblem stays at the top of the sidebar; MDA009 and The Unprofessionals appear once on Home and as a small "Presented by" row at the bottom of the sidebar. The Entrant board display keeps its banner.
- **Help on every page.** The **?** button in each page header opens that page's setup guide in a side panel, so you don't lose your place. The sidebar's "Setup guide" is now **Help**.
- **Giveaways in one place.** The sidebar has a single **Giveaways** item. Chat & members, Ticketed and the Entrant board are tabs at the top of the giveaway pages.
- **Fleet alerts is now called Support alerts**, so it isn't confused with Voyager Versus.
- **Home** no longer repeats the sidebar: the Live dashboard and Reporting cards and the Stream tools list are removed.
- **System check** now has the sidebar like every other page.
- Pages still have their own Connection box for one-off changes; these only affect that page until it is reloaded.

## 2.10.0 (30 October 2026)

New look for Voyager Control. **No Streamer.bot C# changes**, nothing to re-import, and OBS overlays are unchanged. Installed apps update themselves.

- **Glass design.** Every control page now uses floating frosted-glass panels over soft Voyager blue and cyan glows, with the same colours and Rajdhani headings as before. Page headers float and stay visible while you scroll.
- **One sidebar everywhere.** Every control page shows the same menu, grouped into Live, Community and Setup, with the current page highlighted. Ticketed giveaway, Fleet alerts, Entrant board, Live dashboard, Reporting, System check and the Setup guide are now one click from anywhere. Each page's own tools (giveaway pools, notes, settings) stay underneath.
- **Jump anywhere (Ctrl K).** Press Ctrl K (or click "Jump to…" in the sidebar) on any page, type a few letters and press Enter to open a page, a setup guide, or a section of the current page.
- **Giveaway steps.** Giveaway control shows where you are: Set up, Entries open (chat giveaways), Draw, Confirm.
- If Windows "reduce transparency" is on, panels use solid colours instead of glass.

## 2.9.1 (29 October 2026)

Desktop app update. **No Streamer.bot C# changes**, and nothing to re-import. Installed apps update themselves.

- New tray item **View my public website in browser**. It opens your live viewer site (for example https://voyagercommand.com). If no address is set yet, it opens the Public website page instead.
- `PUBLISHING.md`: how to make `www.voyagercommand.com` work on Cloudflare (a proxied `www` record plus a Worker route), which fixes Error 522.
- The website workflow deploys with Wrangler directly and shows Cloudflare's error on the run summary if a deploy fails. It also reports which Cloudflare settings it finds, without showing their values.

## 2.9.0 (29 October 2026)

Voyager Versus host 2.9.0. **No Streamer.bot C# changes.** You do not need to recompile or re-import any action.

### How to update from 2.8.x (folder version)
1. Stop Voyager: close the START-VOYAGER window, or press Ctrl+C in it.
2. Copy your `config.js` and `stream-command-settings.js` somewhere safe. The package contains blank defaults of both.
3. Extract this package over your existing `Voyager_Giveaway` folder and allow it to replace files.
4. Put your two saved files back.
5. Run `START-VOYAGER-CONTROL.bat`. The console shows `Copied existing Voyager data from ...`, and the Data folder line shows the new location.
6. Open **System check** (new item in the sidebar) and confirm every item is green or amber.

### Your live data has moved out of the program folder
- Rankings, rewards, cooldown, per-stream entries and chat history are now saved in your user folder:
  - Windows: `%APPDATA%\Voyager\data`
  - macOS: `~/Library/Application Support/Voyager/data`
  - Linux: `~/.local/share/voyager/data`
- On first start, Voyager copies your existing `Voyager_Versus/local/data` there automatically. It never overwrites a data folder that already has files, and it leaves the old folder untouched as a backup with a `MOVED_TO_APPDATA.txt` note.
- Updating is now simply extracting the new package over the old one. Your data can no longer be overwritten, rolled back or shared by accident.
- The console window and the new System check page both show the data folder in use. `VOYAGER_DATA_DIR` still overrides it.

### Streamer.bot password protection
- All Voyager pages now share one sign-in routine.
- If Streamer.bot's WebSocket authentication is off, control pages show a warning. OBS browser sources never show it.
- New `requireAuthentication` setting in `config.js`. Set it to `true` once a password is on, and pages will refuse to connect to an unprotected Streamer.bot.

### New pages
- `Voyager_System_Check.html` checks the Voyager host, the data folder, Node.js, the Streamer.bot connection, password protection, and which Voyager actions are installed (flagging duplicates). It only reads; it never runs an action.
- `Voyager_Guide.html` gathers every setup page, grouped by feature, plus the full update history.

### Public website for viewers
- New **Public website** page in Voyager Control, with a public site your viewers can open on any phone or computer.
- The site shows:
  - active giveaways and the chat command to enter
  - recent winners (only after you confirm them)
  - the Silver, Gold and Platinum community goals
  - the points and Versus pilot leaderboards
  - Voyager Versus status
  - how the program works
- Stream statistics, user IDs, chat, security data and individual ticket balances are never published. Everything passes a strict allow-list on your PC before upload.
- Works on your own domain. For example, `voyager.theunprofessionalsgroup.com` takes a single DNS record, and Voyager generates the code to show the site as a page inside your Fourthwall store; the embedded frame sizes itself to the content.
- Ready for your own domain on Cloudflare (for example voyagercommand.com). Cloudflare offers at-cost registration and free hosting. The website workflow deploys there automatically once two secrets are added, and the site ships with security headers that only let your store embed it. Without them, it falls back to GitHub Pages.
- Choose the sections, hide viewer names if you like, and preview exactly what viewers see. Updates are published to your GitHub repository while Voyager runs. Setup is in `PUBLISHING.md`.

### Windows app
- New Voyager app for Windows. It runs Voyager itself, so there is no command window to keep open.
  - Closing the window keeps OBS overlays running; the tray icon reopens or quits it.
  - It can start when you sign in to Windows.
  - On first start it imports your existing folder (rankings, rewards, `config.js`).
  - It updates itself.
- Published from GitHub. The installer is built and self-tested on a Windows machine before every release, and a download page always offers the latest version. Setup steps are in `PUBLISHING.md`.

### Clean-up
- Removed 8 stale "- Copy" files, including an old `Voyager_Points_Engine - Copy.cs` that would have rolled back the points ledger if pasted into Streamer.bot.
- Removed an outdated duplicate of `versuscall.html` from the main folder. The live ready alert is served from `Voyager_Versus/dist`, so OBS URLs are unchanged.
- `Voyager_Versus/dist/Voyager-Versus.zip` is now rebuilt from current files every release, instead of carrying a stale 2.8.1 copy.
- The 34 update and fix notes moved from the main folder into `docs/updates/`, and the 13 Voyager Versus notes into `docs/updates/versus/`. Links on every page were updated.
- The version shown by the host now comes from `package.json`, so it cannot drift.

### For maintainers
- Fixed the launcher test, which used to start a match through the control API (the host correctly refuses that). It now types `!versus` through a stand-in Streamer.bot.
- New tests cover the data folder move, the no-overwrite rule, the desktop import, and serving `config.js` from your user folder.
- `tools/build-release.mjs` builds the release zip. It leaves out live data, copies, nested zips and secrets, and refuses to build if duplicated files have drifted apart or `config.js` contains a password.
- A GitHub Actions workflow runs every test on Windows and Linux.
