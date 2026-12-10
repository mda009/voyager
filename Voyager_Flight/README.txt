Voyager Flight recorder
=======================

Runs on the PC that runs Star Citizen and sends your flight to Voyager Control on your streaming PC (Games & events >
Flight), by way of your Voyager website's private flight deck. Nothing on the public website shows it.
It reads the game's own Game.log and, when you have turned it on, the game's own local telemetry stream.
It only reads: it never touches the game, its memory or its files, and it presses no keys.

You need Node.js 22.4 or newer (https://nodejs.org/). Nothing else is installed.

  START-FLIGHT-RECORDER.bat   record and send. The first run creates flight-config.json: paste your key into it.
  CHECK-FLIGHT-RECORDER.bat   show what it can read for 20 seconds. Sends nothing.
  DEMO-FLIGHT.bat             play a two-minute made-up flight, to see it work in Voyager Control without the game.
  NEW-FLIGHT-KEY.bat          print two new random keys. Changes nothing.

Setup, the telemetry switch, org pilots and what is shared: FLIGHT_SETUP.html in the main Voyager folder.

flight-config.json holds your key. Do not share it or upload it. flight-session.json is the current play session,
so a restarted recorder carries on where it was; it can be deleted at any time.

Voyager is a fan project, not affiliated with Cloud Imperium Games.
