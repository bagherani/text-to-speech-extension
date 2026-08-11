export type PlaybackState = "loading" | "playing" | "idle" | "error";

export type ContentMessage =
  | {
      type: "tts:play";
      requestId: string;
      text: string;
    }
  | {
      type: "tts:stop";
      requestId: string;
    };

export type OffscreenMessage =
  | {
      type: "offscreen:play";
      requestId: string;
      tabId: number;
      cacheKey: string;
    }
  | {
      type: "offscreen:stop";
      requestId?: string;
    };

export interface PlaybackStateMessage {
  type: "tts:state";
  requestId: string;
  tabId: number;
  state: PlaybackState;
  error?: string;
}

export interface MessageResponse {
  ok: boolean;
  error?: string;
}
