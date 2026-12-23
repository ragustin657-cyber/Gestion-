import { validarNota } from './liquidaciones.service';

describe('nota de intereses: el 400 interno dice qué campo falla (E135)', () => {
  it('el mensaje va en castellano con la ruta del campo, y los campos completos', () => {
    let e: any;
    try { validarNota({ renglones: [{ cantidad: 'x' }] }); } catch (x) { e = x; }
    expect(e?.getStatus?.()).toBe(400);
    const r = e.getResponse();
    expect(r.message).toMatch(/^[a-zA-Z.0-9]+: /);
    expect(r.message).not.toMatch(/Expected|Required|Invalid/);
    expect(Object.keys(r.campos).length).toBeGreaterThan(0);
  });
});
