import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import EstadoBadge from '../common/EstadoBadge';
import Icon from '../common/Icon';
import { CargandoDashboard } from '../common/Cargando';
import Contador from '../common/Contador';

// Agotado antes que stock bajo: primero lo que ya no se puede entregar.
const PESO = { AGOTADO: 0, BAJO: 1, OK: 2 };

const FILTROS = [
  ['TODOS', 'Todo lo que falta'],
  ['AGOTADO', 'Agotados'],
  ['BAJO', 'Stock bajo'],
];

const VISIBLES = 10;

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function haceCuanto(iso, ahora) {
  if (!iso) return '';
  const seg = Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 1000));
  if (seg < 10) return 'recién';
  if (seg < 60) return `hace ${seg} s`;
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${plural(min, 'minuto', 'minutos')}`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${plural(h, 'hora', 'horas')}`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

function saludo(nombre = '') {
  const h = new Date().getHours();
  const texto = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const primero = nombre.trim().split(/\s+/)[0];
  return primero ? `${texto}, ${primero}` : texto;
}

const fechaCorta = (yyyymmdd) => {
  const [, m, d] = yyyymmdd.split('-').map(Number);
  return `${d}/${m}`;
};

export default function Dashboard({ stats, user, onError }) {
  const [filtro, setFiltro] = useState('TODOS');
  const [categoria, setCategoria] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [ahora, setAhora] = useState(Date.now());
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [verTodos, setVerTodos] = useState(false);
  const listaRef = useRef(null);

  // Reloj para el "actualizado hace…" (los datos se recargan solos cada 30 s desde App).
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const alertas = useMemo(() => {
    if (!stats) return [];
    const q = busqueda.trim().toLowerCase();
    return [...stats.alertas]
      .filter((p) => filtro === 'TODOS' || p.estado === filtro)
      .filter((p) => !categoria || p.categoria === categoria)
      .filter((p) => !q || p.producto.toLowerCase().includes(q))
      .sort((a, b) => PESO[a.estado] - PESO[b.estado] || a.producto.localeCompare(b.producto));
  }, [stats, filtro, categoria, busqueda]);

  if (!stats) return <CargandoDashboard />;

  const total = stats.totalProductos;
  const bien = Math.max(0, total - stats.bajoMinimo - stats.agotados);
  const porReponer = stats.bajoMinimo + stats.agotados;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);

  const categorias = [...(stats.categoriasDetalle || [])].sort(
    (a, b) => b.agotado + b.bajo - (a.agotado + a.bajo) || b.total - a.total
  );

  const irALista = (nuevoFiltro, nuevaCategoria = '') => {
    setFiltro(nuevoFiltro);
    setCategoria(nuevaCategoria);
    setBusqueda('');
    setVerTodos(true);
    listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const enviarReposicion = async () => {
    setEnviando(true);
    setAviso('');
    try {
      const r = await api.avisoReposicion();
      if (!r.productos) setAviso('No hay productos por reponer: no se envió nada.');
      else if (r.ok) setAviso(`✅ Lista de ${plural(r.productos, 'producto', 'productos')} enviada por WhatsApp.`);
      else setAviso(`⚠️ Se envió, pero no llegó a: ${r.noLlegoA.join(', ')}.`);
    } catch (e) {
      onError?.(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const filtrosActivos = filtro !== 'TODOS' || categoria || busqueda;

  return (
    <div className="dash">
      {/* 1. Resumen en una frase + barra de estado de todo el inventario */}
      <section className="dash-salud">
        <div className="dash-salud-top">
          <div>
            <span className="dash-eyebrow">{saludo(user?.nombre)} · Estado del inventario</span>
            <p className="dash-frase">
              {porReponer === 0 ? (
                <>Todo bien: los {total} productos están sobre su mínimo.</>
              ) : (
                <>
                  Hay que reponer <strong>{plural(porReponer, 'producto', 'productos')}</strong> de {total}
                  {stats.agotados > 0 && <> — {stats.agotados} ya se acabaron</>}.
                </>
              )}
            </p>
          </div>
          {porReponer > 0 && (
            <button className="btn btn-primary" onClick={enviarReposicion} disabled={enviando} aria-busy={enviando}>
              <Icon name="megafono" size={14} />
              {enviando ? 'Enviando…' : 'Enviar lista por WhatsApp'}
            </button>
          )}
        </div>

        <div className="salud-barra" role="img" aria-label={`${bien} bien, ${stats.bajoMinimo} con stock bajo, ${stats.agotados} agotados`}>
          {[
            ['ok', bien, 'Bien'],
            ['bajo', stats.bajoMinimo, 'Stock bajo'],
            ['agotado', stats.agotados, 'Agotados'],
          ]
            .filter(([, n]) => n > 0)
            .map(([cls, n, lbl]) => (
              <i
                key={cls}
                className={`salud-seg salud-${cls}`}
                style={{ flexGrow: n }}
                title={`${lbl}: ${n} (${pct(n)}%)`}
              />
            ))}
        </div>

        <div className="dash-salud-pie">
          <span className="muted">
            Se actualiza solo · {haceCuanto(stats.generado, ahora) || 'recién'}
          </span>
          {aviso && <span className="dash-aviso">{aviso}</span>}
        </div>
      </section>

      {/* 2. Tres tarjetas: tocar una filtra la lista de abajo */}
      <div className="dash-kpis">
        <button className="kpi kpi-agotado" onClick={() => irALista('AGOTADO')}>
          <span className="kpi-top">
            <Icon name="prohibido" size={15} /> Agotados
          </span>
          <span className="kpi-num"><Contador valor={stats.agotados} /></span>
          <span className="kpi-txt">Ya no hay: no se pueden entregar.</span>
          <span className="kpi-ver">Ver cuáles <Icon name="flecha" size={12} /></span>
        </button>
        <button className="kpi kpi-bajo" onClick={() => irALista('BAJO')}>
          <span className="kpi-top">
            <Icon name="aviso" size={15} /> Stock bajo
          </span>
          <span className="kpi-num"><Contador valor={stats.bajoMinimo} /></span>
          <span className="kpi-txt">Quedan pocos: conviene pedir pronto.</span>
          <span className="kpi-ver">Ver cuáles <Icon name="flecha" size={12} /></span>
        </button>
        <div className="kpi kpi-ok">
          <span className="kpi-top">
            <Icon name="check" size={15} /> Bien
          </span>
          <span className="kpi-num"><Contador valor={bien} /></span>
          <span className="kpi-txt">Stock suficiente ({pct(bien)}% del total).</span>
        </div>
      </div>

      {/* 3. Lista de lo que hay que reponer, con filtros */}
      <h3 className="section-title" ref={listaRef}>
        <Icon name="aviso" size={15} />
        ¿Qué hay que reponer?
        <span className="contador">· {alertas.length}</span>
      </h3>

      <div className="dash-filtros">
        <div className="seg" role="tablist">
          {FILTROS.map(([k, lbl]) => (
            <button
              key={k}
              role="tab"
              aria-selected={filtro === k}
              className={filtro === k ? 'seg-on' : ''}
              onClick={() => setFiltro(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {categorias
            .filter((c) => c.agotado + c.bajo > 0)
            .map((c) => (
              <option key={c.categoria} value={c.categoria}>
                {c.categoria} ({c.agotado + c.bajo})
              </option>
            ))}
        </select>
        <input
          type="search"
          placeholder="Buscar producto…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        {filtrosActivos && (
          <button className="btn btn-sm" onClick={() => irALista('TODOS')}>
            Quitar filtros
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th>Cuánto queda</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {(verTodos ? alertas : alertas.slice(0, VISIBLES)).map((p) => {
              const falta = Math.max(0, p.stockMinimo - p.stockTotal);
              const lleno = p.stockMinimo > 0 ? Math.min(100, (p.stockTotal / p.stockMinimo) * 100) : 0;
              return (
                <tr
                  key={p.id}
                  className={p.estado === 'AGOTADO' ? 'row-alert row-alert--critica' : 'row-alert'}
                >
                  <td data-label="Producto" className="strong">{p.producto}</td>
                  <td data-label="Categoría">{p.categoria}</td>
                  <td data-label="Cuánto queda">
                    <div className="queda">
                      <span
                        className={`queda-barra queda-${p.estado === 'AGOTADO' ? 'agotado' : 'bajo'}`}
                        title={`Hay ${p.stockTotal}, el mínimo es ${p.stockMinimo}`}
                      >
                        <i style={{ width: `${lleno}%` }} />
                      </span>
                      <span className="queda-txt">
                        {p.stockTotal <= 0 ? 'No queda nada' : `Quedan ${p.stockTotal}`}
                        <span className="muted">
                          {p.stockMinimo > 0 ? <> · mín. {p.stockMinimo}</> : ' · sin mínimo'}
                          {falta > 0 && <> · faltan {falta}</>}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td data-label="Estado">
                    <EstadoBadge estado={p.estado} />
                  </td>
                </tr>
              );
            })}
            {alertas.length === 0 && (
              <tr>
                <td colSpan={4} className="muted center">
                  {porReponer === 0
                    ? 'Todo el stock está por encima del mínimo. 🎉'
                    : 'Ningún producto coincide con estos filtros.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {alertas.length > VISIBLES && (
          <button className="dash-vermas" onClick={() => setVerTodos((v) => !v)}>
            {verTodos ? 'Ver menos' : `Ver los ${alertas.length} productos`}
          </button>
        )}
        {stats.alertasLimitadas && (
          <p className="muted center">Mostrando las 200 alertas más urgentes.</p>
        )}
      </div>

      <div className="dash-grid">
        {/* 4. Categorías: cuáles tienen más faltantes */}
        <section className="dash-panel">
          <h3 className="section-title">
            <Icon name="lista" size={15} />
            Por categoría
          </h3>
          <p className="dash-ayuda">Toca una categoría para ver qué le falta.</p>
          <div className="cat-lista">
            {categorias.map((c) => {
              const faltan = c.agotado + c.bajo;
              const ok = c.total - faltan;
              return (
                <button
                  key={c.categoria}
                  className="cat-fila"
                  onClick={() => irALista('TODOS', c.categoria)}
                  disabled={faltan === 0}
                  title={`${c.categoria}: ${ok} bien, ${c.bajo} con stock bajo, ${c.agotado} agotados`}
                >
                  <span className="cat-nombre">{c.categoria}</span>
                  <span className="salud-barra salud-barra--mini">
                    {[
                      ['ok', ok],
                      ['bajo', c.bajo],
                      ['agotado', c.agotado],
                    ]
                      .filter(([, n]) => n > 0)
                      .map(([cls, n]) => (
                        <i key={cls} className={`salud-seg salud-${cls}`} style={{ flexGrow: n }} />
                      ))}
                  </span>
                  <span className={`cat-dato ${faltan ? '' : 'muted'}`}>
                    {faltan ? `${faltan} de ${c.total}` : `${c.total} ✓`}
                  </span>
                </button>
              );
            })}
          </div>
          <Leyenda />
        </section>

        {/* 5. Entradas vs. salidas por semana */}
        <section className="dash-panel">
          <h3 className="section-title">
            <Icon name="grafico" size={15} />
            Entradas y salidas por semana
          </h3>
          <GraficoSemanas semanas={stats.movimientosSemanas || []} />
          {stats.ultimoMovimiento && (
            <p className="dash-ayuda">
              Último movimiento registrado: {haceCuanto(stats.ultimoMovimiento, ahora)}.
            </p>
          )}
        </section>

        {/* 6. Lo que más se entrega */}
        <section className="dash-panel">
          <h3 className="section-title">
            <Icon name="salida" size={15} />
            Lo que más sale (últimos 30 días)
          </h3>
          <MasUsados items={stats.masUsados || []} />
        </section>
      </div>
    </div>
  );
}

function Leyenda() {
  return (
    <div className="dash-leyenda">
      <span><i className="salud-ok" /> Bien</span>
      <span><i className="salud-bajo" /> Stock bajo</span>
      <span><i className="salud-agotado" /> Agotado</span>
    </div>
  );
}

function GraficoSemanas({ semanas }) {
  const [activa, setActiva] = useState(null);
  const max = Math.max(1, ...semanas.flatMap((s) => [s.entradas, s.salidas]));
  const vacio = semanas.every((s) => s.entradas === 0 && s.salidas === 0);
  if (vacio) return <p className="muted">Sin entradas ni salidas en las últimas semanas.</p>;
  const ultima = semanas.length - 1;

  return (
    <div className="semanas">
      <div className="dash-leyenda">
        <span><i className="serie-entrada" /> Entradas (unidades)</span>
        <span><i className="serie-salida" /> Salidas (unidades)</span>
      </div>
      <div className="semanas-plot" onMouseLeave={() => setActiva(null)}>
        {semanas.map((s, i) => (
          <div
            key={s.desde}
            className={`semana ${activa === i ? 'semana--activa' : ''}`}
            onMouseEnter={() => setActiva(i)}
            onClick={() => setActiva(activa === i ? null : i)}
          >
            <div className="semana-barras">
              <i className="serie-entrada" style={{ height: `${(s.entradas / max) * 100}%` }} />
              <i className="serie-salida" style={{ height: `${(s.salidas / max) * 100}%` }} />
            </div>
            <span className="semana-lbl">{i === ultima ? 'Esta' : fechaCorta(s.desde)}</span>
            {activa === i && (
              <div className="semana-tip" role="tooltip">
                <strong>{i === ultima ? 'Esta semana' : `Semana del ${fechaCorta(s.desde)}`}</strong>
                <span><i className="serie-entrada" /> Entradas: {s.entradas}</span>
                <span><i className="serie-salida" /> Salidas: {s.salidas}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function MasUsados({ items }) {
  if (items.length === 0) return <p className="muted">No hubo salidas en los últimos 30 días.</p>;
  const max = Math.max(1, ...items.map((i) => i.unidades));
  return (
    <ol className="top-lista">
      {items.map((p) => (
        <li key={p.id} title={`${p.unidades} ${p.unidad?.toLowerCase() || ''} en ${plural(p.salidas, 'salida', 'salidas')}`}>
          <div className="top-fila">
            <span className="top-nombre">{p.producto}</span>
            <strong>{p.unidades}</strong>
          </div>
          <span className="top-barra"><i style={{ width: `${(p.unidades / max) * 100}%` }} /></span>
          <span className="top-sub">{p.categoria} · {plural(p.salidas, 'salida', 'salidas')}</span>
        </li>
      ))}
    </ol>
  );
}
