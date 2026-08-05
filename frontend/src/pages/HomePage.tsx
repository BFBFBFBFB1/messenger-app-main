import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Chip, Spinner } from "@heroui/react";
import {
  ActiveCallOverlay,
  CallHeaderButtons,
  IncomingCallModal,
  OutgoingCallOverlay,
} from "../components/calls/CallUI";
import { MessageInput, MessageList } from "../components/ChatWindow";
import { UserAvatar } from "../components/UserAvatar";
import { ForwardModal } from "../components/ForwardModal";
import { PinnedMessagesBar } from "../components/PinnedMessagesBar";
import { NewChatModal } from "../components/NewChatModal";
import { NewGroupModal } from "../components/NewGroupModal";
import { useCallManager } from "../hooks/useCallManager";
import { useWebSocket } from "../hooks/useWebSocket";
import {
  notifyNewMessage,
  shouldNotifyMessage,
} from "../lib/notificationService";
import { useAuthStore } from "../stores/authStore";
import { useCallStore } from "../stores/callStore";
import { useChatStore } from "../stores/chatStore";
import { useNotificationStore } from "../stores/notificationStore";
import { StarsBadge, StarsWalletModal } from "../components/StarsWalletModal";
import { FormAlert } from "../components/ui/FormAlert";
import { messagePreview, conversationTitle, type Message, type WSEvent } from "../types/chat";

export function HomePage() {
  const { user, logout, setUser } = useAuthStore();
  const {
    conversations,
    activeConversationId,
    activeConversation,
    messages,
    onlineUsers,
    typingUsers,
    readReceipts,
    loading,
    error: chatError,
    showNewChat,
    showNewGroup,
    showGroupSettings,
    showArchived,
    pinnedMessages,
    fetchConversations,
    selectConversation,
    setShowNewChat,
    setShowNewGroup,
    setShowGroupSettings,
    startDirectChat,
    startGroupChat,
    addGroupMember,
    removeGroupMember,
    leaveGroup,
    addMessage,
    syncMessages,
    sendMessage,
    sendGifMessage,
    sendFileMessage,
    confirmMessage,
    failMessage,
    markAsRead,
    setUserOnline,
    setPresenceSnapshot,
    setTyping,
    setReadReceipt,
    onWsReconnect,
    notifyTyping,
    stopTyping,
    editMessage,
    deleteMessage,
    applyMessageUpdate,
    removeMessageFromList,
    setWsStatus,
    forwardMessage,
    pinMessage,
    unpinMessage,
    archiveConversation,
    unarchiveConversation,
    setShowArchived,
    applyPinMessage,
    applyUnpinMessage,
  } = useChatStore();

  const sendWsRef = useRef<(d: object) => void>(() => {});
  const lastClientMsgIdRef = useRef<string | null>(null);
  const handleCallWsRef = useRef<(e: WSEvent) => void>(() => {});
  const pushToast = useNotificationStore((s) => s.pushToast);
  const setOnToastClick = useNotificationStore((s) => s.setOnToastClick);
  const [showWallet, setShowWallet] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [convMenuId, setConvMenuId] = useState<string | null>(null);

  const callPhase = useCallStore((s) => s.phase);
  const callPeer = useCallStore((s) => s.peer);
  const callType = useCallStore((s) => s.callType);
  const callStatusMessage = useCallStore((s) => s.statusMessage);
  const localStream = useCallStore((s) => s.localStream);
  const remoteStream = useCallStore((s) => s.remoteStream);
  const isMuted = useCallStore((s) => s.isMuted);
  const isVideoOff = useCallStore((s) => s.isVideoOff);
  const setMuted = useCallStore((s) => s.setMuted);
  const setVideoOff = useCallStore((s) => s.setVideoOff);

  const handleWsEvent = useCallback(
    (event: WSEvent) => {
      handleCallWsRef.current(event);

      switch (event.type) {
        case "message":
          if (event.message && user) {
            addMessage(event.message);
            if (
              shouldNotifyMessage(
                event.message,
                user.id,
                activeConversationId,
              )
            ) {
              notifyNewMessage(
                event.message,
                {
                  soundEnabled: user.notify_sound_enabled,
                  toastEnabled: user.notify_toast_enabled,
                  desktopEnabled: user.notify_desktop_enabled,
                },
                pushToast,
                (convId) => selectConversation(convId, sendWsRef.current),
              );
            }
          } else if (event.message) {
            addMessage(event.message);
          }
          break;
        case "message_ack":
          if (event.client_msg_id && event.message_id && event.seq !== undefined) {
            confirmMessage(event.client_msg_id, event.message_id, event.seq);
            if (lastClientMsgIdRef.current === event.client_msg_id) {
              lastClientMsgIdRef.current = null;
            }
          }
          break;
        case "error":
          // Only fail a message when the server ties the error to that send.
          // Generic/call/rate-limit errors must not mark an already-acked message as failed.
          if (event.client_msg_id) {
            failMessage(event.client_msg_id);
            if (lastClientMsgIdRef.current === event.client_msg_id) {
              lastClientMsgIdRef.current = null;
            }
          }
          break;
        case "sync_result":
          if (event.conversation_id && event.messages) {
            syncMessages(event.conversation_id, event.messages);
          }
          break;
        case "presence":
          if (event.user_id && event.status) {
            setUserOnline(event.user_id, event.status === "online");
          }
          break;
        case "presence_snapshot":
          if (event.online_user_ids) setPresenceSnapshot(event.online_user_ids);
          break;
        case "typing":
          if (event.conversation_id && event.user_id) {
            setTyping(event.conversation_id, event.user_id, event.is_typing ?? false);
          }
          break;
        case "read_receipt":
          if (event.conversation_id && event.user_id && event.seq !== undefined) {
            setReadReceipt(event.conversation_id, event.user_id, event.seq);
          }
          break;
        case "message_edited":
          if (event.message) applyMessageUpdate(event.message);
          break;
        case "message_deleted":
          if (event.conversation_id && event.message_id) {
            removeMessageFromList(event.conversation_id, event.message_id);
          }
          break;
        case "message_pinned":
          if (event.conversation_id && event.message) {
            applyPinMessage(event.conversation_id, event.message);
          }
          break;
        case "message_unpinned":
          if (event.conversation_id && event.message_id) {
            applyUnpinMessage(event.conversation_id, event.message_id);
          }
          break;
      }
    },
    [
      addMessage,
      confirmMessage,
      failMessage,
      syncMessages,
      setUserOnline,
      setPresenceSnapshot,
      setTyping,
      setReadReceipt,
      applyMessageUpdate,
      removeMessageFromList,
      applyPinMessage,
      applyUnpinMessage,
      user,
      activeConversationId,
      pushToast,
      selectConversation,
    ],
  );

  useEffect(() => {
    setOnToastClick((convId) => selectConversation(convId, sendWsRef.current));
  }, [setOnToastClick, selectConversation]);

  const handleReconnect = useCallback(() => {
    onWsReconnect(sendWsRef.current);
  }, [onWsReconnect]);

  const { send: sendWs, status: wsStatus } = useWebSocket(
    handleWsEvent,
    !!user,
    handleReconnect,
  );

  sendWsRef.current = sendWs;

  const { startCall, acceptCall, rejectCall, hangup, handleCallWsEvent } = useCallManager(
    sendWs,
    conversations,
    user?.id,
    user?.notify_call_sound_enabled ?? true,
  );
  handleCallWsRef.current = handleCallWsEvent;

  useEffect(() => {
    setWsStatus(wsStatus);
  }, [wsStatus, setWsStatus]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (conversations.length > 0) {
      sendWs({
        type: "subscribe",
        conversation_ids: conversations.map((c) => c.id),
      });
    }
  }, [conversations, sendWs]);

  const activeConv = conversations.find((c) => c.id === activeConversationId);
  const activeMessages = activeConversationId ? messages[activeConversationId] || [] : [];
  const isGroup = activeConv?.type === "group";

  const canCall =
    !isGroup &&
    activeConversationId &&
    activeConv?.type !== "saved" &&
    activeConv?.other_user &&
    callPhase === "idle";

  const activePins = activeConversationId ? pinnedMessages[activeConversationId] || [] : [];
  const pinnedIdSet = new Set(activePins.map((m) => m.id));

  const savedChat = conversations.find((c) => c.type === "saved");

  useEffect(() => {
    if (!convMenuId) return;
    const close = () => setConvMenuId(null);
    const timer = setTimeout(() => document.addEventListener("click", close), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", close);
    };
  }, [convMenuId]);

  const handleAudioCall = () => {
    if (!canCall || !activeConversationId || !activeConv?.other_user) return;
    startCall(activeConversationId, "audio", {
      id: activeConv.other_user.id,
      name: activeConv.other_user.display_name,
      avatarUrl: activeConv.other_user.avatar_url ?? activeConv.avatar_url,
      username: activeConv.other_user.username,
    });
  };

  const handleVideoCall = () => {
    if (!canCall || !activeConversationId || !activeConv?.other_user) return;
    startCall(activeConversationId, "video", {
      id: activeConv.other_user.id,
      name: activeConv.other_user.display_name,
      avatarUrl: activeConv.other_user.avatar_url ?? activeConv.avatar_url,
      username: activeConv.other_user.username,
    });
  };

  const otherUserId = activeConv?.other_user?.id;
  const isOtherOnline = otherUserId ? onlineUsers.has(otherUserId) : false;

  const typingInChat = activeConversationId
    ? [...(typingUsers[activeConversationId] || [])].filter((id) => id !== user?.id)
    : [];

  const otherReadSeq =
    activeConversationId && otherUserId
      ? readReceipts[activeConversationId]?.[otherUserId]
      : undefined;

  useEffect(() => {
    if (!activeConversationId || activeMessages.length === 0) return;
    const last = activeMessages[activeMessages.length - 1];
    if (last.sender_id !== user?.id && last.seq > 0) {
      markAsRead(activeConversationId, last.seq, sendWs);
    }
  }, [activeMessages, activeConversationId, user?.id, markAsRead, sendWs]);

  const handleSend = (content: string) => {
    if (!user) return;
    lastClientMsgIdRef.current = sendMessage(content, sendWs, user);
  };

  const handleGif = (url: string, title: string) => {
    if (!user) return;
    lastClientMsgIdRef.current = sendGifMessage(url, title, sendWs, user);
  };

  const handleFile = async (file: File) => {
    if (!user) return;
    lastClientMsgIdRef.current = await sendFileMessage(file, sendWs, user);
  };

  return (
    <div className="flex h-screen">
      <aside className="flex w-80 flex-col border-r border-slate-800 bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-800 p-4">
          <div>
            <h1 className="text-lg font-semibold">Messenger</h1>
            <p className="text-xs text-slate-400">
              {wsStatus === "connected" && (
                <span className="text-green-400">● онлайн</span>
              )}
              {wsStatus === "connecting" && (
                <span className="text-yellow-400">● подключение…</span>
              )}
              {wsStatus === "disconnected" && (
                <span className="text-red-400">● переподключение…</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StarsBadge
              balance={user?.stars_balance ?? 0}
              onClick={() => setShowWallet(true)}
            />
            <Button
              isIconOnly
              variant="primary"
              size="sm"
              onPress={() => setShowNewChat(true)}
              aria-label="Личный чат"
            >
              +
            </Button>
            <Button
              isIconOnly
              variant="outline"
              size="sm"
              onPress={() => setShowNewGroup(true)}
              aria-label="Новая группа"
            >
              👥
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            onPress={async () => {
              const next = !showArchived;
              setShowArchived(next);
              await fetchConversations(next);
            }}
            className={showArchived ? "text-indigo-400" : "text-slate-400"}
          >
            {showArchived ? "← Все чаты" : "📦 Архив"}
          </Button>
          {!showArchived && savedChat && (
            <Button
              variant="ghost"
              size="sm"
              onPress={() => selectConversation(savedChat.id, sendWs)}
              className="text-amber-400"
            >
              ⭐ Избранное
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {chatError && <FormAlert status="danger" message={chatError} />}
          {loading && conversations.length === 0 && (
            <div className="flex justify-center p-4">
              <Spinner size="sm" />
            </div>
          )}
          {conversations.length === 0 && !loading && (
            <p className="p-4 text-sm text-slate-500">
              {showArchived ? "Архив пуст" : "Нет чатов. Нажмите + или 👥 чтобы начать."}
            </p>
          )}
          {conversations.map((conv) => {
            const isOnline = conv.other_user && onlineUsers.has(conv.other_user.id);
            return (
              <div key={conv.id} className="relative">
                <button
                  onClick={() => selectConversation(conv.id, sendWs)}
                  onContextMenu={(e) => {
                    if (conv.type === "saved") return;
                    e.preventDefault();
                    setConvMenuId(conv.id);
                  }}
                  className={`flex w-full items-center gap-3 border-b border-slate-800/50 px-4 py-3 text-left hover:bg-slate-800/50 ${
                    activeConversationId === conv.id ? "bg-slate-800" : ""
                  }`}
                >
                  <div className="relative">
                    {conv.type === "saved" ? (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-600/30 text-lg">
                        ⭐
                      </div>
                    ) : conv.type === "group" ? (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-medium">
                        👥
                      </div>
                    ) : (
                      <UserAvatar
                        user={conv.other_user}
                        name={conversationTitle(conv)}
                        avatarUrl={conv.avatar_url}
                        size="lg"
                      />
                    )}
                    {isOnline && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-slate-900 bg-green-500" />
                    )}
                  </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="truncate text-sm font-medium">{conversationTitle(conv)}</p>
                    {conv.last_message && (
                      <span className="ml-2 shrink-0 text-[10px] text-slate-500">
                        {new Date(conv.last_message.created_at).toLocaleTimeString("ru-RU", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-400">
                    {messagePreview(conv.last_message)}
                  </p>
                </div>
                {conv.unread_count > 0 && (
                  <Chip size="sm" color="accent" className="min-w-5">
                    <Chip.Label>{conv.unread_count}</Chip.Label>
                  </Chip>
                )}
                </button>
                {convMenuId === conv.id && (
                  <div
                    className="absolute right-2 top-2 z-10 rounded-lg border border-slate-600 bg-slate-900 py-1 shadow-lg"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {showArchived ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        fullWidth
                        onPress={() => {
                          setConvMenuId(null);
                          unarchiveConversation(conv.id);
                        }}
                        className="justify-start text-xs"
                      >
                        Разархивировать
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        fullWidth
                        onPress={async () => {
                          setConvMenuId(null);
                          try {
                            await archiveConversation(conv.id);
                            pushToast({
                              id: crypto.randomUUID(),
                              conversationId: conv.id,
                              senderName: "Архив",
                              avatarUrl: null,
                              preview: "Чат перемещён в архив",
                            });
                          } catch (err) {
                            pushToast({
                              id: crypto.randomUUID(),
                              conversationId: conv.id,
                              senderName: "Ошибка",
                              avatarUrl: null,
                              preview: err instanceof Error ? err.message : "Не удалось архивировать",
                            });
                          }
                        }}
                        className="justify-start text-xs"
                      >
                        В архив
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <UserAvatar user={user} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user?.display_name}</p>
              <p className="truncate text-xs text-slate-400">@{user?.username}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Link to="/profile" className="flex-1">
              <Button variant="outline" size="sm" fullWidth>
                Профиль
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onPress={() => logout()}
            >
              Выйти
            </Button>
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col bg-slate-950">
        {activeConv ? (
          <>
            <div className="border-b border-slate-800 px-6 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold">{conversationTitle(activeConv)}</h2>
                    {isGroup && (
                      <span className="text-xs text-slate-500">
                        {activeConversation?.members.length ?? 0} участников
                      </span>
                    )}
                    {!isGroup && isOtherOnline && (
                      <span className="text-xs text-green-400">в сети</span>
                    )}
                    {!isGroup && !isOtherOnline && activeConv.other_user && (
                      <span className="text-xs text-slate-500">не в сети</span>
                    )}
                  </div>
                  {typingInChat.length > 0 ? (
                    <p className="animate-pulse text-xs text-indigo-400">печатает…</p>
                  ) : isGroup ? (
                    <p className="text-xs text-slate-400">Групповой чат</p>
                  ) : activeConv.type === "saved" ? (
                    <p className="text-xs text-slate-400">Заметки и пересланные сообщения</p>
                  ) : activeConv.other_user ? (
                    <p className="text-xs text-slate-400">@{activeConv.other_user.username}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  {!isGroup && activeConv.other_user && (
                    <CallHeaderButtons
                      onAudioCall={handleAudioCall}
                      onVideoCall={handleVideoCall}
                      disabled={callPhase !== "idle"}
                    />
                  )}
                  {isGroup && (
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => setShowGroupSettings(true)}
                    >
                      Участники
                    </Button>
                  )}
                  {activeConv.type !== "saved" && (
                    <Button
                      variant="outline"
                      size="sm"
                      isIconOnly
                      onPress={async () => {
                        try {
                          await archiveConversation(activeConv.id);
                          pushToast({
                            id: crypto.randomUUID(),
                            conversationId: activeConv.id,
                            senderName: "Архив",
                            avatarUrl: null,
                            preview: "Чат перемещён в архив",
                          });
                        } catch (err) {
                          pushToast({
                            id: crypto.randomUUID(),
                            conversationId: activeConv.id,
                            senderName: "Ошибка",
                            avatarUrl: null,
                            preview: err instanceof Error ? err.message : "Не удалось архивировать",
                          });
                        }
                      }}
                      aria-label="В архив"
                    >
                      📦
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <PinnedMessagesBar
              pins={activePins}
              onUnpin={(messageId) =>
                activeConversationId && unpinMessage(activeConversationId, messageId)
              }
            />
            <MessageList
              messages={activeMessages}
              currentUserId={user!.id}
              otherUserReadSeq={otherReadSeq}
              pinnedIds={pinnedIdSet}
              onEdit={editMessage}
              onDelete={deleteMessage}
              onForward={(msg) => setForwardingMessage(msg)}
              onPin={(messageId) =>
                activeConversationId ? pinMessage(activeConversationId, messageId) : Promise.resolve()
              }
              onUnpin={(messageId) =>
                activeConversationId ? unpinMessage(activeConversationId, messageId) : Promise.resolve()
              }
            />
            <MessageInput
              onSend={handleSend}
              onFileSelect={handleFile}
              onGifSelect={handleGif}
              onTyping={() => notifyTyping(sendWs)}
              onStopTyping={() => stopTyping(sendWs)}
              disabled={!activeConversationId}
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <div className="text-center">
              <p className="text-slate-400">Выберите чат или начните новый диалог</p>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="primary" onPress={() => setShowNewChat(true)}>
                  Личный чат
                </Button>
                <Button variant="outline" onPress={() => setShowNewGroup(true)}>
                  Новая группа
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>

      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onSelect={(userId) => startDirectChat(userId, sendWs)}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onCreate={(name, ids) => startGroupChat(name, ids, sendWs)}
        />
      )}

      {showGroupSettings && activeConversation && user && (
        <GroupSettingsModal
          conversation={activeConversation}
          currentUserId={user.id}
          onClose={() => setShowGroupSettings(false)}
          onAddMember={addGroupMember}
          onRemoveMember={removeGroupMember}
          onLeave={() => leaveGroup(user.id)}
        />
      )}

      {forwardingMessage && (
        <ForwardModal
          currentConversationId={activeConversationId}
          onClose={() => setForwardingMessage(null)}
          onForward={async (ids) => {
            await forwardMessage(forwardingMessage.id, ids);
            pushToast({
              id: crypto.randomUUID(),
              conversationId: ids[0],
              senderName: "Переслано",
              avatarUrl: null,
              preview: `Сообщение отправлено в ${ids.length} чат(ов)`,
            });
            setForwardingMessage(null);
          }}
        />
      )}

      {callPhase === "incoming" && callPeer && callType && (
        <IncomingCallModal
          peerName={callPeer.name}
          peerUsername={callPeer.username}
          avatarUrl={callPeer.avatarUrl}
          callType={callType}
          onAccept={acceptCall}
          onDecline={rejectCall}
        />
      )}

      {callPhase === "outgoing" && callPeer && callType && (
        <OutgoingCallOverlay
          peerName={callPeer.name}
          avatarUrl={callPeer.avatarUrl}
          callType={callType}
          statusMessage={callStatusMessage}
          onCancel={hangup}
        />
      )}

      {(callPhase === "active" || callPhase === "connecting") && callPeer && callType && (
        <ActiveCallOverlay
          peerName={callPeer.name}
          avatarUrl={callPeer.avatarUrl}
          callType={callType}
          localStream={localStream}
          remoteStream={remoteStream}
          isMuted={isMuted}
          isVideoOff={isVideoOff}
          onToggleMute={() => setMuted(!isMuted)}
          onToggleVideo={() => setVideoOff(!isVideoOff)}
          onHangup={hangup}
        />
      )}

      {showWallet && user && (
        <StarsWalletModal
          balance={user.stars_balance}
          onClose={() => setShowWallet(false)}
          onBalanceChange={(b) => setUser({ ...user, stars_balance: b })}
        />
      )}
    </div>
  );
}
