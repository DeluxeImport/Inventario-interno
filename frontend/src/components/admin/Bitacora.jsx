import { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { CargandoTabla } from '../common/Cargando';
import { fmtFecha } from '../../lib/format';

export default function Bitacora({ onError }) {
  const [acts, setActs] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [usuarios, setUsuarios] = useState([]);
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    api.usuarios().then(setUsuarios).catch(() => {});
  }, []);

  useEffect(() => {
    setCargando(true);
    api
      .actividades(filtro || undefined)
      .then(setActs)
      .catch((e) => onError(e.message))
      .finally(() => setCargando(false));
  }, [filtro, onError]);

  return (
    <div>
      <div className="toolbar">
        <h3 className="admin-h3">Bitácora de actividad</h3>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todos los usuarios</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nombre} ({u.username})
            </option>
          ))}
        </select>
      </div>
      {cargando && acts.length === 0 ? (
        <CargandoTabla columnas={5} filas={10} />
      ) : (
      <div className={`table-wrap ${cargando ? 'refrescando' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Fecha y hora</th>
              <th>Usuario</th>
              <th>Acción</th>
              <th>Detalle</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {acts.map((a) => (
              <tr key={a.id}>
                <td data-label="Fecha">{fmtFecha(a.fecha)}</td>
                <td data-label="Usuario" className="strong">{a.usuario?.nombre || '—'}</td>
                <td data-label="Acción">{a.accion}</td>
                <td data-label="Detalle" className="muted">{a.detalle || '—'}</td>
                <td data-label="IP" className="mono">{a.ip || '—'}</td>
              </tr>
            ))}
            {acts.length === 0 && (
              <tr>
                <td colSpan={5} className="muted center">
                  Sin actividad registrada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
