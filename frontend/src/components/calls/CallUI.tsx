import { useEffect, useRef } from "react";
import { Button } from "@heroui/react";
import { UserAvatar } from "../UserAvatar";

function PhoneIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24 11.36 11.36 0 003.56.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1 11.36 11.36 0 00.57 3.56 1 1 0 01-.25 1.01l-2.2 2.2z" />
    </svg>
  );
}

function VideoIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M17 10.5V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-3.5l4 4v-11l-4 4z" />
    </svg>
  );
}

function HangupIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg className={`${className} rotate-[135deg]`} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24 11.36 11.36 0 003.56.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1 11.36 11.36 0 00.57 3.56 1 1 0 01-.25 1.01l-2.2 2.2z" />
    </svg>
  );
}

function AcceptPhoneIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 00-1.01.24l-1.57 1.57c-2.83-1.44-5.15-3.75-6.29-6.29l1.57-1.57a.996.996 0 00.25-1A11.36 11.36 0 018.5 4c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1 0 9.39 7.61 17 17 17 .55 0 1-.45 1-1v-3.5c0-.55-.45-1-1-1z" />
    </svg>
  );
}

function MicOffIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.48 0-4.5-2.02-4.5-4.5h-1.7c0 3.03 2.13 5.56 5 6.32V21h2v-3.68c.91-.2 1.76-.59 2.53-1.05L19.73 21 21 19.73 4.27 3z" />
    </svg>
  );
}

function MicIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z" />
    </svg>
  );
}

function CamOffIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21 6.5l-4 4V7c0-.55-.45-1-1-1H9.82L21 17.18V6.5zM3.27 3L2 4.27 4.73 7H4v10c0 1.1.9 2 2 2h10c.21 0 .39-.08.55-.18L19.73 21 21 19.73 3.27 3z" />
    </svg>
  );
}

export function CallHeaderButtons({
  onAudioCall,
  onVideoCall,
  disabled,
}: {
  onAudioCall: () => void;
  onVideoCall: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        isIconOnly
        variant="ghost"
        size="sm"
        onPress={onAudioCall}
        isDisabled={disabled}
        aria-label="Аудиозвонок"
        className="text-sky-400"
      >
        <PhoneIcon />
      </Button>
      <Button
        isIconOnly
        variant="ghost"
        size="sm"
        onPress={onVideoCall}
        isDisabled={disabled}
        aria-label="Видеозвонок"
        className="text-sky-400"
      >
        <VideoIcon />
      </Button>
    </div>
  );
}

export function IncomingCallModal({
  peerName,
  peerUsername,
  avatarUrl,
  callType,
  onAccept,
  onDecline,
}: {
  peerName: string;
  peerUsername?: string;
  avatarUrl: string | null;
  callType: "audio" | "video";
  onAccept: () => void;
  onDecline: () => void;
}) {
  const subtitle =
    callType === "video" ? "Входящий видеозвонок" : "Входящий аудиозвонок";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md">
      <div
        className="relative mx-4 w-full max-w-sm overflow-hidden rounded-3xl shadow-2xl"
        style={{
          background: "linear-gradient(165deg, #1a2332 0%, #0f1419 45%, #1c2a3a 100%)",
        }}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(56,189,248,0.12),transparent_50%)]" />

        <div className="relative px-8 pt-10 pb-8 text-center">
          <div className="relative mx-auto mb-6">
            <div className="absolute inset-0 animate-ping rounded-full bg-sky-500/20" />
            <div className="absolute -inset-2 animate-pulse rounded-full border border-sky-400/30" />
            <UserAvatar name={peerName} avatarUrl={avatarUrl} size="2xl" className="relative mx-auto" />
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-white">{peerName}</h2>
          {peerUsername && (
            <p className="mt-1 text-sm text-slate-400">@{peerUsername}</p>
          )}
          <p className="mt-3 text-sm font-medium text-sky-300">{subtitle}</p>

          <div className="mt-10 flex items-center justify-center gap-10">
            <div className="flex flex-col items-center gap-2">
              <Button
                isIconOnly
                variant="danger"
                onPress={onDecline}
                aria-label="Отклонить"
                className="h-16 w-16 shadow-lg shadow-red-500/30"
              >
                <HangupIcon />
              </Button>
              <span className="text-xs text-slate-400">Отклонить</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <Button
                isIconOnly
                onPress={onAccept}
                aria-label="Принять"
                className="h-16 w-16 bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"
              >
                {callType === "video" ? <VideoIcon className="h-8 w-8" /> : <AcceptPhoneIcon />}
              </Button>
              <span className="text-xs text-slate-400">Принять</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OutgoingCallOverlay({
  peerName,
  avatarUrl,
  callType,
  statusMessage,
  onCancel,
}: {
  peerName: string;
  avatarUrl: string | null;
  callType: "audio" | "video";
  statusMessage: string | null;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-between bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 px-6 py-12"
    >
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="relative mb-8">
          <div className="absolute -inset-3 animate-pulse rounded-full border-2 border-sky-500/40" />
          <UserAvatar name={peerName} avatarUrl={avatarUrl} size="2xl" />
        </div>
        <h2 className="text-2xl font-semibold text-white">{peerName}</h2>
        <p className="mt-2 text-sky-300">
          {statusMessage || (callType === "video" ? "Видеозвонок…" : "Вызов…")}
        </p>
      </div>

      <Button
        isIconOnly
        variant="danger"
        onPress={onCancel}
        aria-label="Отменить"
        className="h-16 w-16 shadow-lg shadow-red-500/30"
      >
        <HangupIcon />
      </Button>
    </div>
  );
}

export function ActiveCallOverlay({
  peerName,
  avatarUrl,
  callType,
  localStream,
  remoteStream,
  isMuted,
  isVideoOff,
  onToggleMute,
  onToggleVideo,
  onHangup,
}: {
  peerName: string;
  avatarUrl: string | null;
  callType: "audio" | "video";
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onHangup: () => void;
}) {
  const remoteRef = useRef<HTMLVideoElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (remoteRef.current) remoteRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream;
  }, [localStream]);

  const showVideo = callType === "video" && remoteStream && !isVideoOff;

  return (
    <div className="fixed inset-0 z-[95] flex flex-col bg-slate-950">
      <div className="relative flex-1 bg-slate-900">
        {showVideo ? (
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-6 bg-gradient-to-b from-slate-800 to-slate-950">
            <UserAvatar name={peerName} avatarUrl={avatarUrl} size="2xl" />
            <p className="text-xl font-medium text-white">{peerName}</p>
            <p className="text-sm text-slate-400">
              {callType === "video" ? "Видеозвонок" : "Аудиозвонок"}
            </p>
          </div>
        )}

        {callType === "video" && localStream && (
          <video
            ref={localRef}
            autoPlay
            playsInline
            muted
            className="absolute right-4 top-4 h-28 w-36 rounded-2xl border-2 border-white/20 object-cover shadow-xl"
          />
        )}
      </div>

      <div className="flex items-center justify-center gap-4 bg-slate-950/90 px-6 py-8 backdrop-blur">
        <Button
          isIconOnly
          variant={isMuted ? "secondary" : "ghost"}
          onPress={onToggleMute}
          aria-label={isMuted ? "Включить микрофон" : "Выключить микрофон"}
          className="h-14 w-14"
        >
          {isMuted ? <MicOffIcon /> : <MicIcon />}
        </Button>

        {callType === "video" && (
          <Button
            isIconOnly
            variant={isVideoOff ? "secondary" : "ghost"}
            onPress={onToggleVideo}
            aria-label={isVideoOff ? "Включить камеру" : "Выключить камеру"}
            className="h-14 w-14"
          >
            {isVideoOff ? <CamOffIcon /> : <VideoIcon />}
          </Button>
        )}

        <Button
          isIconOnly
          variant="danger"
          onPress={onHangup}
          aria-label="Завершить"
          className="h-16 w-16 shadow-lg shadow-red-500/30"
        >
          <HangupIcon />
        </Button>
      </div>
    </div>
  );
}
