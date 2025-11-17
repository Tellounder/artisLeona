/// <reference types="react" />
import { AuthProvider } from "hooks/useAuth";
import { UpsellProvider } from "hooks/useUpsell";
import { PwaInstallProvider } from "hooks/usePwaInstallPrompt";
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/checkout.css";
import "./styles/home.css";
import "./styles/orders.css";
import "./styles/admin.css";
import "./styles/extras.css";
import "./styles/buttons.css";
import { registerSW } from "virtual:pwa-register";

const container = document.getElementById("root");

if (container) {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <UpsellProvider>
            <PwaInstallProvider>
              <App />
            </PwaInstallProvider>
          </UpsellProvider>
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
}

if ("serviceWorker" in navigator) {
  registerSW({ immediate: true });
}
