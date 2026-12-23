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
- A day lasts one minute at normal speed. Buildings and mown grounds cost money every day
- **Office** holds goals with cash rewards, the daily books, bank loans and prices
- A hole's quality sets its green fee. The Holes panel says what would improve it
- Demolishing pays back half. Undo gives a full refund and keeps money earned since

## Marina

| Depth Chart color | Depth | Fits |
| --- | --- | --- |
| Turquoise | Under 0.8 | Dinghies |
| Blue | 0.8 to 1.8 | Sailboats and cruisers |
| Navy | Over 1.8 | Superyachts and the racing sloop |

Start a pier at the shore, attach slips to it, and keep a deep enough channel open to the edge of the map. Visiting boats pay rent, and fuel if there is a Fuel Dock. Prestige brings more boats and guests. Set out three or more buoys to make a regatta course.

## Touch controls

| Fingers | Building | Playing a hole |
| --- | --- | --- |
| One | Use the selected tool. With no tool, move the map | Set the aim |
| Two | Move the map, pinch to zoom | Move the map, pinch to zoom |

On an iPhone, **Share > Add to Home Screen** opens the game full screen.

## Saving

The estate autosaves in the browser after every edit and every 10 seconds, and reopens on the next visit. **Save** downloads it as a file, and **Load** opens one. Loading a file or starting a new island can be undone. Undo history lasts until the page closes.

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
| `Economy.ts` | Cash, daily books, loans, prices and goals |
| `GuestSimulator.ts` | Guests: what they want, where they go, what they pay |
| `Navigation.ts` | Walking routes shared by all guests |
| `HoleRating.ts` | Scores a golf hole and suggests improvements |
| `MarinaManager.ts` | Pier and slip rules, visiting boats and their routes |
| `SailingSimulator.ts` | Wind, sail trim, steering, grounding and regattas |
| `WorldState.ts` | Everything the player has built, with undo history and the save format |
| `WorldRenderer.ts` | Three.js scene, camera and picking. Reads state and never changes it |
| `meshes.ts`, `shaders.ts` | Low-poly models, terrain and water materials |
| `GameEngine.ts` | Connects input, simulation and renderer, and publishes state to React |

The simulation files do not import Three.js or React, so they can be tested without a browser.

One tile is 10 yards. +x is east, +z is south, and sea level is y = 0.
