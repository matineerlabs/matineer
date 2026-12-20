import React, { useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";
import { safeHttpUrl } from "../../../../../shared/utils/url";

export interface MoviePosterProps {
  posterUrl?: string | null;
  title: string;
}

export const MoviePoster: React.FC<MoviePosterProps> = ({ posterUrl, title }) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const loadSeqRef = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    loadSeqRef.current += 1;
    setErrored(false);
    setLoaded(false);
    const img = imgRef.current;
    if (posterUrl && img && img.complete && img.naturalWidth > 0 && img.currentSrc === posterUrl) {
      setLoaded(true);
    }
  }, [posterUrl]);

  const handleLoad = () => {
    const img = imgRef.current;
    const seq = ++loadSeqRef.current;
    if (!img || typeof img.decode !== "function") {
      setLoaded(true);
      return;
    }
    img
      .decode()
      .catch(() => {})
      .finally(() => {
        if (loadSeqRef.current === seq) {
          setLoaded(true);
        }
      });
  };

  const safePosterUrl = safeHttpUrl(posterUrl);

  return (
    <div className="w-12 h-12 rounded-full overflow-hidden bg-dark-surface border border-dark-border flex-shrink-0 flex items-center justify-center">
      {safePosterUrl && !errored ? (
        <img
          ref={imgRef}
          src={safePosterUrl}
          alt={title}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={() => setErrored(true)}
          className={`w-full h-full object-cover transition-opacity duration-300 ease-out ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <Film className="w-5 h-5 text-gray-500" />
      )}
    </div>
  );
};
