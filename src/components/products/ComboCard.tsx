import React, { useEffect, useRef, useState } from "react";
import type { Combo } from "utils/constants";
import { useCart } from "hooks/useCart";
import { money } from "utils/format";

type Props = {
  combo: Combo;
  displayPrice?: number;
  originalPrice?: number;
  locked?: boolean;
  onLockedClick?: () => void;
};

export const ComboCard: React.FC<Props> = ({
  combo,
  displayPrice,
  originalPrice,
  locked = false,
  onLockedClick
}) => {
  const { addItem } = useCart();
  const [selectedSide, setSelectedSide] = useState<string>("");
  const selectRef = useRef<HTMLSelectElement | null>(null);

  const sideOptions = combo.sideOptions ?? [];
  const requiresSide = combo.hasSide && sideOptions.length > 0;
  const canAdd = !requiresSide || Boolean(selectedSide);
  const effectivePrice = displayPrice ?? combo.price;
  const isLocked = locked;

  const hasDiscount = typeof originalPrice === "number" && originalPrice > effectivePrice;
  const savingsValue = hasDiscount ? originalPrice - effectivePrice : 0;
  const savingsPercent = hasDiscount ? Math.round((savingsValue / originalPrice) * 100) : 0;

  const installmentsLabel = money(Math.ceil(effectivePrice / 6));
  const addToCartLabel = isLocked ? "Registrate y ahorrá" : "Agregar al carrito";
  const selectPlaceholder = selectedSide || "Elegí tu guarnición";

  const priceElement = (
    <div className="combo-card__price-block">
      {hasDiscount && (
        <span className="combo-card__price-original">{money(originalPrice)}</span>
      )}
      <div className="combo-card__price-current-row">
        <span className="combo-card__price-current">{money(effectivePrice)}</span>
        {hasDiscount && (
          <span className="combo-card__discount-chip">{savingsPercent}% OFF</span>
        )}
      </div>
      {hasDiscount && (
        <span
          className="combo-card__savings"
          aria-label={`Ahorra ${money(savingsValue)} (${savingsPercent}% )`}
        >
          Ahorra {money(savingsValue)}
        </span>
      )}
      <span className="combo-card__installments">
        6 cuotas de <strong>{installmentsLabel}</strong>
      </span>
    </div>
  );

  const handleSelectChange = (value: string) => {
    setSelectedSide(value);
  };

  useEffect(() => {
    if (!requiresSide) {
      setSelectedSide("");
    }
  }, [requiresSide]);

  const handleAdd = () => {
    if (requiresSide && !selectedSide) {
      return;
    }
    addItem(combo, 1, requiresSide ? selectedSide : undefined);
  };

  const handleAction = () => {
    if (isLocked) {
      onLockedClick?.();
      return;
    }
    handleAdd();
  };

  const openNativeSelect = () => {
    const select = selectRef.current;
    if (!select) {
      return;
    }
    if (typeof (select as any).showPicker === "function") {
      (select as any).showPicker();
      return;
    }
    select.focus();
    select.click();
  };

  return (
    <article className={`combo-card${isLocked ? " combo-card--locked" : ""}`} aria-label={combo.name}>
      <header className="combo-card__header">
        <h3 className="combo-card__title">{combo.name}</h3>
        <div className="combo-card__badges">
          {combo.badgeLabel && (
            <span className="combo-card__badge">
              <span>{combo.badgeLabel}</span>
            </span>
          )}
          {combo.highlight && (
            <span className="combo-card__badge combo-card__badge--promo">
              <span>Destacado</span>
            </span>
          )}
          {isLocked && (
            <span className="combo-card__badge">
              <span>Exclusivo</span>
              <span>registrados</span>
            </span>
          )}
        </div>
      </header>

      {combo.image ? (
        <div className="combo-card__media-wrap" aria-hidden="true">
          <div className="combo-card__media">
            <img src={combo.image} alt={`Presentación de ${combo.name}`} loading="lazy" />
          </div>
        </div>
      ) : (
        <div className="combo-card__spacer" aria-hidden="true" />
      )}

      {priceElement}

      <p className="combo-card__description">{combo.description}</p>

      {requiresSide ? (
        <div className="combo-card__controls">
          <div className="combo-card__controls-row combo-card__controls-row--split">
            <button
              className="btn-secondary combo-card__quick-select"
              type="button"
              onClick={openNativeSelect}
              aria-haspopup="listbox"
              aria-controls={`combo-select-${combo.id}`}
            >
              <span className="combo-card__quick-label">{selectPlaceholder}</span>
            </button>

            <label className="combo-card__select" aria-hidden="true">
              <select
                id={`combo-select-${combo.id}`}
                ref={selectRef}
                value={selectedSide}
                onChange={(event) => handleSelectChange(event.target.value)}
                aria-label={`Guarnición para ${combo.name}`}
              >
                <option value="" disabled>
                  Seleccioná una opción
                </option>
                {sideOptions.map((option) => (
                  <option value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            className="btn-primary combo-card__button"
            onClick={handleAction}
            disabled={!canAdd}
            aria-disabled={!canAdd}
          >
            {addToCartLabel}
          </button>
        </div>
      ) : (
        <div className="combo-card__controls combo-card__controls--solo">
          <button
            className="btn-primary combo-card__button"
            onClick={handleAction}
            disabled={!canAdd}
            aria-disabled={!canAdd}
          >
            {addToCartLabel}
          </button>
        </div>
      )}
    </article>
  );
};
