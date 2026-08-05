import type { IceServerConfig } from "../types/call";

type SendWs = (data: object) => void;

type QueuedIce = {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
};

export class WebRTCCallManager {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private callId: string | null = null;
  private isCaller = false;
  private sendWs: SendWs | null = null;
  private iceServers: RTCIceServer[] = [];
  private onRemoteStream: ((stream: MediaStream) => void) | null = null;
  private onLocalStream: ((stream: MediaStream) => void) | null = null;
  private pendingIce: QueuedIce[] = [];
  private remoteDescriptionSet = false;

  setSendWs(send: SendWs) {
    this.sendWs = send;
  }

  setIceServers(servers: IceServerConfig[]) {
    this.iceServers = servers.map((s) => ({
      urls: s.urls,
      username: s.username,
      credential: s.credential,
    }));
  }

  setOnRemoteStream(cb: (stream: MediaStream) => void) {
    this.onRemoteStream = cb;
  }

  setOnLocalStream(cb: (stream: MediaStream) => void) {
    this.onLocalStream = cb;
  }

  getCallId() {
    return this.callId;
  }

  hasLocalStream() {
    return !!this.localStream;
  }

  setCallId(id: string, caller: boolean) {
    this.callId = id;
    this.isCaller = caller;
  }

  async getUserMedia(video: boolean): Promise<MediaStream> {
    if (this.localStream) {
      const live = this.localStream.getTracks().some((t) => t.readyState === "live");
      if (!live) {
        this.localStream = null;
      } else {
        const hasVideo = this.localStream.getVideoTracks().length > 0;
        if (video === hasVideo) {
          this.onLocalStream?.(this.localStream);
          return this.localStream;
        }
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: video ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } : false,
    });
    this.localStream = stream;
    this.onLocalStream?.(stream);
    return stream;
  }

  private async createPeerConnection(): Promise<RTCPeerConnection> {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }

    this.pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.remoteDescriptionSet = false;

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        this.pc!.addTrack(track, this.localStream!);
      });
    }

    this.pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream) this.onRemoteStream?.(stream);
    };

    this.pc.onicecandidate = (event) => {
      if (!event.candidate || !this.callId || !this.sendWs) return;
      this.sendWs({
        type: "call_ice_candidate",
        call_id: this.callId,
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
      });
    };

    return this.pc;
  }

  private async flushPendingIce() {
    if (!this.pc || !this.remoteDescriptionSet) return;
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const item of queued) {
      try {
        await this.pc.addIceCandidate({
          candidate: item.candidate,
          sdpMid: item.sdpMid ?? undefined,
          sdpMLineIndex: item.sdpMLineIndex ?? undefined,
        });
      } catch {
        // stale candidate
      }
    }
  }

  async startAsCaller(video: boolean) {
    if (!this.localStream) {
      await this.getUserMedia(video);
    }
    await this.createPeerConnection();
    const offer = await this.pc!.createOffer();
    await this.pc!.setLocalDescription(offer);
    if (this.callId && this.sendWs) {
      this.sendWs({
        type: "call_offer",
        call_id: this.callId,
        sdp: offer.sdp,
      });
    }
  }

  async handleOffer(sdp: string, video: boolean) {
    if (!this.localStream) await this.getUserMedia(video);
    if (!this.pc) await this.createPeerConnection();
    await this.pc!.setRemoteDescription({ type: "offer", sdp });
    this.remoteDescriptionSet = true;
    await this.flushPendingIce();
    const answer = await this.pc!.createAnswer();
    await this.pc!.setLocalDescription(answer);
    if (this.callId && this.sendWs) {
      this.sendWs({
        type: "call_answer",
        call_id: this.callId,
        sdp: answer.sdp,
      });
    }
  }

  async handleAnswer(sdp: string) {
    if (!this.pc) return;
    await this.pc.setRemoteDescription({ type: "answer", sdp });
    this.remoteDescriptionSet = true;
    await this.flushPendingIce();
  }

  async handleIceCandidate(candidate: string, sdpMid: string | null, sdpMLineIndex: number | null) {
    if (!candidate) return;

    if (!this.pc || !this.remoteDescriptionSet) {
      this.pendingIce.push({ candidate, sdpMid, sdpMLineIndex });
      return;
    }

    try {
      await this.pc.addIceCandidate({
        candidate,
        sdpMid: sdpMid ?? undefined,
        sdpMLineIndex: sdpMLineIndex ?? undefined,
      });
    } catch {
      // stale candidate after reconnect
    }
  }

  cleanup() {
    this.pc?.close();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.pc = null;
    this.localStream = null;
    this.callId = null;
    this.isCaller = false;
    this.pendingIce = [];
    this.remoteDescriptionSet = false;
  }
}

export const webrtcManager = new WebRTCCallManager();
