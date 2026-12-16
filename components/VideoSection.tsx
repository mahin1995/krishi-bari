'use client';

import { useState } from 'react';

interface Props {
  videoId: string;
  title: string;
}

/**
 * Promo banner with a click-to-play YouTube video. Only the thumbnail loads
 * with the page; the player (~1 MB of scripts) loads after the click.
 */
export function VideoSection({ videoId, title }: Props) {
  const [playing, setPlaying] = useState(false);
  const [poster, setPoster] = useState(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`);

  return (
    <section className="shell video-promo" id="video" aria-labelledby="video-heading">
      <div className="video-promo-copy">
        <div className="eyebrow"><span></span> ভিডিও</div>
        <h2 id="video-heading">মাঠের স্বাদ,<br /><em>ঘরের রান্নায়।</em></h2>
      </div>
      <div className="video-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&modestbranding=1`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button className="video-poster" type="button" aria-label={`${title} চালু করুন`} onClick={() => setPlaying(true)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail */}
            <img
              src={poster}
              alt=""
              loading="lazy"
              width={1280}
              height={720}
              // maxresdefault does not exist for every video; YouTube then serves a 120px placeholder.
              onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setPoster(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`); }}
              onError={() => setPoster(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`)}
            />
            <span className="video-play" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
