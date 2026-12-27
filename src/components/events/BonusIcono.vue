<script setup>
/**
 * El icono de un bonus de evento en su círculo: el del juego cuando la app lo
 * tiene en color (los inciensos), una silueta pintada del color del texto
 * (caramelo, cebo, huevo, incursión…) o un signo (✦ shiny, ✧ polvo, PX).
 * Lo usan el bloque de bonus del detalle y las tarjetas de la lista, donde
 * hace de viñeta.
 */
import { computed } from 'vue'
import IconoMascara from '../base/IconoMascara.vue'
import { iconoDeBonus } from '../../utils/iconoBonus'
import iconoCaramelo from '../../assets/icons/candy_icon.png'
import iconoCarameloXl from '../../assets/icons/candy_xl.png'
import iconoCebo from '../../assets/icons/lure_icon.png'
import iconoIncienso from '../../assets/icons/incense_icon.png'
import iconoInciensoEvento from '../../assets/icons/incense_event.png'
import iconoInciensoDiario from '../../assets/icons/incense_daily.png'
import iconoHuevo from '../../assets/icons/egg.png'
import iconoIntercambio from '../../assets/icons/ic_trade_ball.png'
import iconoIncursion from '../../assets/icons/raid.png'
import iconoMision from '../../assets/icons/research.png'
import iconoCompanero from '../../assets/icons/walkWithYourBuddy.png'

const props = defineProps({
  /** El texto del bonus: de él sale el icono. */
  texto: { type: String, required: true },
  /** Clases del círculo (tamaño y fondo). */
  circulo: { type: String, default: 'w-7 h-7 bg-gray-150 dark:bg-gray-700' },
  /** Clases de la imagen. */
  imagen: { type: String, default: 'w-5 h-5' },
  /** Para el destacado: el signo en ámbar y más grande. */
  destacado: Boolean,
  /** El icono a la fuerza, sin mirar el texto (lo que trae un evento). */
  clave: { type: String, default: null }
})

const IMAGENES = {
  incense: iconoIncienso,
  incenseEvent: iconoInciensoEvento,
  incenseDaily: iconoInciensoDiario
}
// Las que son una silueta blanca: como imagen no se veían sobre el círculo
// claro (el bonus de los huevos salía con un círculo vacío).
const MASCARAS = {
  candy: iconoCaramelo,
  candyXl: iconoCarameloXl,
  lure: iconoCebo,
  egg: iconoHuevo,
  trade: iconoIntercambio,
  raid: iconoIncursion,
  research: iconoMision,
  buddy: iconoCompanero
}
const SIGNOS = { shiny: '✦', stardust: '✧', xp: 'PX' }

const icono = computed(() => props.clave ?? iconoDeBonus(props.texto))

/**
 * Sin icono que encaje, no se pinta nada: solo el hueco, para que el texto
 * quede alineado con los demás. Antes salía un círculo con un punto, y en
 * algunos eventos era la mitad de la lista.
 */
const sinIcono = computed(() => !props.destacado && !icono.value)
const hueco = computed(() =>
  props.circulo
    .split(/\s+/)
    .filter((clase) => !/(^|:)bg-/.test(clase))
    .join(' ')
)
</script>

<template>
  <span v-if="sinIcono" class="shrink-0" :class="hueco" aria-hidden="true"></span>
  <span
    v-else
    class="shrink-0 rounded-full flex items-center justify-center"
    :class="circulo"
    aria-hidden="true"
  >
    <img
      v-if="IMAGENES[icono]"
      :src="IMAGENES[icono]"
      alt=""
      class="object-contain"
      :class="imagen"
    />
    <!-- Apariciones salvajes: una mata de hierba, que es donde salen en el juego. -->
    <svg
      v-else-if="icono === 'wild'"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      class="text-gray-700 dark:text-gray-200"
      :class="imagen"
    >
      <path d="M4 20c1-5 2-8 4-11M9 20c0-5 .5-9 3-14M15 20c0-4 1-7 3-10M20 20c-.5-3-1-5-3-7" />
      <path d="M2 20h20" />
    </svg>
    <icono-mascara
      v-else-if="MASCARAS[icono]"
      :src="MASCARAS[icono]"
      class="text-gray-700 dark:text-gray-200"
      :class="imagen"
    />
    <span
      v-else
      class="font-bold"
      :class="
        destacado || icono === 'shiny'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-gray-700 dark:text-gray-200'
      "
      >{{ SIGNOS[icono] ?? '✦' }}</span
    >
  </span>
</template>
