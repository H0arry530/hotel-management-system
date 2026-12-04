import { Mail } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ContactMessage } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Spinner';
import { cn } from '../../lib/cn';
import { formatTimestamp } from '../../lib/format';
import { useMarkMessage, useMessages } from './api';
import { guestWhatsApp } from './bookingRules';
import { PageHeader } from './PageHeader';

export default function MessagesPage() {
  const messages = useMessages();
  const unread = messages.data?.messages.filter((m) => !m.isRead).length ?? 0;
  return (
    <>
      <PageHeader eyebrow={unread ? `${unread} unread` : 'Inbox'} title="Messages" />
      {messages.error && <Alert tone="error">{messages.error.message}</Alert>}
      {messages.isPending ? (
        <Skeleton className="h-40" />
      ) : messages.data?.messages.length === 0 ? (
        <p className="rounded-3xl bg-white p-10 text-center text-muted ring-1 ring-ink/5">No messages yet.</p>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {messages.data?.messages.map((m) => (
              <motion.li key={m.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <MessageCard message={m} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </>
  );
}

function MessageCard({ message: m }: { message: ContactMessage }) {
  const mark = useMarkMessage();
  return (
    <article
      aria-label={`Message from ${m.name}${m.isRead ? '' : ' (unread)'}`}
      className={cn(
        'rounded-3xl bg-white p-6 shadow-sm ring-1 transition',
        m.isRead ? 'ring-ink/5' : 'ring-brass-400/60',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={cn('text-base', m.isRead ? 'font-medium' : 'font-bold')}>
            {m.name} {!m.isRead && <Badge tone="brass">New</Badge>}
          </p>
          <p className="mt-1 text-xs text-muted">
            <a className="inline-flex items-center gap-1 hover:text-ink" href={`mailto:${m.email}`}>
              <Mail className="size-3" /> {m.email}
            </a>
            {m.phone && (
              <>
                {' · '}
                <a className="hover:text-ink" href={guestWhatsApp(m.phone)} target="_blank" rel="noopener noreferrer">
                  {m.phone}
                </a>
              </>
            )}
            {' · '}
            <time dateTime={m.createdAt}>{formatTimestamp(m.createdAt)}</time>
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          loading={mark.isPending}
          onClick={() => mark.mutate({ id: m.id, isRead: !m.isRead })}
          aria-label={`${m.isRead ? 'Mark unread' : 'Mark read'}: message from ${m.name}`}
        >
          {m.isRead ? 'Mark unread' : 'Mark read'}
        </Button>
      </div>
      <p className="mt-4 text-sm whitespace-pre-wrap text-ink-soft">{m.message}</p>
      {mark.error && (
        <Alert tone="error" className="mt-3">
          {mark.error.message}
        </Alert>
      )}
    </article>
  );
}
