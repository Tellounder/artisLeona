import { useEffect, useState } from "react";
import { loadMotionModule, preloadMotionModule } from "utils/lazyMotion";
import type { MotionModule } from "utils/lazyMotion";
import { FaInstagram, FaTiktok } from "react-icons/fa6";
import { SiMercadopago } from "react-icons/si";
import { Link } from "react-router-dom";

if (typeof window !== "undefined") {
  preloadMotionModule();
}

type FaqItem = {
  id: string;
  question: string;
  answer: string;
};

const FAQS: FaqItem[] = [
  {
    id: "pedido",
    question: "¿Cómo hago mi pedido?",
    answer:
      "Elegí tus combos favoritos, toca \"Agregar\" y abrí el carrito. Confirmá tus datos y enviá el pedido directo por WhatsApp, sin pasos complicados.",
  },
  {
    id: "entrega",
    question: "¿Dónde entregan?",
    answer:
      "Nos movemos en Ciudadela, Versalles, Villa Real, Villa Raffo, Caseros y José Ingenieros. Si quedás a unos minutos extra, escribinos por WhatsApp y lo coordinamos.",
  },
  {
    id: "pagos",
    question: "¿Qué medios de pago aceptan?",
    answer:
      "Podés abonar con Mercado Pago, tarjetas de crédito y débito, transferencias o efectivo al recibir tu pedido.",
  },
];

type MotionBasics = Pick<MotionModule, "AnimatePresence" | "motion">;

const accordionVariants = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
};

function FaqBlock({
  activeId,
  onToggle,
  motionLib,
}: {
  activeId: string | null;
  onToggle: (id: string) => void;
  motionLib?: MotionBasics | null;
}) {
  const Animate = motionLib?.AnimatePresence;
  const MotionDiv = motionLib?.motion.div;

  return (
    <div className="footer-faq" role="list">
      {FAQS.map(({ id, question, answer }) => {
        const isOpen = activeId === id;
        const contentId = `faq-panel-${id}`;
        return (
          <article key={id} className={`footer-faq__item ${isOpen ? "is-open" : ""}`}>
            <button
              type="button"
              className="footer-faq__trigger"
              onClick={() => onToggle(isOpen ? "" : id)}
              aria-expanded={isOpen}
              aria-controls={contentId}
            >
              <span>{question}</span>
              <span className={`footer-faq__icon ${isOpen ? "rotated" : ""}`} aria-hidden>
                {isOpen ? "➖" : "➕"}
              </span>
            </button>
            {Animate && MotionDiv ? (
              <Animate initial={false}>
                {isOpen && (
                  <MotionDiv
                    key={id}
                    id={contentId}
                    className={`footer-faq__content${isOpen ? " is-open" : ""}`}
                    variants={accordionVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={{ duration: 0.2, ease: "easeOut" }}
                  >
                    <p>{answer}</p>
                  </MotionDiv>
                )}
              </Animate>
            ) : (
              isOpen && (
                <div
                  id={contentId}
                  className={`footer-faq__content${isOpen ? " is-open" : ""}`}
                  aria-hidden={!isOpen}
                >
                  <p>{answer}</p>
                </div>
              )
            )}
          </article>
        );
      })}
    </div>
  );
}

function TrustBlock() {
  return (
    <div className="footer-trust" aria-label="Confianza y medios de pago">
      <p className="footer-trust__headline">Pagos 100% seguros con Mercado Pago.</p>
      <div className="footer-trust__icons" aria-hidden>
        <SiMercadopago />
      </div>
      <p className="footer-trust__eta">Tiempo promedio de entrega: 30–45 min.</p>
    </div>
  );
}

function LegalBlock() {
  return (
    <div className="footer-legal" aria-label="Información legal y redes sociales">
      <p className="footer-legal__copy">© 2025 ArtisLeona. Todos los derechos reservados.</p>
      <nav className="footer-legal__links" aria-label="Enlaces legales">
        <Link to="/legales/terminos">Términos</Link>
        <span aria-hidden>•</span>
        <a href="mailto:artisleona@gmail.com">Contacto</a>
      </nav>
      <div className="footer-legal__social" aria-label="Redes sociales">
        <a
          className="footer-legal__icon"
          href="https://instagram.com"
          target="_blank"
          rel="noreferrer"
          aria-label="Instagram ArtisLeona"
        >
          <FaInstagram aria-hidden />
        </a>
        <a
          className="footer-legal__icon"
          href="https://www.tiktok.com"
          target="_blank"
          rel="noreferrer"
          aria-label="TikTok ArtisLeona"
        >
          <FaTiktok aria-hidden />
        </a>
      </div>
    </div>
  );
}

function FooterInfo(): JSX.Element {
  const [openId, setOpenId] = useState<string | null>(FAQS[0].id);
  const [motionLib, setMotionLib] = useState<MotionBasics | null>(null);

  useEffect(() => {
    let mounted = true;
    loadMotionModule()
      .then((mod) => {
        if (mounted) {
          setMotionLib({ AnimatePresence: mod.AnimatePresence, motion: mod.motion });
        }
      })
      .catch((error) => {
        console.error("No se pudo cargar framer-motion", error);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <footer className="footer-info footer-info--faq" role="contentinfo">
      <div className="footer-info__inner">
        <h2 className="footer-info__title">¿Necesitás ayuda rápida?</h2>
        <FaqBlock
          activeId={openId}
          onToggle={(id) => setOpenId(id || null)}
          motionLib={motionLib}
        />
        <TrustBlock />
        <LegalBlock />
      </div>
    </footer>
  );
}

export default FooterInfo;
