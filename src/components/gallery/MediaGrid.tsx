import { useEffect, useMemo, useState } from "react";

import { Lightbox } from "./Lightbox";
import type { MediaItem } from "@/lib/gallery/types";

/** 4 columns on wide screens, 3 on tablets, 2 on phones. */
function useColumnCount() {
  const pick = () => {
    if (typeof window === "undefined") return 4;
    const w = window.innerWidth;
    return w <= 700 ? 2 : w <= 1100 ? 3 : 4;
  };
  const [count, setCount] = useState(4);
  useEffect(() => {
    const update = () => setCount(pick());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return count;
}

/** Height of a tile relative to its width; a portrait guess when the size is unknown. */
const ratio = (item: MediaItem) => (item.width && item.height ? item.height / item.width : 4 / 3);

/**
 * Places each photo in the shortest column, in order. New photos only ever go
 * at the bottom, so nothing already on screen jumps around when more load.
 */
function arrange(items: MediaItem[], columns: number) {
  const cols: { item: MediaItem; index: number }[][] = Array.from({ length: columns }, () => []);
  const heights = new Array<number>(columns).fill(0);
  items.forEach((item, index) => {
    let target = 0;
    for (let c = 1; c < columns; c += 1) if (heights[c]! < heights[target]! - 0.01) target = c;
    cols[target]!.push({ item, index });
    heights[target]! += ratio(item) + 0.06;
  });
  return cols;
}

function Tile({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const aspect = `${item.width ?? 3} / ${item.height ?? 4}`;
  return (
    <button type="button" className="media-tile" onClick={onOpen} aria-label={`Open ${item.name}`} style={{ aspectRatio: aspect }}>
      {item.isVideo ? (
        <video
          src={`${item.fullUrl}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          aria-label={item.name}
          onLoadedData={() => setLoaded(true)}
          style={{
            display: "block",
            width: "100%",
            height: "100%",
            objectFit: "cover",
            pointerEvents: "none",
            opacity: loaded ? 1 : 0,
            transition: "opacity .4s ease",
          }}
        />
      ) : (
        <img
          src={item.thumbUrl}
          alt={item.name}
          loading="lazy"
          decoding="async"
          width={item.width ?? undefined}
          height={item.height ?? undefined}
          onLoad={() => setLoaded(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity .4s ease" }}
        />
      )}
      {item.isVideo ? (
        <span className="media-badge">VIDEO</span>
      ) : item.isGif ? (
        <span className="media-badge">GIF</span>
      ) : null}
    </button>
  );
}

export function MediaGrid({ items }: { items: MediaItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const columns = useColumnCount();
  const layout = useMemo(() => arrange(items, columns), [items, columns]);

  return (
    <>
      <div className="media-masonry" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {layout.map((col, c) => (
          <div className="media-masonry-col" key={c}>
            {col.map(({ item, index }) => (
              <Tile key={item.id} item={item} onOpen={() => setOpenIndex(index)} />
            ))}
          </div>
        ))}
      </div>

      {openIndex !== null ? (
        <Lightbox
          items={items}
          index={openIndex}
          onIndexChange={setOpenIndex}
          onClose={() => setOpenIndex(null)}
        />
      ) : null}
    </>
  );
}

export function GalleryEmpty() {
  return (
    <div className="gallery-state">
      <p className="eyebrow">Nothing filed yet</p>
      <h3>No proofs here yet.</h3>
      <p>We're still collecting the memories from this event. Check back soon.</p>
    </div>
  );
}

export function GalleryError() {
  return (
    <div className="gallery-state">
      <p className="eyebrow">Archive offline</p>
      <h3>Memory archive temporarily unavailable.</h3>
      <p>We're having trouble retrieving these memories. Please try again shortly.</p>
    </div>
  );
}

export function GalleryLoading() {
  return (
    <div className="media-grid" aria-busy="true">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="media-tile media-skeleton" />
      ))}
    </div>
  );
}
