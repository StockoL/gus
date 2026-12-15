/**
 * One photo, recording or file, shown as kept (F3). Its bytes are read only
 * when it's shown (D163), through `load`, so this piece never reaches into
 * the notebook itself: the feature showing it says where the bytes come from.
 */

import { useEffect, useState } from 'preact/hooks';

export function MediaItem({ id, name, type, about, load }: { id: string; name: string; type: string; about: string; load: () => Promise<Blob | undefined> }) {
  const [url, setUrl] = useState<string | null>(null);
  const shows = type.startsWith('image/') || type.startsWith('audio/');
  useEffect(() => {
    if (!shows) return;
    let made: string | null = null;
    let gone = false;
    void (async () => {
      const blob = await load();
      if (gone || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    })();
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return (
    <figure class="capture-media">
      {type.startsWith('image/') ? (
        url ? <img class="capture-media__photo" src={url} alt={name} /> : <div class="capture-media__placeholder">{name}</div>
      ) : type.startsWith('audio/') ? (
        url ? <audio class="capture-media__audio" controls src={url} aria-label={name} /> : <div class="capture-media__placeholder">{name}</div>
      ) : null}
      <figcaption class="capture-media__caption">
        {name}
        {about ? <span class="text-muted"> · {about}</span> : null}
      </figcaption>
    </figure>
  );
}
