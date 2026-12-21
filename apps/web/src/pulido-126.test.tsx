import { fijosDelConvenio } from './sueldos/LiquidacionPage';

describe('pulido (126)', () => {
  it('el panel de novedades ofrece solo los conceptos fijos generales o del convenio del empleado', () => {
    const c = (id: string, convenioId: string | null, extra = {}) => ({ id, codigo: id, nombre: id, tipo: 'FIJO', activo: true, convenioId, ...extra });
    const conceptos = [c('general', null), c('comercio', 'cct130'), c('uocra', 'cct76'), c('inactivo', null, { activo: false }), c('calc', null, { tipo: 'PORCENTAJE' })];
    expect(fijosDelConvenio(conceptos, 'cct130').map((x) => x.id)).toEqual(['general', 'comercio']);
    expect(fijosDelConvenio(conceptos, null).map((x) => x.id)).toEqual(['general']);
  });
});

describe('pulido (126): cliente de la API', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('una respuesta que no es JSON (p. ej. una página de error del proxy) da un ErrorApi con el estado', async () => {
    const { api, ErrorApi } = await import('./api/cliente');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad Gateway</html>', { status: 502 })));
    const e = await api('/x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorApi);
    expect([(e as InstanceType<typeof ErrorApi>).status, (e as Error).message]).toEqual([502, 'El servidor respondió con un error (502)']);
  });
  it('nullSi404 vuelve null solo ante un 404 y deja pasar los demás errores', async () => {
    const { ErrorApi, nullSi404 } = await import('./api/cliente');
    expect(nullSi404(new ErrorApi(404, 'x'))).toBeNull();
    expect(() => nullSi404(new ErrorApi(0, 'No se pudo conectar con el servidor'))).toThrow('No se pudo conectar');
  });
  it('consultaOpcional: una respuesta vacía (null de Nest) da null y un error de red sigue siendo error', async () => {
    const { consultaOpcional } = await import('./api/cliente');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })));
    expect(await consultaOpcional('/x')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('red'); }));
    await expect(consultaOpcional('/x')).rejects.toThrow('No se pudo conectar con el servidor');
  });
});
