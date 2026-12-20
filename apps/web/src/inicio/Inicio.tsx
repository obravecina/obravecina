import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { patronIdentificadorObra, perfilDe } from '@obravecina/domain/paises';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { Aviso, Boton, ChipCui, Insignia, Tarjeta, Vacio } from '../componentes/ui/index.js';
import { fechaLima } from '../publica/tipos.js';
import { pedirListaObras, type ObraEnListaWeb } from './lista-obras.js';

type Carga = 'cargando' | 'lista' | 'error';

// Valores técnicos de los componentes base (no son texto visible).
const TONO_ALERTA = 'alerta';
const TONO_ERROR = 'error';
const VARIANTE_SECUNDARIA = 'secundario';
const ID_OBRAS = 'inicio-obras';

function TarjetaObra({ obra }: { readonly obra: ObraEnListaWeb }) {
  const { t, i18n } = useTranslation();
  return (
    <Tarjeta titulo={obra.nombre} nivel={3} href={`/obras/${encodeURIComponent(obra.cui)}`}>
      <p>
        <ChipCui cui={obra.cui} />{' '}
        <Insignia tono={obra.estado === 'activa' ? 'ok' : 'neutra'}>
          {t(`inicio.estado.${obra.estado}`)}
        </Insignia>
        {obra.demostracion && <Insignia tono={TONO_ALERTA}>{t('inicio.demostracion')}</Insignia>}
      </p>
      <p>{obra.municipalidad}</p>
      <p>
        {t('inicio.tarjeta.puntos', { count: obra.puntos })} ·{' '}
        {obra.ultimaFotoEn
          ? t('inicio.tarjeta.ultimaFoto', { fecha: fechaLima(obra.ultimaFotoEn, i18n.language) })
          : t('inicio.tarjeta.sinFotos')}
      </p>
    </Tarjeta>
  );
}

/** Portada (010 US3): buscador por identificador de obra y obras reales de la instalación. */
export function Inicio({ ejecutar }: { readonly ejecutar?: typeof fetch }) {
  const { t } = useTranslation();
  const pedir = ejecutar ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const [obras, setObras] = useState<readonly ObraEnListaWeb[]>([]);
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [carga, setCarga] = useState<Carga>('cargando');
  const [cargandoMas, setCargandoMas] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [formatoMalo, setFormatoMalo] = useState(false);
  const identificador = perfilDe().identificadorObra.nombre;

  useEffect(() => {
    let vivo = true;
    pedirListaObras(pedir)
      .then((lista) => {
        if (!vivo) return;
        setObras(lista.obras);
        setSiguiente(lista.siguiente);
        setCarga('lista');
      })
      .catch(() => vivo && setCarga('error'));
    return () => {
      vivo = false;
    };
    // `pedir` se rehace en cada render y solo envuelve `fetch`.
  }, [ejecutar]);

  async function verMas() {
    if (siguiente === null) return;
    setCargandoMas(true);
    try {
      const lista = await pedirListaObras(pedir, siguiente);
      setObras((previas) => [...previas, ...lista.obras]);
      setSiguiente(lista.siguiente);
    } catch {
      setCarga('error');
    } finally {
      setCargandoMas(false);
    }
  }

  function buscar(e: FormEvent) {
    e.preventDefault();
    const cui = busqueda.trim();
    if (!new RegExp(patronIdentificadorObra()).test(cui)) {
      setFormatoMalo(true);
      return;
    }
    setFormatoMalo(false);
    navegar(`/obras/${encodeURIComponent(cui)}`);
  }

  return (
    <main className="inicio">
      <h1>{t('inicio.titulo')}</h1>
      <p>{t('inicio.instrucciones')}</p>
      <p>{t('inicio.sinCuenta')}</p>

      <form onSubmit={buscar} noValidate>
        <label htmlFor="inicio-cui">{t('inicio.buscar.etiqueta', { nombre: identificador })}</label>
        <input
          id="inicio-cui"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          aria-invalid={formatoMalo}
          aria-describedby={formatoMalo ? 'inicio-cui-error' : undefined}
        />{' '}
        <Boton type="submit">{t('inicio.buscar.boton')}</Boton>
        {formatoMalo && (
          <div id="inicio-cui-error">
            <Aviso tono={TONO_ERROR} vivo>
              {t('inicio.buscar.formato', { nombre: identificador })}
            </Aviso>
          </div>
        )}
      </form>

      <p>
        <Enlace href="/mapa">{t('inicio.verMapa')}</Enlace>{' '}
        <Enlace href="/como-funciona">{t('inicio.comoFunciona')}</Enlace>
      </p>

      <section aria-labelledby={ID_OBRAS}>
        <h2 id={ID_OBRAS}>{t('inicio.obras')}</h2>
        {carga === 'cargando' && <p role="status">{t('inicio.cargando')}</p>}
        {carga === 'error' && (
          <Aviso tono={TONO_ERROR} vivo>
            {t('inicio.sinConexion')}
          </Aviso>
        )}
        {carga === 'lista' && obras.length === 0 && (
          <Vacio titulo={t('inicio.vacio')}>
            <p>{t('inicio.vacioAyuda')}</p>
          </Vacio>
        )}
        {obras.length > 0 && (
          <div className="rejilla-obras">
            {obras.map((o) => (
              <TarjetaObra key={o.cui} obra={o} />
            ))}
          </div>
        )}
        {siguiente !== null && (
          <Boton
            variante={VARIANTE_SECUNDARIA}
            onClick={() => void verMas()}
            disabled={cargandoMas}
          >
            {t('inicio.verMas')}
          </Boton>
        )}
      </section>
    </main>
  );
}
