import {
  probarRepositorioGrupos,
  probarRepositorioHuellas,
  probarRepositorioOpiniones,
  probarRepositorioTemas,
} from '../../../tests/contrato/puertos.js';
import {
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioTemasEnMemoria,
} from './memoria.js';

const puntoId = '00000000-0000-4000-8000-000000000001';
const obraId = '00000000-0000-4000-8000-000000000002';
const municipalidadId = '00000000-0000-4000-8000-000000000003';

probarRepositorioTemas('memoria', async () => ({
  repo: new RepositorioTemasEnMemoria(),
  municipalidadId,
}));

probarRepositorioOpiniones('memoria', async () => ({
  repo: new RepositorioOpinionesEnMemoria(),
  puntoId,
  obraId,
}));

probarRepositorioHuellas('memoria', async () => ({
  repo: new RepositorioHuellasEnMemoria(),
}));

probarRepositorioGrupos('memoria', async () => ({
  repo: new RepositorioGruposEnMemoria(),
  puntoId,
}));
