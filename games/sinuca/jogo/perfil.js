// Em que aparelho o jogo está rodando. No celular (dedo como ponteiro principal) entra a versão leve com botões na tela.
// `?celular` ou `#celular` no endereço força a versão de celular, para testar no computador.
export const celular = /[?&#]celular/.test(location.search + location.hash) || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
