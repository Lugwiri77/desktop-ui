/**
 * Recording a meeting (§17.11).
 *
 * ---------------------------------------------------------------------------
 * Why this is a client's job
 * ---------------------------------------------------------------------------
 *
 * There is no media server. A session is a peer-to-peer mesh and the backend relays
 * signalling only, so the recorder's own machine is the only place every stream exists.
 * That is not a limitation being worked around — it is the only place a recording can be
 * made at all.
 *
 * ---------------------------------------------------------------------------
 * What gets recorded
 * ---------------------------------------------------------------------------
 *
 * A composite drawn onto a canvas, plus every audio track mixed together.
 *
 * `MediaRecorder` records *one* stream, and a mesh has n. The options were to record only
 * the loudest speaker (loses the room), record n files (unwatchable), or draw the tiles
 * into a canvas and record that. The third is what a viewer actually wants: one file that
 * looks like the meeting looked.
 *
 * The composite follows the same rule the live layout does — if somebody is presenting,
 * the presentation fills the frame and the faces go into a strip. A recording of an
 * interview where the shared document is a thumbnail is not worth having.
 */

/** What the recorder needs from the call, without knowing anything about React. */
export interface RecordingSources {
  /** Every video element currently on screen, in the order they are laid out. */
  videos: () => HTMLVideoElement[];
  /** Every audio-bearing stream in the call, local and remote. */
  streams: () => MediaStream[];
  /** The presenter's video element, when somebody is presenting. */
  presenter: () => HTMLVideoElement | null;
}

/**
 * 1280x720 at 24fps.
 *
 * A meeting is faces and documents, not motion: 720p keeps a shared spreadsheet legible,
 * which is what a recording is usually kept *for*, and 24fps is plenty for talking heads.
 * 1080p60 would roughly triple the file for no gain anybody would notice, on a machine
 * that is already encoding its own camera once per peer.
 */
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;

/** ~2.5 Mbps: comfortable for 720p24 screen-and-faces content. */
const VIDEO_BITS_PER_SECOND = 2_500_000;

/**
 * Picks a container the browser will actually produce.
 *
 * WebM/VP8 is the only combination available everywhere `MediaRecorder` exists, but VP9
 * is meaningfully smaller where it is offered, so it is tried first. An empty string
 * means "let the browser choose", which is better than failing.
 */
function pickMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return '';
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof document !== 'undefined';
}

export interface ActiveRecording {
  /** Stops, and resolves with the finished file. */
  stop: () => Promise<Blob>;
  /** The container actually in use, for the upload's Content-Type. */
  mimeType: string;
}

/**
 * Starts recording a composite of the call.
 *
 * Returns a handle rather than a promise of a Blob, because a recording's end is an event
 * the caller decides on — a hang-up, a click, or the meeting being ended by somebody else.
 */
export function startCompositeRecording(sources: RecordingSources): ActiveRecording {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This window cannot composite a recording.');

  let drawing = true;

  const draw = () => {
    if (!drawing) return;

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const presenter = sources.presenter();
    const videos = sources.videos().filter((v) => v.videoWidth > 0);

    if (presenter && presenter.videoWidth > 0) {
      // Presenting: the presentation fills the frame, letterboxed, and the faces go into
      // a strip along the bottom. Same emphasis as the live layout, for the same reason —
      // a recorded document at thumbnail size is not worth keeping.
      const stripHeight = Math.round(HEIGHT * 0.18);
      drawContain(ctx, presenter, 0, 0, WIDTH, HEIGHT - stripHeight);

      const others = videos.filter((v) => v !== presenter);
      const tileWidth = Math.round(stripHeight * (4 / 3));
      others.slice(0, Math.floor(WIDTH / tileWidth)).forEach((video, i) => {
        drawCover(ctx, video, i * tileWidth, HEIGHT - stripHeight, tileWidth, stripHeight);
      });
    } else if (videos.length > 0) {
      // A grid that divides the frame, the same way the live one divides the screen.
      const columns = videos.length <= 1 ? 1 : videos.length <= 4 ? 2 : 3;
      const rows = Math.ceil(videos.length / columns);
      const cellWidth = Math.floor(WIDTH / columns);
      const cellHeight = Math.floor(HEIGHT / rows);

      videos.forEach((video, i) => {
        const column = i % columns;
        const row = Math.floor(i / columns);
        drawCover(ctx, video, column * cellWidth, row * cellHeight, cellWidth, cellHeight);
      });
    }

    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  // Audio: every track in the call, mixed.
  //
  // A single `MediaStream` can carry several audio tracks, but `MediaRecorder` only
  // encodes the first — so they have to be summed into one before it sees them. That is
  // what the AudioContext is for; without it a recording has the host's microphone and
  // silence from everybody else.
  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();
  const connected: MediaStreamAudioSourceNode[] = [];

  for (const stream of sources.streams()) {
    if (stream.getAudioTracks().length === 0) continue;
    try {
      const node = audioContext.createMediaStreamSource(stream);
      node.connect(destination);
      connected.push(node);
    } catch {
      // A stream whose tracks have already ended cannot be connected, and one silent
      // participant is better than no recording.
    }
  }

  const canvasStream = canvas.captureStream(FPS);
  const mixed = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);

  const mimeType = pickMimeType();
  const recorder = new MediaRecorder(mixed, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  // One-second chunks rather than one blob at the end: a crash partway through a
  // forty-minute interview should lose the tail, not the whole thing.
  recorder.start(1000);

  const stop = () =>
    new Promise<Blob>((resolve) => {
      const finish = () => {
        drawing = false;
        canvasStream.getTracks().forEach((t) => t.stop());
        connected.forEach((node) => node.disconnect());
        void audioContext.close().catch(() => {});
        resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
      };

      if (recorder.state === 'inactive') {
        finish();
      } else {
        recorder.onstop = finish;
        recorder.stop();
      }
    });

  return { stop, mimeType: recorder.mimeType || mimeType || 'video/webm' };
}

/** Fills the box, cropping the overflow — right for a face. */
function drawCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
  const dw = video.videoWidth * scale;
  const dh = video.videoHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** Fits inside the box, letterboxing — right for a screen, whose edges carry meaning. */
function drawContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
  const dw = video.videoWidth * scale;
  const dh = video.videoHeight * scale;
  ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/**
 * Uploads a finished recording straight to the organisation's bucket.
 *
 * A plain `fetch` PUT, not our API client: the URL is presigned and already carries its
 * own authorisation, and adding our `Authorization` header would change the signed
 * headers and be rejected. This request does not go to our servers at all.
 */
export async function uploadToPresignedUrl(
  url: string,
  blob: Blob,
  contentType: string
): Promise<void> {
  const response = await fetch(url, {
    method: 'PUT',
    // Must match what was signed. A mismatch is a SignatureDoesNotMatch, which reads as
    // a credentials problem and is not one.
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  if (!response.ok) {
    throw new Error(
      `The organisation's storage rejected the upload (${response.status}). ` +
        'The recording has been kept on this device instead.'
    );
  }
}

/** Saves to disk, for a local recording or as the fallback when an upload fails. */
export function saveToDisk(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Revoked on a timeout rather than immediately: Safari and the Tauri WebView both
  // need the object URL to outlive the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
