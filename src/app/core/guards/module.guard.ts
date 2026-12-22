import { inject, Injector } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserContextService } from '../services/user-context.service';
import { pinGuard } from './pin.guard';

/** Gates a route by an SGC module key (roles.modulos) — same as SGC web. */
export const moduleGuard = (modulo: string): CanActivateFn => {
  return () => {
    const ctx = inject(UserContextService);
    const router = inject(Router);
    return ctx.hasModulo(modulo) ? true : router.createUrlTree(['/403']);
  };
};

/**
 * EB F5 — gate de ruta por `esTecnologia()` (espejo de `sgc.es_tecnologia()`, POR ROL). Antes la
 * pantalla de agentes solo se redirigía a sí misma en el constructor; ahora el router ni la carga.
 * El gate real sigue siendo la RLS del servidor (tareas del Ingeniero: solo admin).
 */
export const tecnologiaGuard: CanActivateFn = () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  return ctx.esTecnologia() ? true : router.createUrlTree(['/403']);
};

/** AY11 — gate por CUALQUIERA de varios módulos (ej. crear-ruta = flota O ingeniería:
 *  el referente de movimiento planifica sin tener el módulo flota completo). */
export const moduleAnyGuard = (modulos: string[]): CanActivateFn => {
  return () => {
    const ctx = inject(UserContextService);
    const router = inject(Router);
    return modulos.some((m) => ctx.hasModulo(m)) ? true : router.createUrlTree(['/403']);
  };
};

/** AV2 — gate por CUALQUIERA de varios roles (roles.codigo). Usado por
 *  "Mi rendimiento": solo Chofer y Jefe de flota participan del incentivo. */
export const roleAnyGuard = (codigos: string[]): CanActivateFn => {
  return () => {
    const ctx = inject(UserContextService);
    const router = inject(Router);
    return codigos.some((c) => ctx.hasRol(c)) ? true : router.createUrlTree(['/403']);
  };
};

/**
 * AG12 — gates a route by an `modulo.submodulo` key at the given level (mirror of
 * `puede_ver/operar_submodulo`). Needed for `obra.*` because the `capataz` role has
 * NO top-level module, only submodule `permisos`. Falls back to the module gate.
 */
export const submoduleGuard = (clave: string, nivel: 'ver' | 'operar' = 'ver'): CanActivateFn => {
  return () => {
    const ctx = inject(UserContextService);
    const router = inject(Router);
    const ok = nivel === 'operar' ? ctx.puedeOperarSubmodulo(clave) : ctx.puedeVerSubmodulo(clave);
    return ok ? true : router.createUrlTree(['/403']);
  };
};

/**
 * DA-16/A0 — gate por módulo completo O un permiso granular de submódulo (mismo
 * hallazgo+fix que el padre hizo en la web, CZ4 F3: `moduleGuard('tecnologia')` a
 * secas bloqueaba al Subadministrador — tiene el permiso granular
 * `tecnologia.inventario`, NO el módulo completo). `/tecnologia-inventario*` usa
 * este guard en vez de `moduleGuard('tecnologia')` para que el Subadministrador
 * entre igual que en la web; `puedeVerSubmodulo` ya cubre el atajo admin/módulo.
 */
export const moduleOrSubmoduleGuard = (modulo: string, clave: string, nivel: 'ver' | 'operar' = 'ver'): CanActivateFn => {
  return () => {
    const ctx = inject(UserContextService);
    const router = inject(Router);
    const ok = ctx.hasModulo(modulo) || (nivel === 'operar' ? ctx.puedeOperarSubmodulo(clave) : ctx.puedeVerSubmodulo(clave));
    return ok ? true : router.createUrlTree(['/403']);
  };
};

/** CSD-importar — gate por rol "flota elevado" (mirror de `UserContextService.esFlotaElevado`,
 *  que a su vez espeja `sgc.es_flota_elevado()`). NUNCA duplicar la lista de roles aquí. */
export const flotaElevadoGuard: CanActivateFn = () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  return ctx.esFlotaElevado() ? true : router.createUrlTree(['/403']);
};

/**
 * CW6/CW7 — un chofer_privado restringido (sin transportista ni flota-elevado) NO
 * usa conduces/rutas de EMPRESA (solo su propio vehículo/combustible/inspección):
 * bloquea el deep-link directo a estas pantallas (antes el moduleGuard('flota')
 * lo dejaba pasar porque SÍ tiene el módulo flota) con el mensaje fijo D6, en vez
 * de dejarlo entrar a un formulario que el servidor rechazará sin explicación.
 */
export const noConducesPrivadoGuard: CanActivateFn = () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  return ctx.esChoferPrivadoRestringido()
    ? router.createUrlTree(['/403'], { queryParams: { motivo: 'chofer-privado' } })
    : true;
};

/** Obra module gate: visible to anyone with the `obra` module OR any `obra.*` permiso. */
export const obraGuard: CanActivateFn = () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  return ctx.puedeVerObra() ? true : router.createUrlTree(['/403']);
};

/**
 * AY4c — gestión de proyectos (crear/editar la obra). El Ingeniero de Oficina VE la
 * ficha + costos (submoduleGuard proyectos.obras) pero NO gestiona → este guard lo
 * bloquea de /nuevo y /:id/editar. Espejo de `sgc.puede_gestionar_proyectos()`.
 */
export const proyectosGestionGuard: CanActivateFn = () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  return ctx.puedeGestionarProyectos() ? true : router.createUrlTree(['/403']);
};

/**
 * EM10 — gate de /alquiler: el módulo `alquiler` (gestores, externos) O ser operador/supervisor de algún contrato
 * (choferes nuestros asignados, que no tienen el módulo). Lo segundo se confirma por dato con `alquiler_mis_contratos`.
 */
export const alquilerGuard: CanActivateFn = async () => {
  const ctx = inject(UserContextService);
  const router = inject(Router);
  if (ctx.hasModulo('alquiler') || ctx.esAdmin() || ctx.alquilerAsignado()) return true;
  // import dinámico: el servicio (y sus handlers de outbox) no entra al bundle inicial.
  const injector = inject(Injector);
  const { AlquilerService } = await import('../services/alquiler.service');
  await injector.get(AlquilerService).refrescarTarjeta();
  return ctx.alquilerAsignado() ? true : router.createUrlTree(['/403']);
};

/**
 * EM10 — en las rutas de /alquiler: la persona EXTERNA entra sin PIN local (su rol es solo ese módulo); nuestro
 * personal y choferes pasan por el PIN como en el resto de la app.
 */
export const alquilerPinGuard: CanActivateFn = (route, state) =>
  inject(UserContextService).esAlquilerExterno() ? true : pinGuard(route, state);
