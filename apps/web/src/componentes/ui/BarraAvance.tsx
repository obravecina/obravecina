export function BarraAvance({
  valor,
  max,
  etiqueta,
}: {
  valor: number;
  max: number;
  etiqueta: string;
}) {
  const proporcion = max > 0 ? Math.min(Math.max(valor / max, 0), 1) : 0;
  return (
    <div
      className="barra-avance"
      role="progressbar"
      aria-valuenow={valor}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={etiqueta}
    >
      <div className="barra-avance-relleno" style={{ width: `${proporcion * 100}%` }} />
    </div>
  );
}
