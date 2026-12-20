import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { codigoDeError, type ErrorOperacion } from './tipos.js';

const CANALES = ['telefono_institucional', 'presencial', 'oficio'] as const;

/**
 * Reinicio del doble factor de la única administradora activa (FR-004, D-137): motivo, canal de
 * verificación fuera del sistema y confirmación. No envía ningún enlace.
 */
export function ReinicioFactor({
  municipalidadId,
  administradora,
  alReiniciar,
}: {
  readonly municipalidadId: string;
  readonly administradora: { readonly id: string; readonly nombre: string };
  readonly alReiniciar: () => void;
}) {
  const { t } = useTranslation();
  const [paso, setPaso] = useState<'cerrado' | 'formulario' | 'confirmar' | 'hecho'>('cerrado');
  const [motivo, setMotivo] = useState('');
  const [canal, setCanal] = useState('');
  const [invalidos, setInvalidos] = useState<readonly ('motivo' | 'canal')[]>([]);
  const [error, setError] = useState<ErrorOperacion>();
  const [ocupado, setOcupado] = useState(false);
  const idMotivo = useId();
  const idCanal = useId();
  const nombre = administradora.nombre;

  function continuar(evento: FormEvent) {
    evento.preventDefault();
    setError(undefined);
    const largo = motivo.trim().length;
    const fallos: ('motivo' | 'canal')[] = [];
    if (largo < 10 || largo > 280) fallos.push('motivo');
    if (!CANALES.some((c) => c === canal)) fallos.push('canal');
    setInvalidos(fallos);
    if (fallos.length === 0) setPaso('confirmar');
  }

  async function confirmar() {
    setOcupado(true);
    setError(undefined);
    try {
      const r = await fetch(
        `/api/v1/operacion/municipalidades/${encodeURIComponent(municipalidadId)}/administradoras/${encodeURIComponent(administradora.id)}/reinicio-factor`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ motivo: motivo.trim(), canal }),
        },
      );
      if (!r.ok) {
        setError(await codigoDeError(r));
        return setPaso('formulario');
      }
      setPaso('hecho');
      alReiniciar();
    } catch {
      setError('conexion');
      setPaso('formulario');
    } finally {
      setOcupado(false);
    }
  }

  if (paso === 'hecho') return <p role="status">{t('operacion.reinicio.hecho', { nombre })}</p>;

  if (paso === 'cerrado')
    return (
      <button type="button" onClick={() => setPaso('formulario')}>
        {t('operacion.reinicio.abrir', { nombre })}
      </button>
    );

  if (paso === 'confirmar')
    return (
      <section aria-label={t('operacion.reinicio.titulo')}>
        <p>{t('operacion.reinicio.confirmar', { nombre })}</p>
        <button type="button" disabled={ocupado} onClick={() => void confirmar()}>
          {t('operacion.reinicio.confirmarSi')}
        </button>{' '}
        <button type="button" className="secundario" onClick={() => setPaso('formulario')}>
          {t('operacion.reinicio.volver')}
        </button>
      </section>
    );

  return (
    <form aria-label={t('operacion.reinicio.titulo')} noValidate onSubmit={continuar}>
      <h3>{t('operacion.reinicio.titulo')}</h3>
      <p>{t('operacion.reinicio.aviso')}</p>
      <label>
        {t('operacion.reinicio.motivo')}
        <textarea
          name="motivo"
          rows={3}
          maxLength={280}
          value={motivo}
          aria-invalid={invalidos.includes('motivo')}
          {...(invalidos.includes('motivo') && { 'aria-describedby': idMotivo })}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </label>
      {invalidos.includes('motivo') && (
        <p id={idMotivo} role="alert">
          {t('operacion.validacion.motivo')}
        </p>
      )}
      <label>
        {t('operacion.reinicio.canal')}
        <select
          name="canal"
          value={canal}
          aria-invalid={invalidos.includes('canal')}
          {...(invalidos.includes('canal') && { 'aria-describedby': idCanal })}
          onChange={(e) => setCanal(e.target.value)}
        >
          <option value="">{t('operacion.reinicio.elegirCanal')}</option>
          {CANALES.map((c) => (
            <option key={c} value={c}>
              {t(`operacion.canales.${c}`)}
            </option>
          ))}
        </select>
      </label>
      {invalidos.includes('canal') && (
        <p id={idCanal} role="alert">
          {t('operacion.validacion.canal')}
        </p>
      )}
      <button type="submit">{t('operacion.reinicio.continuar')}</button>{' '}
      <button type="button" className="secundario" onClick={() => setPaso('cerrado')}>
        {t('operacion.reinicio.cancelar')}
      </button>
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
    </form>
  );
}
