import { useState } from 'react';
import { Boton } from './Boton.js';

const SECUNDARIO = 'secundario';

/** Copia `valor` al portapapeles y anuncia el resultado en una región `status` propia. */
export function BotonCopiar({
  valor,
  texto,
  textoCopiado,
  textoError,
}: {
  valor: string;
  texto: string;
  textoCopiado: string;
  textoError: string;
}) {
  const [estado, setEstado] = useState<'reposo' | 'copiado' | 'error'>('reposo');
  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      setEstado('copiado');
    } catch {
      setEstado('error');
    }
  }
  return (
    <span className="boton-copiar">
      <Boton variante={SECUNDARIO} onClick={() => void copiar()}>
        {texto}
      </Boton>
      <span role="status" className={estado === 'error' ? 'boton-copiar-error' : undefined}>
        {estado === 'copiado' ? textoCopiado : estado === 'error' ? textoError : ''}
      </span>
    </span>
  );
}
