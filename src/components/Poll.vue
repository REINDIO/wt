<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore.js'
const props = defineProps({ task: Object })
const s = useAppStore()
const p = computed(() => props.task.poll)
</script>
<template>
  <section v-if="p" class="wt-panel">
    <strong>{{ p.end ? '調整任務結束時間至 ' + p.end : '提出任務結束' }}</strong>
    <template v-if="p.open">
      <p>匿名投票 · 已投 {{ Object.keys(p.votes).length }} / {{ p.size }} 人</p>
      <p class="text-xs text-stone-500">
        截止於 {{ new Date(p.expires).toLocaleString() }}，截止前可改票。需
        {{ Math.floor(p.size / 2) + 1 }} 票同意。
      </p>
      <div v-if="p.eligible" class="wt-row mt-2">
        <button
          v-for="v in [true, false]"
          :key="String(v)"
          class="wt"
          :aria-pressed="p.votes.me === v"
          @click="s.vote(task, 'me', v)"
        >
          {{ v ? '同意' : '不同意' }}
        </button>
      </div>
      <p v-else>你不在本次投票名單中</p>
    </template>
    <p v-else>{{ p.result }}</p>
  </section>
</template>
