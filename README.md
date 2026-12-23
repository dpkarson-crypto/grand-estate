# Grand Estate: Resort & Club Tycoon

A 2.5D isometric resort and golf course builder. React and Tailwind CSS draw the interface, and Three.js draws the world.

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
| Right-drag | Pan | Pan |
| Mouse wheel | Zoom | Zoom |
| Q / E | Rotate 90 degrees | Rotate 90 degrees |
| 1 to 4 | Brush size (1 to 3) | Choose a club |
| Left / Right or A / D | | Fine-tune the aim |
| Space | | Set power, then accuracy |
| Ctrl or Cmd + Z | Undo | |
| Ctrl or Cmd + Shift + Z, or Ctrl + Y | Redo | |
| Esc | Put the tool away | Back to building |

## Touch controls

| Fingers | Building | Playing a hole |
| --- | --- | --- |
| One | Use the selected tool. With no tool, move the map | Set the aim |
| Two | Move the map, pinch to zoom | Move the map, pinch to zoom |

On an iPhone, **Share > Add to Home Screen** opens the game full screen.

## Saving

The course autosaves in the browser after every edit and reopens on the next visit. **Save** downloads it as a file, and **Load** opens one. Loading a file or starting a new island can be undone. Undo history lasts until the page closes.

## Code layout

| File in `src/game/` | Role |
| --- | --- |
| `types.ts` | Shared types and tuning tables for surfaces, objects and clubs |
| `TerrainManager.ts` | Heightmap, sculpting, slope limit and painted surfaces |
| `CourseManager.ts` | Placed objects, placement rules and golf holes |
| `GolfSimulator.ts` | Ball flight, bounce, roll and collisions |
| `GolfRound.ts` | One playthrough: strokes, clubs, swing meter and penalties |
| `WorldState.ts` | Everything the player has built, with undo history and the save format |
| `WorldRenderer.ts` | Three.js scene, camera and picking. Reads state and never changes it |
| `meshes.ts`, `shaders.ts` | Low-poly models, terrain and water materials |
| `GameEngine.ts` | Connects input, simulation and renderer, and publishes state to React |

The simulation files do not import Three.js or React, so they can be tested without a browser.

One tile is 10 yards. +x is east, +z is south, and sea level is y = 0.
