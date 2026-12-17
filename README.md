# SKILL_REPORT

An unofficial report on your hidden Call of Duty rating.

A static web page that reads your Activision data export in the browser and shows where your hidden **Skill** rating was gained and lost in Modern Warfare 4 multiplayer.

- **By map and by mode**, as running totals and as a grid of maps against modes
- **A switch between the two ratings.** The 6v6 modes share one rating and Combat Outpost has its own
- **Your camo grind, split out.** You say which maps, modes or dates were the grind. The page separates it from your regular play and prices it in XP and rating

There is no server. Your file is read and analysed in the browser tab and never leaves your computer.

## Use it

1. Request your data at the [Activision Privacy Portal](https://support.activision.com/privacy). Choose access to your personal information. The export arrives by email as a ZIP, usually within a day.
2. Open the page and drop the file whose name ends in `ACTIVISION_ACCOUNT.html`.

To run it without the hosted copy, download this repository and open `index.html`. It works with the network turned off.

## Reporting a problem

Never post or send your export file. This project does not accept export files by any channel. Describe the problem in words and say whether the sample file shows it too. See `CONTRIBUTING.md`. The issue form in `.github/ISSUE_TEMPLATE` carries the same warning. Set `report` in `SITE` at the top of `js/share.js` to show a "Report a problem" link on the landing page.

## Updating the map list

When a season adds maps, add their names to `names` in `js/maps.js` and change `asOf`. Names are compared without spaces or capitals. Nothing else needs to change.

## The wordmark

The SKILL_REPORT wordmark in the headers, the favicon and every shared image is drawn from shapes in `js/brand.js`. No font file is shipped or loaded. The letterforms come from JetBrains Mono ExtraBold, used under the SIL Open Font License 1.1. See `vendor/LICENSE-JetBrainsMono.txt`. Other header text uses the visitor's own monospace font.

## Sample file

`sample/sample-export.html` is a synthetic export for trying and testing the site. It has the match tables only and no account details. Every date, time, match id, running counter and Skill value in it is generated. The schedule of days, hours and session lengths is random. The per match stat lines are drawn at random from a pool and then perturbed, so no real match is reproduced. The Skill values are simulated from the patterns this site looks for, so the sample shows what the site does. It is not evidence of how the real rating works.

## Sharing a chart

Every chart and result panel has **Copy image** and **Save image** buttons, and **Share** on a phone. The image holds the title, the answer line, the settings that produced it, the chart, and a footer naming the site. It is drawn in the browser. Nothing is uploaded. Tables are not included. Set the site name and address for the footer in `SITE` at the top of `js/share.js`. Copy needs a secure address, so it shows on GitHub Pages and may be missing when the page is opened as a local file.

## Privacy

- The code makes no network requests after the page has loaded. Loading a real export, switching every view and saving an image produced 16 requests in testing, all for the site's own files.
- The page sets a Content Security Policy with `default-src 'none'`, `connect-src 'none'` and `form-action 'none'`. In testing against a second origin it stopped 20 of 20 background routes: fetch, XMLHttpRequest, sendBeacon, WebSocket, EventSource, form posts, link pings, workers, inline scripts, eval, and images, scripts, stylesheets, frames, objects and media from another site.
- The policy has limits. It does not stop navigation: a link click, `window.open`, a change of `location` or a meta refresh still reaches another site. It does not cover WebRTC either. The code uses none of these. The only outside link on the page goes to the Activision privacy portal, and it carries no data. A change that added navigation or WebRTC would be a privacy regression, so review for both.
- The policy is set in a `<meta>` tag because GitHub Pages cannot send custom headers. Directives that only work as headers, such as `frame-ancestors`, are not available.
- The strongest check is yours: download the repository and open `index.html` with the network turned off.
- There are no analytics, fonts, or scripts loaded from other sites. The one library, d3, is stored in `vendor/`.
- Only the Modern Warfare 4 multiplayer match table is read. See `js/parser.js`. Every other table is skipped, including account details, purchases, gamertags and login sessions.
- Do not commit your own export to a fork. The `.gitignore` blocks the usual file names.

## What it reports

Four controls sit in the bar at the top. Each has one job.

| Control             | Question                                            | Choices                                     |
| ------------------- | --------------------------------------------------- | ------------------------------------------- |
| Rating              | Which rating am I looking at?                       | 6v6 modes, Combat Outpost                   |
| Play                | Which part of my play?                              | Everything, Regular, Camo grind, Event maps |
| Skill changes       | Count each change as I saw it, or only what lasted? | Raw, Stabilized                             |
| Hide maps and modes | What else do I want out of view?                    | Any map or mode                             |

**Define your camo grind.** Pick maps, modes, a date range, or a mix. With both a place and a date range, "Either" counts a match that meets one of them and "Both" counts only a match that meets both. Shipment is the starting definition when it is in your file. Change it to match how you actually grinded.

**Event maps.** An event map is any map outside the regular pool, such as a limited-time holiday map. The site decides this from a list: any map in your file that is not named in `js/maps.js` starts as an event map. Event matches are kept apart from regular play and get their own Net Skill tile. You can move any map in or out with its chip. A match that is part of the camo grind is never also counted as an event match.

The list is only as current as its last update. It names the season it was last checked against, and the page shows that. A real map added in a later season will be treated as an event map until `js/maps.js` is updated. The export also records some maps under names that differ from the public ones, so an unfamiliar name can be a regular map.

All of these choices are kept after the `#` in the address bar, which browsers do not send to any server.

None of them change how Skill changes are credited. The rating moved because of every match, so credit is worked out on the full history first. The controls only decide which credited matches are shown.

**The Report page**

- The two ratings side by side, with each number linked to the chart or panel it comes from
- Net Skill for all play, regular play, the camo grind and event maps, raw or stabilized
- The rating over time
- Skill gained and lost by map and by mode, each with a computed answer line and a folded table
- Skill per match by map and mode, with the likely range and a marker where a mode is unusual for its map
- What the hidden maps and modes did, shown when something is hidden
- What the camo grind bought and cost: XP per hour against a baseline, and whether the rating did clearly worse
- Does winning move your rating? Does playing the objective move it?
- Sessions: Skill change per session, and whether gains come early in a session
- A match log

Combat Outpost has one map and one mode, so its view leaves out the map and mode charts and leads with the rating over time.

**The How it works page**

- How much of the rating's movement is explained by kills and deaths, late updates and unfinished matches, anchoring, busy matches and objective play, and what the leftover was tested against. Objective play is inferred: a match's score minus the score its kills and assists would give, scaled within each mode
- What a kill, a death, an assist and a suicide are worth
- Whether Combat Outpost has its own rating
- Anchoring: the rule, the scatter behind it, the stable rating over time, the break length, checks and a session ledger
- Late updates and unfinished matches

Only Modern Warfare 4 multiplayer matches are read. DMZ, Warzone and matches from other games are not read at all.

## Reading the charts

- **Blue is a clear gain and orange a clear loss.** Grey means the figure cannot be told apart from zero.
- **Violet marks a mode that is unusual for its map.** It is only marked when the mode is also clear of zero by itself.
- **Floors.** In the map and mode grid: 5 matches to draw a dot, 10 to color it, 20 before a figure is shown at full strength.
- **"Give or take"** is two standard errors, roughly a 95 percent range. Ranges found by resampling use the same 95 percent.
- **"Link"** is a correlation. Zero means no link and 1 means the two move together exactly.

## Method notes

- **Skill is the rating going into a match.** The change shows up on the next match in the same rating track.
- **Two ratings.** Combat Outpost has its own value. All other modes share one.
- **Late updates.** If the next match starts within 90 seconds, its row can still show the old rating. A full length match that shows no change is then treated as a late update, and its expected share is moved back to it from the next row. The rule is tested per rating: the kills and deaths of such a match must show up on the next row. Where they do not, nothing is moved and those matches are treated as unfinished. See `cod.build` and `cod.credit` in `js/calc.js`.
- **Unfinished matches.** Matches below a length cutoff are treated as left or dropped and are not credited. Nearly all are recorded as a loss. A few still show a change: before a break it is counted as movement across the break, after another unfinished match it is credited to that match, and the rest is left uncredited. The cutoff is fitted for each rating from the file: the length that best separates matches that moved the rating from matches that did not. With too few short matches it falls back to three minutes.
- **Raw and Stabilized.** The Skill value behaves like a stable rating with a session swing on top. After a break in a rating (an hour by default, set with a slider) the rating comes back having kept only part of what the session did. The share is fitted from your own file: the change across each break against the swing of the session before it. The page opens on Raw. **Raw** credits each match with the change you saw, and reports movement across breaks in its own column. **Stabilized** credits each match with the fitted share of its raw change, then shares the rest of what its session kept equally among that session's matches. A session then adds up to what the rating kept. The session still in progress has no break after it, so it is provisional. The site also measures a pull during play: whether each match hands back part of what the session has moved so far. Where that is firm (150 matches inside sessions and a margin under half the effect), a match first gets back what the pull took from it, then fades by the pull for every match played after it. Both rules can apply to one rating. A rating where neither is firm stays raw. The pull during play was seen on about a hundred Combat Outpost matches from one account and is not confirmed.
- **How it works page.** Opens with how much of the rating's movement the patterns explain and what the leftover was tested against. A rating where less than half is explained carries a caution on the report. It then covers what kills and deaths are worth, the evidence for two ratings, and the three things the Skill value does that change how a match is credited. Anchoring: the fitted rule, the scatter behind it, the stable rating over time with the level it settles toward, the size of unexplained moves by length of gap, checks of the theory and a ledger of every session. Late updates: a result panel and the tables behind it. Unfinished matches: how many matches counted on time, late or not at all, and the share that counted for each match length. Anchoring is a theory. The export shows that the value changed at breaks, not why.
- **One break length.** A session ends at a break, and the rating is anchored at a break. Both use the same length: an hour by default, set with the slider on the How it works page.
- **Camo grind baseline.** A grind set by maps or modes is compared with all your other matches in that rating. A grind set by dates alone is compared with the same number of matches played just before it.
- **Repeated rows.** The export can list one stretch of play twice when a single match id covers two stretches, such as leaving a match and joining it again. Each stretch is then repeated under the other's timestamp. The repeats are dropped. See `convert` in `js/parser.js`.
- **Map names.** The export records two maps as "Multiplayer" and "Campaign". They are shown as Cachette and Canyon, worked out by elimination. The original value is kept in `map_recorded`.

## Limits

- Built from one player's history. The numbers are worked out again from each file, but what the site looks for was chosen from that one account: which patterns exist, the 90 second rule for late updates, the two ratings, and Shipment as the default camo grind. A file from a different rating range, platform or season may behave in ways the site does not look for. Each panel reports when a file does not support its result, but it cannot report a pattern nobody has seen yet.
- Activision does not document the Skill field. Every reading of it is an inference.
- Modern Warfare 4 only for the rating analysis. The Combat Outpost split and the Shipment default are specific to that game.
- Results are comparisons, not proof of cause. Matchmaking changes your opposition as your rating moves, which by itself can produce some of these patterns.
- Small samples give noisy numbers. Check the match counts.

## Layout

```
index.html        landing page and report markup
css/style.css     styles
js/parser.js      export file to rows
js/calc.js        every calculation, each with a description
js/draw.js        tables and charts
js/runtime.js     connects calculations and drawings to the data
js/brand.js       the SKILL_REPORT wordmark as shapes, for the headers and for shared images
js/maps.js        the regular map pool. A map not listed here is treated as an event map
js/app.js         file handling, the controls in the top bar, settings kept in the address
js/share.js       copy and save a chart as an image
vendor/           d3 and its license
tests/            a check you can run on your own export
sample/           a synthetic export for trying the site
```

## How the code fits together

`js/runtime.js` is a small registry. `dash.calc(id, { inputs, title, description, fn })` registers a calculation. Each input names a dataset or another calculation, and results are cached until the data or a setting changes. `dash.draw(name, fn)` registers a drawing, and any element with `data-draw="name"` and `data-source="id"` is filled by it. To add a panel: write a calculation in `js/calc.js`, a drawing in `js/draw.js` if no existing one fits, and place the element in `index.html`.

There is no build step. The Content Security Policy in `index.html` forbids inline scripts, inline `style` attributes and every network request, so new code must keep to that. Code is formatted with Prettier using `.prettierrc.json`.

## Check it on your own export

```
cd tests
npm install
node check.js /path/to/ACTIVISION_ACCOUNT.html America/Denver
```

It loads the page in a headless DOM, feeds it your file and reports any calculation or drawing that failed, plus the headline numbers. With no file given it runs on the bundled sample.

## Host your own copy on GitHub Pages

1. Create a public repository and push these files to the `main` branch.
2. In the repository, open Settings, then Pages.
3. Under "Build and deployment", pick "Deploy from a branch", branch `main`, folder `/ (root)`.
4. The page appears at `https://<user>.github.io/<repository>/` after a minute or two.

## License

MIT. See `LICENSE`. d3 is ISC licensed, see `vendor/LICENSE-d3.txt`.

Unofficial fan project. Not affiliated with, endorsed by or sponsored by Activision Publishing, Inc. Call of Duty and Activision are trademarks of their owners.
