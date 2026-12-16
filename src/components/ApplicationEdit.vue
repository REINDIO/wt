<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '../stores/appStore.js'
const { task } = defineProps({ task: Object })
const s = useAppStore(),
  sync = ref(false),
  editing = ref(false)
const a = task.application
const note = ref(a.note ?? a.answers?.find((x) => x.question === '申請留言')?.answer ?? '')
const changed = computed(() => {
  const current = s.snapshotFor(task)
  return Object.keys(current).some(
    (k) =>
      k !== 'sentAt' &&
      JSON.stringify(current[k]) !==
        JSON.stringify(task.applicationSnapshot?.[k] ?? (k === 'traits' ? [] : undefined)),
  )
})
function save() {
  a.note = note.value.trim()
  a.answers = (a.answers || []).filter((x) => x.question !== '申請留言')
  if (a.note) a.answers.push({ question: '申請留言', answer: a.note })
  if (sync.value && changed.value) s.commitApplicationSnapshot(task.id)
  s.saveState()
  editing.value = false
}
function cancel() {
  if (!confirm('撤銷此次申請？')) return
  a.status = 'withdrawn'
  s.saveState()
  s.closeModal()
}
</script>
<template>
  <div class="wt-panel">
    <div v-if="editing">
      <label>申請留言<textarea v-model="note" class="wt" /></label>
      <label v-if="changed"><input type="checkbox" v-model="sync" /> 是否同步更新基本資料</label>
      <div class="wt-row">
        <button class="wt primary" @click="save">儲存</button
        ><button class="wt" @click="s.closeModal()">取消</button>
      </div>
    </div>
    <div v-else class="wt-row">
      <button class="wt" @click="editing = true">編輯申請留言</button
      ><button class="wt" @click="cancel">撤銷申請</button>
    </div>
  </div>
</template>
