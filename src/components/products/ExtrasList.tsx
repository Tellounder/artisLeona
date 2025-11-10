import { memo } from "react";
import { useCart } from "../../hooks/useCart";
import { money } from "../../utils/format";
import type { Extra } from "utils/constants";

interface ExtrasListProps {
  extras: Extra[];
  loading: boolean;
  title?: string;
  description?: string;
}

export const ExtrasList = memo(({ extras, loading, title, description }: ExtrasListProps) => {
  const { items, addItem, setQty } = useCart();
  const showSkeleton = loading;
  const heading = title ?? "Extras / Toppings";

  if (showSkeleton) {
    return (
      <section className="card extras-list" aria-label={heading}>
        <h3 className="extras-list__title">{heading}</h3>
        {description && <p className="extras-list__subtitle">{description}</p>}
        <div className="extras-list__items extras-list__items--skeleton">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={`extra-skeleton-${index}`} className="extras-card extras-card--skeleton">
              <div className="extras-card__thumb home-skeleton-block" />
              <div className="extras-card__info">
                <span className="home-skeleton-line" />
                <span className="home-skeleton-line home-skeleton-line--short" />
              </div>
              <div className="extras-card__footer extras-card__footer--skeleton">
                <span className="home-skeleton-pill" />
                <span className="home-skeleton-pill" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!extras.length) {
    return null;
  }

  return (
    <section className="card extras-list" aria-label={heading}>
      <h3 className="extras-list__title">{heading}</h3>
      {description && <p className="extras-list__subtitle">{description}</p>}
      <div className="extras-list__items">
        {extras.map((extra) => {
          const itemInCart = items.find((item) => item.key === extra.id);
          const count = itemInCart?.qty || 0;

          return (
            <article key={extra.id} className={`extras-card${count > 0 ? " is-selected" : ""}`}>
              <div className="extras-card__thumb">
                {extra.image ? (
                  <img src={extra.image} alt={extra.label} loading="lazy" />
                ) : (
                  <div className="extras-card__thumb-placeholder" aria-hidden />
                )}
              </div>
              <div className="extras-card__info">
                <h4 className="extras-card__title">{extra.label}</h4>
              </div>
              <div className="extras-card__footer">
                <span className="extras-card__price">{money(extra.price)}</span>
                {count === 0 ? (
                  <button
                    type="button"
                    className="extras-card__cta"
                    onClick={() => addItem(extra, 1)}
                    aria-label={`Agregar ${extra.label}`}
                  >
                    Agregar
                  </button>
                ) : (
                  <div className="extras-card__stepper" role="group" aria-label={`Cantidad de ${extra.label}`}>
                    <button
                      type="button"
                      onClick={() => setQty(extra.id, count - 1)}
                      aria-label={`Quitar ${extra.label}`}
                    >
                      −
                    </button>
                    <span className="extras-card__count" aria-live="polite">
                      {count}
                    </span>
                    <button
                      type="button"
                      onClick={() => addItem(extra, 1)}
                      aria-label={`Agregar ${extra.label}`}
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
});
