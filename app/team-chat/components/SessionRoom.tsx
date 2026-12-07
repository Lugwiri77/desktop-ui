/**
 * The call itself (§17, §17.8).
 *
 * A grid of participant tiles with mute, camera and leave, plus the three things a
 * meeting needs beyond video: a side chat, reactions, and — for a host — a door.
 *
 * Media is peer-to-peer; this component only renders what `useSessionCall` produces.
 *
 * Only one side panel is open at a time. Two would leave the tiles too narrow to be worth
 * looking at on a laptop, and the two panels serve different moments anyway: the chat is
 * for while you are listening, the waiting room for between one guest and the next.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DoorOpen,
  MessageSquare,
  Mic,
  MicOff,
  Circle,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { AccountTypeWire } from '@/lib/chat-websocket';
import { ChatSession, endSession } from '@/lib/sessions-api';
import { RemoteParticipant, useSessionCall } from '@/lib/hooks/use-session-call';
import SessionSideChat from './SessionSideChat';
import SessionWaitingRoom from './SessionWaitingRoom';
import { SessionReactionBar, SessionReactionOverlay } from './SessionReactions';

interface Props {
  session: ChatSession;
  currentUserId: string;
  userType: AccountTypeWire;
  onClose: () => void;
}

/**
 * A `<video>` cannot take a MediaStream through a prop, so srcObject is assigned in an
 * effect. Muted for the local tile only — playing your own microphone back is feedback.
 */
function VideoTile({
                     stream,
                     label,
                     muted,
                     isMuted,
                     isVideoOff,
                     isHost,
                     isScreenSharing,
                     isSpeaking,
                   }: {
  stream: MediaStream | null;
  label: string;
  muted: boolean;
  isMuted: boolean;
  isVideoOff: boolean;
  isHost?: boolean;
  /**
   * Changes how the tile is *drawn*, not just what it says.
   *
   * A camera frame is croppable — filling the tile and losing a little at the edges is
   * fine, and is what `object-cover` does. A screen is not: cropping a spreadsheet cuts
   * off the columns, so it is letterboxed with `object-contain` instead.
   */
  isScreenSharing?: boolean;
  /** True while this person is talking (§17.10). Drawn like presenting, in blue. */
  isSpeaking?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  const initials = label
      .split(' ')
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();

  return (
      <div
          // Presenting outranks speaking: if somebody is showing a document while talking,
          // the ring that matters says which tile is the document.
          className={`relative h-full w-full overflow-hidden rounded-lg bg-navy-900 ${
              isScreenSharing ? 'ring-2 ring-accent' : isSpeaking ? 'ring-2 ring-accent-on-dark' : ''
          }`}
      >
        <video
            ref={ref}
            autoPlay
            playsInline
            muted={muted}
            className={`h-full w-full ${isScreenSharing ? 'object-contain' : 'object-cover'} ${
                isVideoOff || !stream ? 'invisible' : ''
            }`}
        />

        {/* The camera-off placeholder does not apply to a screen: `isVideoOff` reports the
          *camera*, and somebody presenting with their camera off is still sending a
          picture worth looking at. */}
        {((isVideoOff && !isScreenSharing) || !stream) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="flex size-16 items-center justify-center rounded-full bg-white/15 text-lg font-medium text-white">
                {initials || '?'}
              </div>
            </div>
        )}

        {isScreenSharing && (
            <div className="absolute left-2 top-2 flex items-center gap-1 rounded bg-navy-500 px-2 py-0.5 text-[11px] font-medium text-white">
              <MonitorUp className="size-3" />
              Presenting
            </div>
        )}

        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded bg-black/60 px-2 py-1">
          <span className="text-xs font-medium text-white">{label}</span>
          {isHost && <span className="text-[10px] uppercase text-navy-100">host</span>}
          {isMuted && <MicOff className="size-3 text-burgundy-300" />}
        </div>

        {!stream && (
            <div className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-navy-100">
              connecting…
            </div>
        )}
      </div>
  );
}

export default function SessionRoom({ session, currentUserId, userType, onClose }: Props) {
  const qc = useQueryClient();
  const {
    phase,
    error,
    participants,
    localStream,
    isMuted,
    isVideoOff,
    join,
    leave,
    toggleMute,
    toggleVideo,
    queuePosition,
    waiting,
    messages,
    reactions,
    sendMessage,
    react,
    admit,
    deny,
    isScreenSharing,
    presenterId,
    activeSpeakerId,
    isRecording,
    recorderName,
    recordingError,
    beginRecording,
    endRecording,
    toggleScreenShare,
    screenCaptureAvailable: canCaptureScreen,
  } = useSessionCall(session.id, currentUserId, userType);

  const [panel, setPanel] = useState<'none' | 'chat' | 'door'>('none');
  /**
   * Whether the faces are showing over a presentation.
   *
   * Closed whenever a presentation starts: somebody sharing a document wants it looked
   * at, and opening straight into a strip of faces over it gets the emphasis backwards.
   */
  const [showParticipants, setShowParticipants] = useState(false);
  /**
   * Where a recording should go, asked once before the first one starts.
   *
   * Asked rather than assumed, because the two destinations have different consequences:
   * one leaves the file on this laptop, the other puts it in the organisation's bucket
   * under its retention policy. That is not a default anybody should discover afterwards.
   */
  const [askingDestination, setAskingDestination] = useState(false);

  /**
   * The video elements on screen, for the recorder to composite.
   *
   * Read out of the DOM rather than tracked in state: the recorder needs the *elements*,
   * and mirroring them into React would mean a second source of truth for something the
   * DOM already knows.
   */
  const tileArea = useRef<HTMLDivElement>(null);
  const recordingSources = useCallback(
      () => ({
        videos: () => Array.from(tileArea.current?.querySelectorAll('video') ?? []),
        presenter: () =>
            (tileArea.current?.querySelector(
                '[data-presenting="true"] video'
            ) as HTMLVideoElement | null) ?? null,
        streams: () => {
          const all: MediaStream[] = [];
          if (localStream) all.push(localStream);
          participants.forEach((p) => {
            if (p.stream) all.push(p.stream);
          });
          return all;
        },
      }),
      [localStream, participants]
  );
  // How many messages had been seen when the chat was last open, so the badge counts what
  // arrived while it was shut rather than the whole history.
  const [seenMessages, setSeenMessages] = useState(0);

  useEffect(() => {
    if (panel === 'chat') setSeenMessages(messages.length);
  }, [panel, messages.length]);

  // Reset on each change of presenter rather than remembered, so handing over gives the
  // new document the full screen too.
  useEffect(() => {
    setShowParticipants(false);
  }, [presenterId]);

  // A host opens the door panel by itself when somebody knocks.
  //
  // Not a silent badge: the person on the other side is sitting in a waiting room with
  // nothing to do, and a host mid-sentence will not notice a number change. Opened only
  // when no other panel is in use, so it cannot yank the chat away while you are typing.
  useEffect(() => {
    if (waiting.length > 0 && session.can_host) {
      setPanel((current) => (current === 'none' ? 'door' : current));
    }
  }, [waiting.length, session.can_host]);

  // Joined on mount. Opening this view is the act of joining — there is no second
  // confirmation, because the click that got here was the confirmation.
  useEffect(() => {
    join(session.is_video);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hangUp = async () => {
    // Stopped first, and awaited: leaving tears down the streams the recorder is drawing
    // from, so a recording not closed out here loses its tail — or all of it.
    if (isRecording) await endRecording();
    await leave();
    qc.invalidateQueries({ queryKey: ['sessions'] });
    onClose();
  };

  const closeForEveryone = async () => {
    if (isRecording) await endRecording();
    try {
      await endSession(session.id);
    } catch (e) {
      console.warn('Could not end the session:', e);
    }
    await leave();
    qc.invalidateQueries({ queryKey: ['sessions'] });
    onClose();
  };

  // Tiles: yourself first, then everyone else in arrival order.
  const tileCount = participants.length + 1;
  const columns = tileCount <= 1 ? 1 : tileCount <= 4 ? 2 : 3;

  /** One tile's worth of props, so the two layouts do not each repeat eight of them. */
  const specs = [
    {
      key: 'self',
      stream: localStream,
      label: 'You',
      muted: true,
      isMuted,
      isVideoOff,
      isScreenSharing,
      // No ring on your own tile: you know when you are talking.
      isSpeaking: false,
    },
    ...participants.map((p: RemoteParticipant) => ({
      key: p.userId,
      stream: p.stream,
      label: p.name || p.userId.slice(0, 8),
      muted: false,
      isMuted: p.isMuted,
      isVideoOff: p.isVideoOff,
      isHost: p.isHost,
      isScreenSharing: p.isScreenSharing,
      isSpeaking: p.userId === activeSpeakerId,
    })),
  ];

  const presenterKey =
      presenterId === null ? null : presenterId === currentUserId ? 'self' : presenterId;
  const presenter = presenterKey ? specs.find((s) => s.key === presenterKey) : undefined;
  const others = specs.filter((s) => s.key !== presenter?.key);
  const inCall = phase === 'live';
  const unread = Math.max(0, messages.length - seenMessages);

  // ---------------------------------------------------------------------------
  // Waiting to be let in
  // ---------------------------------------------------------------------------
  //
  // Its own screen rather than a spinner over the tiles, because the wait is open-ended:
  // a candidate can sit here for half an hour while the interview before theirs runs
  // over, and a spinner for half an hour says "this is broken".
  //
  // The self-preview is kept running. It gives somebody something useful to do with the
  // wait — checking their camera and their hair — and it means being admitted does not
  // trigger a second permission prompt.
  if (phase === 'knocking') {
    return (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-night px-6">
          <div className="w-full max-w-sm overflow-hidden rounded-lg">
            <VideoTile
                stream={localStream}
                label="You"
                muted
                isMuted={isMuted}
                isVideoOff={isVideoOff}
            />
          </div>

          <div className="text-center">
            <h2 className="text-lg font-semibold text-white">{session.title}</h2>
            <p className="mt-1 text-sm text-navy-200">
              Waiting for a host to let you in.
              {queuePosition !== null && queuePosition > 1 && (
                  <> You are number {queuePosition} in the queue.</>
              )}
            </p>
            <p className="mt-2 text-xs text-navy-300">
              You will join automatically the moment you are admitted.
            </p>
          </div>

          {/* Muting and the camera work in the waiting room. Somebody about to be
            interviewed should be able to arrive already set up. */}
          <div className="flex items-center gap-3">
            <button
                onClick={toggleMute}
                title={isMuted ? 'Unmute' : 'Mute'}
                className={`flex size-11 items-center justify-center rounded-full ${
                    isMuted ? 'bg-danger text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
            >
              {isMuted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </button>
            {session.is_video && (
                <button
                    onClick={toggleVideo}
                    title={isVideoOff ? 'Turn the camera on' : 'Turn the camera off'}
                    className={`flex size-11 items-center justify-center rounded-full ${
                        isVideoOff ? 'bg-danger text-white' : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                >
                  {isVideoOff ? <VideoOff className="size-5" /> : <Video className="size-5" />}
                </button>
            )}
            <button
                onClick={hangUp}
                className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-navy-100 hover:bg-white/10"
            >
              Stop waiting
            </button>
          </div>
        </div>
    );
  }

  // Turned away. Its own phase, not `failed`: nothing went wrong, a host made a decision,
  // and offering "Retry" would invite someone to knock at a door just closed on them.
  if (phase === 'denied') {
    return (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-night px-6 text-center">
          <h2 className="text-lg font-semibold text-white">{session.title}</h2>
          <p className="max-w-sm text-sm text-navy-200">
            A host did not admit you to this meeting.
          </p>
          <button
              onClick={onClose}
              className="rounded-full bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/20"
          >
            Close
          </button>
        </div>
    );
  }

  return (
      <div className="fixed inset-0 z-50 flex flex-col bg-night">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">{session.title}</h2>
            <p className="truncate text-xs text-navy-200">
              {session.room_name ?? 'Internal room'} · {tileCount}{' '}
              {tileCount === 1 ? 'person' : 'people'}
              {phase === 'connecting' && ' · connecting…'}
            </p>
          </div>

          <div className="flex items-center gap-1">
            {/* The waiting count is shown to everyone, hosts or not. It is not sensitive,
              and a colleague seeing "2 waiting" is how a host who missed the panel gets
              told. Only a host can open it. */}
            {session.can_host && (
                <button
                    onClick={() => setPanel((p) => (p === 'door' ? 'none' : 'door'))}
                    title="Waiting room"
                    className={`relative rounded-md p-1.5 ${
                        panel === 'door'
                            ? 'bg-white/10 text-white'
                            : 'text-navy-200 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  <DoorOpen className="size-5" />
                  {waiting.length > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-black">
                  {waiting.length}
                </span>
                  )}
                </button>
            )}

            <button
                onClick={() => setPanel((p) => (p === 'chat' ? 'none' : 'chat'))}
                title="Chat"
                className={`relative rounded-md p-1.5 ${
                    panel === 'chat'
                        ? 'bg-white/10 text-white'
                        : 'text-navy-200 hover:bg-white/10 hover:text-white'
                }`}
            >
              <MessageSquare className="size-5" />
              {panel !== 'chat' && unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
                {unread}
              </span>
              )}
            </button>

            <button
                onClick={hangUp}
                className="rounded-md p-1.5 text-navy-200 hover:bg-white/10 hover:text-white"
                title="Leave"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Tiles, with whichever side panel is open beside them */}
        <div className="flex min-h-0 flex-1">
          {/* `min-h-0` matters: without it a flex child will not shrink below its content,
          so the presenter layout's `flex-1` would overflow the screen instead of filling
          it. Overflow is auto rather than scroll so the grid can still scroll at eight
          people while the presenter layout does not gain a scrollbar it never needs. */}
          <div ref={tileArea} className="relative min-h-0 flex-1 overflow-auto p-4">
            {error && (
                <div className="mx-auto mb-4 max-w-lg rounded-md border border-danger/40 bg-danger/20 px-4 py-3">
                  <p className="text-sm text-burgundy-100">{error}</p>
                </div>
            )}

            {recordingError && (
                <div className="mx-auto mb-4 max-w-lg rounded-md border border-accent/40 bg-accent/15 px-4 py-3">
                  <p className="text-sm text-gold-100">{recordingError}</p>
                </div>
            )}

            {/* Shown to everyone in the call, not only the recorder, and not tucked into a
            corner. Recording people requires telling them; a notice nobody notices is
            not notice. */}
            {recorderName && (
                <div className="mx-auto mb-4 flex max-w-lg items-center gap-2 rounded-md border border-danger/50 bg-danger/25 px-4 py-2.5">
                  <Circle className="size-3 shrink-0 animate-pulse fill-red-500 text-red-500" />
                  <p className="text-sm text-burgundy-100">
                    {isRecording
                        ? 'You are recording this meeting. Everyone here has been told.'
                        : `${recorderName} is recording this meeting.`}
                  </p>
                </div>
            )}

            {phase === 'ended' && !error && (
                <div className="mx-auto mb-4 max-w-lg rounded-md border border-white/10 bg-navy-900 px-4 py-3">
                  <p className="text-sm text-navy-100">This session has finished.</p>
                </div>
            )}

            {presenter ? (
                /* Presenting (§17.9): the presentation fills the area, because that is what
                   people are there to look at — a shared document squeezed into a quarter of
                   the screen is unreadable, which makes the feature pointless. The faces are
                   one click away rather than permanently taking a third of the space. */
                <div className="flex h-full flex-col gap-3">
                  <div className="relative min-h-0 flex-1" data-presenting="true">
                    <VideoTile {...presenter} />

                    {!showParticipants && (
                        <button
                            onClick={() => setShowParticipants(true)}
                            className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-2 text-xs font-medium text-white backdrop-blur hover:bg-black/75"
                        >
                          <Users className="size-3.5" />
                          Participants ({others.length + 1})
                        </button>
                    )}
                  </div>

                  {showParticipants && (
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wide text-navy-300">
                    Participants
                  </span>
                          <button
                              onClick={() => setShowParticipants(false)}
                              title="Back to the presentation"
                              className="rounded p-0.5 text-navy-300 hover:bg-white/10 hover:text-navy-100"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                        {/* A strip, not a grid: it keeps the presentation the biggest thing on
                    screen, which is the point of this layout. */}
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {others.map((spec) => (
                              <div key={spec.key} className="h-24 w-32 shrink-0">
                                <VideoTile {...spec} />
                              </div>
                          ))}
                        </div>
                      </div>
                  )}
                </div>
            ) : (
                <>
                  <div
                      className="grid gap-3"
                      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                  >
                    {specs.map((spec) => (
                        <div key={spec.key} className="aspect-video">
                          <VideoTile {...spec} />
                        </div>
                    ))}
                  </div>

                  {phase === 'live' && participants.length === 0 && (
                      <p className="mt-6 text-center text-sm text-navy-300">
                        You are the only one here. The session is running, so others can join.
                      </p>
                  )}
                </>
            )}

            {/* Over the tiles, not in the panel: a reaction is about what is happening on
            screen, and it should be visible whether or not the chat is open. */}
            <SessionReactionOverlay reactions={reactions} />
          </div>

          {/* Asked before the first recording, because the two destinations have different
          consequences and neither is a sensible silent default. */}
          {askingDestination && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-6">
                <div className="w-full max-w-sm rounded-lg border border-white/10 bg-navy-900 p-5">
                  <h3 className="text-base font-semibold text-white">Record this meeting</h3>
                  <p className="mt-1 text-sm text-navy-200">
                    Everyone in the call will be told that it is being recorded.
                  </p>

                  <div className="mt-4 space-y-2">
                    <button
                        onClick={() => {
                          setAskingDestination(false);
                          void beginRecording('organization', recordingSources());
                        }}
                        className="w-full rounded-md border border-white/15 px-3 py-2.5 text-left hover:bg-white/10"
                    >
                <span className="block text-sm font-medium text-white">
                  Your organisation&apos;s storage
                </span>
                      <span className="mt-0.5 block text-xs text-navy-200">
                  Uploaded straight to your own bucket. Needs an administrator to have set
                  it up.
                </span>
                    </button>

                    <button
                        onClick={() => {
                          setAskingDestination(false);
                          void beginRecording('local', recordingSources());
                        }}
                        className="w-full rounded-md border border-white/15 px-3 py-2.5 text-left hover:bg-white/10"
                    >
                      <span className="block text-sm font-medium text-white">This device</span>
                      <span className="mt-0.5 block text-xs text-navy-200">
                  Saved to your downloads when the recording stops. The only copy.
                </span>
                    </button>
                  </div>

                  <button
                      onClick={() => setAskingDestination(false)}
                      className="mt-3 w-full rounded-md px-3 py-2 text-sm text-navy-200 hover:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>
              </div>
          )}

          {panel === 'chat' && (
              <SessionSideChat
                  messages={messages}
                  currentUserId={currentUserId}
                  canPost={inCall}
                  onSend={sendMessage}
                  onClose={() => setPanel('none')}
              />
          )}

          {panel === 'door' && session.can_host && (
              <SessionWaitingRoom
                  sessionId={session.id}
                  waiting={waiting}
                  onAdmit={admit}
                  onDeny={deny}
                  onClose={() => setPanel('none')}
              />
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-3 border-t border-white/10 px-5 py-4">
          <SessionReactionBar onReact={react} disabled={!inCall} />

          <button
              onClick={toggleMute}
              disabled={phase !== 'live'}
              title={isMuted ? 'Unmute' : 'Mute'}
              className={`flex size-11 items-center justify-center rounded-full disabled:opacity-40 ${
                  isMuted ? 'bg-danger text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
          >
            {isMuted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </button>

          {session.is_video && (
              <button
                  onClick={toggleVideo}
                  disabled={phase !== 'live'}
                  title={isVideoOff ? 'Turn the camera on' : 'Turn the camera off'}
                  className={`flex size-11 items-center justify-center rounded-full disabled:opacity-40 ${
                      isVideoOff ? 'bg-danger text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
              >
                {isVideoOff ? <VideoOff className="size-5" /> : <Video className="size-5" />}
              </button>
          )}

          {/* Disabled while somebody else holds the floor, with the reason in the tooltip
            rather than letting the click earn a 409. */}
          <button
              onClick={toggleScreenShare}
              disabled={
                  !inCall ||
                  !canCaptureScreen() ||
                  (presenterId !== null && presenterId !== currentUserId)
              }
              title={
                !canCaptureScreen()
                    ? 'This window cannot capture your screen'
                    : presenterId !== null && presenterId !== currentUserId
                        ? 'Somebody else is presenting'
                        : isScreenSharing
                            ? 'Stop presenting'
                            : 'Present your screen'
              }
              className={`flex size-11 items-center justify-center rounded-full disabled:opacity-40 ${
                  isScreenSharing ? 'bg-navy-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
          >
            <MonitorUp className="size-5" />
          </button>

          {/* Hosts only. Unlike presenting, which any participant may do, recording is a
            decision about everyone in the meeting and about a file that outlives it. */}
          {session.can_host && (
              <button
                  onClick={() => {
                    if (isRecording) {
                      void endRecording();
                    } else {
                      setAskingDestination(true);
                    }
                  }}
                  disabled={!inCall || (recorderName !== null && !isRecording)}
                  title={
                    isRecording
                        ? 'Stop recording'
                        : recorderName !== null
                            ? `${recorderName} is already recording`
                            : 'Record this meeting'
                  }
                  className={`flex size-11 items-center justify-center rounded-full disabled:opacity-40 ${
                      isRecording ? 'bg-danger text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
              >
                <Circle className={`size-5 ${isRecording ? 'fill-white' : ''}`} />
              </button>
          )}

          <button
              onClick={hangUp}
              className="flex items-center gap-2 rounded-full bg-danger px-5 py-2.5 text-sm font-medium text-white hover:bg-danger-hover"
          >
            <PhoneOff className="size-4" />
            Leave
          </button>

          {/* Leaving and ending are kept apart: leaving is the common act, and a host
            clicking the wrong one would cut off everyone still talking. */}
          {session.can_host && phase === 'live' && (
              <button
                  onClick={closeForEveryone}
                  className="rounded-full border border-white/15 px-4 py-2.5 text-sm font-medium text-navy-100 hover:bg-white/10"
              >
                End for everyone
              </button>
          )}
        </div>
      </div>
  );
}


