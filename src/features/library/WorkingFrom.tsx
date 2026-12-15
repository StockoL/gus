/**
 * The capture the chef is working from, beside the draft (F3.4; GUS §41):
 * the original words, photos and recordings exactly as kept, which part of
 * it this recipe takes, and, for evidence, the version it was kept against
 * and how that compares now. The chef interprets; nothing is read or copied
 * into the draft for them. Saying what happened with the evidence is here
 * too, so the chef needn't go back to the capture.
 */

import { recordOutcomeWithUndo } from '../../app/capture/interpret';
import { notebook } from '../../app/notebook';
import { workingFrom, type CaptureMedia } from '../../data/captureViews';
import { getBlob } from '../../data/mediaStore';
import { isRestricted } from '../../domain/restriction/restriction';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { errorText } from '../../ui/primitives/Actions';
import { MediaItem } from '../../ui/primitives/MediaItem';
import { Notice } from '../../ui/primitives/Page';
import { capturedText, evidenceNowText, mediaName, OUTCOME_CHOICES, OUTCOME_TEXT, outcomeDoneText, RESTRICTION_TEXT, sizeText } from '../../ui/words';

function FromMedia({ media }: { media: CaptureMedia }) {
  const about = [media.capturedAt ? `taken ${capturedText(media.capturedAt)}` : null, sizeText(media.size)].filter(Boolean).join(' · ');
  const load = async () => {
    const row = await notebook.mediaRecords.get(media.id);
    return row ? getBlob(notebook, row.blobHash) : undefined;
  };
  return <MediaItem id={media.id} name={mediaName(media)} type={media.type} about={about} load={load} />;
}

export function WorkingFromPanel({ associationId, onShowPreview, onMessage }: { associationId: string; onShowPreview: () => void; onMessage: (m: { text: string; undo?: () => Promise<void> }) => void }) {
  const from = useLiveQuery(() => workingFrom(notebook, associationId), [associationId]);
  if (from === undefined) return null;
  const switcher = (
    <p>
      <button type="button" class="button" data-variant="ghost" onClick={onShowPreview}>
        Show how your draft reads
      </button>
    </p>
  );
  if (from === null)
    return (
      <div class="flow">
        {switcher}
        <p>The capture this was opened from is no longer linked.</p>
      </div>
    );
  const c = from.capture;
  return (
    <section class="flow working-from" aria-labelledby="working-from-title">
      {switcher}
      <header class="flow">
        <h2 id="working-from-title" class="capture-page__title">
          <a href={`/inbox/${c.id}`}>{from.label}</a>
        </h2>
        <p class="text-muted">
          Captured {capturedText(c.capturedAt)}
          {from.part ? ` · this recipe takes ${from.part}` : ''}
        </p>
        {isRestricted(c.restriction) && <p class="capture-page__mark">{RESTRICTION_TEXT[c.restriction]}</p>}
      </header>
      {from.role === 'evidence' && (
        <p class="working-from__evidence">
          Evidence kept against version {from.revisionNumber ?? '?'}
          {from.element ? <>, about “{from.element}”</> : null}
          {from.now ? <>: {evidenceNowText(from.now)}</> : null}. {from.outcome ? `${OUTCOME_TEXT[from.outcome][0]!.toUpperCase()}${OUTCOME_TEXT[from.outcome].slice(1)}.` : ''}
        </p>
      )}
      {c.body.trim() && <div class="capture-page__words">{c.body}</div>}
      {c.description.trim() && <p class="capture-page__description">{c.description}</p>}
      {from.media.length > 0 && (
        <div class="capture-media-list">
          {from.media.map((m) => (
            <FromMedia key={m.id} media={m} />
          ))}
        </div>
      )}
      {from.role === 'evidence' && (
        <div class="flow">
          <h3 class="section-label">What happened with it</h3>
          <div class="cluster" role="group" aria-label="What happened with this evidence">
            {OUTCOME_CHOICES.map((o) => (
              <button
                key={o.value}
                type="button"
                class="button"
                aria-pressed={from.outcome === o.value}
                title={o.hint}
                onClick={async () => {
                  try {
                    const done = await recordOutcomeWithUndo(notebook, associationId, o.value);
                    onMessage({
                      text: outcomeDoneText(o.value, done.tightenedTo),
                      // The editor's notice leaves what Undo says to Undo itself, as its other Undos do.
                      undo: async () => {
                        try {
                          await done.undo();
                          onMessage({ text: done.tightenedTo ? 'Undone: the evidence is pending again. The recipe stays as restricted as it is.' : 'Undone: the evidence is pending again.' });
                        } catch (e) {
                          onMessage({ text: `Undo didn’t work: ${errorText(e)}` });
                        }
                      },
                    });
                  } catch (e) {
                    onMessage({ text: errorText(e) });
                  }
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p class="text-muted">Worked in makes the recipe at least as restricted as the capture. Nothing is copied into your draft.</p>
        </div>
      )}
      {from.now?.state === 'gone' && <Notice tone="warning">The recipe this evidence was for no longer exists.</Notice>}
    </section>
  );
}
