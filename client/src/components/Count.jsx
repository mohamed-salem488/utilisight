import React, { useEffect, useRef, useState } from 'react';
const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Animated number: counts from 0 to value. Respects reduced-motion.
export default function Count({ value, decimals = 0, suffix = '', prefix = '', ms = 900 }) {
  const [v, setV] = useState(reduce() ? value : 0);
  const raf = useRef();
  useEffect(() => {
    if (value === null || value === undefined) return;
    if (reduce()) { setV(value); return; }
    const t0 = performance.now();
    const tick = t => {
      const p = Math.min(1, (t - t0) / ms);
      setV(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);
  if (value === null || value === undefined) return <>-</>;
  return <>{prefix}{Number(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>;
}
