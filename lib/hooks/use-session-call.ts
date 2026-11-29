'use client';

/**
 * WebRTC mesh for a scheduled session (§17).
 *
 * Holds one `RTCPeerConnection` per remote participant. The server only relays
 * signalling, so everything about who connects to whom is decided here.
 *
 * ---------------------------------------------------------------------------
 * Who offers
 * ---------------------------------------------------------------------------
 *
 * The newcomer offers to everyone already present; incumbents only ever answer. That
 * direction comes from the `peers` array `POST /join` returns, and it is what avoids
 * glare — both ends offering at once — without needing the full perfect-negotiation
 * rollback dance.
 *
 * ---------------------------------------------------------------------------
 * Why candidates are buffered
 * ---------------------------------------------------------------------------
 *
 * `addIceCandidate` throws if there is no remote description yet, and the peer's
 * candidates routinely arrive before their answer does. Each connection therefore queues
 * candidates until its remote description is set. Without this, calls connect only when
 * the network happens to be fast enough, which is the worst kind of intermittent.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getChatSocket, ChatSocketEvent, AccountTypeWire } from '@/lib/chat-websocket';
import {
  admitParticipant,
  denyParticipant,
  iceServersFrom,
  joinSession,
  leaveSession,
  listSessionMessages,
  listWaitingRoom,
  postSessionMessage,
  sendReaction,
  sendSignal,
  SessionMessage,
  screenCaptureAvailable,
  SessionPeer,
  setMediaState,
  setScreenShare,
  startRecording,
  stopRecording as stopRecordingOnServer,
  finishRecording,
  RecordingDestination,
  WaitingParticipant,
} from '@/lib/sessions-api';
import {
  ActiveRecording,
  recordingSupported,
  RecordingSources,
  saveToDisk,
  startCompositeRecording,
  uploadToPresignedUrl,
} from '@/lib/session-recorder';

export interface RemoteParticipant {
  userId: string;
  name: string | null;
  stream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  isHost: boolean;
  /**
   * True while this person is presenting.
   *
   * The tile has to be drawn differently, not just labelled: a screen is not croppable to
   * 16:9, and filling a tile with it cuts the edges off a spreadsheet.
   */
  isScreenSharing: boolean;
}

/**
 * `knocking` is a real phase, not a flavour of `connecting`.
 *
 * Waiting for a host is open-ended — a candidate can sit there for half an hour while the
 * previous interview runs over — so it needs its own screen, and the mesh must not be
 * built while in it. Folding it into `connecting` would show a spinner for thirty minutes
 * and imply something was stuck.
 */
export type CallPhase =
  | 'idle'
  | 'connecting'
  | 'knocking'
  | 'live'
  | 'ended'
  | 'failed'
  | 'denied';

/**
 * A reaction on screen right now.
 *
 * Held in state only, and dropped after a few seconds. Nothing is fetched or persisted:
 * a reaction that can be looked up later is a message, and the side chat is for messages.
 */
export interface LiveReaction {
  /** Local only — the server sends no id for something it does not store. */
  id: number;
  userId: string;
  name: string | null;
  reaction: string;
}

/** How long a reaction stays on screen. Long enough to read, short enough not to pile up. */
const REACTION_LIFETIME_MS = 4000;

/**
 * Audio levels are 0..1, and normal speech lands around 0.05–0.3.
 *
 * Deliberately low: the cost of being slightly too sensitive is a highlight on somebody
 * clearing their throat, and the cost of being too strict is no highlight at all for a
 * quiet talker.
 */
const TAKE_SPEAKING = 0.045;
const KEEP_SPEAKING = 0.015;

/**
 * Whether this runtime can capture a camera and microphone at all.
 *
 * `navigator.mediaDevices` is absent, not merely restricted, outside a secure context —
 * and a WKWebView serving `http://localhost` is not one, which is why the Tauri window
 * threw "undefined is not an object" rather than asking for permission. Checked up front
 * so the call UI can say what is wrong instead of dying on a property access.
 */
export function mediaCaptureAvailable(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** What to tell someone whose runtime cannot capture media. */
export const MEDIA_UNAVAILABLE_MESSAGE =
  'This window cannot reach your camera or microphone. Media capture needs a secure ' +
  'context, which the desktop shell only has in a packaged build — open the app at ' +
  'http://localhost:3000 in Chrome to test a call during development.';

interface PeerState {
  pc: RTCPeerConnection;
  /** Candidates that arrived before the remote description was set. */
  pendingCandidates: RTCIceCandidateInit[];
  hasRemoteDescription: boolean;
}

export function useSessionCall(sessionId: string, currentUserId: string, userType: AccountTypeWire) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<RemoteParticipant[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);

  // Conference features (§17.8).
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [waiting, setWaiting] = useState<WaitingParticipant[]>([]);
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  /** Who currently holds the floor, if anyone — including possibly you. */
  const [presenterId, setPresenterId] = useState<string | null>(null);
  /**
   * Who is talking (§17.10).
   *
   * Measured locally: WebRTC reports `audioLevel` on each inbound audio stream, so
   * polling `getStats` gives every peer's level without asking the server anything.
   * Relaying it would be one message per speaker every few hundred milliseconds times
   * every participant — a lot of chatter for something each end can work out.
   */
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  /** Whether *this* client is recording. */
  const [isRecording, setIsRecording] = useState(false);
  /** Who is recording, if anyone — including possibly you. Announced by the server. */
  const [recorderName, setRecorderName] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);

  const peers = useRef<Map<string, PeerState>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const iceServers = useRef<RTCIceServer[]>([]);
  // Read inside socket handlers, which are registered once and must not close over a
  // stale phase value.
  const active = useRef(false);
  // Guards against joining twice.
  //
  // A ref, not the phase state: React batches state updates, so a second synchronous
  // call would see the old phase and sail straight through. Next re-runs mount effects
  // in development, which did exactly that — two offers went to every peer, and the
  // second answer arrived at a connection already taken to `stable` by the first,
  // raising "Failed to set remote answer sdp: Called in wrong state: stable".
  //
  // Both mobile clients already guarded this; the omission here was the inconsistency.
  const joining = useRef(false);
  // Bumped by every teardown, and captured at the start of a join.
  //
  // A join awaits permission, the join request and each offer, and can be torn down
  // partway through — React's development remount does precisely that. Without an epoch
  // the abandoned attempt keeps going after the await and rebuilds peers on a mesh that
  // has already been stopped, resurrecting a dead call.
  const epoch = useRef(0);
  // Whether this call wants video, remembered from the first attempt.
  //
  // Needed because a knock is resolved by a *host*, and the re-join that follows
  // `session_admitted` happens inside a socket handler with no arguments of its own. It
  // must ask for the same tracks the first attempt did, or an audio-only meeting would
  // suddenly turn a camera on.
  const wantsVideo = useRef(true);
  // Reaction ids are local: the server stores nothing, so there is no id to use.
  const reactionSeq = useRef(0);
  /** The running recorder, and the row the server is holding for it. */
  const recorder = useRef<ActiveRecording | null>(null);
  const recordingId = useRef<string | null>(null);
  const uploadTarget = useRef<{ url: string | null; contentType: string } | null>(null);
  /**
   * The screen capture, while presenting.
   *
   * Held apart from `localStreamRef` because the camera track is *not* stopped: it is
   * swapped out of the senders and swapped back on stop, which avoids a renegotiation
   * and a fresh permission prompt every time somebody presents.
   */
  const screenStreamRef = useRef<MediaStream | null>(null);
  /** The camera track displaced by the screen, so it can be put back. */
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);

  const upsertParticipant = useCallback((userId: string, patch: Partial<RemoteParticipant>) => {
    setParticipants((prev) => {
      const i = prev.findIndex((p) => p.userId === userId);
      if (i === -1) {
        return [
          ...prev,
          {
            userId,
            name: null,
            stream: null,
            isMuted: false,
            isVideoOff: false,
            isHost: false,
            isScreenSharing: false,
            ...patch,
          },
        ];
      }
      const next = [...prev];
      next[i] = { ...next[i], ...patch };
      return next;
    });
  }, []);

  const dropParticipant = useCallback((userId: string) => {
    const peer = peers.current.get(userId);
    if (peer) {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.close();
      peers.current.delete(userId);
    }
    setParticipants((prev) => prev.filter((p) => p.userId !== userId));
  }, []);

  /** Creates the connection to one peer, wired for tracks and candidates. */
  const createPeer = useCallback(
    (remoteId: string): PeerState => {
      const existing = peers.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServers.current });
      const state: PeerState = { pc, pendingCandidates: [], hasRemoteDescription: false };
      peers.current.set(remoteId, state);

      // Our tracks go out on every connection: in a mesh each peer needs its own copy.
      localStreamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(sessionId, remoteId, 'ice-candidate', event.candidate.toJSON()).catch(
            // One lost candidate is normal; ICE tries many paths.
            () => undefined
          );
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) upsertParticipant(remoteId, { stream });
      };

      pc.onconnectionstatechange = () => {
        // A failed connection is dropped rather than left as a black tile. The peer is
        // still in the session server-side, so a rejoin will re-offer.
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          upsertParticipant(remoteId, { stream: null });
        }
      };

      return state;
    },
    [sessionId, upsertParticipant]
  );

  const flushCandidates = async (state: PeerState) => {
    const queued = state.pendingCandidates;
    state.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await state.pc.addIceCandidate(candidate);
      } catch {
        // A candidate that no longer applies is not worth surfacing.
      }
    }
  };

  /** Handles one relayed signalling message. */
  const handleSignal = useCallback(
    async (from: string, signalType: string, data: any) => {
      if (!active.current) return;

      if (signalType === 'offer') {
        // An incumbent answering a newcomer. The connection may not exist yet.
        const state = createPeer(from);
        try {
          await state.pc.setRemoteDescription(new RTCSessionDescription(data));
          state.hasRemoteDescription = true;
          await flushCandidates(state);

          const answer = await state.pc.createAnswer();
          await state.pc.setLocalDescription(answer);
          await sendSignal(sessionId, from, 'answer', answer);
        } catch (e) {
          console.error('Failed to answer offer from', from, e);
        }
        return;
      }

      if (signalType === 'answer') {
        const state = peers.current.get(from);
        if (!state) return;
        // An answer only applies to an offer still awaiting one. A duplicate or late
        // answer finds the connection already `stable`, and setting it there throws —
        // so it is dropped rather than reported, which is what it deserves.
        if (state.pc.signalingState !== 'have-local-offer') {
          return;
        }
        try {
          await state.pc.setRemoteDescription(new RTCSessionDescription(data));
          state.hasRemoteDescription = true;
          await flushCandidates(state);
        } catch (e) {
          console.error('Failed to apply answer from', from, e);
        }
        return;
      }

      if (signalType === 'ice-candidate') {
        const state = peers.current.get(from);
        if (!state) return;
        // Buffered until the remote description exists, or addIceCandidate throws.
        if (!state.hasRemoteDescription) {
          state.pendingCandidates.push(data);
          return;
        }
        try {
          await state.pc.addIceCandidate(data);
        } catch {
          // ignored, see above
        }
      }
    },
    [createPeer, sessionId]
  );

  /** Tears everything down. Safe to call more than once. */
  const teardown = useCallback(() => {
    // Invalidates any join still in flight before anything is released.
    epoch.current += 1;
    active.current = false;
    joining.current = false;
    peers.current.forEach((state) => {
      state.pc.onicecandidate = null;
      state.pc.ontrack = null;
      state.pc.onconnectionstatechange = null;
      state.pc.close();
    });
    peers.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    // The screen capture is a second, separate stream and would otherwise keep the
    // macOS "app is recording your screen" indicator on after the call ended.
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    cameraTrackRef.current = null;
    setLocalStream(null);
    setParticipants([]);
    setIsScreenSharing(false);
    setPresenterId(null);
    setActiveSpeakerId(null);
    setRecorderName(null);
    // The recorder itself is not stopped here.
    //
    // `teardown` runs on unmount and on React's development remount, and throwing away a
    // running recording because a component re-mounted would lose an interview. Stopping
    // is `endRecording`'s job, and the hang-up path calls it.
  }, []);

  const join = useCallback(
    async (withVideo: boolean) => {
      if (joining.current) return;
      joining.current = true;
      wantsVideo.current = withVideo;
      const myEpoch = epoch.current;
      const abandoned = () => epoch.current !== myEpoch;

      setPhase('connecting');
      setError(null);

      try {
        // Checked before anything else. Without it the first line of the try block threw
        // a bare TypeError, which told nobody anything.
        if (!mediaCaptureAvailable()) {
          throw new Error(MEDIA_UNAVAILABLE_MESSAGE);
        }

        // Permission is asked for before joining, so a refusal does not leave a phantom
        // participant in the session for everyone else.
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: withVideo,
        });
        if (abandoned()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);

        await getChatSocket().connect(currentUserId, userType);
        if (abandoned()) return;

        const result = await joinSession(sessionId);
        if (abandoned()) return;

        // Held at the door.
        //
        // The local stream is kept deliberately: it gives a self-preview while waiting,
        // and dropping it would mean a second permission prompt the moment a host admits
        // you. `joining` is released so the re-join on `session_admitted` can proceed —
        // and `active` is left false, because there is no mesh yet and signalling that
        // arrived now would have nowhere to go.
        if (result.status === 'knocking') {
          setQueuePosition(result.position);
          setPhase('knocking');
          joining.current = false;
          // Readable before joining, so the panel is not empty when you are let in.
          listSessionMessages(sessionId)
            .then((m) => { if (!abandoned()) setMessages(m); })
            .catch(() => { /* the side chat is not worth failing a join over */ });
          return;
        }

        const joined = result;
        setQueuePosition(null);
        iceServers.current = iceServersFrom(joined.turn);
        active.current = true;

        // Offer to everyone already here. Incumbents only answer, which is what keeps
        // the two ends from offering simultaneously.
        for (const peer of joined.peers) {
          if (abandoned()) return;
          if (peer.user_id === currentUserId) continue;
          upsertParticipant(peer.user_id, {
            name: peer.name,
            isMuted: peer.is_muted,
            isVideoOff: peer.is_video_off,
            isHost: peer.is_host,
            isScreenSharing: peer.is_screen_sharing,
          });
          if (peer.is_screen_sharing) setPresenterId(peer.user_id);

          const state = createPeer(peer.user_id);
          const offer = await state.pc.createOffer();
          await state.pc.setLocalDescription(offer);
          await sendSignal(sessionId, peer.user_id, 'offer', offer);
        }

        setPhase('live');

        // Loaded after the mesh is up rather than before: the call is what the click was
        // for, and a slow history fetch should not delay the video.
        listSessionMessages(sessionId)
          .then((m) => { if (!abandoned()) setMessages(m); })
          .catch(() => { /* not worth an error state */ });
        if (joined.session.can_host) {
          listWaitingRoom(sessionId)
            .then((w) => { if (!abandoned()) setWaiting(w); })
            .catch(() => { /* not worth an error state */ });
        }
      } catch (e) {
        const message = (e as Error)?.message ?? 'Could not join the session';
        // Named specifically: "permission denied" is the common case and the fix is not
        // obvious from a generic failure.
        setError(
          (e as Error)?.name === 'NotAllowedError'
            ? 'Camera and microphone access was refused. Allow it in your browser settings to join.'
            : message
        );
        teardown();
        setPhase('failed');
        // Released only on failure: a live call must not be re-joined over itself, but a
        // failed attempt should be retryable.
        joining.current = false;
      }
    },
    [createPeer, currentUserId, sessionId, teardown, upsertParticipant, userType]
  );

  const leave = useCallback(async () => {
    teardown();
    setPhase('ended');
    try {
      await leaveSession(sessionId);
    } catch {
      // Already torn down locally; a failed notification is not worth an error state.
    }
  }, [sessionId, teardown]);

  const toggleMute = useCallback(async () => {
    const next = !isMuted;
    // The local track is what actually stops the audio. The server call only tells the
    // other participants, so their tiles agree with reality.
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
    try {
      await setMediaState(sessionId, { is_muted: next });
    } catch {
      /* advisory only */
    }
  }, [isMuted, sessionId]);

  const toggleVideo = useCallback(async () => {
    const next = !isVideoOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsVideoOff(next);
    try {
      await setMediaState(sessionId, { is_video_off: next });
    } catch {
      /* advisory only */
    }
  }, [isVideoOff, sessionId]);

  // ---------------------------------------------------------------------------
  // Recording (§17.11)
  // ---------------------------------------------------------------------------

  /**
   * Starts recording, after the server has agreed and told everyone.
   *
   * The server is asked *first*. It arbitrates who holds the recording, refuses a second
   * one, and broadcasts the fact of it — so if it says no, nothing has been captured, and
   * if it says yes, everybody in the call has already been told.
   *
   * `sources` comes from the view, because only the view knows which elements are on
   * screen. The recorder deliberately knows nothing about React.
   */
  const beginRecording = useCallback(
    async (destination: RecordingDestination, sources: RecordingSources) => {
      if (recorder.current) return;
      setRecordingError(null);

      if (!recordingSupported()) {
        setRecordingError('This window cannot record a meeting.');
        return;
      }

      let started;
      try {
        started = await startRecording(sessionId, destination);
      } catch (e) {
        setRecordingError((e as Error)?.message ?? 'Could not start recording.');
        return;
      }

      try {
        recorder.current = startCompositeRecording(sources);
      } catch (e) {
        // The claim has to be given back, or the meeting thinks it is being recorded
        // when nothing is being captured — which is worse than not recording at all.
        await stopRecordingOnServer(sessionId).catch(() => {});
        await finishRecording(sessionId, started.recording_id, false).catch(() => {});
        setRecordingError((e as Error)?.message ?? 'Could not start the recorder.');
        return;
      }

      recordingId.current = started.recording_id;
      uploadTarget.current = {
        url: started.upload_url,
        contentType: recorder.current.mimeType,
      };
      setIsRecording(true);
    },
    [sessionId]
  );

  /**
   * Stops, then gets the file where it was going.
   *
   * The floor is released before the upload, not after: the upload of a long interview
   * takes time, and leaving the meeting flagged as recording throughout would be a lie.
   *
   * A failed upload falls back to saving on this machine. Losing an interview recording
   * because a bucket was misconfigured is the worst possible outcome, so the bytes are
   * never discarded just because their intended home refused them.
   */
  const endRecording = useCallback(async () => {
    const active = recorder.current;
    const id = recordingId.current;
    const target = uploadTarget.current;
    recorder.current = null;
    recordingId.current = null;
    uploadTarget.current = null;
    setIsRecording(false);

    if (!active) return;

    await stopRecordingOnServer(sessionId).catch(() => {
      // Idempotent server-side; this also runs on hang-up.
    });

    const blob = await active.stop();
    const filename = `meeting-${sessionId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;

    if (!target?.url) {
      // Local: the only copy is the one on this machine, and we deliberately know
      // nothing else about it.
      saveToDisk(blob, filename);
      if (id) await finishRecording(sessionId, id, true, blob.size).catch(() => {});
      return;
    }

    try {
      await uploadToPresignedUrl(target.url, blob, target.contentType);
      if (id) await finishRecording(sessionId, id, true, blob.size).catch(() => {});
    } catch (e) {
      saveToDisk(blob, filename);
      if (id) await finishRecording(sessionId, id, false, blob.size).catch(() => {});
      setRecordingError(
        (e as Error)?.message ??
          'The upload failed. The recording has been saved on this device instead.'
      );
    }
  }, [sessionId]);

  // ---------------------------------------------------------------------------
  // Screen sharing (§17.9)
  // ---------------------------------------------------------------------------

  /**
   * Puts a track into every peer connection's video sender.
   *
   * `replaceTrack` rather than add/remove, which is the whole reason presenting does not
   * renegotiate: the transceiver already exists from the join, so swapping what feeds it
   * is invisible to SDP. Adding a second track would mean a fresh offer to every peer in
   * the mesh — up to seven — and a glare window with each of them.
   *
   * The cost is that your camera is hidden while you present, which is the normal
   * trade-off and is why the tile carries a "presenting" label rather than pretending
   * nothing changed.
   */
  const swapVideoTrack = useCallback(async (track: MediaStreamTrack | null) => {
    const senders: RTCRtpSender[] = [];
    peers.current.forEach((state) => {
      state.pc.getSenders().forEach((sender) => {
        if (sender.track?.kind === 'video' || (!sender.track && track?.kind === 'video')) {
          senders.push(sender);
        }
      });
    });
    await Promise.all(
      senders.map((sender) =>
        sender.replaceTrack(track).catch((e) => {
          // One failed sender is one peer seeing a stale frame, not a broken call.
          console.warn('Could not swap the video track for a peer:', e);
        })
      )
    );
  }, []);

  const stopScreenShare = useCallback(async () => {
    const screen = screenStreamRef.current;
    screenStreamRef.current = null;

    // The camera goes back first, so nobody sees a frozen last frame of a document
    // while the server round-trip happens.
    await swapVideoTrack(cameraTrackRef.current ?? null);
    cameraTrackRef.current = null;
    screen?.getTracks().forEach((t) => t.stop());

    setIsScreenSharing(false);
    try {
      await setScreenShare(sessionId, false);
    } catch {
      // Stopping is idempotent server-side and must never fail visibly: this also runs
      // on hang-up and on losing the capture.
    }
  }, [sessionId, swapVideoTrack]);

  const startScreenShare = useCallback(async () => {
    if (!screenCaptureAvailable()) {
      setError(
        'This window cannot capture your screen. On macOS, allow Screen Recording for ' +
          'the app in System Settings › Privacy & Security.'
      );
      return;
    }

    // Claimed *before* the picker opens, so a refusal costs nothing.
    //
    // The other order — capture, then claim — makes somebody choose a window and then
    // tells them they cannot present after all, which is a worse way to find out.
    try {
      await setScreenShare(sessionId, true);
    } catch (e) {
      setError((e as Error)?.message ?? 'Somebody else is presenting.');
      return;
    }

    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } catch {
      // Cancelling the picker is not an error, but the claim has to be given back or the
      // floor stays locked to somebody who is not presenting.
      await setScreenShare(sessionId, false).catch(() => {});
      return;
    }

    const track = screen.getVideoTracks()[0];
    if (!track) {
      screen.getTracks().forEach((t) => t.stop());
      await setScreenShare(sessionId, false).catch(() => {});
      return;
    }

    // Stopping from the browser's own "Stop sharing" bar, which is how most people do
    // it. Without this the floor stays claimed and every peer keeps a dead track.
    track.addEventListener('ended', () => {
      void stopScreenShare();
    });

    screenStreamRef.current = screen;
    cameraTrackRef.current = localStreamRef.current?.getVideoTracks()[0] ?? null;
    await swapVideoTrack(track);
    setIsScreenSharing(true);
    setError(null);
  }, [sessionId, stopScreenShare, swapVideoTrack]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
    } else {
      await startScreenShare();
    }
  }, [isScreenSharing, startScreenShare, stopScreenShare]);

  // ---------------------------------------------------------------------------
  // Conference actions (§17.8)
  // ---------------------------------------------------------------------------

  const sendMessage = useCallback(
    async (body: string) => {
      const text = body.trim();
      if (!text) return;
      // Not appended optimistically. The server broadcasts the message back to everyone
      // including the sender, so adding it here too would show it twice — and an
      // optimistic copy has no id to reconcile against when the real one lands.
      await postSessionMessage(sessionId, text);
    },
    [sessionId]
  );

  const react = useCallback(
    async (reaction: string) => {
      try {
        await sendReaction(sessionId, reaction);
      } catch {
        // Applause is not worth an error state.
      }
    },
    [sessionId]
  );

  const admit = useCallback(
    async (userId: string) => {
      setWaiting(await admitParticipant(sessionId, userId));
    },
    [sessionId]
  );

  const deny = useCallback(
    async (userId: string) => {
      setWaiting(await denyParticipant(sessionId, userId));
    },
    [sessionId]
  );

  const refreshWaiting = useCallback(async () => {
    try {
      setWaiting(await listWaitingRoom(sessionId));
    } catch {
      // A non-host gets 403 here, which is expected and not an error worth showing.
    }
  }, [sessionId]);

  // Registered once for the session. Everything it needs is in refs or stable callbacks,
  // so it is not torn down and rebuilt on every state change.
  useEffect(() => {
    const unsubscribe = getChatSocket().on((event: ChatSocketEvent) => {
      if (event.session_id !== sessionId) return;

      switch (event.type) {
        case 'session_signal':
          handleSignal(
            String(event.from),
            String(event.signal_type),
            event.data as any
          );
          break;

        case 'session_peer_joined':
          // No offer from this side: the newcomer offers to us, and we answer when their
          // offer arrives. This only puts their tile up.
          //
          // The name comes with the event now. Before it did, a late arrival's tile was
          // labelled with a truncated id, because only `POST /join` carried names and
          // that only covers peers already present when *you* joined.
          if (event.user_id !== currentUserId) {
            upsertParticipant(String(event.user_id), {
              name: (event.user_name as string | null) ?? null,
            });
          }
          break;

        case 'session_peer_left':
          if (event.user_id !== currentUserId) dropParticipant(String(event.user_id));
          break;

        case 'session_media_state':
          if (event.user_id !== currentUserId) {
            const patch: Partial<RemoteParticipant> = {};
            if (typeof event.is_muted === 'boolean') patch.isMuted = event.is_muted;
            if (typeof event.is_video_off === 'boolean') patch.isVideoOff = event.is_video_off;
            upsertParticipant(String(event.user_id), patch);
          }
          break;

        case 'session_ended':
          // A host closed it. Torn down locally without calling leave: the session is
          // already over server-side.
          teardown();
          setPhase('ended');
          break;

        case 'session_cancelled':
          // Reaches a guest who is still waiting for a meeting that will now never run —
          // the room broadcast would never have got to them.
          teardown();
          setPhase('ended');
          break;

        // ---------------------------------------------------------------------------
        // The waiting room (§17.8)
        // ---------------------------------------------------------------------------

        case 'session_admitted':
          // Let in, so go in — without making the person click a second time. They
          // already asked to join; a host said yes; asking again would mean a candidate
          // who looked away misses their slot.
          //
          // `join` is re-entrant-safe and `joining` was released on the knock, so this is
          // simply the same call finishing what it started.
          setQueuePosition(null);
          void join(wantsVideo.current);
          break;

        case 'session_denied':
          // Its own phase, not `failed`. Nothing went wrong: a host made a decision, and
          // "Retry" would be the wrong thing to offer.
          teardown();
          setPhase('denied');
          break;

        case 'session_knock':
        case 'session_waiting_room_changed':
          // Only hosts receive these, so there is no need to check whether to ask: the
          // server already decided by not sending them to anyone else.
          void refreshWaiting();
          break;

        // ---------------------------------------------------------------------------
        // Side chat and reactions (§17.8)
        // ---------------------------------------------------------------------------

        case 'session_message':
          setMessages((prev) => {
            const id = String(event.message_id);
            // Guarded against duplicates because the socket can reconnect and replay, and
            // a message appearing twice in a meeting aside is worse than one appearing late.
            if (prev.some((m) => m.id === id)) return prev;
            return [
              ...prev,
              {
                id,
                session_id: sessionId,
                sender_id: String(event.sender_id),
                sender_type: String(event.sender_type ?? 'personal'),
                sender_name: (event.sender_name as string | null) ?? null,
                body: String(event.body ?? ''),
                created_at: String(event.created_at ?? new Date().toISOString()),
              },
            ];
          });
          break;

        case 'session_recording': {
          const recording = event.is_recording === true;
          // Announced with a name, because "recording" without saying who is recording
          // is the kind of notice that satisfies a checkbox and not a person.
          setRecorderName(
            recording ? ((event.user_name as string | null) ?? 'Someone') : null
          );
          break;
        }

        case 'session_screen_share': {
          const sharing = event.is_screen_sharing === true;
          const who = String(event.user_id);
          if (sharing) {
            setPresenterId(who);
          } else {
            // Cleared only if *they* were the presenter. A stop from somebody who had
            // already lost the floor must not blank out whoever holds it now.
            setPresenterId((current) => (current === who ? null : current));
          }
          if (who !== currentUserId) {
            upsertParticipant(who, { isScreenSharing: sharing });
          }
          break;
        }

        case 'session_reaction': {
          const id = ++reactionSeq.current;
          setReactions((prev) => [
            ...prev,
            {
              id,
              userId: String(event.user_id),
              name: (event.user_name as string | null) ?? null,
              reaction: String(event.reaction ?? ''),
            },
          ]);
          // Removed by id rather than by shifting the array: several reactions overlap
          // and each has to expire on its own clock.
          window.setTimeout(() => {
            setReactions((prev) => prev.filter((r) => r.id !== id));
          }, REACTION_LIFETIME_MS);
          break;
        }
      }
    });

    return unsubscribe;
  }, [
    currentUserId,
    dropParticipant,
    handleSignal,
    join,
    refreshWaiting,
    sessionId,
    teardown,
    upsertParticipant,
  ]);

  /**
   * Samples audio levels and keeps one highlighted speaker.
   *
   * Two thresholds, not one. `TAKE` is what it costs to become the active speaker and
   * `KEEP` is what it costs to stay — so the person talking holds the highlight through
   * the gaps between their own words instead of handing it to whoever coughed.
   *
   * 400ms is chosen by what it looks like rather than what it costs: faster and the
   * highlight flickers between people in a conversation, slower and it lags behind.
   */
  useEffect(() => {
    if (phase !== 'live') {
      setActiveSpeakerId(null);
      return;
    }

    let cancelled = false;

    const sample = async () => {
      const levels = new Map<string, number>();

      await Promise.all(
        Array.from(peers.current.entries()).map(async ([userId, state]) => {
          try {
            const report = await state.pc.getStats();
            let loudest = 0;
            report.forEach((entry) => {
              // Attributed by which connection it arrived on rather than by anything in
              // the stats: in a mesh each connection carries exactly one peer, so the
              // mapping is already known.
              if (entry.type === 'inbound-rtp' && entry.kind === 'audio') {
                const level = (entry as { audioLevel?: number }).audioLevel;
                if (typeof level === 'number' && level > loudest) loudest = level;
              }
            });
            levels.set(userId, loudest);
          } catch {
            // One unreadable connection is not worth failing the sample.
          }
        })
      );

      if (cancelled) return;

      setActiveSpeakerId((current) => {
        let loudestId: string | null = null;
        let loudestLevel = 0;
        levels.forEach((level, userId) => {
          if (level > loudestLevel) {
            loudestLevel = level;
            loudestId = userId;
          }
        });

        if (loudestId === null || loudestLevel < KEEP_SPEAKING) return null;
        // Still going: keeps it even if somebody else is marginally louder.
        if (current !== null && (levels.get(current) ?? 0) >= KEEP_SPEAKING) return current;
        return loudestLevel >= TAKE_SPEAKING ? loudestId : current;
      });
    };

    const timer = window.setInterval(() => void sample(), 400);
    void sample();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase]);

  // Stops the camera if the view unmounts mid-call — closing the tab or navigating away
  // would otherwise leave the camera light on.
  useEffect(() => teardown, [teardown]);

  return {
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

    // Recording (§17.11)
    isRecording,
    recorderName,
    recordingError,
    beginRecording,
    endRecording,

    // Screen sharing (§17.9)
    isScreenSharing,
    presenterId,
    activeSpeakerId,
    toggleScreenShare,
    screenCaptureAvailable,

    // Conference features (§17.8)
    queuePosition,
    waiting,
    messages,
    reactions,
    sendMessage,
    react,
    admit,
    deny,
    refreshWaiting,
  };
}
