# Grand Estate: Resort & Club Tycoon

A 3D resort, golf, marina, racket and hunting tycoon. Pick an island chain, a beach, a desert, a mountain valley or lakes and woods, build on it, set prices, and play your own golf holes and sailing races. React and Tailwind CSS draw the interface, and Three.js draws the world.

## Run it

```
npm install
npm run dev
```

`npm test` runs the simulation tests, `npm run lint` checks style, and `npm run build` makes a production build.

## Controls

| Input | Building | Playing a hole |
| --- | --- | --- |
| Left click | Set out a building, or use a land, paint or tree tool. Hold or drag to repeat | Set the aim |
| Drag with no tool, or right-drag | Move the map | |
| Mouse wheel | Zoom | Zoom |
| Q / E | Rotate 90 degrees | Rotate 90 degrees |
| 1 to 4 | Brush size (1 to 4) | Choose a club |
| Left / Right or A / D | | Fine-tune the aim |
| Space | | Set power, then accuracy |
| Ctrl or Cmd + Z | Undo | |
| Ctrl or Cmd + Shift + Z, or Ctrl + Y | Redo | |
| R | Turn the next building or dock | |
| Enter | Build what is set out | |
| Esc | Cancel the building, then put the tool away | Back to building |
| F | Full screen on or off | Full screen on or off |

Buildings, slips and docks wait for you to press **Build**. Until then you can move, turn or cancel them, and nothing is paid. Land, paint, piers, trees and flowers go down as you drag.

**Auto-Connect** (Streets, Paint and Resort tabs) works out the best paths from the Clubhouse to every building and pier, and shows them in yellow with the price. **Scenic**, the usual choice, curves past water, trees, flowers and greens and goes round trees. **Direct** is the cheapest way. Choose a walkway, a cart path or a two-tile Estate Road, then press Build. Click one building or spot first to connect only that. Routes start at front doors, share branches, reuse what is already paved, and go round water, cliffs, buildings and golf turf where they can. New buildings offer the same thing with **Connect with a path**.

**Vehicles** use Estate Roads. Guests drive in from an Entrance Gate on the road, or from the edge of the map if the road runs that far, and are dropped at the Clubhouse or a hotel. Once three places share a road, a shuttle links them and picks up guests who have a long walk. Longer roads get up to three, at $120 a day each. The Office, under Money, turns them on and off. There are no traffic queues to manage. Cars set off spaced apart, and other new guests walk in. If a door is taken, guests step out just short of it. A vehicle that still gets stuck fades from view and finishes its trip.

**The way in.** Every new resort comes with an airport and a ferry dock, and all but the Island Chain with a main road from the edge of the map to the clearing in the middle. They cost nothing to keep, and pay nothing back if you pull them down. Cars, planes (up to 9 guests) and ferries (up to 14) share the arrivals, and guests go home the way they came. Travellers pay $18 to fly and $8 to sail. More airports ($120,000) are under Resort and more ferry docks ($45,000) under Marina, and both are under Streets. A ferry dock stands against the end of a pier and needs medium water all the way out to sea. Resorts saved before this keep their land as it was, and can build both.

**Streets.** Auto-Connect can also lay a road with sidewalks, or with bike lanes as well, and adds them to roads that are already there. Crossings appear where sidewalks face each other over a road, and vehicles stop for people on them. Guests walk on sidewalks, stroll, jog, chat and sit on benches. They cycle, keeping a gap, along stretches of bike lane of at least six tiles, at about twice walking speed. Without a sidewalk they walk at the edge of the road.

**Parking.** Roadside Parking (6 cars), a Parking Lot (14) and a Parking Garage (40) charge each car and need an Estate Road at the entrance. A car waits until the guests who came in it leave. Dear parking costs goodwill, and drivers go elsewhere if they can. With a Valet Stand, guests step out at the door and the car is parked for them. It is brought back when the whole party is on its way out. Anyone who leaves before the rest of their party does not wait for it.

**Scatter** (Nature tab) plants an area as you drag. Pick a mix (woodland, shrub, meadow, rock garden or garden decor) or any one plant, then Sparse, Normal or Dense. **One** goes back to planting one at a time. Paths, piers, fairways, greens, bunkers and buildings are kept clear.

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
- **Staff & Finances** (Office on a phone or tablet) holds goals, staff, the daily books, loans, prices, the club and the report
- **Club** sets member dues and advertising. Members join and leave over several days. Advertising builds awareness slowly, and it fades when you stop
- **Report** starts with what to build next: the places guests found full, what they could not find at all, and a button to the right build tools. Below that it shows the value of the estate, margin, income per guest and per room, and the profit and payback of every venue
- The week and the season change demand. Weekends are busiest. Summer suits holidays and golf, and autumn suits hunting
- Buildings take hours or days to go up. Click one to see how long is left, or pay the builders to finish at once
- Better places unlock with Club Prestige: Resort at 2.1 stars, Grand Resort at 2.7
- The bank lends $200,000 at first, and more as the estate gains value
- A hole's quality sets its green fee. The Holes panel says what would improve it
- Demolishing pays back half. Undo gives a full refund and keeps money earned since

## Departments and levels

The estate has seven departments: golf, resort, marina, racket, beach, hunting and farm. The catalogue holds 221 building types on top of the original set, and every department has five sides.

| Side | Hunting, as an example |
| --- | --- |
| Housing | Grand Sporting Lodge, hunt cabins, safari tents, treehouse suite, bunkhouse |
| Activities | Skeet, trap, rifle and archery ranges, box blind, falconry, stables, buggies |
| Food | Camp grill, game house |
| Shops | Outfitter, gunsmith, taxidermist |
| Services | Forest Patrol, training camp, kennels, ranger tower, gamekeeper, wildlife rescue |

- Services help the rest of their department: more guests, higher fees, slower wear, richer habitat, lower wages or bills. Point at one in the build panel to read its effect
- A second copy of a service helps half as much
- A department with all five sides open earns a bonus: 12% more guests and 6% higher fees
- 110 building types can be built up, by three levels or five: Classic, Superior, Deluxe, Grand and Royal. Click one and press **Build up**. It stays open while the builders work
- Deluxe needs 2.4 stars, Grand 3.2 and Royal 4
- **Office > Goals** lists what each department still lacks

## Supplies, weather and news

- A small resort takes up to 220 guests at once and 12 staff in each team. Both grow with it, to 1,600 guests and 40 in a team. A busy resort keeps its last places for people who will sleep in its empty beds. The Goals and Staff pages show today's limits
- Every visit uses goods: food, wine, linen, sports gear, turf care or fuel. A truck comes at 6 am and brings what **Supplies** asks for. If something runs out, guests are turned away
- Prices move from day to day. Each good comes in three grades, and finer goods please guests more. Food spoils overnight, and less so with a Storehouse
- The Farm tab has gardens, vineyards, a dairy, a brewery, a laundry, stores and more. Grapes become wine, and what the estate cannot use can be sold
- Rain and storms keep guests off courses, courts and beaches, and fill dining rooms and the spa. Storms can close the road and damage buildings. **News** has a four-day forecast
- **News** also lists offers of private parties. Accept one, and have the goods in store on the day, or pay part of the fee back

## Choose your land

| Land | What is there | What it changes |
| --- | --- | --- |
| Island Chain | Five islands and small cays, a volcano, sheltered channels | Deep water on every side |
| Beach Coast | A long beach, a river lagoon, dunes, hills, barrier islands | Holiday guests +12% |
| Desert Flats | Level flats, a palm oasis, a gulf coast with a creek and lagoon, red table mountains in the top corners | Golfers +12%, little rain, turf costs 60% more to keep |
| Mountain Valley | A wide level valley, a fjord with a western arm, pine woods, snow peaks in the top corners | Hunting and sport guests +15%, more cloud and rain |
| Lakes and Woods | Five lakes, a wide river, oak groves, a ridge | Most open building land, turf costs 20% less |

Each map is 360 tiles (3,600 yards) across, five times the area of the first large maps, and the country carries on beyond it as scenery. Every kind of land has room for at least three of every building in the game, with gaps for paths, and 36 golf holes. **Show different maps** draws new versions of all five. **Bare Earth** in the Paint tab lays desert ground anywhere.

## Marina

| Depth Chart color | Depth | Fits |
| --- | --- | --- |
| Turquoise | Under 0.8 | Dinghies |
| Blue | 0.8 to 1.8 | Sailboats and cruisers |
| Navy | Over 1.8 | Superyachts and the racing sloop |

Start a pier at the shore, attach slips to it, and keep a deep enough channel open to the edge of the map. Visiting boats pay rent, and fuel if there is a Fuel Dock. Prestige brings more boats and guests. Set out three or more buoys to make a regatta course.

## Rackets, water sports and hunting

Click a court, Centre Court, the Red Clay Arena, the Padel Show Court, the Water Sports Shack, a stand, a blind, or a clays, skeet or trap range to play it yourself. Each pays a prize once a day. The panel on screen lists the controls.

## Tournaments and trophies

The calendar button books a golf, regatta, racket, water sports or clays event one to three days ahead. Green checks and red crosses show what it needs. On the day, from 8 am to 6 pm, play the final yourself or simulate it. The clock waits while you play. Wins and other feats earn trophies, and each one on show in the **Trophy Room** adds to Club Prestige for as long as it stays there.

## Sound

All sound is synthesised in the browser. It starts with the first click, and the volume control is in the top bar, or in the menu on a phone.

## Touch controls

| Fingers | Building | Playing a hole |
| --- | --- | --- |
| One | Use the selected tool. With no tool, move the map | Set the aim |
| Two | Move the map, pinch to zoom | Move the map, pinch to zoom |

The **Full screen** button is in the top bar, or in the menu on a phone. An iPhone allows full screen only from the Home Screen, so there the button shows how to use **Share > Add to Home Screen**. The Home Screen game keeps its own resorts, so export any you want to bring along.

## Saving

**My Resorts** holds up to 12 resorts in the browser. Each can be opened, renamed, copied, restarted, deleted, or exported to a file. The open resort saves after every edit and every 10 seconds, and reopens on the next visit. Restarting keeps the same land and goes back to day 1, and Undo brings the old resort back until you switch resorts or close the page. Deleting cannot be undone.

Saves from the first version move into My Resorts by themselves. Older, smaller maps sit in the middle of today's larger one, with everything on them as it was, and the land carries on around them. The **Map** button by the turn buttons shows the whole estate, and pressing a spot takes the view there.

## Look and performance

People, trees, water and materials are drawn with photo textures and real daylight. If a device cannot hold about 34 frames a second, the game first drops the finishing passes (contact shade, glow, mist and grading), then lowers its resolution step by step until it can.

## Credits

- People are built from MakeHuman data, CC0 (npm `ara3d-data` 1.4.0)
- Grass, ground, paving, plaster, wood and stone photos are from ambientCG, CC0 (npm `@jeffscottward/katamari-pack-realistic` 0.4.0)
- `tools/people` holds the scripts that made `public/people` and `public/tex`. They are only needed to change those files

## Code layout

| File in `src/game/` | Role |
| --- | --- |
| `types.ts` | Shared types and tuning tables for surfaces, objects and clubs |
| `TerrainManager.ts` | Heightmap, sculpting, slope limit and painted surfaces |
| `PathPlanner.ts` | Auto-Connect: which paths to propose, and laying them |
| `Arrivals.ts` | Lays the main road, airport and ferry dock of a new resort |
| `Transport.ts`, `CraftRenderer.ts` | Planes and ferries, and how they are drawn |
| `Traffic.ts`, `VehicleRenderer.ts` | Guest cars and shuttles, and how they are drawn |
| `Streets.ts`, `Parking.ts` | Crossings and cycling, and the way in and out of each parking bay |
| `Scatter.ts` | What to plant over an area, and how densely |
| `Landforms.ts`, `noise.ts` | The five kinds of land: shape, climate, colors, trees and demand |
| `OldLandforms.ts` | The land as it was on 160-tile maps, for resorts begun then. Do not change it |
| `CourseManager.ts` | Placed objects, placement rules and golf holes |
| `GolfSimulator.ts` | Ball flight, bounce, roll and collisions |
| `GolfRound.ts` | One playthrough: strokes, clubs, swing meter and penalties |
| `GameBalanceConfig.ts` | Every price, wage, prize and rate |
| `EconomyManager.ts` | Cash, daily books, loans, prices, prestige, trophies and goals |
| `Supplies.ts` | Goods in store, prices, orders, production and spoilage |
| `Operations.ts` | Building sites, deliveries, parties, incidents and news |
| `Weather.ts` | Weather for any time, and the forecast |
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
| `ResortFiles.ts`, `mapSketch.ts` | The list of saved resorts and their small maps |
| `WorldRenderer.ts` | Three.js scene, camera and picking. Reads state and never changes it |
| `PeopleRenderer.ts`, `WildlifeRenderer.ts` | People and what they hold, and animals |
| `TrophyRoom.ts`, `trophyModels.ts`, `bunting.ts` | The trophy hall and event decorations |
| `SoundManager.ts` | Synthesised effects and ambience |
| `meshes.ts`, `farmMeshes.ts`, `scaffold.ts` | Building models and building sites |
| `Flora.ts`, `foliage.ts`, `Backdrop.ts` | Trees, plants and rocks, and the country beyond the map |
| `shaders.ts`, `air.ts`, `Post.ts` | Terrain, water and sky, cloud shadows and rain, and the finishing passes |
| `GameEngine.ts` | Connects input, simulation and renderer, and publishes state to React |

The simulation files do not import Three.js or React, so they can be tested without a browser.

One tile is 10 yards. +x is east, +z is south, and sea level is y = 0.
