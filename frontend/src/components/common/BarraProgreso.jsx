import { useEffect, useState } from 'react';
import { escucharProgreso } from '../../lib/progreso';

export default function BarraProgreso() {
  const [activa, setActiva] = useState(false);
  useEffect(() => escucharProgreso(setActiva), []);
  return <div className={`barra-progreso ${activa ? 'barra-progreso--on' : ''}`} aria-hidden="true"><i /></div>;
}
