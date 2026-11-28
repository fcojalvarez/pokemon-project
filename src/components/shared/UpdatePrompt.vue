<script setup>
/**
 * Aviso de versión nueva: «Actualizar» la pone ya (recarga la página).
 * Cerrarlo con la ✕, con Escape o pulsando fuera lo calla 24 horas; sin botón
 * de «Más tarde», que hacía lo mismo que la ✕. La lógica está en usePwaUpdate.
 *
 * En la app de Android, «Actualizar» baja el APK (con su barra) y abre el
 * instalador. Si la descarga falla, sale el motivo y un enlace para bajarlo
 * desde el navegador.
 */
import { computed } from 'vue'
import BaseModal from '../base/BaseModal.vue'
import {
  actualizarAhora,
  aplazarAviso,
  avisoVisible,
  descarga,
  enlaceDescarga,
  errorDescarga,
  versionNueva
} from '../../composables/usePwaUpdate'

const bajando = computed(() => descarga.value !== null)
const porcentaje = computed(() => Math.round((descarga.value ?? 0) * 100))

/** Mientras baja, cerrar no la para: el aviso se queda hasta que acabe. */
const cerrar = () => {
  if (!bajando.value) aplazarAviso()
}
</script>

<template>
  <base-modal
    :open="avisoVisible"
    :title="$t('update.title')"
    size="sm:max-w-sm"
    @close="cerrar"
  >
    <div class="p-4 flex flex-col gap-4">
      <p class="text-xs">
        {{ versionNueva ? $t('update.textVersion', { version: versionNueva }) : $t('update.text') }}
      </p>

      <div v-if="bajando" class="flex flex-col gap-2" role="status">
        <div
          class="h-2 rounded-full bg-gray-200 dark:bg-gray-600 overflow-hidden"
          role="progressbar"
          :aria-valuenow="porcentaje"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="$t('update.downloading')"
        >
          <div class="h-full bg-blue-600 dark:bg-blue-400 transition-[width]" :style="{ width: `${porcentaje}%` }" />
        </div>
        <p class="text-mini text-gray-600 dark:text-gray-300">
          {{ porcentaje < 100 ? $t('update.downloadingPct', { pct: porcentaje }) : $t('update.installing') }}
        </p>
      </div>

      <div v-else-if="errorDescarga" class="flex flex-col gap-1" role="alert">
        <p class="text-xs text-red-700 dark:text-red-300">{{ $t('update.failed', { error: errorDescarga }) }}</p>
        <a
          v-if="enlaceDescarga"
          :href="enlaceDescarga"
          target="_blank"
          rel="noopener"
          class="text-xs underline"
        >{{ $t('update.browser') }}</a>
      </div>

      <div class="flex sm:justify-end">
        <button
          type="button"
          class="w-full sm:w-auto boton boton-principal"
          :disabled="bajando"
          @click="actualizarAhora"
        >
          {{ errorDescarga ? $t('update.retry') : $t('update.now') }}
        </button>
      </div>
    </div>
  </base-modal>
</template>
