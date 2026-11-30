import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, inject, input, signal } from '@angular/core';
import { CabeceraAnimadaService } from '../../../core/services/cabecera-animada.service';
import { TamanoCabecera, VarianteCabecera } from '../../../core/motion/cabecera-animada';

/**
 * EC5 — animación junto al saludo de Inicio (grúa, 48 px) y al título de cada pantalla (variante del módulo, 32 px).
 * SVG inline del mock aprobado (mismo que la web); solo transform/opacity. Queda quieta con movimiento reducido
 * (SO o ajuste «Animaciones: reducidas»), con la app en segundo plano (Capacitor `appStateChange`), con la pestaña
 * oculta y fuera de pantalla. Decorativa: `aria-hidden`, sin foco. Se apaga en Ajustes › «Animaciones de cabecera».
 */
@Component({
  selector: 'app-saludo-animado',
  standalone: true,
  templateUrl: './saludo-animado.html',
  styleUrl: './saludo-animado.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-variante]': 'variante()',
    '[class.sa--pausa]': 'pausada()',
    '[style.--sa-tam]': "tamano() + 'px'",
    '[hidden]': '!activa()',
  },
})
export class SaludoAnimado implements OnInit {
  private el = inject(ElementRef<HTMLElement>);
  private destroyRef = inject(DestroyRef);
  private cabecera = inject(CabeceraAnimadaService);

  variante = input<VarianteCabecera>('grua');
  tamano = input<TamanoCabecera>(48);

  private pestanaOculta = signal(typeof document !== 'undefined' && document.hidden);
  private enPantalla = signal(true);
  pausada = () => this.pestanaOculta() || !this.enPantalla() || this.cabecera.enSegundoPlano();
  activa = () => this.cabecera.activa();

  ngOnInit() {
    const vis = () => this.pestanaOculta.set(document.hidden);
    document.addEventListener('visibilitychange', vis);
    this.destroyRef.onDestroy(() => document.removeEventListener('visibilitychange', vis));
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((es) => this.enPantalla.set(es.some((e) => e.isIntersecting)));
      io.observe(this.el.nativeElement);
      this.destroyRef.onDestroy(() => io.disconnect());
    }
  }
}
