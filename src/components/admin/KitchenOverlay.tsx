import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { ApiOrder } from "utils/api";
import { formatCurrency, formatOrderCode } from "utils/orders";
import { Skeleton } from "components/ui/Skeleton";
import styles from "./KitchenOverlay.module.css";
const timeFormatter = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
});

type KitchenOverlayProps = {
  open: boolean;
  onClose: () => void;
  orders: {
    pending: ApiOrder[];
    preparing: ApiOrder[];
    confirmed: ApiOrder[];
  };
  renderActions: (order: ApiOrder) => Array<{ key: string; label: string; intent: "primary" | "neutral" | "danger"; handler: () => void }>;
  isSlaBreached: (order: ApiOrder) => boolean;
  loading?: boolean;
};

const INITIAL_POSITION = { x: 120, y: 80 };
const POSITION_STORAGE_KEY = "pt_admin_kitchen_overlay_position";

export function KitchenOverlay({
  open,
  onClose,
  orders,
  renderActions,
  isSlaBreached,
  loading = false,
}: KitchenOverlayProps) {
  const overlayRoot = useMemo(() => {
    let node = document.getElementById("kitchen-overlay-root");
    if (!node) {
      node = document.createElement("div");
      node.setAttribute("id", "kitchen-overlay-root");
      document.body.appendChild(node);
    }
    return node;
  }, []);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState(() => {
    if (typeof window === "undefined") {
      return INITIAL_POSITION;
    }
    try {
      const stored = window.localStorage.getItem(POSITION_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { x?: unknown; y?: unknown };
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return INITIAL_POSITION;
  });
  const dragData = useRef<{ offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleResize = () => {
      setPosition((prev) => {
        const width = frameRef.current?.offsetWidth ?? 300;
        const height = frameRef.current?.offsetHeight ?? 400;
        const maxX = window.innerWidth - width - 16;
        const maxY = window.innerHeight - height - 16;
        return {
          x: Math.min(Math.max(prev.x, 16), Math.max(maxX, 16)),
          y: Math.min(Math.max(prev.y, 16), Math.max(maxY, 16)),
        };
      });
    };
    window.addEventListener("resize", handleResize);
    handleResize();
    return () => window.removeEventListener("resize", handleResize);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(position));
  }, [position]);

  if (!open) {
    return null;
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragData.current = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragData.current) return;
    const nextX = event.clientX - dragData.current.offsetX;
    const nextY = event.clientY - dragData.current.offsetY;
    const width = frameRef.current?.offsetWidth ?? 300;
    const height = frameRef.current?.offsetHeight ?? 400;
    const maxX = window.innerWidth - width - 16;
    const maxY = window.innerHeight - height - 16;
    setPosition({
      x: Math.min(Math.max(nextX, 16), Math.max(maxX, 16)),
      y: Math.min(Math.max(nextY, 16), Math.max(maxY, 16)),
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragData.current = null;
    (event.target as HTMLElement).releasePointerCapture(event.pointerId);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragData.current = null;
    (event.target as HTMLElement).releasePointerCapture(event.pointerId);
  };

  const Column = ({ title, helper, items }: { title: string; helper: string; items: ApiOrder[] }) => (
    <section className={styles.column}>
      <header>
        <div>
          <span>{title}</span>
          <small>{helper}</small>
        </div>
        <span className={styles.counter}>{items.length}</span>
      </header>
      {items.length === 0 ? (
        <p className={styles.empty}>Sin pedidos.</p>
      ) : (
        <ul>
          {items.map((order) => {
            const customerName = order.metadata?.customer?.name ?? "Sin identificar";
            const address = order.metadata?.delivery?.addressLine ?? "Retira en local";
            const placedAt = order.preparingAt ?? order.placedAt ?? order.createdAt;
            const total = formatCurrency(order.totalNet ?? order.totalGross ?? 0);
            const cardActions = renderActions(order);
            const breached = isSlaBreached(order);
            return (
              <li key={order.id} className={breached ? styles.cardAlert : undefined}>
                <div className={styles.cardHead}>
                  <span className={styles.cardCode}>PT {formatOrderCode(order.number)}</span>
                  <span className={styles.cardTime}>{timeFormatter.format(new Date(placedAt ?? Date.now()))}</span>
                </div>
                <div className={styles.cardBody}>
                  <strong>{customerName}</strong>
                  <span className={styles.cardAddress}>{address}</span>
                  <span className={styles.cardTotal}>{total}</span>
                </div>
                {order.normalizedItems.length > 0 && (
                  <ul className={styles.cardItems}>
                    {order.normalizedItems.slice(0, 3).map((item) => (
                      <li key={`${order.id}-${item.label}`}>
                        <span>{item.label}</span>
                        <strong>x{item.quantity}</strong>
                      </li>
                    ))}
                    {order.normalizedItems.length > 3 && (
                      <li className={styles.cardItemsMore}>+{order.normalizedItems.length - 3} ítem(s)</li>
                    )}
                  </ul>
                )}
                {cardActions.length > 0 && (
                  <div className={styles.cardActions}>
                    {cardActions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        className={styles[`action${action.intent[0].toUpperCase() + action.intent.slice(1)}`]}
                        onClick={action.handler}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  const SkeletonColumn = ({ id }: { id: string }) => (
    <section className={`${styles.column} ${styles.columnSkeleton}`} aria-hidden="true">
      <header>
        <div>
          <Skeleton width="60%" height={14} />
          <Skeleton width="48%" height={12} />
        </div>
        <Skeleton width={32} height={30} radius="full" />
      </header>
      <ul>
        {Array.from({ length: 2 }).map((_, index) => (
          <li key={`${id}-skeleton-${index}`} className={styles.cardSkeleton}>
            <div className={styles.cardHead}>
              <Skeleton width="55%" height={14} />
              <Skeleton width="30%" height={12} />
            </div>
            <div className={styles.cardBody}>
              <Skeleton width="70%" height={12} />
              <Skeleton width="60%" height={12} />
              <Skeleton width="40%" height={12} />
            </div>
            <ul className={styles.cardItems}>
              {Array.from({ length: 2 }).map((__, itemIndex) => (
                <li key={itemIndex}>
                  <Skeleton width="65%" height={11} />
                  <Skeleton width="20%" height={11} />
                </li>
              ))}
            </ul>
            <div className={styles.cardActions}>
              <Skeleton width={130} height={32} radius="full" />
              <Skeleton width={120} height={32} radius="full" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );

  return createPortal(
    <div className={styles.backdrop} role="dialog" aria-modal="true">
      <div
        ref={frameRef}
        className={styles.frame}
        style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
      >
        <header
          className={styles.frameHead}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onDoubleClick={() => setPosition(INITIAL_POSITION)}
        >
          <div>
            <strong>Modo cocina</strong>
            <span>Operá en paralelo, arrastrá a otra pantalla.</span>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose}>
            ✕
          </button>
        </header>
        <div className={styles.content}>
          {loading ? (
            <>
              <SkeletonColumn id="pending" />
              <SkeletonColumn id="preparing" />
              <SkeletonColumn id="confirmed" />
            </>
          ) : (
            <>
              <Column title="Tomar" helper="Pendientes de aceptar" items={orders.pending} />
              <Column title="En cocina" helper="Preparando ahora" items={orders.preparing} />
              <Column title="Listos" helper="Para entregar" items={orders.confirmed} />
            </>
          )}
        </div>
      </div>
    </div>,
    overlayRoot
  );
}
