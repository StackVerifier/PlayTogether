import { MessageSquare, Send } from 'lucide-react';
import { collection, limitToLast, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/authContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { sendChatMessageApi, type ChatMessageDoc } from '../../lib/roomApi';

interface MiniChatProps {
  roomId: string;
  isMember: boolean;
  externalMessages?: ChatMessageDoc[];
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

export function MiniChat({ roomId, isMember, externalMessages }: MiniChatProps) {
  const { user } = useAuth();
  const [firestoreMessages, setFirestoreMessages] = useState<ChatMessageDoc[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const messages = externalMessages !== undefined ? externalMessages : firestoreMessages;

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

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendChatMessageApi(roomId, text);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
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
        <span className="badge badge-warm">{messages.length} mesaj</span>
      </div>

      <div className="mini-chat-note">
        Oda boşalınca veya oyun kapatılınca sohbet ve oda verileri tamamen silinir.
      </div>

      <div className="mini-chat-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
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
          messages.map((msg) => {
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
          })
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
          disabled={!isMember || sending}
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
