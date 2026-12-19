// The daily puzzle (src/daily.js), where you meet it: a card at the top of Practice and (on the web) of Explore, and
// a line under a puzzle's stars once today's is done. A picture first: the week as seven dots, the streak as a
// number, one button.
import { useState } from 'react';
import { t } from '../i18n.js';
import {
  dailyAt,
  reminderGoogle,
  reminderIcs,
  shareText,
  shareUrl,
  streakOf,
  weekOf,
} from '../daily.js';
import { TIERS } from '../puzzles.js';
import { used, WEB } from '../web.js';

/** Send it: the phone's own share sheet where there is one, otherwise copied (and it says so) */
export function useShare() {
  const [copied, setCopied] = useState(false);
  const share = async (text, url) => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches)
        await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    } catch {}
  };
  return { copied, share };
}

function Week({ week }) {
  return (
    <span className="dy-week" aria-hidden="true">
      {week.map((d) => (
        <i
          key={d.key}
          className={`${d.done ? 'on' : ''} ${d.today ? 'now' : ''} ${d.ahead ? 'ahead' : ''}`}
        >
          {d.letter}
        </i>
      ))}
    </span>
  );
}

function Share({ today, stars, streak }) {
  const { copied, share } = useShare();
  return (
    <button
      className="chip dy-share"
      onClick={() => {
        used('daily-share');
        share(shareText(today, stars, streak), shareUrl(today.n));
      }}
    >
      {copied ? t('Copied') : t('Share')}
    </button>
  );
}

// "Remind me" (the web version, once today's is done): a calendar event of your own that repeats every day and opens
// today's puzzle. One press shows the two kinds of calendar; Bento keeps nothing and sends nothing.
export function Remind() {
  const [open, setOpen] = useState(false);
  if (!WEB) return null;
  if (!open)
    return (
      <button
        className="chip dy-remind"
        onClick={() => {
          used('daily-remind');
          setOpen(true);
        }}
      >
        <span aria-hidden="true">🔔</span> {t('Remind me')}
      </button>
    );
  const file = () => {
    used('daily-remind-ics');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([reminderIcs()], { type: 'text/calendar' }));
    link.download = 'bento-daily-puzzle.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  return (
    <span className="dy-cal" role="group" aria-label={t('Add a daily reminder to your calendar')}>
      <button className="chip" onClick={file}>
        {t('Apple or Outlook')}
      </button>
      <a
        className="chip"
        href={reminderGoogle()}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => used('daily-remind-google')}
      >
        {t('Google Calendar')}
      </a>
    </span>
  );
}

/**
 * @param {{ progress?: Record<string, any>, lessons?: any[], onOpen: (puzzle: any) => void, slim?: boolean }} props
 */
export function DailyCard({ progress = {}, lessons = [], onOpen, slim }) {
  const today = dailyAt();
  const rec = progress.dailies?.[today.key];
  const streak = streakOf(lessons, progress);
  const week = weekOf(lessons, progress);
  const { puzzle } = today;
  return (
    <section
      className={`dy ${rec ? 'done' : ''} ${slim ? 'slim' : ''}`}
      aria-label={t('Today’s puzzle')}
    >
      <div className="dy-l">
        <div className="dy-k">
          {t('Today’s puzzle')} · #{today.n}
        </div>
        <div className="dy-t">
          <span aria-hidden="true">{TIERS[puzzle.tier][0]}</span> {puzzle.title}
        </div>
        {!slim && <div className="dy-hook">{puzzle.hook}</div>}
      </div>
      <div className="dy-m">
        <Week week={week} />
        <span className={`dy-streak ${streak ? 'on' : ''}`}>
          <b>{streak}</b> {t('day streak')}
        </span>
      </div>
      <div className="dy-r">
        {rec ? (
          <>
            <span className="dy-stars" aria-label={t('Done today')}>
              {['✓', '👾', '🚀'].map((m, k) => (
                <i key={m} className={rec.s?.[k] ? 'on' : ''}>
                  {m}
                </i>
              ))}
            </span>
            <Share today={today} stars={rec.s} streak={streak} />
            <Remind />
            {!rec.s?.every(Boolean) && (
              <button className="link" onClick={() => onOpen(puzzle)}>
                {t('Go for all three')} →
              </button>
            )}
          </>
        ) : (
          <>
            <button
              className="btn"
              onClick={() => {
                used('daily-open');
                onOpen(puzzle);
              }}
            >
              {t('Start')} →
            </button>
            {!slim && <Remind />}
          </>
        )}
      </div>
    </section>
  );
}

/**
 * under a puzzle's stars, once today's is done: the streak, and a way to send it
 * @param {{ progress?: Record<string, any>, lessons?: any[], puzzleId: string }} props
 */
export function DailyDone({ progress = {}, lessons = [], puzzleId }) {
  const today = dailyAt();
  const rec = progress.dailies?.[today.key];
  if (!rec || today.puzzle.id !== puzzleId) return null;
  const streak = streakOf(lessons, progress);
  return (
    <div className="dy-done fade-in" role="status">
      <span className="dy-done-t">
        <b>
          {t('Today’s puzzle')} #{today.n}: {t('done')}
        </b>
        <span>{t('A new one tomorrow.')}</span>
      </span>
      <Week week={weekOf(lessons, progress)} />
      <span className="dy-streak on">
        <b>{streak}</b> {t('day streak')}
      </span>
      <Share today={today} stars={rec.s} streak={streak} />
      <Remind />
    </div>
  );
}
