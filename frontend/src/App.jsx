import { useState, useEffect, useCallback } from 'react';
import { api, getToken, clearToken, setOnUnauthorized } from './api/client';
import { puede, TABS } from './constants';
import Login from './components/Login';
import Sidebar, { ICONOS } from './components/Sidebar';
import { CargaInicial } from './components/common/Cargando';
import { toast } from './lib/toast';
import BottomNav from './components/BottomNav';
import Icon from './components/common/Icon';
import Inventario from './components/inventario/Inventario';
import Movimientos from './components/movimientos/Movimientos';
import Compras from './components/compras/Compras';
import Tickets from './components/tickets/Tickets';
import Traspasos from './components/traspasos/Traspasos';
import Dashboard from './components/dashboard/Dashboard';
import Admin from './components/admin/Admin';
import Actualizaciones from './components/actualizaciones/Actualizaciones';
import Manual from './components/manual/Manual';

const TITULOS = {
  inventario: 'Inventario',
  movimientos: 'Movimientos',
  compras: 'Compras',
  tickets: 'Solicitudes',
  traspasos: 'Traspasos',
  dashboard: 'Dashboard',
  admin: 'Administración',
  actualizaciones: 'Actualizaciones',
  manual: 'Manual',
};

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Subtítulo de la barra de título: un dato útil sobre la vista, no un eslogan.
function subtitulo(view, { stats, ticketsPend, traspasosPend, rol }) {
  if (view === 'inventario' && stats)
    return `${plural(stats.totalProductos, 'producto', 'productos')} en ${plural(
      Object.keys(stats.porCategoria).length,
      'categoría',
      'categorías'
    )}`;
  if (view === 'dashboard' && stats) {
    const alertas = stats.bajoMinimo + stats.agotados;
    return alertas > 0
      ? `${plural(alertas, 'producto necesita', 'productos necesitan')} reposición`
      : 'Todo el stock está por encima del mínimo';
  }
  if (view === 'tickets')
    return ticketsPend > 0
      ? `${plural(ticketsPend, 'solicitud pendiente', 'solicitudes pendientes')} de procesar`
      : 'Sin solicitudes pendientes';
  if (view === 'movimientos') return 'Historial de entradas y salidas';
  if (view === 'compras') return 'Registro de compras a proveedores';
  if (view === 'traspasos')
    return traspasosPend > 0
      ? rol === 'tienda'
        ? `${plural(traspasosPend, 'traspaso por recibir', 'traspasos por recibir')}`
        : `${plural(traspasosPend, 'traspaso pendiente', 'traspasos pendientes')} de resolver`
      : 'Traspasos entre tiendas';
  if (view === 'admin') return 'Usuarios y bitácora de actividad';
  if (view === 'actualizaciones') return 'Novedades y cambios del sistema';
  if (view === 'manual') return 'Guía de uso descargable en PDF';
  return null;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [view, setView] = useState('inventario');
  const [categorias, setCategorias] = useState([]);
  const [stats, setStats] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [ticketsPend, setTicketsPend] = useState(0);
  const [traspasosPend, setTraspasosPend] = useState(0);

  // Valida la sesión guardada al cargar.
  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setView('inventario');
    });
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setChecking(false));
  }, []);

  const refrescarGlobal = useCallback(() => {
    if (user && puede(user.rol, 'inventario')) api.categorias().then(setCategorias).catch(() => {});
    if (user && puede(user.rol, 'dashboard')) api.stats().then(setStats).catch(() => {});
    api
      .tickets('PENDIENTE')
      .then((page) => setTicketsPend(page.total ?? page.items.length))
      .catch(() => {});
    if (user && puede(user.rol, 'traspasos'))
      api
        .traspasos('PENDIENTE', undefined, undefined, undefined, user.rol === 'tienda' ? 'destino' : undefined)
        .then((page) => setTraspasosPend(page.total ?? page.items.length))
        .catch(() => {});
    setRefreshKey((k) => k + 1);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    refrescarGlobal();
    const timer = setInterval(refrescarGlobal, 30000);
    return () => clearInterval(timer);
  }, [user, refrescarGlobal]);

  const onError = useCallback((msg) => {
    toast(msg, 'error');
  }, []);

  const logout = () => {
    clearToken();
    setUser(null);
    setView('inventario');
  };

  if (checking) return <CargaInicial />;
  if (!user)
    return (
      <Login
        onLogin={(u) => {
          setUser(u);
          toast(`¡Hola, ${u.nombre.trim().split(/\s+/)[0]}!`, 'hola');
        }}
      />
    );

  const tabs = TABS.filter(([k]) => puede(user.rol, k));
  // Si la vista actual no está permitida para el rol, usa la primera permitida.
  const activeView = tabs.some(([k]) => k === view) ? view : tabs[0][0];

  const onSelect = (k) => {
    setView(k);
    if (k !== 'inventario' && k !== 'admin') refrescarGlobal();
  };

  const sub = subtitulo(activeView, { stats, ticketsPend, traspasosPend, rol: user.rol });

  return (
    <div className="app">
      <Sidebar
        user={user}
        tabs={tabs}
        activeView={activeView}
        stats={stats}
        ticketsPend={ticketsPend}
        traspasosPend={traspasosPend}
        onSelect={onSelect}
        onLogout={logout}
      />

      <div className="content-area">
        <header className="titlebar" data-vista={activeView}>
          <span className="vista-icono" key={activeView} aria-hidden="true">
            <Icon name={ICONOS[activeView]} size={18} />
          </span>
          <div>
            <h2>{TITULOS[activeView]}</h2>
            {sub && <p>{sub}</p>}
          </div>
        </header>

        <main>
          <div className="vista" key={activeView}>
          {activeView === 'inventario' && (
            <Inventario categorias={categorias} onChanged={refrescarGlobal} onError={onError} />
          )}
          {activeView === 'movimientos' && (
            <Movimientos onError={onError} refreshKey={refreshKey} onChanged={refrescarGlobal} />
          )}
          {activeView === 'compras' && (
            <Compras onError={onError} onChanged={refrescarGlobal} />
          )}
          {activeView === 'tickets' && (
            <Tickets user={user} onError={onError} onChanged={refrescarGlobal} />
          )}
          {activeView === 'traspasos' && (
            <Traspasos user={user} onError={onError} onChanged={refrescarGlobal} />
          )}
          {activeView === 'dashboard' && <Dashboard stats={stats} user={user} onError={onError} />}
          {activeView === 'admin' && user.rol === 'admin' && (
            <Admin currentUser={user} onError={onError} />
          )}
          {activeView === 'actualizaciones' && <Actualizaciones />}
          {activeView === 'manual' && <Manual user={user} />}
          </div>
        </main>
      </div>

      <BottomNav
        user={user}
        tabs={tabs}
        activeView={activeView}
        stats={stats}
        ticketsPend={ticketsPend}
        traspasosPend={traspasosPend}
        onSelect={onSelect}
        onLogout={logout}
      />
    </div>
  );
}
