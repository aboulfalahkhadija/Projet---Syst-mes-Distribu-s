import { Injectable, inject } from '@angular/core';
import Keycloak from 'keycloak-js';

/** Accès simplifié à l'identité Keycloak (nom, rôles, déconnexion). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private keycloak = inject(Keycloak);

  get authenticated(): boolean {
    return !!this.keycloak.authenticated;
  }

  get username(): string {
    return (this.keycloak.tokenParsed?.['preferred_username'] as string) ?? '';
  }

  get fullName(): string {
    const t = this.keycloak.tokenParsed;
    const name = [t?.['given_name'], t?.['family_name']].filter(Boolean).join(' ');
    return name || this.username;
  }

  hasRole(role: string): boolean {
    return this.keycloak.hasRealmRole(role);
  }

  get isClient(): boolean {
    return this.hasRole('CLIENT');
  }

  get isAdvisor(): boolean {
    return this.hasRole('CONSEILLER');
  }

  login(): void {
    this.keycloak.login();
  }

  logout(): void {
    this.keycloak.logout({ redirectUri: window.location.origin });
  }
}
