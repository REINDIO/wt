<script setup lang="ts">
import MediaTag from './MediaTag.vue'
import type { MediaItem } from '../types/wantoo.ts'

withDefaults(
  defineProps<{
    items?: MediaItem[]
    creditItems?: MediaItem[] | null
    inBubble?: boolean
  }>(),
  {
    items: () => [],
    creditItems: null,
    inBubble: false,
  },
)
</script>

<template>
  <div
    v-if="items?.length"
    class="my-3 grid gap-3"
    :class="inBubble ? 'w-[min(260px,100%)] min-w-[90px] sm:min-w-[120px] whitespace-normal' : ''"
  >
    <figure v-for="(item, idx) in items" :key="item.id || item.src || idx" class="m-0 min-w-0">
      <MediaTag
        :media="item"
        :media-class="
          inBubble
            ? 'block w-full max-h-[260px] object-contain rounded-[9px] bg-[#eeeeee]'
            : 'block w-full max-h-[600px] object-contain rounded-[9px] bg-[#eeeeee]'
        "
      />
    </figure>
  </div>
</template>
