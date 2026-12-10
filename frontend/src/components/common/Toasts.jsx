import { useEffect, useState } from 'react';
import { escucharToasts } from '../../lib/toast';
import Icon from './Icon';

const ICONO = { ok: 'check', error: 'errorCirculo', hola: 'persona' };
const DURACION = { ok: 3000, error: 6000, hola: 3500 };

export default function Toasts() {
  const [avisos, setAvisos] = useState([]);
  const quitar = (id) => setAvisos((lista) => lista.filter((a) => a.id !== id));

  useEffect(
    () =>
      escucharToasts((aviso) => {
        // Sin repetidos: si el mismo mensaje sigue a la vista, se renueva.
        setAvisos((lista) => [...lista.filter((a) => a.mensaje !== aviso.mensaje), aviso].slice(-4));
        setTimeout(() => quitar(aviso.id), DURACION[aviso.tipo] ?? 3000);
      }),
    []
  );

  return (
    <div className="toasts" aria-live="polite">
      {avisos.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`toast toast-${a.tipo}`}
          role={a.tipo === 'error' ? 'alert' : undefined}
          onClick={() => quitar(a.id)}
          title="Cerrar aviso"
        >
          <Icon name={ICONO[a.tipo]} size={18} />
          <span>{a.mensaje}</span>
        </button>
      ))}
    </div>
  );
}
