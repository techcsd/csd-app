import { describe, expect, it } from 'vitest';
import { decidirProducto, esIdDeChat } from './producto';
import { routes } from '../app.routes';
import { routesChat, aplicarRutasChat } from '../app.routes.chat';

describe('producto (EK3)', () => {
  it('reconoce los applicationId de CSD Chat (prod y dev) y no los de CSD App', () => {
    expect(esIdDeChat('com.constructorasd.csdchat')).toBe(true);
    expect(esIdDeChat('com.constructorasd.csdchat.dev')).toBe(true);
    expect(esIdDeChat('com.constructorasd.csdapp')).toBe(false);
    expect(esIdDeChat('com.constructorasd.csdapp.dev')).toBe(false);
    expect(esIdDeChat(null)).toBe(false);
  });

  it('decide por id nativo, por marca de la PWA o por dominio; por defecto CSD App', () => {
    expect(decidirProducto({ appId: 'com.constructorasd.csdchat' })).toBe('chat');
    expect(decidirProducto({ marca: 'chat' })).toBe('chat');
    expect(decidirProducto({ host: 'chat.sgcconstructorasd.com' })).toBe('chat');
    expect(decidirProducto({ host: 'chat-dev.sgcconstructorasd.com' })).toBe('chat');
    expect(decidirProducto({ host: 'app.sgcconstructorasd.com' })).toBe('csd');
    expect(decidirProducto({ appId: 'com.constructorasd.csdapp', host: 'localhost' })).toBe('csd');
    expect(decidirProducto({})).toBe('csd');
  });
});

describe('rutas de CSD Chat (EK3)', () => {
  const planas = (rs: typeof routesChat): string[] => rs.flatMap((r) => [r.path ?? '', ...planas(r.children ?? [])]);

  it('solo expone mensajería: ni home ni módulos de CSD App', () => {
    const paths = planas(routesChat);
    for (const p of ['chats', 'grupos', 'personas', 'ajustes', 'mensajes/:id', 'auth/login', 'instalar']) expect(paths, p).toContain(p);
    for (const p of ['bitacora', 'transporte', 'inventario', 'compras']) expect(paths.some((x) => x.startsWith(p)), p).toBe(false);
  });

  it('expone /actualizar: el banner de versión nueva y la push navegan ahí (sin ella el comodín los manda a Chats)', () => {
    const r = routesChat.find((x) => x.path === 'actualizar');
    expect(r).toBeTruthy();
    expect(r?.redirectTo).toBeUndefined();
    expect(routesChat.findIndex((x) => x.path === 'actualizar')).toBeLessThan(routesChat.findIndex((x) => x.path === '**'));
  });

  it('home y cualquier ruta desconocida caen en Chats; el comodín va al final', () => {
    expect(routesChat.find((r) => r.path === 'home')?.redirectTo).toBe('chats');
    const ultima = routesChat[routesChat.length - 1];
    expect(ultima.path).toBe('**');
    expect(ultima.redirectTo).toBe('chats');
  });

  it('aplicarRutasChat reemplaza el arreglo de rutas en sitio (provideRouter conserva la referencia)', () => {
    const ref = routes;
    const copia = [...routes];
    aplicarRutasChat();
    expect(routes).toBe(ref);
    expect(routes.length).toBe(routesChat.length);
    routes.splice(0, routes.length, ...copia); // restaurar para otras pruebas
  });
});
