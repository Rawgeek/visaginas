# Visaginas

Explore a 3D map of Visaginas, Lithuania, or join a shared city from your phone or desktop. The viewer and game have Russian and Lithuanian controls. Use the globe to switch languages.

## Run locally

Start Docker with Compose and run `docker compose up --build`. Open [the map](http://127.0.0.1:8080/3d-map/). Open another tab and join with a different name to try multiplayer. Run `docker compose down` to stop both services.

This setup publishes nginx on 127.0.0.1 only. The Go relay runs on the internal network. It accepts the exact origin `http://127.0.0.1:8080`. To host a shared instance, serve `/3d-map/` over HTTPS, proxy the WebSocket upgrade at `/3d-map/ws` and set `VISAGINAS_RELAY_ORIGIN` to your public HTTPS origin without a trailing slash. Keep the relay behind the proxy.

## Explore

Drag to orbit, right-drag to pan and pinch or scroll to zoom. Use the place picker to visit landmarks such as the [Gerosios Vilties amphitheater](http://127.0.0.1:8080/3d-map/#gerosios). After the first online load finishes and the browser caches the map, you can reopen the viewer offline. Multiplayer needs a connection.

Tap the crosshair and allow location access to see a blue dot. The map centers once and continues to update the dot as you move. Your reported accuracy circle must fit inside both the town boundary and the mapped area. The viewer keeps your location in memory on your device. Tap the crosshair again, hide the page or open Play to stop tracking. Your device must be able to get a location fix, including when offline.

## Play

Select the gamepad, enter a name and choose where to start. You can run, ride a bike, drive cars, paddle a kayak, use a pedal boat or row. Board the clockwise bus at a stop, or drive a spare bus from the station. Look for benches, playgrounds and balls on the courts. A hard impact can dent a vehicle or leave it smoking and unable to drive.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move or steer | WASD or arrows | Stick |
| Brake a vehicle | Space | Brake icon |
| Interact, board or throw | E | Action icon |
| Toggle sound | M | Speaker |
| Settings, name, outfit or leave | Esc | Menu |

You always run on foot. Push the stick in the direction you want to go, with north at the top. The camera pulls back as you gain speed. Desktop players can also change the camera distance in the menu. The globe switches between Russian and Lithuanian. Open Help on the map or Info in the game for data credits.

Your browser remembers your name and last game position. Rejoining starts you on foot there or on nearby open ground. If you left a boat far from shore, you start at the dock. You can always select a different starting place. These preferences are separate from phone location.

If you get stuck, open the menu and select **Įstrigau** or **Я застрял**. This puts you back on foot nearby, or at a safe starting point if there is no room. You keep your name and outfit. Running into an obstacle for three seconds without moving also triggers recovery.

One real minute advances the city by 24 minutes. A single relay coordinates up to 32 players and resets the world when the last player leaves. Browsers simulate movement and report events. The game trusts clients and is intended for casual play. Bus times and vehicle damage are approximations.

## Tests

From `relay/`, run `go test -race ./...` and `go build -o ../test-relay .`. From the project root, with Node.js 22.7+ and npm installed, run

```sh
npm install --no-save --no-package-lock playwright@1.56.1 three@0.170.0
npx playwright install chromium
node --test play/*.test.mjs
node smoke.cjs
node offline-smoke.cjs
node play-smoke.cjs ./test-relay
```

The browser tests start isolated local servers. The offline test stops its server before reopening saved map links and checking simulated locations.

## Licensing

Original software is under the [MIT license](LICENSE). See [data and credits](DATA.md) for OpenStreetMap, GEDTM30, Three.js and Gorilla WebSocket terms. Public artworks appear as location markers. This edition includes no photogrammetry scans.
