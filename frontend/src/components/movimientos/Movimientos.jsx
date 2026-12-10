import { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { fmtFecha } from '../../lib/format';
import { useConfirm } from '../../hooks/useConfirm';
import Icon from '../common/Icon';
import { CargandoTabla } from '../common/Cargando';
import { toast } from '../../lib/toast';

// Tamaño de página del backend (debe coincidir con el `limit` por defecto del servicio).
const PAGE_SIZE = 100;

export default function Movimientos({ onError, refreshKey, onChanged }) {
  const confirmar = useConfirm();
  const [movs, setMovs] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [tipo, setTipo] = useState('');

  const filtros = useMemo(
    () => ({ desde: desde || undefined, hasta: hasta || undefined, tipo: tipo || undefined }),
    [desde, hasta, tipo]
  );
  const hayFiltros = desde || hasta || tipo;

  const cargar = useCallback(() => {
    api
      .movimientos(filtros)
      .then((data) => {
        setMovs(data);
        setHayMas(data.length === PAGE_SIZE);
      })
      .catch((e) => onError(e.message))
      .finally(() => setCargando(false));
  }, [filtros, onError]);

  const cargarMas = useCallback(async () => {
    const ultimo = movs[movs.length - 1];
    if (!ultimo) return;
    setCargandoMas(true);
    try {
      const data = await api.movimientos({ ...filtros, cursor: ultimo.id });
      setMovs((prev) => [...prev, ...data]);
      setHayMas(data.length === PAGE_SIZE);
    } catch (e) {
      onError(e.message);
    } finally {
      setCargandoMas(false);
    }
  }, [movs, filtros, onError]);

  const limpiar = () => {
    setDesde('');
    setHasta('');
    setTipo('');
  };

  // Solo al cambiar filtros: la recarga automática es silenciosa.
  useEffect(() => {
    setCargando(true);
  }, [filtros]);

  useEffect(() => {
    cargar();
  }, [cargar, refreshKey]);

  const borrar = async (m) => {
    const ok = await confirmar({
      title: 'Eliminar movimiento',
      message: `${m.tipo} de ${m.cantidad} de "${m.producto?.producto}". El stock se revertirá automáticamente.`,
      confirmLabel: 'Eliminar',
    });
    if (!ok) return;
    try {
      await api.borrarMovimiento(m.id);
      toast('Movimiento eliminado');
      cargar();
      onChanged?.();
    } catch (e) {
      onError(e.message);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="filtro">
          <span>Desde</span>
          <input
            type="date"
            value={desde}
            max={hasta || undefined}
            onChange={(e) => setDesde(e.target.value)}
          />
        </div>
        <div className="filtro">
          <span>Hasta</span>
          <input
            type="date"
            value={hasta}
            min={desde || undefined}
            onChange={(e) => setHasta(e.target.value)}
          />
        </div>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de movimiento">
          <option value="">Todos</option>
          <option value="ENTRADA">Entradas</option>
          <option value="SALIDA">Salidas</option>
        </select>
        {hayFiltros && (
          <button className="btn btn-sm" onClick={limpiar}>
            Limpiar
          </button>
        )}
        {!(cargando && movs.length === 0) && (
          <span className="toolbar-count">
            {movs.length}
            {hayMas ? '+' : ''} movimiento{movs.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {cargando && movs.length === 0 ? (
        <CargandoTabla columnas={7} filas={10} />
      ) : (
      <div className={`table-wrap ${cargando ? 'refrescando' : ''}`}>
        <table>
          <thead>
          <tr>
            <th>Producto</th>
            <th>Fecha</th>
            <th>Tipo</th>
            <th className="num">Cantidad</th>
            <th>Unidad</th>
            <th>Destino</th>
            <th>Responsable</th>
            <th>Observación</th>
            <th className="col-acciones">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {movs.map((m) => (
            <tr key={m.id}>
              <td data-label="Producto" className="strong">{m.producto?.producto}</td>
              <td data-label="Fecha">{fmtFecha(m.fecha)}</td>
              <td data-label="Tipo">
                <span
                  className={`badge badge--icono badge-${m.tipo === 'ENTRADA' ? 'ok' : 'mov'}`}
                >
                  <Icon name={m.tipo === 'ENTRADA' ? 'entrada' : 'salida'} size={12} />
                  {m.tipo === 'ENTRADA' ? 'Entrada' : 'Salida'}
                </span>
              </td>
              <td data-label="Cantidad" className="num strong">{m.cantidad}</td>
              <td data-label="Unidad">{m.producto?.unidad || '—'}</td>
              <td data-label="Destino">{m.destino ? <span className="badge badge-area">{m.destino}</span> : '—'}</td>
              <td data-label="Responsable">{m.responsable || '—'}</td>
              <td data-label="Observación">{m.observacion || '—'}</td>
              <td data-label="Acciones" className="actions">
                <div className="row-actions">
                  <button
                    className="icon-btn icon-btn--danger"
                    onClick={() => borrar(m)}
                    title="Eliminar movimiento"
                  >
                    <Icon name="basura" size={15} title="Eliminar movimiento" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {movs.length === 0 && (
            <tr>
              <td colSpan={9} className="muted center">
                Aún no hay movimientos registrados.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {hayMas && (
        <div className="center" style={{ padding: '12px' }}>
          <button className="btn btn-sm" onClick={cargarMas} disabled={cargandoMas} aria-busy={cargandoMas}>
            {cargandoMas ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      )}
      </div>
      )}
    </div>
  );
}
