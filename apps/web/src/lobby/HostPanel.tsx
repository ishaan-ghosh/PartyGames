import type { HostCommand, RoomSnapshot } from "@party/shared";
import { Button } from "@party/ui";
import { useEffect, useState } from "react";
import { getClientGame } from "../games";
import { playersMissing } from "./gameInfo";
import { GameLibrary } from "./GameLibrary";
import { STARTING_MS, startButton, type StartError } from "./startState";

/**
 * `online` is false while the connection isn't welcomed: host commands would be dropped, so disable them.
 * `startError` is the room state's CANT_START / NOT_ENOUGH_PLAYERS error, or null. RoomPage shows its text;
 * here a new one ends "Starting…".
 */
export function HostPanel({ room, sendHost, online, startError }: {
  room: RoomSnapshot;
  sendHost(cmd: HostCommand): void;
  online: boolean;
  startError: StartError | null;
}) {
  const game = getClientGame(room.gameId);
  const ready = room.players.filter((p) => p.connected).length;
  const missing = game ? playersMissing(game.meta, ready) : 0;
  // "Starting…" runs from a Start press until an error arrives, STARTING_MS pass, or this panel
  // unmounts (the phase changed to playing). A Start press also clears the old error (see useRoom),
  // so the next error is always a new object.
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (startError) setStarting(false);
  }, [startError]);
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => setStarting(false), STARTING_MS);
    return () => clearTimeout(timer);
  }, [starting]);
  const button = startButton({ gameName: game?.meta.name ?? null, missing, online, starting });
  return (
    <section className="host-panel card">
      <h2>Pick a game</h2>
      {/* Scrolls on its own on the TV lobby so the Start button below stays on screen. */}
      <div className="host-panel-body">
        <GameLibrary
          selected={room.gameId}
          connected={ready}
          disabled={!online}
          onSelect={(gameId) => sendHost({ cmd: "selectGame", gameId })}
        />
        {game && (
          <>
            <h3>Settings</h3>
            <game.Settings
              settings={room.settings}
              onChange={(settings) => sendHost({ cmd: "updateSettings", settings })}
              disabled={!online}
            />
          </>
        )}
      </div>
      {/* Pinned to the bottom of a phone while the settings scroll past. */}
      <div className="start-bar">
        <Button
          size="xl"
          data-testid="start-game"
          disabled={button.disabled}
          onClick={() => {
            setStarting(true);
            sendHost({ cmd: "start" });
          }}
        >
          {button.label}
        </Button>
      </div>
    </section>
  );
}
