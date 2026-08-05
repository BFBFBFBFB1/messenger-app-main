export type CallType = "audio" | "video";

export type CallPhase =
  | "idle"
  | "outgoing"
  | "incoming"
  | "connecting"
  | "active"
  | "ended";

export interface CallPeer {
  id: string;
  name: string;
  avatarUrl: string | null;
  username?: string;
}

export interface ActiveCallInfo {
  callId: string;
  conversationId: string;
  callType: CallType;
  isCaller: boolean;
  peer: CallPeer;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface CallMessageMeta {
  call_id: string;
  status: string;
  call_type: CallType;
  duration: number;
  caller_id: string;
  callee_id: string;
}
