<script setup>
import { ref } from 'vue'
import { useAppStore } from '../stores/appStore.js'
const s = useAppStore(),
  r = s.range,
  mode = ref(r.from ? (r.to ? '自訂區間' : '自訂日期') : '不限日期')
function choose() {
  const d = new Date()
  function day(offset) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset)
    return [
      x.getFullYear(),
      String(x.getMonth() + 1).padStart(2, '0'),
      String(x.getDate()).padStart(2, '0'),
    ].join('-')
  }
  const sat = 6 - (d.getDay() || 7)
  r.from = { 今天: day(0), 明天: day(1), 本週末: day(sat) }[mode.value] || ''
  r.to = mode.value === '本週末' ? day(sat + 1) : ''
  s.cardIndex.value = 0
}
</script>
<template>
  <div class="wt-row text-xs py-1">
    <select
      aria-label="報名日期"
      v-model="mode"
      @change="choose"
      class="rounded-lg border border-gray-200 p-1"
    >
      <option v-for="v in ['不限日期', '今天', '明天', '本週末', '自訂日期', '自訂區間']" :key="v">
        {{ v }}
      </option>
    </select>
    <template v-if="mode.startsWith('自訂')">
      <input
        type="date"
        aria-label="起日"
        v-model="r.from"
        @change="
          r.to = ''
          s.cardIndex.value = 0
        "
      />
      <input
        v-if="mode === '自訂區間'"
        type="date"
        aria-label="迄日"
        :min="r.from"
        v-model="r.to"
        @change="s.cardIndex.value = 0"
      />
    </template>
    <button
      v-if="mode !== '不限日期'"
      @click="
        mode = '不限日期'
        choose()
      "
    >
      清除
    </button>
  </div>
</template>
