import Icon from './Icon';

// Siluetas animadas con la forma de lo que está por aparecer.
const ANCHOS = [72, 54, 85, 48, 66, 78, 58, 90];
const lista = (n) => Array.from({ length: n }, (_, i) => i);

export function CargandoTabla({ columnas = 6, filas = 8 }) {
  return (
    <div className="table-wrap sk-tabla" role="status" aria-label="Cargando datos">
      {lista(filas).map((f) => (
        <div key={f} className="sk-fila" style={{ gridTemplateColumns: `2fr repeat(${columnas - 1}, 1fr)` }}>
          {lista(columnas).map((c) => (
            <i key={c} className="sk" style={{ width: `${ANCHOS[(f * 3 + c) % ANCHOS.length]}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CargandoTarjetas({ cantidad = 5 }) {
  return (
    <div className="tickets-lista" role="status" aria-label="Cargando datos">
      {lista(cantidad).map((i) => (
        <div key={i} className="ticket-card">
          <div className="sk-col">
            <i className="sk" style={{ width: '80%' }} />
            <i className="sk" style={{ width: '55%' }} />
          </div>
          <div className="sk-col">
            <i className="sk" style={{ width: `${ANCHOS[i % ANCHOS.length]}%` }} />
            <i className="sk" style={{ width: `${ANCHOS[(i + 3) % ANCHOS.length]}%` }} />
          </div>
          <i className="sk sk-pill" />
        </div>
      ))}
    </div>
  );
}

export function CargandoDashboard() {
  return (
    <div role="status" aria-label="Cargando dashboard">
      <i className="sk sk-bloque" style={{ height: 112 }} />
      <div className="dash-kpis">
        {lista(3).map((i) => <i key={i} className="sk sk-bloque" style={{ height: 104 }} />)}
      </div>
      <CargandoTabla columnas={4} filas={5} />
    </div>
  );
}

// Pantalla completa al abrir el sistema: una caja que rebota.
export function CargaInicial() {
  return (
    <div className="checking" role="status">
      <div className="carga-caja">
        <span className="carga-caja-ico"><Icon name="caja" size={54} strokeWidth={1.4} /></span>
        <span className="carga-caja-sombra" />
        <p>Preparando tu inventario…</p>
      </div>
    </div>
  );
}

export function Vacio({ icono = 'caja', children }) {
  return (
    <div className="vacio">
      <span className="vacio-ico"><Icon name={icono} size={30} /></span>
      <p>{children}</p>
    </div>
  );
}
