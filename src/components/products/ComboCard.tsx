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
  const DEFAULT_LABEL = "GUARNICIÓN FAVORITA";
  const [selectedSide, setSelectedSide] = useState<string>("");
  const [quickLabel, setQuickLabel] = useState<string>(DEFAULT_LABEL);
  const selectRef = useRef<HTMLSelectElement | null>(null);

  const sideOptions = combo.sideOptions ?? [];
  const requiresSide = combo.hasSide && sideOptions.length > 0;
  const canAdd = !requiresSide || Boolean(selectedSide);
  const effectivePrice = displayPrice ?? combo.price;
  const isLocked = locked;

  const renderLines = (lines: string[]) => (
    <span className="combo-card__btn-text">
      {lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </span>
  );

  const splitLabel = (label: string) => {
    if (!label) {
      return [DEFAULT_LABEL];
    }

    const normalized = label === DEFAULT_LABEL ? DEFAULT_LABEL : label.trim();

    if (normalized === DEFAULT_LABEL) {
      return ["GUARNICIÓN", "FAVORITA"];
    }

    if (normalized.length <= 18 || !normalized.includes(" ")) {
      return [normalized];
    }

    const words = normalized.split(" ");
    const midpoint = Math.ceil(words.length / 2);
    const first = words.slice(0, midpoint).join(" ");
    const second = words.slice(midpoint).join(" ");
    return second ? [first, second] : [first];
  };

  const hasDiscount = typeof originalPrice === "number" && originalPrice > effectivePrice;
  const savingsValue = hasDiscount ? originalPrice - effectivePrice : 0;
  const savingsPercent = hasDiscount ? Math.round((savingsValue / originalPrice) * 100) : 0;

  const priceElement = (
    <span className="combo-card__price">
      {hasDiscount && (
        <span className="combo-card__price-original">{money(originalPrice)}</span>
      )}
      <span className="combo-card__price-current">{money(effectivePrice)}</span>
      {hasDiscount && (
        <span className="combo-card__savings" aria-label={`Ahorra ${money(savingsValue)} (${savingsPercent}% )`}>
          Ahorra {money(savingsValue)}
          {savingsPercent >= 5 ? ` · ${savingsPercent}%` : ""}
        </span>
      )}
    </span>
  );

  const handleSelectChange = (value: string) => {
    setSelectedSide(value);
    setQuickLabel(value ? value : DEFAULT_LABEL);
  };

  useEffect(() => {
    if (!requiresSide) {
      setQuickLabel(DEFAULT_LABEL);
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
          <div className="combo-card__price-tag combo-card__price-tag--overlay">{priceElement}</div>
        </div>
      ) : (
        <div className="combo-card__price-tag combo-card__price-tag--inline" aria-hidden="true">
          {priceElement}
        </div>
      )}

      {!combo.image && <div className="combo-card__spacer" aria-hidden="true" />}

      <p className="combo-card__description">{combo.description}</p>

      {requiresSide ? (
        <div className="combo-card__controls">
          <span className="combo-card__hint combo-card__hint--inline">Elegí tu guarnición favorita</span>
          <div className="combo-card__controls-row">
            <button
              className="btn-secondary combo-card__quick-select"
              type="button"
              onClick={openNativeSelect}
              aria-haspopup="listbox"
              aria-controls={`combo-select-${combo.id}`}
            >
              {renderLines(splitLabel(quickLabel))}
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

            <button
              className="btn-primary btn-sm combo-card__button"
              onClick={handleAction}
              disabled={!canAdd}
              aria-disabled={!canAdd}
            >
              {isLocked
                ? renderLines(["Registrate", "y ahorrá"])
                : renderLines(["Agregar al", "carrito"])}
            </button>
          </div>
        </div>
      ) : (
        <div className="combo-card__controls combo-card__controls--solo">
          <button
            className="btn-primary btn-sm combo-card__button"
            onClick={handleAction}
            disabled={!canAdd}
            aria-disabled={!canAdd}
          >
            {isLocked
              ? renderLines(["Registrate", "y ahorrá"])
              : renderLines(["Agregar al", "carrito"])}
          </button>
        </div>
      )}
    </article>
  );
};
