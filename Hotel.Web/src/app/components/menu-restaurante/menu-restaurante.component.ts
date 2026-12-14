import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import { montoValido } from '../../modelo/finanzas';
import { ICategoriaPlatillo, IPlatillo } from '../../modelo/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { RutaImagenPipe } from '../../pipes/ruta-imagen.pipe';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const PRECIO_MAXIMO = 99999999.99;
// igual que en la api
export const IMAGEN_MAXIMA = 2 * 1024 * 1024;
const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'];

function precioConDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || montoValido(control.value) ? null : { decimales: true };
}

function entero(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

type AccionEstado =
  | { tipo: 'platillo'; platillo: IPlatillo; activar: boolean }
  | { tipo: 'categoria'; categoria: ICategoriaPlatillo; activar: boolean };

@Component({
  selector: 'app-menu-restaurante',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe, RutaImagenPipe],
  templateUrl: './menu-restaurante.component.html',
  styleUrls: ['../compartido/pantalla.css', './menu-restaurante.component.css']
})
export class MenuRestauranteComponent implements OnInit {
  private readonly servicio = inject(RestauranteService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly precioMaximo = PRECIO_MAXIMO;
  readonly filtro = this.constructorFormulario.nonNullable.control('');

  readonly formulario = this.constructorFormulario.group({
    nombre: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]),
    categoriaId: this.constructorFormulario.control<number | null>(null, Validators.required),
    precio: this.constructorFormulario.control<number | null>(null, [
      Validators.required, Validators.min(0.01), Validators.max(PRECIO_MAXIMO), precioConDecimales
    ]),
    tiempoPreparacion: this.constructorFormulario.control<number | null>(10, [Validators.required, Validators.min(0), Validators.max(600), entero]),
    descripcion: this.constructorFormulario.nonNullable.control('', Validators.maxLength(300)),
    imagenUrl: this.constructorFormulario.nonNullable.control('', Validators.maxLength(300)),
    esBebida: this.constructorFormulario.nonNullable.control(false),
    disponible: this.constructorFormulario.nonNullable.control(true)
  });

  readonly formularioCategoria = this.constructorFormulario.nonNullable.group({
    nombre: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)]]
  });

  categorias: ICategoriaPlatillo[] = [];
  platillos: IPlatillo[] = [];
  filtroCategoria: number | null = null;
  soloActivos = true;

  seleccionado: IPlatillo | null = null;
  editorAbierto = false;
  categoriaEditada: ICategoriaPlatillo | null = null;
  editorCategoriaAbierto = false;
  accion: AccionEstado | null = null;
  archivoImagen: File | null = null;
  vistaPrevia: string | null = null;
  errorImagen = '';

  cargando = false;
  guardando = false;
  cambiandoId: number | null = null;
  errorLista = '';
  error = '';
  mensaje = '';

  get categoriasActivas(): ICategoriaPlatillo[] {
    return this.categorias.filter(categoria => categoria.activo);
  }

  get filtrados(): IPlatillo[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.platillos
      .filter(platillo => !this.soloActivos || platillo.activo)
      .filter(platillo => this.filtroCategoria === null || platillo.categoriaId === this.filtroCategoria)
      .filter(platillo => !texto || platillo.nombre.toLowerCase().includes(texto)
        || (platillo.descripcion ?? '').toLowerCase().includes(texto))
      .sort((a, b) => this.nombreCategoria(a.categoriaId).localeCompare(this.nombreCategoria(b.categoriaId))
        || a.nombre.localeCompare(b.nombre));
  }

  get imagenActual(): string | null {
    return this.vistaPrevia ?? (this.formulario.controls.imagenUrl.value.trim() || null);
  }

  get totalVisibles(): number {
    return this.platillos.filter(platillo => !this.soloActivos || platillo.activo).length;
  }

  get agotados(): number {
    return this.platillos.filter(platillo => platillo.activo && !platillo.disponible).length;
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    forkJoin({ categorias: this.servicio.listarCategorias(), platillos: this.servicio.listarPlatillos() }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ categorias, platillos }) => {
        this.categorias = categorias;
        this.platillos = platillos;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudo consultar el menú.')
    });
  }

  contarPlatillos(categoriaId: number): number {
    return this.platillos.filter(platillo => platillo.categoriaId === categoriaId && (!this.soloActivos || platillo.activo)).length;
  }

  nombreCategoria(id: number): string {
    return this.categorias.find(categoria => categoria.id === id)?.nombre ?? `Categoría #${id}`;
  }

  categoriaActiva(id: number): boolean {
    return this.categorias.find(categoria => categoria.id === id)?.activo ?? false;
  }

  filtrarCategoria(id: number | null): void {
    this.filtroCategoria = id;
  }

  nuevoPlatillo(): void {
    this.limpiarMensajes();
    this.seleccionado = null;
    this.editorAbierto = true;
    this.limpiarImagen();
    this.formulario.reset({
      nombre: '', categoriaId: this.filtroCategoria ?? this.categoriasActivas[0]?.id ?? null, precio: null,
      tiempoPreparacion: 10, descripcion: '', imagenUrl: '', esBebida: false, disponible: true
    });
    this.enfocar('platillo-editor-titulo');
  }

  editar(platillo: IPlatillo): void {
    this.limpiarMensajes();
    this.seleccionado = platillo;
    this.editorAbierto = true;
    this.limpiarImagen();
    this.formulario.reset({
      nombre: platillo.nombre, categoriaId: platillo.categoriaId, precio: platillo.precio,
      tiempoPreparacion: platillo.tiempoPreparacion, descripcion: platillo.descripcion ?? '',
      imagenUrl: platillo.imagenUrl ?? '', esBebida: platillo.esBebida, disponible: platillo.disponible
    });
    this.enfocar('platillo-editor-titulo');
  }

  // showModal deja el formulario encima de todo y atrapa el foco mientras está abierto
  @ViewChild('ventana') set ventana(ref: ElementRef<HTMLDialogElement> | undefined) {
    if (ref && !ref.nativeElement.open) {
      ref.nativeElement.showModal();
    }
  }

  cerrarEditor(): void {
    if (!this.guardando) {
      this.editorAbierto = false;
      this.seleccionado = null;
      this.limpiarImagen();
    }
  }

  elegirImagen(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    this.errorImagen = '';
    if (!archivo) {
      return;
    }
    if (!TIPOS_IMAGEN.includes(archivo.type) || archivo.size > IMAGEN_MAXIMA) {
      this.errorImagen = 'Elija una imagen JPG, PNG o WebP de hasta 2 MB.';
      entrada.value = '';
      return;
    }
    this.limpiarImagen();
    this.archivoImagen = archivo;
    this.vistaPrevia = URL.createObjectURL(archivo);
    this.formulario.controls.imagenUrl.setValue('');
  }

  quitarImagen(entrada?: HTMLInputElement): void {
    this.limpiarImagen();
    this.formulario.controls.imagenUrl.setValue('');
    if (entrada) {
      entrada.value = '';
    }
  }

  // la vista previa ocupa memoria del navegador hasta que se libera
  private limpiarImagen(): void {
    if (this.vistaPrevia) {
      URL.revokeObjectURL(this.vistaPrevia);
    }
    this.vistaPrevia = null;
    this.archivoImagen = null;
    this.errorImagen = '';
  }

  campoInvalido(campo: keyof typeof this.formulario.controls): boolean {
    const control = this.formulario.controls[campo];
    return control.touched && control.invalid;
  }

  guardar(): void {
    if (this.guardando) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.limpiarMensajes();
    if (this.formulario.invalid) {
      this.error = 'Revise los datos del platillo.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const anterior = this.seleccionado;
    const archivo = this.archivoImagen;
    const platillo: IPlatillo = {
      id: anterior?.id ?? 0,
      categoriaId: valores.categoriaId ?? 0,
      nombre: valores.nombre.trim(),
      descripcion: valores.descripcion.trim() || null,
      precio: valores.precio ?? 0,
      imagenUrl: valores.imagenUrl.trim() || null,
      tiempoPreparacion: valores.tiempoPreparacion ?? 0,
      esBebida: valores.esBebida,
      disponible: valores.disponible,
      activo: anterior?.activo ?? true
    };
    this.guardando = true;
    // la imagen se sube hasta guardar, así no quedan archivos sueltos si se cancela
    (archivo ? this.servicio.subirImagenPlatillo(archivo) : of(platillo.imagenUrl)).pipe(
      switchMap(imagenUrl => {
        const datos = { ...platillo, imagenUrl };
        return anterior ? this.servicio.modificarPlatillo(datos) : this.servicio.crearPlatillo(datos);
      }),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: guardado => {
        this.reemplazarPlatillo(guardado);
        this.mensaje = anterior ? `Se guardaron los cambios de «${guardado.nombre}».` : `Se agregó «${guardado.nombre}» al menú.`;
        this.editorAbierto = false;
        this.seleccionado = null;
        this.limpiarImagen();
      },
      error: error => this.error = this.mensajeGuardado(error, 'No se pudo guardar el platillo.',
        'Ya existe un platillo con ese nombre.')
    });
  }

  cambiarDisponible(platillo: IPlatillo): void {
    if (this.cambiandoId !== null || this.guardando) {
      return;
    }
    this.limpiarMensajes();
    this.cambiandoId = platillo.id;
    this.servicio.modificarPlatillo({ ...platillo, disponible: !platillo.disponible }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cambiandoId = null)
    ).subscribe({
      next: guardado => {
        this.reemplazarPlatillo(guardado);
        this.mensaje = guardado.disponible
          ? `«${guardado.nombre}» volvió a estar disponible.`
          : `«${guardado.nombre}» quedó agotado: no se puede pedir hasta marcarlo disponible.`;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo cambiar la disponibilidad.')
    });
  }

  nuevaCategoria(): void {
    this.limpiarMensajes();
    this.categoriaEditada = null;
    this.editorCategoriaAbierto = true;
    this.formularioCategoria.reset({ nombre: '' });
    this.enfocar('categoria-nombre');
  }

  editarCategoria(categoria: ICategoriaPlatillo): void {
    this.limpiarMensajes();
    this.categoriaEditada = categoria;
    this.editorCategoriaAbierto = true;
    this.formularioCategoria.reset({ nombre: categoria.nombre });
    this.enfocar('categoria-nombre');
  }

  cerrarEditorCategoria(): void {
    if (!this.guardando) {
      this.editorCategoriaAbierto = false;
      this.categoriaEditada = null;
    }
  }

  get categoriaInvalida(): boolean {
    const campo = this.formularioCategoria.controls.nombre;
    return campo.touched && campo.invalid;
  }

  guardarCategoria(): void {
    if (this.guardando) {
      return;
    }
    this.formularioCategoria.markAllAsTouched();
    this.limpiarMensajes();
    if (this.formularioCategoria.invalid) {
      return;
    }
    const nombre = this.formularioCategoria.controls.nombre.value.trim();
    const anterior = this.categoriaEditada;
    this.guardando = true;
    (anterior ? this.servicio.modificarCategoria({ ...anterior, nombre }) : this.servicio.crearCategoria(nombre)).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: guardada => {
        this.reemplazarCategoria(guardada);
        this.mensaje = anterior ? `La categoría ahora se llama «${guardada.nombre}».` : `Se creó la categoría «${guardada.nombre}».`;
        this.editorCategoriaAbierto = false;
        this.categoriaEditada = null;
      },
      error: error => this.error = this.mensajeGuardado(error, 'No se pudo guardar la categoría.',
        'Ya existe una categoría con ese nombre.')
    });
  }

  prepararPlatillo(platillo: IPlatillo): void {
    this.limpiarMensajes();
    this.accion = { tipo: 'platillo', platillo, activar: !platillo.activo };
  }

  prepararCategoria(categoria: ICategoriaPlatillo): void {
    this.limpiarMensajes();
    this.accion = { tipo: 'categoria', categoria, activar: !categoria.activo };
  }

  get nombreAccion(): string {
    if (!this.accion) {
      return '';
    }
    return this.accion.tipo === 'platillo' ? this.accion.platillo.nombre : this.accion.categoria.nombre;
  }

  confirmarAccion(): void {
    const accion = this.accion;
    if (!accion || this.guardando) {
      return;
    }
    this.guardando = true;
    this.limpiarMensajes();
    const verbo = accion.activar ? 'reactivó' : 'desactivó';
    if (accion.tipo === 'platillo') {
      this.servicio.modificarPlatillo({ ...accion.platillo, activo: accion.activar }).pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => this.guardando = false)
      ).subscribe({
        next: guardado => {
          this.reemplazarPlatillo(guardado);
          this.accion = null;
          this.mensaje = `Se ${verbo} «${guardado.nombre}».`;
        },
        error: error => this.error = this.mensajeGuardado(error, 'No se pudo cambiar el estado del platillo.',
          'Ya existe un platillo con ese nombre.')
      });
      return;
    }
    this.servicio.modificarCategoria({ ...accion.categoria, activo: accion.activar }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: guardada => {
        this.reemplazarCategoria(guardada);
        this.accion = null;
        this.mensaje = `Se ${verbo} la categoría «${guardada.nombre}».`;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo cambiar el estado de la categoría.')
    });
  }

  private reemplazarPlatillo(platillo: IPlatillo): void {
    const existe = this.platillos.some(fila => fila.id === platillo.id);
    this.platillos = existe
      ? this.platillos.map(fila => fila.id === platillo.id ? platillo : fila)
      : [...this.platillos, platillo];
  }

  private reemplazarCategoria(categoria: ICategoriaPlatillo): void {
    const existe = this.categorias.some(fila => fila.id === categoria.id);
    this.categorias = (existe
      ? this.categorias.map(fila => fila.id === categoria.id ? categoria : fila)
      : [...this.categorias, categoria]).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  private mensajeGuardado(error: unknown, alternativa: string, duplicado: string): string {
    return (error as { status?: number } | null)?.status === 409 ? duplicado : mensajeErrorApi(error, alternativa);
  }

  private limpiarMensajes(): void {
    this.error = '';
    this.mensaje = '';
  }

  private enfocar(id: string): void {
    setTimeout(() => {
      const elemento = document.getElementById(id);
      elemento?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (elemento instanceof HTMLInputElement) {
        elemento.focus();
      }
    });
  }
}
