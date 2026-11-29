import { useEffect } from "react";

const VLIBRAS_URL = "https://vlibras.gov.br/app";
const WIDGET_SELECTOR = "#vlibras-app-root, #vlibras-access-wrapper, div[vw]";

declare global {
  interface Window {
    VLibras?: { Widget: new (url: string) => unknown };
  }
}

let inicializado = false;
let visivelDesejado = true;

const definirVisibilidade = (visivel: boolean) => {
  visivelDesejado = visivel;
  document.querySelectorAll<HTMLElement>(WIDGET_SELECTOR).forEach((el) => {
    el.style.display = visivel ? "" : "none";
  });
};

interface VLibrasWidgetProps {
  active: boolean;
}

export const VLibrasWidget = ({ active }: VLibrasWidgetProps) => {
  useEffect(() => {
    if (!inicializado) {
      const container = document.createElement("div");
      container.setAttribute("vw", "");
      container.className = "enabled";
      container.innerHTML = `
        <div vw-access-button class="active"></div>
        <div vw-plugin-wrapper>
          <div class="vw-plugin-top-wrapper"></div>
        </div>`;
      document.body.appendChild(container);

      const init = () => {
        if (!window.VLibras || inicializado) return;
        try {
          new window.VLibras.Widget(VLIBRAS_URL);
          inicializado = true;
          definirVisibilidade(visivelDesejado);
        } catch (erro) {
          console.error("[VLibras] Falha ao iniciar o tradutor:", erro);
        }
      };

      const existente = document.querySelector<HTMLScriptElement>("script[data-vlibras-plugin]");
      if (window.VLibras) {
        init();
      } else if (existente) {
        existente.addEventListener("load", init);
      } else {
        const script = document.createElement("script");
        script.src = `${VLIBRAS_URL}/vlibras-plugin.js`;
        script.async = true;
        script.dataset.vlibrasPlugin = "true";
        script.addEventListener("load", init);
        document.body.appendChild(script);
      }
    }

    return () => definirVisibilidade(false);
  }, []);

  useEffect(() => {
    definirVisibilidade(active);
  }, [active]);

  return null;
};