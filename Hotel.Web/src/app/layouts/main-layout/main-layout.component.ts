import { AvisosComponent } from '../../components/avisos/avisos.component';
import { Component, ElementRef, HostListener, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ChevronDown, House, LogOut, LucideAngularModule, Menu, X } from 'lucide-angular';
import { filter, finalize, map } from 'rxjs';
import { iconoGrupo } from '../../modelo/iconos';
import { IOpcionMenu, MENU_PRINCIPAL, opcionVisible } from '../../modelo/menu';
import { AutenticacionService } from '../../services/autenticacion.service';

interface IGrupoMenu {
  nombre: string;
  opciones: IOpcionMenu[];
}

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [AvisosComponent, RouterLink, RouterLinkActive, RouterOutlet, LucideAngularModule],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.css'
})
export class MainLayoutComponent {
  readonly autenticacion = inject(AutenticacionService);
  private readonly router = inject(Router);
  private readonly elemento = inject(ElementRef<HTMLElement>);

  readonly iconoInicio = House;
  readonly iconoDesplegar = ChevronDown;
  readonly iconoSalir = LogOut;
  readonly iconoMenu = Menu;
  readonly iconoCerrar = X;
  readonly iconoGrupo = iconoGrupo;

  private readonly urlActual = toSignal(
    this.router.events.pipe(
      filter(evento => evento instanceof NavigationEnd),
      map(evento => evento.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  readonly grupos = computed<IGrupoMenu[]>(() => {
    const permitidas = MENU_PRINCIPAL.filter(opcion => opcionVisible(opcion, this.autenticacion));
    const nombres = [...new Set(permitidas.map(opcion => opcion.grupo))];
    return nombres.map(nombre => ({
      nombre,
      opciones: permitidas.filter(opcion => opcion.grupo === nombre)
    }));
  });

  readonly grupoActivo = computed(() => {
    const ruta = this.urlActual().split(/[?#]/)[0].replace(/^\/modulos\//, '');
    return this.grupos().find(grupo => grupo.opciones.some(opcion => opcion.ruta === ruta))?.nombre ?? null;
  });

  menuMovilAbierto = false;
  grupoAbierto: string | null = null;
  cerrandoSesion = false;

  constructor() {
    // al navegar se cierran los menús
    this.router.events.pipe(
      filter(evento => evento instanceof NavigationEnd),
      takeUntilDestroyed()
    ).subscribe(() => this.cerrarMenus());
  }

  alternarGrupo(nombre: string): void {
    this.grupoAbierto = this.grupoAbierto === nombre ? null : nombre;
  }

  alternarMenuMovil(): void {
    this.menuMovilAbierto = !this.menuMovilAbierto;
    this.grupoAbierto = null;
  }

  cerrarMenus(): void {
    this.menuMovilAbierto = false;
    this.grupoAbierto = null;
  }

  @HostListener('document:click', ['$event'])
  cerrarAlHacerClicFuera(evento: MouseEvent): void {
    const navegacion = this.elemento.nativeElement.querySelector('.main-nav');
    if (this.grupoAbierto && navegacion && !navegacion.contains(evento.target as Node)) {
      this.grupoAbierto = null;
    }
  }

  @HostListener('document:keydown.escape')
  cerrarConEscape(): void {
    this.cerrarMenus();
  }

  cerrarSesion(): void {
    if (this.cerrandoSesion) {
      return;
    }

    this.cerrandoSesion = true;

    this.autenticacion.cerrarSesion()
      .pipe(finalize(() => this.cerrandoSesion = false))
      .subscribe({
        next: () => void this.router.navigateByUrl('/login'),
        error: () => void this.router.navigateByUrl('/login')
      });
  }
}
