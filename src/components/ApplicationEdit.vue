<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppStore } from '../stores/appStore.ts'
import type { ApplicationSnapshot, Task } from '../types/wantoo.ts'

const { task } = defineProps<{ task: Task }>()
const s = useAppStore()
const sync = ref(false)
const editing = ref(false)
const a = task.application
const note = ref(a?.note ?? a?.answers?.find((x) => x.question === '申請留言')?.answer ?? '')
const changed = computed(() => {
  const current = s.snapshotFor(task)
  return (Object.keys(current) as (keyof ApplicationSnapshot)[]).some(
    (k) =>
      k !== 'sentAt' &&
      JSON.stringify(current[k]) !==
        JSON.stringify(task.applicationSnapshot?.[k] ?? (k === 'traits' ? [] : undefined)),
  )
})
async function save(): Promise<void> {
  if (!a) return
  const ok = await s.updatePendingApplication(task.id, note.value, sync.value && changed.value)
  if (ok) editing.value = false
}
async function cancel(): Promise<void> {
  if (!a || !confirm('撤銷此次申請？')) return
  await s.withdrawApplication(task.id)
}
</script>
<template>
<div class="wt-panel">
<div v-if="editing">
<label>申請留言<textarea v-model="note" class="wt"/></label>
<label v-if="changed"><input type="checkbox" v-model="sync"> 是否同步更新基本資料</label>
<div class="wt-row"><button class="wt primary" @click="save">儲存</button><button class="wt" @click="s.closeModal()">取消</button></div>
</div>
<div v-else class="wt-row"><button class="wt" @click="editing=true">編輯申請留言</button><button class="wt" @click="cancel">撤銷申請</button></div>
</div>
</template>
