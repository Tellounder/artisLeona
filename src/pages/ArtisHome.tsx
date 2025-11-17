import { Gallery } from "components/artis/Gallery";
import { HeroSlider } from "components/artis/HeroSlider";
import { galleryItems, heroSlides, introCopy } from "data/artisHome";
import "styles/artis-home.css";

export function ArtisHome() {
  return (
    <div className="artis-home">
      <HeroSlider slides={heroSlides} />
      <div className="homepage-introduction-text">{introCopy}</div>
      <Gallery items={galleryItems} />
    </div>
  );
}
