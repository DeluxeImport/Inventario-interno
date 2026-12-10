// Avisos flotantes ("Producto guardado"). Cualquier módulo llama a toast();
// el único <Toasts/> montado en main.jsx los muestra.
const oyentes = new Set();
let siguienteId = 1;

// tipo: 'ok' | 'error' | 'hola'
export function toast(mensaje, tipo = 'ok') {
  const aviso = { id: siguienteId++, mensaje, tipo };
  oyentes.forEach((fn) => fn(aviso));
}

export function escucharToasts(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}
