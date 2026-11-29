const CHAVE = "perceptai.vlibras.ativo";
const EVENTO = "perceptai:vlibras";

export const lerVlibrasAtivo = () => localStorage.getItem(CHAVE) !== "false";

export const salvarVlibrasAtivo = (ativo: boolean) => {
  localStorage.setItem(CHAVE, String(ativo));
  window.dispatchEvent(new CustomEvent<boolean>(EVENTO, { detail: ativo }));
};

export const onVlibrasChange = (callback: (ativo: boolean) => void) => {
  const handler = (evento: Event) => callback((evento as CustomEvent<boolean>).detail);
  window.addEventListener(EVENTO, handler);
  return () => window.removeEventListener(EVENTO, handler);
};