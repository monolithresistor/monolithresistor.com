import React, { useEffect, useRef, useState } from 'react';

interface LazyIframeProps {
  src: string;
  title?: string;
  className?: string;
}

// Loads the embed just before it scrolls into view. The browser's own loading="lazy"
// starts thousands of pixels ahead, which on this page means nearly every embed.
const LazyIframe = ({ src, title, className }: LazyIframeProps) => {
  const ref = useRef<HTMLIFrameElement>(null);
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <iframe
      ref={ref}
      className={className}
      title={title}
      // YouTube refuses to play (error 153) without a referrer, and Gatsby's default headers on Netlify remove it
      referrerPolicy="strict-origin-when-cross-origin"
      src={isNear ? src : undefined}
    />
  );
};

export default LazyIframe;
