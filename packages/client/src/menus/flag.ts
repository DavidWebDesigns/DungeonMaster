/**
 * Menús de inicio conectados: la raíz sin parámetros abre el menú principal (menus/app.tsx). Con parámetros
 * (`?mode=…`, `?rivals=…`) se entra directo a la partida, como antes (lo usan las pruebas de navegador).
 *
 * `?menus=preview` sigue mostrando todas las pantallas juntas con datos de ejemplo y botones que no hacen nada.
 */
export const MENUS_ENABLED = true;

/** Sin parámetros en la dirección se abre el menú principal. */
export function mainMenuRequested(search: string): boolean {
  return MENUS_ENABLED && new URLSearchParams(search).toString() === '';
}

export function menusPreviewRequested(params: URLSearchParams): boolean {
  return params.get('menus') === 'preview';
}
