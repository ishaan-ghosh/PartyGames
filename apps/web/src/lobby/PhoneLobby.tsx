import type { HostCommand, RoomSnapshot, You } from "@party/shared";
import { Button, PlayerChip } from "@party/ui";
import { QRCodeSVG } from "qrcode.react";
import { Fragment, useEffect, useRef, useState } from "react";
import { getClientGame } from "../games";
import { focusAfterKick, kickablePlayers, pendingKick } from "../kick/kick";
import { KickChipButton, KickConfirmDialog } from "../kick/KickDialogs";
import { ErrorBoundary } from "../lib/ErrorBoundary";
import { publicOrigin } from "../lib/origin";
import { HostPanel } from "./HostPanel";
import { HowTo } from "./HowTo";
import { Results } from "./Results";
import type { StartError } from "./startState";

export function PhoneLobby({ room, you, isHost, online, sendHost, startError }: {
  room: RoomSnapshot;
  you: You;
  isHost: boolean;
  online: boolean;
  sendHost(cmd: HostCommand): void;
  startError: StartError | null;
}) {
  const me = room.players.find((p) => p.id === you.id);
  const game = getClientGame(room.gameId);
  const Summary = game?.LobbySummary;
  const [showCode, setShowCode] = useState(false);
  // Host only: tapping a player's chip asks to kick them. The list updates from the server's snapshot.
  const kickable = kickablePlayers(room, you.id);
  const [kickId, setKickId] = useState<string | null>(null);
  const { target: kickTarget, stale: staleKick } = pendingKick(kickable, kickId);
  // The target left or we stopped being host: drop the pending confirm so it can't come back later.
  if (staleKick) setKickId(null);
  // After a kick, focus moves off the soon-gone chip: to the next chip, else the previous, else the
  // host panel (Start if it's enabled). A fresh object per kick, so the effect runs every time.
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());
  const rootRef = useRef<HTMLDivElement>(null);
  const [refocus, setRefocus] = useState<{ id: string | null } | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const root = rootRef.current;
    const el = (refocus.id ? chipRefs.current.get(refocus.id) : undefined)
      ?? root?.querySelector<HTMLElement>('[data-testid="start-game"]:not(:disabled)')
      ?? root?.querySelector<HTMLElement>(".host-panel button:not(:disabled)");
    el?.focus();
  }, [refocus]);
  return (
    <div className="phone phone-lobby" data-testid="phone-lobby" ref={rootRef}>
      <header className="phone-header">
        <span className="eyebrow">Room</span>
        <strong className="room-code-sm">{room.code}</strong>
      </header>
      {me && <PlayerChip size="lg" name={me.name} avatar={me.avatar} badge={isHost ? "host" : undefined} />}
      {room.lastResults && <Results results={room.lastResults} />}
      {isHost ? (
        <>
          {room.mode === "phones" && (
            <Button variant="secondary" onClick={() => setShowCode((s) => !s)}>
              {showCode ? "Hide join code" : "Show join code"}
            </Button>
          )}
          {showCode && (
            <div className="qr qr-phone card">
              <QRCodeSVG value={`${publicOrigin()}/room/${room.code}`} size={180} bgColor="#ffffff" fgColor="#0f0e17" marginSize={2} />
              <strong className="room-code-sm">{room.code}</strong>
            </div>
          )}
          <HostPanel room={room} sendHost={sendHost} online={online} startError={startError} />
        </>
      ) : (
        <div className="card waiting-card">
          {game && <HowTo game={game} />}
          {Summary && (
            // A game's own component: a bug in it must not blank the waiting card.
            <ErrorBoundary>
              <Summary settings={room.settings} />
            </ErrorBoundary>
          )}
          <p className="waiting-dots">Waiting for the host to start</p>
        </div>
      )}
      <h3>Players</h3>
      <div className="players-list">
        {room.players.map((p) => {
          const chip = (
            <PlayerChip
              data-testid="lobby-player"
              name={p.name}
              avatar={p.avatar}
              dim={!p.connected}
              badge={p.isHost ? "host" : undefined}
            />
          );
          return (
            <Fragment key={p.id}>
              {kickable.some((k) => k.id === p.id) ? (
                <KickChipButton
                  player={p}
                  onClick={() => setKickId(p.id)}
                  buttonRef={(el) => {
                    if (el) chipRefs.current.set(p.id, el);
                    else chipRefs.current.delete(p.id);
                  }}
                >
                  {chip}
                </KickChipButton>
              ) : (
                chip
              )}
              {!p.connected && <span className="sr-only">(offline)</span>}
            </Fragment>
          );
        })}
      </div>
      {kickable.length > 0 && <p className="kick-hint">Tap a player to remove them.</p>}
      {kickTarget && (
        <KickConfirmDialog
          player={kickTarget}
          online={online}
          onKick={(playerId) => {
            sendHost({ cmd: "kick", playerId });
            setRefocus({ id: focusAfterKick(kickable.map((k) => k.id), playerId) });
          }}
          onClose={() => setKickId(null)}
          returnFocus={chipRefs.current.get(kickTarget.id)}
        />
      )}
    </div>
  );
}
