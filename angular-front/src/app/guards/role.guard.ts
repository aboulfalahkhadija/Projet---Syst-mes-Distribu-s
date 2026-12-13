import { ActivatedRouteSnapshot, CanActivateFn, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { inject } from '@angular/core';
import { AuthGuardData, createAuthGuard } from 'keycloak-angular';

/**
 * Garde de route basée sur les rôles Keycloak (data.roles).
 * Côté client uniquement pour l'ergonomie : les droits sont appliqués par les API (Spring Security).
 */
const isAccessAllowed = async (
  route: ActivatedRouteSnapshot,
  _state: RouterStateSnapshot,
  authData: AuthGuardData
): Promise<boolean | UrlTree> => {
  const { authenticated, grantedRoles } = authData;
  if (!authenticated) return false;
  const required: string[] = route.data['roles'] ?? [];
  const ok = required.length === 0 || required.some((r) => grantedRoles.realmRoles.includes(r));
  return ok ? true : inject(Router).parseUrl('/home');
};

export const roleGuard = createAuthGuard<CanActivateFn>(isAccessAllowed);
