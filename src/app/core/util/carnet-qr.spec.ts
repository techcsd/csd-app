import { extraerCarnet } from './carnet-qr';

describe('extraerCarnet — EI3 parser del QR del carnet', () => {
  it('URL de verificación de prod', () => {
    expect(extraerCarnet('https://sgcconstructorasd.com/verificar/CSD-000123')).toBe('CSD-000123');
  });
  it('URL de verificación de dev y de la PWA', () => {
    expect(extraerCarnet('https://dev.sgcconstructorasd.com/verificar/CSD-004567')).toBe('CSD-004567');
    expect(extraerCarnet('https://app.sgcconstructorasd.com/verificar/CSD-000009/')).toBe('CSD-000009');
  });
  it('EJ5-H — acepta la dirección vieja sgc-ashen.vercel.app (carnets ya impresos)', () => {
    expect(extraerCarnet('https://sgc-ashen.vercel.app/verificar/CSD-000009')).toBe('CSD-000009');
    expect(extraerCarnet('https://sgc-ashen.vercel.app.evil.com/verificar/CSD-000009')).toBeNull();
  });
  it('número suelto, con o sin prefijo, en cualquier caja', () => {
    expect(extraerCarnet('CSD-000123')).toBe('CSD-000123');
    expect(extraerCarnet('csd-123')).toBe('CSD-000123');
    expect(extraerCarnet('  123 ')).toBe('CSD-000123');
  });
  it('rechaza orígenes ajenos (un QR de otro sitio no es un carnet)', () => {
    expect(extraerCarnet('https://evil.example.com/verificar/CSD-000123')).toBeNull();
    expect(extraerCarnet('https://sgcconstructorasd.com.evil.com/verificar/CSD-000123')).toBeNull();
  });
  it('rechaza rutas y textos que no son carnets', () => {
    expect(extraerCarnet('https://sgcconstructorasd.com/d/abc.def.ghi')).toBeNull();
    expect(extraerCarnet('https://sgcconstructorasd.com/verificar/otra-cosa')).toBeNull();
    expect(extraerCarnet('hola')).toBeNull();
    expect(extraerCarnet('')).toBeNull();
    expect(extraerCarnet(null)).toBeNull();
  });
});
