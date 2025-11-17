import { useState } from "react";
import type { HeroSlide } from "data/artisHome";
import "styles/artis-home.css";

type Props = {
  slides: HeroSlide[];
};

export function HeroSlider({ slides }: Props) {
  const [current, setCurrent] = useState(0);
  const total = slides.length;

  const goNext = () => setCurrent((prev) => (prev + 1) % total);
  const goPrev = () => setCurrent((prev) => (prev - 1 + total) % total);
  const goTo = (index: number) => setCurrent(index);

  return (
    <div className="header-new artis-home">
      <div className="slider w-slider" role="region" aria-label="carousel">
        <div className="w-slider-mask" id="slider-mask">
          {slides.map((slide, index) => {
            const isActive = index === current;
            return (
              <div
                key={slide.id}
                className={`w-slide ${isActive ? "active" : "inactive"}`}
                aria-label={`${index + 1} of ${total}`}
                role="group"
                style={{
                  position: "absolute",
                  inset: 0,
                  opacity: isActive ? 1 : 0,
                  transform: "translateX(0)",
                }}
              >
                <div className="slide-inner">
                  <div
                    className={`header-image-new ${index === 1 ? "cc-02" : index === 2 ? "cc-03" : ""}`}
                    style={{ backgroundImage: `url(${slide.image})` }}
                  />
                  <div className="slide-overlay" />

                  {/* Nav removed: usamos el header global */}

                  <div className="slide-content">
                    <div>
                      <h2 className="slide-title">{slide.title}</h2>
                      <p className="slide-subtitle">{slide.subtitle}</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button className="left-arrow w-slider-arrow-left" aria-label="previous slide" onClick={goPrev}>
          <div className="w-icon-slider-left" />
        </button>
        <button className="right-arrow w-slider-arrow-right" aria-label="next slide" onClick={goNext}>
          <div className="icon-2 w-icon-slider-right" />
        </button>

        <div className="slide-nav-2 w-slider-nav w-round w-num">
          {slides.map((_, index) => (
            <div
              key={index}
              className={`w-slider-dot ${index === current ? "w-active" : ""}`}
              role="button"
              aria-label={`Show slide ${index + 1} of ${total}`}
              aria-pressed={index === current}
              tabIndex={0}
              onClick={() => goTo(index)}
            >
              {index + 1}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
