'use client';

import { useState } from 'react';

interface Props {
  videoId: string;
  title: string;
}

/**
 * Click-to-play YouTube video. Only the thumbnail loads with the page; the
 * YouTube player (~1 MB of scripts) loads after the visitor clicks play.
 */
export function VideoSection({ videoId, title }: Props) {
  const [playing, setPlaying] = useState(false);

  return (
    <section className="shell video-section" id="video" aria-labelledby="video-heading">
      <div className="section-intro">
        <div className="eyebrow"><span></span> আমাদের ভিডিও</div>
        <h2 id="video-heading">ভিডিওতে দেখুন কৃষি বাড়ি</h2>
        <p>প্লে বাটনে চাপ দিলে ভিডিও শুরু হবে।</p>
      </div>
      <div className="video-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button className="video-poster" type="button" aria-label={`${title} — ভিডিও চালু করুন`} onClick={() => setPlaying(true)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail */}
            <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" loading="lazy" width={480} height={360} />
            <span className="video-play" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
