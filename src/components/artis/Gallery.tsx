import type { GalleryItem } from "data/artisHome";
import "styles/artis-home.css";

type Props = {
  items: GalleryItem[];
};

export function Gallery({ items }: Props) {
  return (
    <div className="homepage-gallery artis-home">
      {items.map((item) => (
        <div className="homepage-thumbnail" key={item.title}>
          <div className="homepage-ratio">
            <img
              className="homepage-menu"
              src={item.image}
              alt={item.title}
              sizes={item.sizes}
              srcSet={item.srcSet}
            />
          </div>
          <div className="homepage-thumbnail-title">{item.title}</div>
          <div className="homepage-thumbnail-tag">{item.tag}</div>
        </div>
      ))}
    </div>
  );
}
