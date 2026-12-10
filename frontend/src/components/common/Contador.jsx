import { useEffect, useRef, useState } from 'react';

const DURACION = 800;

// Número que sube (o baja) hasta su valor en vez de aparecer de golpe.
export default function Contador({ valor }) {
  const [visible, setVisible] = useState(0);
  const actual = useRef(0);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      actual.current = valor;
      setVisible(valor);
      return undefined;
    }
    const desde = actual.current;
    const inicio = performance.now();
    let frame;
    const paso = (t) => {
      const p = Math.min(1, Math.max(0, (t - inicio) / DURACION));
      actual.current = Math.round(desde + (valor - desde) * (1 - (1 - p) ** 3));
      setVisible(actual.current);
      if (p < 1) frame = requestAnimationFrame(paso);
    };
    frame = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(frame);
  }, [valor]);

  return <>{visible}</>;
}
