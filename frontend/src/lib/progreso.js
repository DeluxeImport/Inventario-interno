// Barra de progreso superior: solo reacciona a lo que el usuario acaba de
// hacer. Las recargas automáticas de cada 30 s no la encienden, para que la
// pantalla no parpadee sola.
const VENTANA_MS = 1500;
const oyentes = new Set();
let activas = 0;
let ultimaAccion = Date.now(); // la carga inicial de la página también cuenta

const marcar = () => {
  ultimaAccion = Date.now();
};
window.addEventListener('pointerdown', marcar, true);
window.addEventListener('keydown', marcar, true);

const avisar = () => oyentes.forEach((fn) => fn(activas > 0));

// Devuelve la función que marca el fin de la petición.
export function iniciarProgreso() {
  if (Date.now() - ultimaAccion > VENTANA_MS) return () => {};
  activas += 1;
  avisar();
  return () => {
    activas -= 1;
    avisar();
  };
}

export function escucharProgreso(fn) {
  oyentes.add(fn);
  fn(activas > 0);
  return () => oyentes.delete(fn);
}
