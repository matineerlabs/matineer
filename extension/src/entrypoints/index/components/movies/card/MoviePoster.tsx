import React, { useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";

export interface MoviePosterProps {
  posterUrl?: string | null;
  title: string;
}

export const MoviePoster: React.FC<MoviePosterProps> = ({ posterUrl, title }) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [posterUrl]);

  return (
    <div className="w-12 h-12 rounded-full overflow-hidden bg-dark-surface border border-dark-border flex-shrink-0 flex items-center justify-center">
      {posterUrl && !errored ? (
        <img
          ref={imgRef}
          src={posterUrl}
          alt={title}
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <Film className="w-5 h-5 text-gray-500" />
      )}
    </div>
  );
};
