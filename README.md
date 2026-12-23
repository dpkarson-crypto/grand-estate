# Grand Estate: Resort & Club Tycoon

A 3D resort, golf, marina, racket and hunting tycoon. Shape an island, build on it, set prices, and play your own golf holes and sailing races. React and Tailwind CSS draw the interface, and Three.js draws the world.

## Run it

```
npm install
npm run dev
```

`npm test` runs the simulation tests, `npm run lint` checks style, and `npm run build` makes a production build.

## Controls

| Input | Building | Playing a hole |
| --- | --- | --- |
| Left click | Use the selected tool, hold or drag to repeat | Set the aim |
| Drag with no tool, or right-drag | Move the map | |
| Mouse wheel | Zoom | Zoom |
| Q / E | Rotate 90 degrees | Rotate 90 degrees |
| 1 to 4 | Brush size (1 to 3) | Choose a club |
| Left / Right or A / D | | Fine-tune the aim |
| Space | | Set power, then accuracy |
| Ctrl or Cmd + Z | Undo | |
| Ctrl or Cmd + Shift + Z, or Ctrl + Y | Redo | |
| R | Turn the next building or dock | |
| Esc | Put the tool away | Back to building |

With no tool in hand, click a building or slip to see how it earns.

| Input | Sailing |
| --- | --- |
| A / D or Left / Right | Steer |
| W / S or Up / Down | Pull the sails in, let them out |
| T | Auto trim on or off |
| Esc | Back to building |

## Running the estate

- Guests need a Clubhouse to arrive. They walk to golf, food, shops, leisure and rooms, pay, and leave a rating that sets how many come next
- A day lasts two minutes at normal speed. Buildings and mown grounds cost money every day
- **Staff & Finances** (Office on a phone) holds goals, staff, the daily books, loans, prices, the club and the report
- **Club** sets member dues and advertising. Members join and leave over several days. Advertising builds awareness slowly, and it fades when you stop
- **Report** shows the value of the estate, margin, income per guest and per room, and the profit and payback of every venue
- The week and the season change demand. Weekends are busiest. Summer suits holidays and golf, and autumn suits hunting
- The bank lends $200,000 at first, and more as the estate gains value
- A hole's quality sets its green fee. The Holes panel says what would improve it
- Demolishing pays back half. Undo gives a full refund and keeps money earned since

## Marina

| Depth Chart color | Depth | Fits |
| --- | --- | --- |
| Turquoise | Under 0.8 | Dinghies |
| Blue | 0.8 to 1.8 | Sailboats and cruisers |
| Navy | Over 1.8 | Superyachts and the racing sloop |

Start a pier at the shore, attach slips to it, and keep a deep enough channel open to the edge of the map. Visiting boats pay rent, and fuel if there is a Fuel Dock. Prestige brings more boats and guests. Set out three or more buoys to make a regatta course.

## Rackets, water sports and hunting

Click a court, the Water Sports Shack, a stand, a blind or the clays station to play it yourself. Each pays a prize once a day. The panel on screen lists the controls.

## Tournaments and trophies

The calendar button books a golf, regatta, racket, water sports or clays event one to three days ahead. Green checks and red crosses show what it needs. On the day, from 8 am to 6 pm, play the final yourself or simulate it. The clock waits while you play. Wins and other feats earn trophies, and each one on show in the **Trophy Room** adds to Club Prestige for as long as it stays there.

## Sound

All sound is synthesised in the browser. It starts with the first click, and the volume control is in the top bar, or in the menu on a phone.

## Touch controls

| Fingers | Building | Playing a hole |
| --- | --- | --- |
| One | Use the selected tool. With no tool, move the map | Set the aim |
| Two | Move the map, pinch to zoom | Move the map, pinch to zoom |

On an iPhone, **Share > Add to Home Screen** opens the game full screen.

## Saving

The estate autosaves in the browser after every edit and every 10 seconds, and reopens on the next visit. **Save / Load Estate** has three slots, and can export the estate to a file or import one. Loading a file or starting a new island can be undone. Undo history lasts until the page closes.

## Look and performance

People, trees, water and materials are drawn with photo textures and real daylight. If a device cannot hold about 34 frames a second, the game lowers its resolution step by step until it can.

## Credits

- People are built from MakeHuman data, CC0 (npm `ara3d-data` 1.4.0)
- Grass, ground, paving, plaster, wood and stone photos are from ambientCG, CC0 (npm `@jeffscottward/katamari-pack-realistic` 0.4.0)
- `tools/people` holds the scripts that made `public/people` and `public/tex`. They are only needed to change those files

## Code layout

| File in `src/game/` | Role |
| --- | --- |
| `types.ts` | Shared types and tuning tables for surfaces, objects and clubs |
| `TerrainManager.ts` | Heightmap, sculpting, slope limit and painted surfaces |
| `CourseManager.ts` | Placed objects, placement rules and golf holes |
| `GolfSimulator.ts` | Ball flight, bounce, roll and collisions |
| `GolfRound.ts` | One playthrough: strokes, clubs, swing meter and penalties |
| `GameBalanceConfig.ts` | Every price, wage, prize and rate |
| `EconomyManager.ts` | Cash, daily books, loans, prices, prestige, trophies and goals |
| `Club.ts` | Members, advertising, the calendar and estate value |
| `AgentManager.ts` | Guests: what they want, where they go, what they pay |
| `StaffManager.ts` | Staff, wear and upkeep |
| `EventManager.ts` | Tournaments from booking to summary |
| `HoleRating.ts` | Scores a golf hole and suggests improvements |
| `MarinaManager.ts` | Pier and slip rules, visiting boats and their routes |
| `SailingSimulator.ts` | Wind, sail trim, steering, grounding and regattas |
| `MiniGames.ts`, `HuntGame.ts` | Matches, the jet ski slalom, hunts and clays |
| `PreserveManager.ts` | Habitat and wild animals |
| `WorldState.ts` | Everything the player has built, with undo history and the save format |
| `WorldRenderer.ts` | Three.js scene, camera and picking. Reads state and never changes it |
| `PeopleRenderer.ts`, `WildlifeRenderer.ts` | People and what they hold, and animals |
| `TrophyRoom.ts`, `trophyModels.ts`, `bunting.ts` | The trophy hall and event decorations |
| `SoundManager.ts` | Synthesised effects and ambience |
| `meshes.ts`, `shaders.ts` | Building models, terrain and water materials |
| `GameEngine.ts` | Connects input, simulation and renderer, and publishes state to React |

The simulation files do not import Three.js or React, so they can be tested without a browser.

One tile is 10 yards. +x is east, +z is south, and sea level is y = 0.
