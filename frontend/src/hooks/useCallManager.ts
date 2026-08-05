import { useCallback, useEffect, useRef } from "react";
import { api } from "../api/client";
import { soundService } from "../lib/soundService";
import { webrtcManager } from "../lib/webrtcCallManager";
import { useCallStore } from "../stores/callStore";
import type { CallPeer, CallType } from "../types/call";
import type { WSEvent } from "../types/chat";

type SendWs = (data: object) => void;

function findPeerFromConversations(
  conversations: { id: string; other_user: { id: string; display_name: string; avatar_url: string | null; username: string } | null; title: string; avatar_url: string | null }[],
  conversationId: string,
  userId: string,
): CallPeer | null {
  const conv = conversations.find((c) => c.id === conversationId);
  if (!conv) return null;
  if (conv.other_user?.id === userId) {
    return {
      id: conv.other_user.id,
      name: conv.other_user.display_name,
      avatarUrl: conv.other_user.avatar_url ?? conv.avatar_url,
      username: conv.other_user.username,
    };
  }
  return {
    id: userId,
    name: conv.title,
    avatarUrl: conv.avatar_url,
  };
}

export function useCallManager(
  sendWs: SendWs,
  conversations: {
    id: string;
    title: string;
    avatar_url: string | null;
    other_user: { id: string; display_name: string; avatar_url: string | null; username: string } | null;
  }[],
  currentUserId: string | undefined,
  callSoundEnabled = true,
) {
  const iceLoaded = useRef(false);
  const callSoundRef = useRef(callSoundEnabled);
  callSoundRef.current = callSoundEnabled;
  const eventChainRef = useRef(Promise.resolve());
  const store = useCallStore;

  const playIncomingIfEnabled = () => {
    if (callSoundRef.current) soundService.playIncomingRingtone();
  };

  const playOutgoingIfEnabled = () => {
    if (callSoundRef.current) soundService.playOutgoingRingback();
  };

  const stopSounds = () => soundService.stopCallSounds();

  useEffect(() => {
    webrtcManager.setSendWs(sendWs);
    webrtcManager.setOnLocalStream((stream) => {
      store.getState().setStreams(stream, store.getState().remoteStream);
    });
    webrtcManager.setOnRemoteStream((stream) => {
      store.getState().setStreams(store.getState().localStream, stream);
    });
  }, [sendWs]);

  useEffect(() => {
    if (iceLoaded.current) return;
    iceLoaded.current = true;
    api.getIceServers().then((servers) => webrtcManager.setIceServers(servers)).catch(() => {});
  }, []);

  const startCall = useCallback(
    async (conversationId: string, callType: CallType, peer: CallPeer) => {
      if (store.getState().phase !== "idle") return;

      // Acquire media in the user-gesture context (click). Waiting until
      // call_accepted often fails browser autoplay/gesture policies and hangs up both sides.
      try {
        await webrtcManager.getUserMedia(callType === "video");
      } catch {
        store.getState().reset("no_media");
        return;
      }

      sendWs({
        type: "call_invite",
        conversation_id: conversationId,
        call_type: callType,
      });
      store.getState().setOutgoing("", conversationId, callType, peer);
      playOutgoingIfEnabled();
    },
    [sendWs],
  );

  const acceptCall = useCallback(async () => {
    const { callId, callType, phase } = store.getState();
    if (!callId || phase !== "incoming" || !callType) return;
    stopSounds();
    store.getState().setConnecting();
    try {
      await webrtcManager.getUserMedia(callType === "video");
      sendWs({ type: "call_accept", call_id: callId });
    } catch {
      sendWs({ type: "call_reject", call_id: callId, reason: "no_media" });
      webrtcManager.cleanup();
      store.getState().reset("no_media");
    }
  }, [sendWs]);

  const rejectCall = useCallback(() => {
    const { callId } = store.getState();
    if (callId) sendWs({ type: "call_reject", call_id: callId });
    stopSounds();
    webrtcManager.cleanup();
    store.getState().reset("rejected");
  }, [sendWs]);

  const hangup = useCallback(() => {
    const { callId } = store.getState();
    if (callId) sendWs({ type: "call_end", call_id: callId, reason: "hangup" });
    stopSounds();
    webrtcManager.cleanup();
    store.getState().reset("hangup");
  }, [sendWs]);

  const failSetup = useCallback(
    (reason: string) => {
      const { callId } = store.getState();
      stopSounds();
      if (callId) {
        sendWs({ type: "call_end", call_id: callId, reason });
      }
      webrtcManager.cleanup();
      store.getState().reset(reason);
    },
    [sendWs],
  );

  const activateCall = useCallback(() => {
    const s = store.getState();
    if (!s.callId || !s.conversationId || !s.callType || !s.peer) return;
    store.getState().setActive({
      callId: s.callId,
      conversationId: s.conversationId,
      callType: s.callType,
      isCaller: s.isCaller,
      peer: s.peer,
    });
  }, []);

  const processCallEvent = useCallback(
    async (event: WSEvent) => {
      switch (event.type) {
        case "call_ringing":
          if (event.call_id && event.conversation_id) {
            const s = store.getState();
            // User may have cancelled before the server assigned call_id.
            if (s.phase !== "outgoing" && s.phase !== "connecting") {
              sendWs({ type: "call_end", call_id: event.call_id, reason: "hangup" });
              break;
            }
            const peer = s.peer;
            if (peer) {
              store.getState().setOutgoing(
                event.call_id,
                event.conversation_id,
                (event.call_type as CallType) || s.callType || "audio",
                peer,
              );
            } else {
              store.getState().setOutgoing(
                event.call_id,
                event.conversation_id,
                (event.call_type as CallType) || "audio",
                { id: "", name: "Контакт", avatarUrl: null },
              );
            }
            webrtcManager.setCallId(event.call_id, true);
            playOutgoingIfEnabled();
          }
          break;

        case "call_incoming":
          if (
            event.call_id &&
            event.conversation_id &&
            event.caller_id &&
            currentUserId
          ) {
            const peer =
              findPeerFromConversations(
                conversations,
                event.conversation_id,
                event.caller_id,
              ) ?? {
                id: event.caller_id,
                name: event.caller_name || "Звонок",
                avatarUrl: null,
              };
            store.getState().setIncoming(
              event.call_id,
              event.conversation_id,
              (event.call_type as CallType) || "audio",
              peer,
            );
            webrtcManager.setCallId(event.call_id, false);
            playIncomingIfEnabled();
          }
          break;

        case "call_accepted":
          if (event.call_id) {
            stopSounds();
            const s = store.getState();
            activateCall();
            const callType = s.callType ?? "audio";
            if (s.isCaller) {
              try {
                await webrtcManager.startAsCaller(callType === "video");
              } catch (err) {
                console.error("Failed to start as caller", err);
                failSetup("webrtc_error");
              }
            }
          }
          break;

        case "call_offer":
          if (event.call_id && event.sdp) {
            const s = store.getState();
            activateCall();
            const callType = s.callType ?? "audio";
            try {
              await webrtcManager.handleOffer(event.sdp, callType === "video");
            } catch (err) {
              console.error("Failed to handle offer", err);
              failSetup("webrtc_error");
            }
          }
          break;

        case "call_answer":
          if (event.sdp) {
            try {
              await webrtcManager.handleAnswer(event.sdp);
              activateCall();
            } catch (err) {
              console.error("Failed to handle answer", err);
              failSetup("webrtc_error");
            }
          }
          break;

        case "call_ice_candidate":
          if (event.candidate) {
            await webrtcManager.handleIceCandidate(
              event.candidate,
              event.sdpMid ?? null,
              event.sdpMLineIndex ?? null,
            );
          }
          break;

        case "call_rejected":
        case "call_busy":
          store.getState().setStatusMessage(
            event.reason === "unavailable"
              ? "Абонент недоступен"
              : event.reason === "offline"
                ? "Абонент не в сети"
                : event.reason === "no_media"
                  ? "Нет доступа к микрофону/камере"
                  : "Звонок отклонён",
          );
          webrtcManager.cleanup();
          stopSounds();
          setTimeout(() => store.getState().reset(event.reason || "rejected"), 1500);
          break;

        case "call_ended":
          webrtcManager.cleanup();
          stopSounds();
          const msg =
            event.status === "missed"
              ? "Пропущенный звонок"
              : event.reason === "timeout"
                ? "Нет ответа"
                : event.reason === "webrtc_error"
                  ? "Ошибка соединения"
                  : null;
          store.getState().reset(msg ?? "ended");
          break;
      }
    },
    [conversations, currentUserId, activateCall, failSetup, sendWs],
  );

  const handleCallWsEvent = useCallback(
    (event: WSEvent) => {
      eventChainRef.current = eventChainRef.current
        .then(() => processCallEvent(event))
        .catch((err) => console.error("Call event error", err));
    },
    [processCallEvent],
  );

  return {
    startCall,
    acceptCall,
    rejectCall,
    hangup,
    handleCallWsEvent,
  };
}
