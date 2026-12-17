import { createHash, randomBytes } from 'node:crypto';
import { crearClienteServicio, type OpcionesBackendAmplify } from './backend.js';

// Amplify cifra su parte. El código que entregamos incluye además 128 bits
// aleatorios que el proveedor no recibe. Del conjunto solo se guarda SHA-256.
function resumen(codigo: string) {
  return createHash('sha256').update(codigo).digest('hex');
}

export function emitirRecuperacion(id: string, partes: readonly string[]) {
  const codigos = partes.map((parte) => parte + '.' + randomBytes(16).toString('base64url'));
  return { codigos, filas: codigos.map((c) => ({ funcionario_id: id, resumen: resumen(c) })) };
}

export function parteGestionada(codigo: string) {
  return /^([^.]+)\.[\w-]{22}$/.exec(codigo)?.[1] ?? null;
}

export async function guardarCodigos(
  opciones: OpcionesBackendAmplify,
  id: string,
  partes: readonly string[],
) {
  const { codigos, filas } = emitirRecuperacion(id, partes);
  const tabla = crearClienteServicio(opciones).from('recuperacion_panel');
  const anteriores = await tabla.delete().eq('funcionario_id', id);
  if (anteriores.error) throw new Error('No se pudieron invalidar los códigos');
  const { error } = await tabla.insert(filas);
  if (error) throw new Error('No se pudieron registrar los códigos');
  return codigos;
}

export async function comprobarCodigo(opciones: OpcionesBackendAmplify, codigo: string) {
  const parte = parteGestionada(codigo);
  if (!parte) return null;
  const { data, error } = await crearClienteServicio(opciones)
    .from('recuperacion_panel')
    .select('funcionario_id')
    .eq('resumen', resumen(codigo))
    .maybeSingle<{ funcionario_id: string }>();
  if (error || !data) return null;
  // El proveedor hace el consumo atómico de su parte al verificar la contraseña y el código.
  return { parte, id: data.funcionario_id };
}
