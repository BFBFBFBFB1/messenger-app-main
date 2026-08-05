import { create } from "zustand";
import { soundService } from "../lib/soundService";
import type { ActiveCallInfo, CallPhase, CallType, CallPeer } from "../types/call";

interface CallState {
  phase: CallPhase;
  callId: string | null;
  callType: CallType | null;
  conversationId: string | null;
  isCaller: boolean;
  peer: CallPeer | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  endReason: string | null;
  statusMessage: string | null;

  setOutgoing: (callId: string, conversationId: string, callType: CallType, peer: CallPeer) => void;
  setIncoming: (
    callId: string,
    conversationId: string,
    callType: CallType,
    peer: CallPeer,
  ) => void;
  setConnecting: () => void;
  setActive: (info: ActiveCallInfo) => void;
  setStreams: (local: MediaStream | null, remote: MediaStream | null) => void;
  setMuted: (muted: boolean) => void;
  setVideoOff: (off: boolean) => void;
  setStatusMessage: (msg: string | null) => void;
  reset: (reason?: string) => void;
}

export const useCallStore = create<CallState>((set, get) => ({
  phase: "idle",
  callId: null,
  callType: null,
  conversationId: null,
  isCaller: false,
  peer: null,
  localStream: null,
  remoteStream: null,
  isMuted: false,
  isVideoOff: false,
  endReason: null,
  statusMessage: null,

  setOutgoing: (callId, conversationId, callType, peer) =>
    set({
      phase: "outgoing",
      callId,
      conversationId,
      callType,
      isCaller: true,
      peer,
      endReason: null,
      statusMessage: "Вызов…",
    }),

  setIncoming: (callId, conversationId, callType, peer) =>
    set({
      phase: "incoming",
      callId,
      conversationId,
      callType,
      isCaller: false,
      peer,
      endReason: null,
      statusMessage: null,
    }),

  setConnecting: () => set({ phase: "connecting", statusMessage: "Соединение…" }),

  setActive: (info) =>
    set({
      phase: "active",
      callId: info.callId,
      conversationId: info.conversationId,
      callType: info.callType,
      isCaller: info.isCaller,
      peer: info.peer,
      statusMessage: null,
    }),

  setStreams: (local, remote) => set({ localStream: local, remoteStream: remote }),

  setMuted: (muted) => {
    const stream = get().localStream;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
    set({ isMuted: muted });
  },

  setVideoOff: (off) => {
    const stream = get().localStream;
    stream?.getVideoTracks().forEach((t) => {
      t.enabled = !off;
    });
    set({ isVideoOff: off });
  },

  setStatusMessage: (msg) => set({ statusMessage: msg }),

  reset: (reason) => {
    soundService.stopCallSounds();
    const { localStream } = get();
    localStream?.getTracks().forEach((t) => t.stop());
    set({
      phase: reason ? "ended" : "idle",
      callId: null,
      callType: null,
      conversationId: null,
      isCaller: false,
      peer: null,
      localStream: null,
      remoteStream: null,
      isMuted: false,
      isVideoOff: false,
      endReason: reason ?? null,
      statusMessage: null,
    });
    if (reason) {
      setTimeout(() => set({ phase: "idle", endReason: null }), 1200);
    }
  },
}));
