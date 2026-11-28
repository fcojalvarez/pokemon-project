<script setup>
/**
 * Versión instalada, al pie del menú lateral y de Ajustes.
 *
 * La versión sale de package.json (vite.config.js la inyecta), así que al
 * subir versión solo hay que tocarla ahí. El build cambia en cada despliegue;
 * la versión solo cuando se sube a mano. Con los dos se sabe exactamente qué
 * hay instalado.
 *
 * En la app de Android, además, «Buscar actualizaciones»: pregunta a GitHub
 * si hay un APK nuevo y, si lo hay, saca el aviso (UpdatePrompt).
 */
import { ref } from 'vue'
import { esApp } from '../../lib/actualizador'
import { buscarActualizacionApp } from '../../composables/usePwaUpdate'

defineProps({
  tag: { type: String, default: 'p' }
})

const version = import.meta.env.VITE_APP_VERSION
const build = import.meta.env.VITE_APP_BUILD

/** 'idle' | 'buscando' | 'ultima' | 'error' */
const estado = ref('idle')

const buscar = async () => {
  estado.value = 'buscando'
  try {
    estado.value = (await buscarActualizacionApp({ forzar: true })) ? 'idle' : 'ultima'
  } catch {
    estado.value = 'error'
  }
}
</script>

<template>
  <div v-if="esApp && version" class="flex flex-col items-end gap-2">
    <button
      type="button"
      class="boton w-full justify-center"
      :disabled="estado === 'buscando'"
      @click="buscar"
    >
      {{ estado === 'buscando' ? $t('update.checking') : $t('update.check') }}
    </button>
    <p v-if="estado === 'ultima' || estado === 'error'" class="text-mini" role="status">
      {{ estado === 'ultima' ? $t('update.upToDate') : $t('update.checkFailed') }}
    </p>
    <component :is="tag" class="text-mini text-gray-600 dark:text-gray-300">
      v{{ version }}<template v-if="build"> · {{ build }}</template>
    </component>
  </div>
  <component :is="tag" v-else-if="version" class="text-mini text-gray-600 dark:text-gray-300">
    v{{ version }}<template v-if="build"> · {{ build }}</template>
  </component>
</template>
