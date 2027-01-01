import { MessageSquare, Send } from 'lucide-react';
import { collection, limitToLast, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/authContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { sendChatMessageApi, type ChatMessageDoc } from '../../lib/roomApi';

interface MiniChatProps {
  roomId: string;
  isMember: boolean;
  externalMessages?: ChatMessageDoc[];
  onMessageSent?: (message: ChatMessageDoc) => void;
}

interface PendingChatMessage {
  clientId: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: number;
}

function makeClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cmsg_${crypto.randomUUID()}`;
  }
  return `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function formatTime(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function MiniChat({ roomId, isMember, externalMessages, onMessageSent }: MiniChatProps) {
  const { user, profile } = useAuth();
  const [firestoreMessages, setFirestoreMessages] = useState<ChatMessageDoc[]>([]);
  const [confirmedLocalMessages, setConfirmedLocalMessages] = useState<ChatMessageDoc[]>([]);
  const [pendingMessages, setPendingMessages] = useState<PendingChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const lastSubmitRef = useRef<{ text: string; at: number } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const baseMessages = externalMessages !== undefined ? externalMessages : firestoreMessages;

  // Reset local optimistic/confirmed caches when switching rooms
  useEffect(() => {
    setConfirmedLocalMessages([]);
    setPendingMessages([]);
    setError(null);
    lastSubmitRef.current = null;
  }, [roomId]);

  useEffect(() => {
    if (externalMessages !== undefined) return;
    if (!user || !isMember || !roomId) {
      setFirestoreMessages([]);
      return;
    }

    const q = query(
      collection(db, 'rooms', roomId, 'messages'),
      orderBy('createdAt', 'asc'),
      limitToLast(100),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessageDoc);
        setFirestoreMessages(list);
        setError(null);
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          setFirestoreMessages([]);
          return;
        }
        try {
          handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages`);
        } catch {
          setError('Sohbet bağlantısı kurulamadı.');
        }
      },
    );

    return () => unsub();
  }, [user, isMember, roomId, externalMessages]);

  const displayedConfirmed = useMemo(() => {
    const byId = new Map<string, ChatMessageDoc>();
    for (const msg of baseMessages) {
      byId.set(msg.id, msg);
    }
    for (const msg of confirmedLocalMessages) {
      if (!byId.has(msg.id)) {
        byId.set(msg.id, msg);
      }
    }
    return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
  }, [baseMessages, confirmedLocalMessages]);

  const totalCount = displayedConfirmed.length + pendingMessages.length;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [totalCount]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !isMember || inFlightRef.current) return;

    const now = Date.now();
    if (
      lastSubmitRef.current &&
      lastSubmitRef.current.text === text &&
      now - lastSubmitRef.current.at < 1200
    ) {
      return;
    }

    const clientMessageId = makeClientMessageId();
    const senderName = profile.configured ? profile.displayName : user?.displayName || 'Sen';
    const optimistic: PendingChatMessage = {
      clientId: clientMessageId,
      roomId,
      senderUid: user?.uid || 'me',
      senderName,
      text,
      createdAt: now,
    };

    lastSubmitRef.current = { text, at: now };
    inFlightRef.current = true;
    setSending(true);
    setError(null);
    setDraft('');
    setPendingMessages((prev) => [...prev, optimistic]);

    try {
      const { message } = await sendChatMessageApi(roomId, text, clientMessageId);
      setPendingMessages((prev) => prev.filter((p) => p.clientId !== clientMessageId));
      setConfirmedLocalMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      onMessageSent?.(message);
    } catch (err) {
      setPendingMessages((prev) => prev.filter((p) => p.clientId !== clientMessageId));
      setDraft((curr) => (curr.trim() ? curr : text));
      lastSubmitRef.current = null;
      setError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      inFlightRef.current = false;
      setSending(false);
    }
  };

  return (
    <div className="mini-chat-card" aria-label="Oda içi mini sohbet">
      <div className="mini-chat-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MessageSquare size={16} color="var(--violet-500)" />
          Mini Sohbet
        </span>
        <span className="badge badge-warm">{totalCount} mesaj</span>
      </div>

      <div className="mini-chat-note">
        Oda boşalınca veya oyun kapatılınca sohbet ve oda verileri tamamen silinir.
      </div>

      <div className="mini-chat-messages" role="log" aria-live="polite">
        {totalCount === 0 ? (
          <p
            style={{
              textAlign: 'center',
              color: 'var(--ink-400)',
              fontSize: '0.84rem',
              margin: 'auto 0',
            }}
          >
            Henüz mesaj yok. Odadaki arkadaşlarına selam ver!
          </p>
        ) : (
          <>
            {displayedConfirmed.map((msg) => {
              const isMine = user?.uid === msg.senderUid;
              return (
                <div key={msg.id} className={`chat-bubble ${isMine ? 'mine' : ''}`}>
                  <div className="chat-bubble-meta">
                    <span>{isMine ? 'Sen' : msg.senderName}</span>
                    <span>{formatTime(msg.createdAt)}</span>
                  </div>
                  <div>{msg.text}</div>
                </div>
              );
            })}
            {pendingMessages.map((msg) => (
              <div
                key={msg.clientId}
                className="chat-bubble mine"
                style={{ opacity: 0.78 }}
                aria-label="Gönderiliyor"
              >
                <div className="chat-bubble-meta">
                  <span>Sen</span>
                  <span>Gönderiliyor...</span>
                </div>
                <div>{msg.text}</div>
              </div>
            ))}
          </>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '6px 10px',
            background: 'var(--danger-bg)',
            color: 'var(--danger-ink)',
            fontSize: '0.78rem',
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      <form className="mini-chat-form" onSubmit={handleSend}>
        <input
          id="mini-chat-input"
          type="text"
          className="mini-chat-input"
          maxLength={280}
          placeholder="Mesaj yaz..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={!isMember}
          aria-label="Sohbet mesajı"
        />
        <button
          id="mini-chat-send-btn"
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!isMember || sending || !draft.trim()}
          aria-label="Gönder"
        >
          <Send size={15} />
        </button>
      </form>
    </div>
  );
}
