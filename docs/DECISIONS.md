# Decisions log

Judgement calls that aren't spelled out in `docs/ICEHG_SPEC.md`, per §0.7 (pick the simplest option that keeps later phases possible, log it, keep going).

## Phase 1

### Repo and tooling
- **The spec was in `README.md`, not `ICEHG_SPEC.md`.** I copied it verbatim to `docs/ICEHG_SPEC.md` and left `README.md` untouched.
- **Latest stable versions** at the time of writing (installed with `@latest`): React 19, Vite 8, TypeScript 7, Tailwind 4, Vitest 5, zod 4, Dexie 4, Zustand 5, React Router 8, vite-plugin-pwa 2.
- **zod isn't shipped to phones.** The app imports the event JSON directly (typed via `events/types.ts`); strict zod validation (`events/validate.ts`) runs in the tests and `sim:stats`. This keeps the bundle ~160 KB gzipped.
- **`npm audit` shows moderate advisories** in `vite-plugin-pwa`'s build-time dependencies (glob/minimatch). They only run on the build machine, not in the app. The suggested "fix" downgrades the plugin, so I left it.
- **Settings use localStorage** (via Zustand `persist`); games use IndexedDB (Dexie) as the spec requires. The settings are tiny per-device preferences.

### Event schema extensions (§6.12)
All additive, so the spec's examples are valid as written:
- `trigger` on a template: `woundWorsen`, `succumb`, `dehydration`, `starvation`, `hazard`, `closure`, `feastAnnounce`, `feastDrop`, `gong`. Like `betrayal: true`, triggered templates are only chosen by that system.
- Extra requirements: `lacksItem`, `unarmed`, `solo` (not in a group), `asleep`, `awake`. Extra `when.zones` (specific zones).
- Extra weight mods: `day` (×(1 + per·(day−1))) and `hasTag`.
- `alive` mod: ×(1 + per·(1 − alive/start)).
- `groupSize` mod: ×(1 + per·(size − 1)).
- Extra items: `matches`, `map` (alongside food, water, medkit, rope, trap, sleepingBag).
- Fight lines gain a `stalemate` kind (the fight system needs text for draws). Openers use `{G}` (attackers) and `{H}` (defenders), since the winner isn't known when a fight opens.
- Extra tokens: `{R}` (the rest of group G, excluding A/B/C, e.g. "{R} slip away while {A} sleeps"), `{X.es}` / `{X.ies}` verb endings, `{G.Count}`.
- A `note` field for humans (ignored by the engine).
- Hazard-style templates with an empty `perVictim` are used for announcements (gong, feast).

### Reading templates
- **Verb agreement:** after a name, verbs agree with the head-count ("Sam runs", "Sam and Jo run", even when Sam uses they); after a subject pronoun they follow the pronoun ("they run", "she runs"). The renderer tracks which came last for each role.
- **Requirements on a unit (G/H):** tags, health, items and weapons pass if *any* member qualifies; needs use the unit's average; `asleep`/`awake`/`unarmed` need *every* member.
- **`requires.tags … has: ["vengeful"]`** means vengeful toward someone else in the event (or toward anyone, in a solo event). Revenge templates therefore only fire when the avenger meets the actual killer.
- **`when.zoneTags`** passes if the zone has *any* of the listed tags.
- **Tone multiplier:** actor = A (else G), target = B (else H). For group events with only A and G (e.g. ditching), the group (minus A) is the actor and A the target. Cooperative tone uses the average affinity across all ordered pairs of participants.
- **Template weight** = rarity weight × the *average* binding multiplier (tone × mods) over all valid role bindings, so templates with more ways to bind aren't favoured. The binding is then picked in proportion to its own multiplier, then the outcome by rarity × outcome mods.

### Simulation
- **Pace is part of the setup** because the quiet window after midnight (§6.3) depends on it. Determinism = same setup (including pace) + seed. The quiet window is rounded up to whole ticks for the engine (Quick: 4 ticks, Standard: 2, Slow/Real time: 1); the Fallen screen uses the exact length.
- **Travelling contestants can't have events.** A journey sets their zone to the destination when they leave (so the map can walk them there in Phase 3); they're off-limits until they arrive.
- **The Bloodbath** gives each contestant exactly one moment over 10:00–10:30 (two ticks), drawn from Bloodbath templates. Lethal Bloodbath templates get a weight multiplier (`BLOODBATH_LETHAL_MULT`) to hit the ~30% target. Nobody is forced out of the Cornucopia afterwards; the normal movement rules empty it quickly.
- **Gamemaker temperament:** each game rolls one lognormal "mood" multiplier (`GM_MOOD_SD`) that scales hazard and arena-shrink odds. It's dice, like everything else, and it never looks at game length or picks a winner; it's what gives games their real spread (some arenas are crueller than others).
- **Hunters:** ruthless, strong, healthy units (`(ruthlessness+strength)/20` above a threshold) are drawn toward zones with people, a little more as the field shrinks. Timid survivors still hide, so endgames vary.
- **Needs:** people drink silently in water zones, graze in food zones, eat/drink carried items, and sleep at night. Extreme thirst/hunger triggers visible dehydration/starvation events.
- **Wounds:** `wounded` can worsen (infection or a reopened wound) to `critical`; `critical` gets a "succumb" event chance each tick (lethal or not). Sleep slowly heals (faster with a sleeping bag).
- **The feast** is announced at dawn (from Day 3) and held at 08:00 the *next* morning. For two hours, encounters at the Cornucopia use feast templates and are more likely.
- **Arena shrink:** from Day 6 (tuned from 5) each dawn may close one outer zone; at least one outer zone stays open until the Day 30 backstop. A last-resort "sudden death" from Day 40 keeps the engine from ever looping forever (never reached in 1,000-game runs).
- **Never-wipe** also guards `kill` effects and fights (the last fighter to fall is spared, wounded). In fights, two fighters never kill each other; winners who die are listed before losers, and winners loot better weapons and packs from those they kill.
- **The game stops the moment one tribute is left**, mid-tick if necessary.
- **Grief:** witnesses who liked the victim (≥40) grieve immediately; everyone else who liked them finds out at midnight.
- **Name colours:** green = healed, gained an item or a better weapon, or joined/formed a group.
- **`stateAt` vs the engine:** the shared "view state" covers everything the screen shows (alive, health, weapon, items, zone, group, kills, cause of death, tags, groups, affinity, closed zones, feast, Victor). Hunger/thirst/fatigue and sleep are engine-internal and not compared.
- **Suicide** (`solo.last_light`) is very rare, needs Day 2+, and is more likely for abandoned/grieving/betrayed contestants. Its other outcome is the person choosing to keep going.

### App (Phase 1)
- **New games start playing immediately; saved games resume paused** (§9). The clock autosaves every 2 seconds while running and when the app is hidden.
- **The Fallen screen** stays up for at least ~4.5 real seconds even at 10x, holding the display clock at the end of the quiet window; tapping closes it.
- **"Fill empty slots with sample names"** on the create screen, so you can test a 24-slot board without typing (the real pool comes in Phase 2).
- **Small extras beyond the Phase 1 list:** feed filters (All / Deaths / Groups & betrayals / tap a name to follow one person) and a simple Tributes list (status, kills, weapon, items, group, traits) as a stand-in until the Phase 3 contestant card.
- **Awards on the Victor screen:** "Most loyal friendship" needs ≥40 both ways and "Most hated" needs a negative average; otherwise they're skipped.
- **"Play again with the same cast"** reuses names, pronouns and districts with a new seed.

### Hosting (owner's choice, after Phase 1)
- **No hosting for now: the owner runs the app locally** and opens it on their phone over the same Wi-Fi. Over plain `http://` on a local network the game, feed and saved games all work, but "Add to Home Screen" won't give a proper installed app and offline mode is off (both need https). Nothing in the code depends on Vercel: `vercel.json` stays in the repo, unused, so hosting can be switched on later. Multiplayer (Phase 4) stays possible: storage already sits behind `GameRepository`/`PoolRepository` interfaces, and the game is a log replayed by a clock, which is what live spectating needs.
- **A tappable link without hosting:** `npm run build:artifact` builds the whole app into one self-contained HTML file (`artifact/icehg.html`, not committed), published as a private claude.ai page. That build keeps routes in memory (the page can't change its address), has no service worker, and so doesn't install or work offline. Games saved there stay in that browser only. Browser pop-ups (`confirm()`) are blocked there, so deleting a saved game now uses an in-page "Delete?" tap instead, everywhere.

### Feed and contestants changes (owner's notes before Phase 2)
These override §8.1 and §8.3 of the spec at the owner's request.
- **Names are plain white.** Each event *card* gets a coloured edge for the biggest thing that happened in it: red = death, purple = betrayal, orange = injury, green = something good (alliance formed or joined, new weapon or supplies, recovering). Ordinary events keep the plain edge.
- **Every card that changes something gets a one-line summary** under the text, in the edge colour, e.g. "Mark has died", "Mark and James have an alliance", "Brad has joined Mark and James's alliance", "Mark has left the alliance", "Mark was dropped from the alliance", "Mark and James's alliance has ended", "Brad betrayed James", "Mark now has a knife and a medkit", "Mark is injured / is badly hurt / is recovering / has recovered", "James wants revenge on Brad". They're worked out by comparing the game state before and after the event (`src/features/feed/outcomes.ts`), so they always match what actually happened; nothing changed in the engine or saved games. "Alliance has ended" is left out when everyone in it died.
- **No cannon icons** anywhere (the red edge does that job).
- **No Deaths / Groups & betrayals filter buttons.** Tapping the "16 / 24 contestants ›" counter opens the Contestants screen, grouped into Alliances (each with a colour-blind-safe colour and a letter badge), On their own, and Fallen (with who killed them and the day). Tapping a person there, or a name in the feed, still shows only their events, with a button to show everyone again.
- **Playback controls use solid SVG icons** (play, pause, next event, skip to midnight) in near-black on light buttons, instead of emoji-style characters.

### Second round of owner's notes (before Phase 2)
- **Card colours** (plain edge, no glow), strongest wins: pink = a betrayal that killed · red = death · purple = betrayal, or an alliance ending / someone leaving or being dropped · cyan = someone saved someone · blue = alliance formed or joined · orange = injury · green = new gear or recovering. **Each summary line keeps its own colour**, e.g. "Otto betrayed and killed Ottilie" (pink) · "Otto and Ottilie's alliance has ended" (purple). "Wants revenge" lines are grey.
- **Repetition:** every time a template is used in a game, it becomes less likely for the rest of that game (×0.6 per use, never below ×0.12). The same applies to fight lines, Gamemaker events, and the per-person lines inside one Gamemaker event.
- **Gamemaker events: at most one a day.** Hazards, zone closures and the feast (its announcement day and its feast day) all count. The day-30 backstop and the day-40 safety net are exempt. The per-tick chance grows with the day (`day^1.3`), so in 1,000 games it's ~7% on Day 1, ~30% on Day 2, ~50% on Day 3 and ~75% by Day 6. The per-game Gamemaker mood now mostly changes how *deadly* their events are (crueller Gamemakers kill more), which is what keeps game lengths varied.
- **Arena-wide vs area events:** about a third of hazards hit the whole arena (cold snap, earthquake, screech, bad water, storm); the rest hit one area. The feed card shows the intro and then one line per contestant caught in it (died, hurt, survived, or saved). Arena-wide events cover everyone alive; area events cover everyone in that area. Until the map exists (Phase 3), "area" means the zone. Hazards now happen at the start of a tick so nobody is left out of their own fate line.
- **Saves (cyan):** (1) in a Gamemaker event, someone in the same place may pull a victim out: chance 0.1 × e^(2.2 × affinity/100), so ~10% for a stranger, ~37% at +60, ~70% at +90; (2) in a fight, a teammate who likes someone (≥ +20) may take the killing blow for them; (3) new "save" encounter and alliance events (cutting someone out of a snare, stopping bleeding, feeding the starving, catching someone at a cliff edge, cutting out an infection, a snake in the night) are weighted by how much the saver likes the person. Saves raise the saved person's affinity a lot, and several of them form alliances, which creates more chances for betrayal later. Templates mark saves with `"save": true`; fight lines have a new `save` kind with `{S}` (saver), `{V}` (saved) and `{K}` (attacker); rescue lines inside hazards use `trigger: "hazardRescue"`. New weight mod: `affinity` (×e^(per·aff/100)).
- **New content (no new items):** 7 murders, 5 betrayals, 10 solo downtime moments, 10 alliance moments, 5 arena-wide events, 5 hazard rescues, 9 save events, 6 fight-save lines, plus a fake-helper murder.
- Retuned after all this (1,000 games): median 7 days, 14% ≤4 days, 13% ≥11 days, Bloodbath 29%, betrayals median 2, legendary ~11 per 100 games (slightly above the 5–10 target), ~4–5 saves per game.

### Third round of owner's notes
- **Saves tally:** the Contestants screen shows "N saves" for anyone who has saved someone (counted from what's been shown so far), and the Victor screen has a "Most saves" award.
- **No last alliance standing:** an alliance can never form or grow to include everyone still alive (the outcome is simply not allowed). If deaths leave everyone alive in one alliance anyway, it must end on its next group roll: 55% a forced betrayal (the likeliest traitor turns on the member they like least), otherwise a "last alliance" event where they split up, ditch someone, or back away from each other at weapon-point (`events/lastalliance.json`, `trigger: "lastAlliance"`). Tested: across 90 games of 3, 6 and 24, it never lasts more than 16 ticks (4 hours).
- **Legendary moments** get a gold card: a gold wash, a gold edge (unless an outcome colour applies) and a gold "Legendary moment" label. **Gamemaker events** get black-and-yellow hazard tape along the top and bottom edges only.

## Phase 2

- **Starting feelings are rolled per pair** from (relationship seed, the two people's ids), not in one sequence. That lets the create screen show the exact feelings the game will start with, and adding, removing or swapping someone doesn't reshuffle everyone else's. The game seed and the relationship seed are separate (`affinitySeed` in the setup), so "Play again with the same cast" keeps the same relationships (and your edits) with new dice for everything else.
- **"Randomise all"** rolls a new relationship seed and clears manual edits. **"Reset to neutral"** sets every starting feeling to 0 and clears manual edits (`affinityBase: 'neutral'`). Manual edits always win over either.
- **"Link both ways"** (on by default) moves both sliders together. Presets set both directions exactly as listed, even when linked (so "One-sided" is +60/−20).
- **Relationships are attached to the person, not the slot**: swapping two people keeps their relationships; clearing a slot (or removing it in Custom) drops that person's edits.
- **Photos** are cropped in a circle (react-easy-crop), resized to 256×256 JPEG at 80%, and stored as data URLs on the board and in the saved game (`GameRecord.photos`), and as blobs in the pool (Dexie). The engine never sees photos.
- **The pool is separate from games.** Picking someone from the pool copies them onto the board; editing them on the board only changes that game (the sheet says so). Edit the pool itself from Home → Contestant pool. "Save to contestant pool" only appears for people not already in it.
- **"In this game" in the pool grid** is decided by pool id, so two different pool people with the same name can both play.
- **Kept "Sample names"** alongside "Fill empty slots from pool" for quick testing.
- **Drag to swap** needs a ~0.4 s press before the drag starts, so normal scrolling still works; the page scrolls by itself when you drag near the top or bottom edge. Districts stay with the board position; people (and their relationships) move.
- **In Custom mode**, slots are removed with the ✕ beside them (Tributes view only).
- **Taking a photo in the claude.ai link** depends on what the phone allows inside that page; "choose from library" always works.

### Owner's notes after Phase 2: pacing and quirks
- **No pace choice.** Every new game uses the Standard pace (one game day ≈ 12 minutes). Playback has four controls: **Slow** (half speed; tap again for normal), **Pause/Play**, **Fast** (4×; tap again for normal) and **Skip** (jump to the end of the day, where the Fallen screen appears). "Next event" and the 2×/5×/10× buttons are gone. Older saved games keep the pace they were made with.
- **No random stats.** Everyone starts with every trait at 5 (equal). The traits still exist inside the engine, but only quirks change them, and they're no longer shown anywhere.
- **Quirks**: optional, at most one per contestant, picked in the Add sheet or the pool editor and saved with the pool entry. Effects (numbers in `engine/tuning.ts` → `QUIRK_EFFECTS`; names/descriptions in `engine/core/quirks.ts`):
  - **Career**: strong and ruthless (goes looking for fights); 30% chance a killing blow in a fight leaves them injured instead; outcomes that would kill them ×0.7; everyone else starts −20 toward them.
  - **Young**: fight score ×0.8; everyone else starts +20 toward them.
  - **People person**: alliance events ×2; fight score ×0.75 when fighting alone.
  - **Psycho**: alliance events ×0.35; fight score ×2.1 when fighting alone (so they usually beat two attackers); very ruthless; everyone else starts −10 toward them.
  - **Survivalist** (new): hunger and thirst rise 30% slower; better at foraging and surviving the Gamemakers; outcomes that would kill them ×0.8.
  - **Sneaky** (new): high stealth (harder to find, better ambushes and escapes); outcomes that would kill them ×0.75.
  - **Loyal** (new): betrayal chance ×0.15; twice as likely to save someone.
  - **Backstabber** (new): betrayal chance ×3; cunning and ruthless; everyone else starts −5 toward them.
  "Everyone else starts …" changes show on the Relationships board, and manual edits still override them.
- Measured over 300 games each (one quirky contestant among 23 plain ones; a plain contestant wins ~4.7%): Career wins ~8%, People person and Survivalist ~6%, Sneaky ~5%, Loyal ~5%, Young ~4%, Psycho ~3% (dangerous alone but has nobody to save them), Backstabber ~5% (betrays far more). `engine/tests/quirks.test.ts` checks the headline effects.
- `npm run sim:stats` uses casts without quirks, so its numbers describe the plain game.
- **Every quirk now has a pro and a con** (owner's request), shown as separate "Pro" / "Con" lines in the picker. Changes from the list above: Career's dislike −25 (was −20); Survivalist fights at ×0.7; Sneaky starts −15 with everyone ("nobody trusts them"); Loyal is 3× as likely to be the one picked when an ally betrays the alliance; Backstabber starts −10 with everyone and alliance events ×0.8. New effect field `betrayalTarget`. Win rates over 300 games each (plain ≈ 4.7%): Career 6.7%, People person 6.3%, Survivalist 6.3%, Sneaky 5.7%, Loyal 5.7%, Young 4.0%, Backstabber 3.7%, Psycho 3.3%.

### Owner's note after Phase 2: a dedicated camera button
This overrides §5.2's "one button" for photos.
- **Phones and tablets get two buttons: "Take photo"** (gold) opens the camera straight away, using the rear camera because you're usually photographing someone else (the camera app can still flip to selfie). **"Choose photo"** opens the library. Both go through the same circular crop and 256×256 resize. With a photo already set, the camera button reads "Retake photo".
- **On computers** (no touchscreen, detected with `(pointer: coarse)`) only the single "Add photo" / "Change photo" button shows, because desktop browsers ignore `capture` and would just open a file picker.

## Phase 3

### Drawing the map
- **Canvas 2D instead of PixiJS.** 48 photo markers plus effects is light work for the browser's built-in canvas (60 fps with 24 tributes and ~53 fps with 48 at high speed on a slow, GPU-less test machine). It adds nothing to the download, needs no WebGL (which iPhones can drop when the app is in the background), and keeps the map code in plain TypeScript. Code: `src/features/arena/`.
- **The background is painted once** (procedural biomes, zone names, the Cornucopia with 24 pedestals and the horn, the force field) and cached at a few sizes, repainting only when you zoom in a lot. It's easy to swap in real art later (`paint.ts`).
- **Markers keep the same size when you zoom** (34 px on phones, 38 on bigger screens), so zooming in spreads a crowd out. A light spacing pass nudges overlapping markers apart. Names appear under markers once you zoom in (and always for the selected person), skipping any that would overlap.
- **Badges:** alliance colour ring plus the alliance letter (top left, same letters as the Contestants screen, via `groupBadges`), district number (bottom right, Classic). Injured: pulsing red ring (faster when badly hurt). Dead: greyscale, red ✕, 60% opacity.
- **Light:** continuous night darkness from 17:00 to 20:00 and back from 04:00 to 07:00, a warm wash around 06:00 and a purple one around 19:00, and stars outside the arena at night.
- **Closed zones** are hatched and labelled BURNT OUT (fire wall) or FLOODED. **Hazards** wash over their zone (or the whole arena) in a colour that fits: fire orange, flood blue, acid green, fog yellow, mutts red, rockslides brown, cold pale blue, screech purple. **The feast table** appears at the Cornucopia from the drop until the feast ends.

### Where people are (`positions.ts`, tested in `positions.test.ts`)
- **Everyone starts on a pedestal** around the Cornucopia. Each time someone arrives in a zone they get their own spot there; alliance members stand around their alliance's spot instead.
- **Walking:** journeys come straight from the log's move entries (departure and arrival times). Walks between neighbouring outer zones follow the ring; walks to or from the Cornucopia go straight.
- **Meetings:** before any event with two or more people (not Gamemaker events), the people in it walk to meet each other, arriving as the text appears; they stay together briefly, then drift back. The lead-in is ~2.8 real seconds at normal speed and on Slow (2.8 ÷ √4 = 1.4 s on Fast), the stay ~2.2 s, the drift back ~1.4 s, all converted to game minutes for the pace and never longer than a tick.
- **The dead never move**: they're frozen where they died and stay on the map until the next Fallen screen, then move to the **Fallen rail** at the top of the map (tap a face for their card).
- **Idle wander** (a few units, cosmetic) pauses when the game is paused. Turned off, along with the walking animations, when the phone asks for reduced motion.

### The camera
- **Opening shot:** a new game starts zoomed in on the Cornucopia so the pedestals and faces are visible, and pulls back to the whole arena at 10:40, once the Bloodbath is over. Any pan, zoom or focus ends it early.
- **Follow** (off by default, remembered) points the camera at each new event. Dragging the map turns it off. The ⛶ button shows the whole arena; double-tapping empty map does the same.
- Pinch or scroll-wheel to zoom (1x–4.5x), drag to pan.

### Taps (keeping the owner's Phase 2 choice)
- **A marker on the map** (or a face on the Fallen rail) opens the new **contestant card**.
- **A name in the feed, or a person on the Contestants screen**, still filters the feed to just them (owner's choice before Phase 2), and now also points the map at them. A **Profile** button beside the "Only … · show everyone" chip opens their card, and the card has a **Show only …'s events** button.
- **A feed card** (not a name) shows where it happened on the map; on phones the feed drops back to its peek height so you can see it.

### Feed, pop-ups and the card
- **Phones (portrait):** the map fills the screen and the feed is a bottom sheet: peek (the latest event shows), half, or full. Tap the handle to switch between peek and half, or drag it. **Landscape and wider screens** get the feed as a sidebar instead.
- **Pop-ups (§8.2):** phones show at most two at a time, two lines each, so the map stays visible; wider screens show up to three. With the sidebar on screen, "All" pop-ups behaves like "Big moments" (the sidebar already shows everything). On Fast only big moments pop up. "Big moments" = major or lethal events, Gamemaker events, legendary moments, and anything with a pink, red, purple, cyan or blue card edge. Everything else is counted in a "+N more events in the feed" chip. Pop-ups hide while the feed is full-height, and during the Fallen and Victor screens.
- **Contestant card (§8.5):** photo, district, status (and the event that killed them), kills, saves, weapon, what they're carrying, alliance, their quirk with its pro and con (traits stay hidden, per the owner's quirks notes), and relationships: the top three they like and dislike, with a switch to "What others think" of them.

### Sound and screen
- **The cannon** is synthesised with Web Audio (no sound file). Phones only allow sound after a tap, so the first tap anywhere in the app unlocks it (the Start button counts). One cannon per death as it appears (up to four in a volley, none when skipping far ahead), plus a quieter cannon for each face on the Fallen screen. On iPhone it follows the silent switch. Android phones also give a short buzz.
- **Keep the screen on** (on by default) holds a screen wake lock only while a game is actually playing.
- New **Settings → While watching**: Sound, Keep the screen on, Pop-up updates (All / Big moments / Off).

### Fixes
- **The Fallen screen** scrolls when lots of people die on one day (the title used to be cut off) and switches to two columns for more than six names.
- **`npm run build:artifact` now writes a complete HTML page** (doctype, head with charset, viewport and a `claude:search` description, body), because claude.ai's newer publishing tool no longer wraps the file for us. Publish `artifact/icehg.html` as the artifact's `index.html` unchanged.
