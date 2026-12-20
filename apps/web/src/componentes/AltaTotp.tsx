import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BotonCopiar } from './ui/BotonCopiar.js';

/** Nombre de producto fijo del protocolo otpauth (etiqueta y `issuer`); no es un texto visible. */
const EMISOR_TOTP = 'ObraVecina';
const LADO_QR = 200;

/** URI otpauth con los valores por defecto de la identidad (SHA1, 6 dígitos, 30 s). */
export function uriTotp(correo: string, secreto: string): string {
  const etiqueta = `${EMISOR_TOTP}:${encodeURIComponent(correo.trim())}`;
  return `otpauth://totp/${etiqueta}?secret=${secreto}&issuer=${EMISOR_TOTP}`;
}

/** La clave en grupos de 4 caracteres, para escribirla a mano. */
export function claveAgrupada(secreto: string): string {
  return secreto.replace(/(.{4})/g, '$1 ').trim();
}

/** Para lectores de pantalla: carácter por carácter, con una pausa entre grupos. */
function claveLeida(secreto: string): string {
  return claveAgrupada(secreto)
    .split(' ')
    .map((grupo) => [...grupo].join(' '))
    .join(', ');
}

/** Un solo trazo SVG con un cuadrado por módulo oscuro. */
function trazoModulos(matriz: readonly (readonly boolean[])[]): string {
  const partes: string[] = [];
  matriz.forEach((fila, y) =>
    fila.forEach((oscuro, x) => {
      if (oscuro) partes.push(`M${x} ${y}h1v1h-1z`);
    }),
  );
  return partes.join('');
}

export interface PropsAltaTotp {
  /** El correo que la persona escribió en el formulario. */
  readonly correo: string;
  /** La clave de la respuesta 202, en base32. */
  readonly secreto: string;
}

type Qr = { readonly size: number; readonly trazo: string };

/**
 * Alta del segundo factor compartida por `/panel/entrar` y `/operacion/entrar` (010, FR-010 a
 * FR-014). La clave y la URI viven solo en este componente: no se guardan ni se envían a ningún
 * servicio, y el QR se dibuja en el cliente con `uqr`, cargada bajo demanda.
 */
export function AltaTotp({ correo, secreto }: PropsAltaTotp) {
  const { t } = useTranslation();
  const [qr, setQr] = useState<Qr>();
  const [sinQr, setSinQr] = useState(false);

  useEffect(() => {
    let vigente = true;
    setQr(undefined);
    setSinQr(false);
    import('uqr')
      .then(({ encode }) => {
        const r = encode(uriTotp(correo, secreto), { ecc: 'M', border: 4 });
        if (vigente) setQr({ size: r.size, trazo: trazoModulos(r.data) });
      })
      .catch(() => vigente && setSinQr(true));
    return () => {
      vigente = false;
    };
  }, [correo, secreto]);

  return (
    <section className="alta-totp">
      <h2>{t('altaTotp.titulo')}</h2>
      <p>{t('altaTotp.escanea')}</p>
      {qr && (
        <svg
          className="qr"
          role="img"
          aria-label={t('altaTotp.qr')}
          width={LADO_QR}
          height={LADO_QR}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
        >
          <rect className="qr-fondo" width={qr.size} height={qr.size} />
          <path className="qr-modulos" d={qr.trazo} />
        </svg>
      )}
      <details open={sinQr || undefined}>
        <summary>{t('altaTotp.noPuedes')}</summary>
        <p>{t('altaTotp.instruccionesClave')}</p>
        <code
          className="clave-agrupada"
          aria-label={t('altaTotp.claveLeida', { clave: claveLeida(secreto) })}
        >
          {claveAgrupada(secreto)}
        </code>
        <BotonCopiar
          valor={secreto}
          texto={t('altaTotp.copiar')}
          textoCopiado={t('altaTotp.copiada')}
          textoError={t('altaTotp.noCopiada')}
        />
      </details>
      <p className="alta-totp-despues">{t('altaTotp.despues')}</p>
    </section>
  );
}
